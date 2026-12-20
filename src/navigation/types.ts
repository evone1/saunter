// Phase 05B navigation contract, version 1. Documented in docs/phase-05b-navigation-contract.md.
// No Vue or Three.js here. All coordinates are EPSG:3826 metres [easting, northing]; angles are degrees clockwise from north.

export type XY = [number, number]
export type TravelMode = 'walk' | 'scooter'
export type RoutePreference = 'fastest' | 'shortest'

/** File format of src/data/navigation/*.json, written by scripts/phase05/build-nav-graph.mjs. */
export type NavGraph = {
  $type: string; schemaVersion: number; regionId: string; crs: string; origin: number[]
  source: string; license: string; attribution: string; elevation: string
  tiles: string[]; names: string[]
  /** A negative id marks a short link that is not in OSM (flag "inferred"). walk / scooter: 0 closed, 1 only in drawing direction, 2 only against it, 3 both. */
  ways: { id: number; class: string; name: number; walk: number; scooter: number; maxspeed?: number; flags?: string[] }[]
  /** [OSM node id, 0 at a tile border, negative at an inferred link, east, north, elevation]; east and north relative to origin. */
  nodes: number[][]
  /** [from node, to node, way, tile, ...shape points east, north]. */
  edges: number[][]
}

/** A position projected onto the road network. */
export type SnapPoint = { point: XY; edgeId: number; wayId: number; roadName: string; tileId: string; distanceM: number }

export type StepType = 'depart' | 'turn' | 'continue' | 'steps' | 'arrive'
export type StepModifier = 'straight' | 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'uturn' | 'up' | 'down'

export type RouteStep = {
  index: number; type: StepType; modifier: StepModifier | null
  /** Distance from the route start to the manoeuvre, then from there to the next one. */
  atM: number; lengthM: number; durationS: number
  point: XY; bearingBefore: number; bearingAfter: number
  /** Empty when the map has no name for the road. */
  roadName: string
  /** Ready to show, Traditional Chinese. */
  instruction: string
}

export type RouteSegment = { edgeId: number; wayId: number; tileId: string; roadClass: string; roadName: string; forward: boolean; fromM: number; toM: number; speedKmh: number; durationS: number }
export type RouteNotice = 'steps' | 'track' | 'poor-trail' | 'tunnel' | 'inferred-link' | 'off-road-start' | 'off-road-end'

export type NavRoute = {
  mode: TravelMode; preference: RoutePreference
  /** Polyline on the road centre line, and the distance from the start at every point. */
  points: XY[]; cumulativeM: number[]
  distanceM: number
  /** Estimate from assumed speeds (SPEEDS in network.ts), not measured. */
  durationS: number
  ascentM: number; descentM: number
  start: SnapPoint; end: SnapPoint
  segments: RouteSegment[]
  tiles: { tileId: string; fromM: number; toM: number }[]
  steps: RouteStep[]
  notices: RouteNotice[]
  /** Scooter routes only: the rest of the way on foot when the destination cannot be reached by scooter. */
  walkLeg?: NavRoute
}

export type RouteFailure = 'invalid-position' | 'start-too-far' | 'end-too-far' | 'no-route'
export type RouteResult = { ok: true; route: NavRoute } | { ok: false; reason: RouteFailure }

export type RouteRequest = {
  from: XY; to: XY; mode: TravelMode
  preference?: RoutePreference
  /** Walking only: accept a long detour to keep away from stairs. */
  avoidSteps?: boolean
  /** Facing direction at the start. Scooters then prefer not to turn around. */
  headingDeg?: number
  destinationName?: string
  /** Largest accepted distance between a position and the road. Default 250 m. */
  maxSnapM?: number
}

/** The road under a position, for warnings during free riding. `closed` and `wrong-way` follow the map data only. */
export type RoadStatus = 'allowed' | 'wrong-way' | 'closed'
export type RoadInfo = { wayId: number; roadName: string; roadClass: string; tileId: string; distanceM: number; status: RoadStatus }

export type Destination = { id: string; name: string; kind: string; category: string; projected: XY; tileId: string; tags: string[] }

export type NavStatus = 'idle' | 'navigating' | 'off-route' | 'arrived' | 'failed'
export type NavEvent = 'started' | 'rerouted' | 'off-route' | 'step' | 'arrived' | 'failed'
export type NavState = {
  status: NavStatus
  /** What changed in this update, in order. */
  events: NavEvent[]
  route: NavRoute | null
  /** Increases whenever `route` is replaced. Redraw the line only then. */
  routeVersion: number
  failure: RouteFailure | null
  position: XY | null
  /** Nearest point on the route, and how far away it is. */
  matched: XY | null; offsetM: number
  traveledM: number; remainingM: number; remainingS: number
  nextStep: RouteStep | null; distanceToNextM: number
}
