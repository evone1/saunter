import type { NavGraph, RoadInfo, SnapPoint, TravelMode, XY } from './types'
import { bearing, cumulative, nearestOnSegment, turnAngle } from './geometry'

export type Edge = {
  id: number; a: number; b: number; wayId: number; roadClass: string; roadName: string; tileId: string; flags: string[]
  points: XY[]; cum: number[]; lengthM: number
  /** Elevation at b minus elevation at a. */
  climbM: number
  walk: number; scooter: number; maxspeed?: number
}
/** A directed edge is `edge id * 2`, plus 1 when it runs from b to a. */
export type Directed = number
export type Snap = SnapPoint & { alongM: number }

/** Assumed speeds in km/h. OSM has a speed limit on 8 ways only, so these are estimates. */
export const SPEEDS: Record<TravelMode, Record<string, number>> = {
  walk: { steps: 2.4, path: 4, track: 4.5, default: 4.8 },
  scooter: { tertiary: 35, unclassified: 30, residential: 25, service: 15, track: 12, default: 10 },
}
export function speedKmh(e: Edge, mode: TravelMode) {
  const s = SPEEDS[mode][e.roadClass] ?? SPEEDS[mode].default
  return mode === 'scooter' && e.maxspeed ? Math.min(s, e.maxspeed) : s
}
export const topSpeedMs = (mode: TravelMode) => Math.max(...Object.values(SPEEDS[mode])) / 3.6

export class NavNetwork {
  readonly graph: NavGraph
  readonly nodes: XY[]
  readonly edges: Edge[]
  private readonly out: Record<TravelMode, Directed[][]>
  private readonly core: Record<TravelMode, Uint8Array>

  constructor(graph: NavGraph) {
    if (graph.$type !== 'NavGraph' || graph.schemaVersion !== 1) throw Error('Unsupported navigation graph')
    this.graph = graph
    const [e0, n0] = graph.origin
    this.nodes = graph.nodes.map(n => [n[1] + e0, n[2] + n0])
    this.edges = graph.edges.map(([a, b, way, tile, ...flat], id) => {
      const w = graph.ways[way], points: XY[] = [this.nodes[a]]
      for (let i = 0; i < flat.length; i += 2) points.push([flat[i] + e0, flat[i + 1] + n0])
      points.push(this.nodes[b])
      const cum = cumulative(points)
      return {
        id, a, b, wayId: w.id, roadClass: w.class, roadName: graph.names[w.name], tileId: graph.tiles[tile], flags: w.flags ?? [],
        points, cum, lengthM: cum[cum.length - 1], climbM: graph.nodes[b][3] - graph.nodes[a][3], walk: w.walk, scooter: w.scooter, maxspeed: w.maxspeed,
      }
    })
    this.out = { walk: this.directed('walk'), scooter: this.directed('scooter') }
    this.core = { walk: this.mainPart('walk'), scooter: this.mainPart('scooter') }
  }

  tail(d: Directed) { const e = this.edges[d >> 1]; return d & 1 ? e.b : e.a }
  head(d: Directed) { const e = this.edges[d >> 1]; return d & 1 ? e.a : e.b }
  outgoing(node: number, mode: TravelMode) { return this.out[mode][node] }
  allows(d: Directed, mode: TravelMode) { return (this.edges[d >> 1][mode] & (d & 1 ? 2 : 1)) > 0 }
  /** True when the node can reach every other core node and can be reached from it. */
  inCore(node: number, mode: TravelMode) { return this.core[mode][node] === 1 }
  edgeInCore(e: Edge, mode: TravelMode) { return e[mode] > 0 && this.inCore(e.a, mode) && this.inCore(e.b, mode) }

  private directed(mode: TravelMode) {
    const out: Directed[][] = this.nodes.map(() => [])
    for (const e of this.edges) {
      if (e[mode] & 1) out[e.a].push(e.id * 2)
      if (e[mode] & 2) out[e.b].push(e.id * 2 + 1)
    }
    return out
  }

  /** Largest strongly connected part. Snapping to it guarantees that a route exists. */
  private mainPart(mode: TravelMode) {
    const size = this.nodes.length, forward = this.out[mode].map(list => list.map(d => this.head(d))), back: number[][] = this.nodes.map(() => [])
    forward.forEach((list, n) => { for (const m of list) back[m].push(n) })
    const reach = (start: number, next: number[][], within?: Uint8Array) => {
      const seen = new Uint8Array(size), stack = [start]; seen[start] = 1
      while (stack.length) for (const m of next[stack.pop()!]) if (!seen[m] && (!within || within[m])) { seen[m] = 1; stack.push(m) }
      return seen
    }
    const done = new Uint8Array(size); let best = new Uint8Array(size), most = 0
    for (let s = 0; s < size; s++) {
      if (done[s] || !forward[s].length) continue
      const part = reach(s, back, reach(s, forward)); let count = 0
      for (let i = 0; i < size; i++) if (part[i]) { done[i] = 1; count++ }
      if (count > most) { most = count; best = part }
    }
    return best
  }

  /**
   * The mapped road at a position, whether or not it may be used. Next to a junction an allowed road wins over a closed
   * one that is less than 4 m nearer, so crossing a side street does not raise a warning.
   */
  roadAt(p: XY, mode: TravelMode, headingDeg?: number, maxM = 12): RoadInfo | null {
    if (!p.every(Number.isFinite)) return null
    let best: RoadInfo | null = null, rank = Infinity
    for (const e of this.edges) for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1], b = e.points[i]
      if (Math.min(a[0], b[0]) - maxM > p[0] || Math.max(a[0], b[0]) + maxM < p[0] || Math.min(a[1], b[1]) - maxM > p[1] || Math.max(a[1], b[1]) + maxM < p[1]) continue
      const { distanceM } = nearestOnSegment(p, a, b)
      if (distanceM > maxM) continue
      const oneWay = e[mode] === 1 ? bearing(a, b) : e[mode] === 2 ? bearing(b, a) : null
      const status = !e[mode] ? 'closed' : oneWay !== null && headingDeg !== undefined && Math.abs(turnAngle(oneWay, headingDeg)) > 120 ? 'wrong-way' : 'allowed'
      const value = distanceM + (status === 'allowed' ? 0 : 4)
      if (value < rank) { rank = value; best = { wayId: e.wayId, roadName: e.roadName, roadClass: e.roadClass, tileId: e.tileId, distanceM, status } }
    }
    return best
  }

  /** Nearest usable road in the core. */
  snap(p: XY, mode: TravelMode, maxM = Infinity): Snap | null {
    let best: Snap | null = null, limit = maxM
    for (const e of this.edges) {
      if (!this.edgeInCore(e, mode)) continue
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1], b = e.points[i]
        if (Math.min(a[0], b[0]) - limit > p[0] || Math.max(a[0], b[0]) + limit < p[0] || Math.min(a[1], b[1]) - limit > p[1] || Math.max(a[1], b[1]) + limit < p[1]) continue
        const hit = nearestOnSegment(p, a, b)
        if (hit.distanceM > limit || best && hit.distanceM >= best.distanceM) continue
        limit = hit.distanceM
        best = { point: hit.point, edgeId: e.id, wayId: e.wayId, roadName: e.roadName, tileId: e.tileId, distanceM: hit.distanceM, alongM: e.cum[i - 1] + hit.t * (e.cum[i] - e.cum[i - 1]) }
      }
    }
    return best
  }
}
