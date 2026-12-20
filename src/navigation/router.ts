import type { NavRoute, RouteNotice, RoutePreference, RouteRequest, RouteResult, RouteSegment, SnapPoint, TravelMode, XY } from './types'
import { bearing, cumulative, distance, slice, turnAngle } from './geometry'
import { speedKmh, topSpeedMs, type Directed, type Edge, type NavNetwork, type Snap } from './network'
import { buildSteps } from './guidance'

export type CostOptions = { mode: TravelMode; preference: RoutePreference; avoidSteps: boolean }
/** One stretch of the result: a directed edge between two distances measured in travel direction. */
export type Leg = { d: Directed; from: number; to: number }
export type PathResult = { legs: Leg[]; cost: number; settled: number }

/** Smallest key first; equal keys leave in the order they came in, so results are repeatable. */
class Heap {
  private items: { key: number; seq: number; value: number }[] = []
  private seq = 0
  get size() { return this.items.length }
  private less(i: number, j: number) { const x = this.items[i], y = this.items[j]; return x.key < y.key || x.key === y.key && x.seq < y.seq }
  private swap(i: number, j: number) { [this.items[i], this.items[j]] = [this.items[j], this.items[i]] }
  push(key: number, value: number) {
    let i = this.items.push({ key, seq: this.seq++, value }) - 1
    while (i) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p }
  }
  pop() {
    this.swap(0, this.items.length - 1)
    const top = this.items.pop()!
    for (let i = 0; ;) {
      let m = i
      for (const c of [2 * i + 1, 2 * i + 2]) if (c < this.items.length && this.less(c, m)) m = c
      if (m === i) return top
      this.swap(i, m); i = m
    }
  }
}

/** Seconds for a stretch. Climbing on foot adds 6 s per metre (600 m of height per hour). */
export function travelSeconds(net: NavNetwork, d: Directed, lengthM: number, mode: TravelMode) {
  const e = net.edges[d >> 1], climb = (d & 1 ? -e.climbM : e.climbM) * (e.lengthM ? lengthM / e.lengthM : 0)
  return lengthM / (speedKmh(e, mode) / 3.6) + (mode === 'walk' ? Math.max(0, climb) * 6 : 0)
}

/** Extra weight for roads that are allowed but unattractive. At least 1, so the A* estimate never exceeds the real cost. `shortest` means shortest: only avoidSteps counts there. */
function reluctance(e: Edge, o: CostOptions) {
  let f = 1
  if (o.mode === 'walk' && o.avoidSteps && e.roadClass === 'steps') f *= 12
  if (o.preference === 'shortest') return f
  if (o.mode === 'scooter' && e.roadClass === 'track') f *= 1.5
  if (o.mode === 'scooter' && e.flags.includes('driveway')) f *= 1.5
  if (e.flags.includes('poor-trail')) f *= 3
  if (e.flags.includes('informal')) f *= 1.5
  return f
}

const endBearing = (e: Edge, atB: boolean) => { const p = e.points, n = p.length; return atB ? bearing(p[n - 2], p[n - 1]) : bearing(p[0], p[1]) }
const opposite = (b: number) => (b + 180) % 360
export const bearingIn = (net: NavNetwork, d: Directed) => { const e = net.edges[d >> 1]; return d & 1 ? opposite(endBearing(e, false)) : endBearing(e, true) }
export const bearingOut = (net: NavNetwork, d: Directed) => { const e = net.edges[d >> 1]; return d & 1 ? opposite(endBearing(e, true)) : endBearing(e, false) }
function bearingAlong(e: Edge, alongM: number, reverse: boolean) {
  let i = 1
  while (i < e.cum.length - 1 && e.cum[i] < alongM) i++
  const b = bearing(e.points[i - 1], e.points[i])
  return reverse ? opposite(b) : b
}

/** Seconds a scooter loses at a junction. Traffic keeps right, so a left turn crosses oncoming traffic. */
export function turnSeconds(net: NavNetwork, from: Directed, to: Directed, mode: TravelMode) {
  if (mode === 'walk') return 0
  if ((from ^ to) === 1) return 10
  if (net.outgoing(net.head(from), mode).length < 3) return 0
  const a = turnAngle(bearingIn(net, from), bearingOut(net, to)), size = Math.abs(a)
  return size < 30 ? 0 : 2 + size / 45 + (a < 0 ? 2 : 0)
}

