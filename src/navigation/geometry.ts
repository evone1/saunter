import type { XY } from './types'

export const distance = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const lerp = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
/** Degrees clockwise from north. */
export const bearing = (a: XY, b: XY) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360
/** Signed turn from one bearing to another, -180 to 180; positive is to the right. */
export const turnAngle = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180
export function cumulative(points: XY[]) {
  const out = [0]
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + distance(points[i - 1], points[i]))
  return out
}

export function nearestOnSegment(p: XY, a: XY, b: XY) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), point = lerp(a, b, t)
  return { t, point, distanceM: distance(p, point) }
}

/** Point at a distance along a polyline, clamped to its ends. */
export function pointAt(points: XY[], cum: number[], s: number): XY {
  if (s <= 0 || points.length < 2) return points[0]
  if (s >= cum[cum.length - 1]) return points[points.length - 1]
  let lo = 0, hi = cum.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m }
  return lerp(points[lo], points[hi], (s - cum[lo]) / (cum[hi] - cum[lo] || 1))
}

/** Part of a polyline between two distances, both ends included. */
export function slice(points: XY[], cum: number[], from: number, to: number): XY[] {
  const out = [pointAt(points, cum, from)]
  for (let i = 0; i < points.length; i++) if (cum[i] > from + 1e-6 && cum[i] < to - 1e-6) out.push(points[i])
  out.push(pointAt(points, cum, to))
  return out
}

/** Scene tiles use local metres from the tile's south-west corner (gridEasting, gridNorthing in liuqiu-grid.json). */
export const tileToProjected = (local: XY, origin: XY): XY => [local[0] + origin[0], local[1] + origin[1]]
export const projectedToTile = (p: XY, origin: XY): XY => [p[0] - origin[0], p[1] - origin[1]]
