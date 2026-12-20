// Public entry of the navigation module. Other modules import from here only.
import type { NavGraph, RoadInfo, RouteRequest, RouteResult, TravelMode, XY } from './types'
import { NavNetwork } from './network'
import { planRoute } from './router'
import { NavigationSession, type SessionOptions } from './session'

export * from './types'
export { NavigationSession, type PositionUpdate, type SessionOptions } from './session'
export { destinationsFromPois, searchDestinations } from './destinations'
export { pointAt, projectedToTile, tileToProjected } from './geometry'

export type Navigator = {
  network: NavNetwork
  plan(request: RouteRequest): RouteResult
  createSession(options: SessionOptions): NavigationSession
  /** Added in v1.1: the road under a position and whether the map allows this mode and direction there. */
  roadAt(position: XY, mode: TravelMode, headingDeg?: number): RoadInfo | null
}

export function createNavigator(graph: NavGraph): Navigator {
  const network = new NavNetwork(graph), plan = (r: RouteRequest) => planRoute(network, r)
  return { network, plan, createSession: options => new NavigationSession(plan, options), roadAt: (p, mode, heading) => network.roadAt(p, mode, heading) }
}

let liuqiu: Promise<Navigator> | null = null
/** Loads the road graph on first use, so it stays out of the start bundle. A failed load can be tried again. */
export const loadLiuqiuNavigator = () => liuqiu ??= import('../data/navigation/liuqiu-nav-graph.v1.json')
  .then(m => createNavigator(m.default as NavGraph)).catch(e => { liuqiu = null; throw e })