/**
 * A* over directed edges. Searching edges rather than nodes keeps turn costs exact and stops a route from turning back
 * in the middle of the road; turning around is possible only at a dead end.
 */
export function findPath(net: NavNetwork, from: Snap, to: Snap, o: CostOptions, headingDeg?: number, useEstimate = true): PathResult | null {
  const { mode } = o, shortest = o.preference === 'shortest', size = net.edges.length * 2, start = net.edges[from.edgeId]
  const stretch = (d: Directed, len: number) => (shortest ? len : travelSeconds(net, d, len, mode)) * reluctance(net.edges[d >> 1], o)
  const unit = useEstimate ? (shortest ? 1 : 1 / topSpeedMs(mode)) * .999 : 0, estimate = (n: number) => distance(net.nodes[n], to.point) * unit
  const enter = (d: Directed) => d & 1 ? start.lengthM - from.alongM : from.alongM
  /** Distance from the beginning of the directed edge to the destination, or -1 on any other edge. */
  const goal = (d: Directed) => d >> 1 !== to.edgeId ? -1 : d & 1 ? net.edges[to.edgeId].lengthM - to.alongM : to.alongM
  const cost = new Float64Array(size).fill(Infinity), prev = new Int32Array(size).fill(-1), closed = new Uint8Array(size), heap = new Heap()
  let best = Infinity, last = -1, beforeLast = -1, direct = false, settled = 0

  for (const d of [from.edgeId * 2, from.edgeId * 2 + 1]) {
    if (!net.allows(d, mode)) continue
    const turned = headingDeg !== undefined && Math.abs(turnAngle(headingDeg, bearingAlong(start, from.alongM, (d & 1) === 1))) > 120
    const around = mode === 'scooter' && turned ? (shortest ? 60 : 10) : 0, g = goal(d)
    if (g >= enter(d)) { const c = around + stretch(d, g - enter(d)); if (c < best) { best = c; last = d; direct = true } }
    cost[d] = around + stretch(d, start.lengthM - enter(d)); heap.push(cost[d] + estimate(net.head(d)), d)
  }
  while (heap.size) {
    const { key, value: d } = heap.pop()
    if (key >= best) break
    if (closed[d]) continue
    closed[d] = 1; settled++
    const next = net.outgoing(net.head(d), mode)
    for (const n of next) {
      if ((n ^ d) === 1 && next.length > 1) continue
      const turn = shortest ? 0 : turnSeconds(net, d, n, mode), g = goal(n)
      if (g >= 0) { const c = cost[d] + turn + stretch(n, g); if (c < best) { best = c; last = n; beforeLast = d; direct = false } }
      const c = cost[d] + turn + stretch(n, net.edges[n >> 1].lengthM)
      if (!closed[n] && c < cost[n]) { cost[n] = c; prev[n] = d; heap.push(c + estimate(net.head(n)), n) }
    }
  }
  if (last < 0) return null
  if (direct) return { legs: [{ d: last, from: enter(last), to: goal(last) }], cost: best, settled }
  const chain = [last]
  for (let d = beforeLast; d >= 0; d = prev[d]) chain.push(d)
  chain.reverse()
  const legs = chain.map((d, i): Leg => ({ d, from: i ? 0 : enter(d), to: i === chain.length - 1 ? goal(d) : net.edges[d >> 1].lengthM })), real = legs.filter(l => l.to - l.from > 1e-6)
  return { legs: real.length ? real : legs.slice(0, 1), cost: best, settled }
}

const publicSnap = ({ alongM: _, ...s }: Snap): SnapPoint => s

