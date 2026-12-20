import type { NavEvent, NavRoute, NavState, RouteRequest, RouteResult, TravelMode, XY } from './types'
import { nearestOnSegment } from './geometry'
import { secondsBetween } from './guidance'

export type SessionOptions = Omit<RouteRequest, 'from' | 'headingDeg'> & {
  /** Distance from the route that counts as leaving it. Default 15 m on foot, 25 m by scooter. */
  offRouteM?: number
  /** How long the traveller must stay away before a new route is planned. Default 2500 ms. */
  offRouteMs?: number
  /** Shortest time between two new routes. Default 4000 ms. */
  rerouteCooldownMs?: number
  /** Default 8 m on foot, 12 m by scooter. */
  arriveM?: number
}
/** `timeMs` is any steadily increasing clock, for example game time that stands still while paused. */
export type PositionUpdate = { position: XY; headingDeg?: number; timeMs: number }
type Match = { s: number; d: number; point: XY }

const IDLE: NavState = { status: 'idle', events: [], route: null, routeVersion: 0, failure: null, position: null, matched: null, offsetM: 0, traveledM: 0, remainingM: 0, remainingS: 0, nextStep: null, distanceToNextM: 0 }

/** Follows one trip. Call `start` once, then `update` a few times per second; every call returns a new state. */
export class NavigationSession {
  private readonly plan: (r: RouteRequest) => RouteResult
  private options: SessionOptions
  private current: NavState = IDLE
  private awaySince: number | null = null
  private lastPlan = -Infinity
  private furthest = 0

  constructor(plan: (r: RouteRequest) => RouteResult, options: SessionOptions) { this.plan = plan; this.options = options }
  get state() { return this.current }

  start(u: PositionUpdate) { return this.replan(u, 'started') }
  stop() { return this.current = { ...IDLE, routeVersion: this.current.routeVersion } }
  /** Getting on or off the scooter: plans again from here on the other set of roads. */
  setMode(mode: TravelMode, u: PositionUpdate) { this.options = { ...this.options, mode }; return this.replan(u, 'rerouted') }

  update(u: PositionUpdate): NavState {
    const { route, status } = this.current
    if (!route || status !== 'navigating' && status !== 'off-route' || !u.position.every(Number.isFinite)) return this.current = { ...this.current, events: [] }
    const limit = this.options.offRouteM ?? (this.options.mode === 'walk' ? 15 : 25), m = this.match(route, u.position, limit)
    if (m.d <= this.allowance(route, m.s, limit) && this.furthest - m.s <= limit * 1.5) {
      this.awaySince = null; this.furthest = Math.max(this.furthest, m.s)
      return this.current = this.progress(route, u.position, m, 'navigating', [])
    }
    this.awaySince ??= u.timeMs
    if (u.timeMs - this.awaySince >= (this.options.offRouteMs ?? 2500) && u.timeMs - this.lastPlan >= (this.options.rerouteCooldownMs ?? 4000)) return this.replan(u, 'rerouted')
    return this.current = this.progress(route, u.position, m, 'off-route', status === 'off-route' ? [] : ['off-route'])
  }

  /** The way from an off-road start to the road, and from the road to the door, is not a deviation. */
  private allowance(route: NavRoute, s: number, limit: number) { return limit + (s < 30 ? route.start.distanceM : 0) + (route.distanceM - s < 30 ? route.end.distanceM : 0) }

  /** Looks near the last position first: a route may pass close to itself, and the nearest piece is not always the right one. */
  private match(route: NavRoute, p: XY, limit: number): Match {
    const { points, cumulativeM: cum } = route, last = this.current.traveledM
    const scan = (from: number, to: number) => {
      let best: Match = { s: last, d: Infinity, point: points[0] }
      for (let i = 1; i < points.length; i++) {
        if (cum[i] < from || cum[i - 1] > to) continue
        const h = nearestOnSegment(p, points[i - 1], points[i])
        if (h.distanceM < best.d - 1e-6) best = { s: cum[i - 1] + h.t * (cum[i] - cum[i - 1]), d: h.distanceM, point: h.point }
      }
      return best
    }
    const near = scan(last - 60, last + 80)
    if (near.d <= limit) return near
    const any = scan(0, Infinity)
    return any.d < near.d ? any : near
  }

  private progress(route: NavRoute, position: XY, m: Match, status: 'navigating' | 'off-route', events: NavEvent[]): NavState {
    const remainingM = Math.max(0, route.distanceM - m.s), arriveM = this.options.arriveM ?? (this.options.mode === 'walk' ? 8 : 12)
    const nextStep = route.steps.find(x => x.atM > m.s + .5) ?? route.steps[route.steps.length - 1], old = this.current
    const arrived = status === 'navigating' && remainingM <= arriveM && m.d <= this.allowance(route, m.s, arriveM)
    if (arrived) events = [...events, 'arrived']
    else if (old.route === route && old.nextStep && old.nextStep.index !== nextStep.index) events = [...events, 'step']
    return {
      status: arrived ? 'arrived' : status, events, route, routeVersion: old.routeVersion, failure: null, position, matched: m.point, offsetM: m.d,
      traveledM: m.s, remainingM, remainingS: arrived ? 0 : secondsBetween(route, m.s, route.distanceM), nextStep, distanceToNextM: Math.max(0, nextStep.atM - m.s),
    }
  }

  private replan(u: PositionUpdate, event: 'started' | 'rerouted'): NavState {
    this.lastPlan = u.timeMs; this.awaySince = null
    const { offRouteM: _a, offRouteMs: _b, rerouteCooldownMs: _c, arriveM: _d, ...request } = this.options
    const result = this.plan({ ...request, from: u.position, headingDeg: u.headingDeg })
    if (!result.ok) {
      // Keep the old line while the traveller is somewhere no route can start; `update` tries again later.
      if (event === 'rerouted' && this.current.route) { this.awaySince = u.timeMs; return this.current = { ...this.current, status: 'off-route', events: ['failed'], failure: result.reason, position: u.position } }
      return this.current = { ...IDLE, routeVersion: this.current.routeVersion, status: 'failed', events: ['failed'], failure: result.reason, position: u.position }
    }
    const { route } = result
    this.furthest = 0; this.current = { ...this.current, route, routeVersion: this.current.routeVersion + 1, nextStep: null }
    return this.current = this.progress(route, u.position, { s: 0, d: route.start.distanceM, point: route.points[0] }, 'navigating', [event])
  }
}