/** Turns a path into coordinates, totals, tile ranges and instructions. */
export function describe(net: NavNetwork, path: PathResult, from: Snap, to: Snap, request: RouteRequest): NavRoute {
  const { mode, preference = 'fastest', destinationName = '' } = request
  const points: XY[] = [], segments: RouteSegment[] = [], tiles: NavRoute['tiles'] = [], notices = new Set<RouteNotice>()
  let s = 0, ascentM = 0, descentM = 0
  path.legs.forEach((l, i) => {
    const e = net.edges[l.d >> 1], reverse = (l.d & 1) === 1, shape = reverse ? [...e.points].reverse() : e.points, cum = reverse ? cumulative(shape) : e.cum, len = l.to - l.from
    for (const p of slice(shape, cum, l.from, l.to)) if (!points.length || distance(points[points.length - 1], p) > 1e-4) points.push(p)
    const durationS = travelSeconds(net, l.d, len, mode) + (i ? turnSeconds(net, path.legs[i - 1].d, l.d, mode) : 0)
    const climb = (reverse ? -e.climbM : e.climbM) * (len / (e.lengthM || 1))
    if (climb > 0) ascentM += climb; else descentM -= climb
    segments.push({ edgeId: e.id, wayId: e.wayId, tileId: e.tileId, roadClass: e.roadClass, roadName: e.roadName, forward: !reverse, fromM: s, toM: s + len, speedKmh: speedKmh(e, mode), durationS })
    const t = tiles[tiles.length - 1]
    if (t?.tileId === e.tileId) t.toM = s + len; else tiles.push({ tileId: e.tileId, fromM: s, toM: s + len })
    if (e.roadClass === 'steps') notices.add('steps')
    if (e.roadClass === 'track') notices.add('track')
    if (e.flags.includes('poor-trail')) notices.add('poor-trail')
    if (e.flags.includes('tunnel')) notices.add('tunnel')
    if (e.flags.includes('inferred')) notices.add('inferred-link')
    s += len
  })
  if (points.length < 2) points.push([...points[0]])
  if (from.distanceM > 15) notices.add('off-road-start')
  if (to.distanceM > 15) notices.add('off-road-end')
  const route: NavRoute = {
    mode, preference, points, cumulativeM: cumulative(points), distanceM: s, durationS: segments.reduce((t, g) => t + g.durationS, 0), ascentM, descentM,
    start: publicSnap(from), end: publicSnap(to), segments, tiles, steps: [], notices: [...notices],
  }
  route.steps = buildSteps(net, path.legs, route, request.to, destinationName)
  return route
}

/** Where to leave the scooter: the scooter road with the shortest walk to the destination. */
function parkingFor(net: NavNetwork, target: Snap): Snap | null {
  const e = net.edges[target.edgeId], cost = new Map<number, number>(), heap = new Heap()
  const add = (n: number, c: number) => { if (c < (cost.get(n) ?? Infinity)) { cost.set(n, c); heap.push(c, n) } }
  add(e.a, target.alongM); add(e.b, e.lengthM - target.alongM)
  while (heap.size) {
    const { key, value: n } = heap.pop()
    if (key > cost.get(n)!) continue
    const road = net.outgoing(n, 'scooter').map(d => net.edges[d >> 1]).find(x => net.edgeInCore(x, 'scooter'))
    if (road) return { point: net.nodes[n], edgeId: road.id, wayId: road.wayId, roadName: road.roadName, tileId: road.tileId, distanceM: 0, alongM: road.a === n ? 0 : road.lengthM }
    for (const d of net.outgoing(n, 'walk')) add(net.head(d), key + net.edges[d >> 1].lengthM)
  }
  return null
}

const finite = (p: XY) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)

export function planRoute(net: NavNetwork, request: RouteRequest): RouteResult {
  const { from, to, mode, preference = 'fastest', avoidSteps = false, headingDeg, maxSnapM = 250 } = request
  if (!finite(from) || !finite(to) || headingDeg !== undefined && !Number.isFinite(headingDeg)) return { ok: false, reason: 'invalid-position' }
  const start = net.snap(from, mode, maxSnapM)
  if (!start) return { ok: false, reason: 'start-too-far' }
  const foot = net.snap(to, 'walk', maxSnapM)
  if (!foot) return { ok: false, reason: 'end-too-far' }
  let end: Snap | null = foot, walkOn = false
  if (mode === 'scooter') {
    // Stay on the scooter when its road is practically as close as the footpath.
    const road = net.snap(to, 'scooter', maxSnapM)
    if (road && road.distanceM <= foot.distanceM + 20) end = road
    else { end = parkingFor(net, foot); walkOn = true }
    if (!end) return { ok: false, reason: 'no-route' }
  }
  const path = findPath(net, start, end, { mode, preference, avoidSteps }, headingDeg)
  if (!path) return { ok: false, reason: 'no-route' }
  const route = describe(net, path, start, end, walkOn ? { ...request, to: end.point, destinationName: '停車點' } : request)
  if (walkOn) {
    const leg = planRoute(net, { ...request, from: end.point, mode: 'walk', headingDeg: undefined })
    if (!leg.ok) return leg
    route.walkLeg = leg.route
  }
  return { ok: true, route }
}
