// Phase 04E: which facades can a set of cameras see? Geometry only; nothing here looks at an image.
import { facadeFrame, facadePoint, facadeCoords, facadesOf } from './geometry.mjs'

// docs/phase-04e-0-sources-and-models.md §5
export const CRITERIA = { minPositions: 3, minFrontal: 1, frontalDeg: 30, obliqueDeg: 70, longSide: 2048, distanceM: [3, 35], positionGapM: 1.5, recentYears: 5 }
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const hits = (p, q, a, b) => cross(p, q, a) * cross(p, q, b) < 0 && cross(a, b, p) * cross(a, b, q) < 0
const deg = r => r * 180 / Math.PI, turn = (a, b) => Math.abs((a - b + 540) % 360 - 180)
export function buildingIndex(features, cell = 50) {
  const map = new Map()
  for (const f of features) { const xs = f.ring.map(p => p[0]), ys = f.ring.map(p => p[1]); for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = `${x},${y}`; if (!map.has(k)) map.set(k, []); map.get(k).push(f) } }
  return (x0, y0, x1, y1) => { const out = new Set(); for (let x = Math.floor(x0 / cell); x <= Math.floor(x1 / cell); x++) for (let y = Math.floor(y0 / cell); y <= Math.floor(y1 / cell); y++) for (const f of map.get(`${x},${y}`) ?? []) out.add(f); return [...out] }
}
/** Best street facade of one building with the cameras that see its middle. Walls of other footprints block the view. */
export function facadeViews(feature, cameras, near, c = CRITERIA) {
  let best = null
  for (const f of facadesOf(feature.id, feature.ring)) {
    if (f.lengthM < 2.5) continue
    const frame = facadeFrame(f.a, f.b), mid = facadePoint(frame, f.lengthM / 2, 0, .05), views = []
    for (const k of cameras) {
      const dx = mid[0] - k.en[0], dy = mid[1] - k.en[1], dist = Math.hypot(dx, dy); if (dist < c.distanceM[0] || dist > c.distanceM[1]) continue
      const q = facadeCoords(frame, [...k.en, 0]); if (q.d <= .5) continue
      const angle = deg(Math.atan2(Math.abs(q.u - f.lengthM / 2), q.d)); if (angle > c.obliqueDeg) continue
      if (!k.pano && (k.heading === null || turn(k.heading, deg(Math.atan2(dx, dy))) > k.hfovDeg / 2)) continue
      const blocked = near(Math.min(mid[0], k.en[0]), Math.min(mid[1], k.en[1]), Math.max(mid[0], k.en[0]), Math.max(mid[1], k.en[1])).some(b => b.ring.some((p, i) => hits(k.en, mid, p, b.ring[(i + 1) % b.ring.length])))
      if (!blocked) views.push({ ...k, dist, angle })
    }
    const sharp = views.filter(v => v.longSide >= c.longSide), spots = []
    for (const v of sharp) if (spots.every(s => Math.hypot(s.en[0] - v.en[0], s.en[1] - v.en[1]) >= c.positionGapM)) spots.push(v)
    const frontal = sharp.filter(v => v.angle <= c.frontalDeg).length, r = { facadeId: f.facadeId, lengthM: +f.lengthM.toFixed(1), views: views.length, sharp: sharp.length, positions: spots.length, frontal, newest: Math.max(0, ...sharp.map(v => v.capturedAt)), passes: spots.length >= c.minPositions && frontal >= c.minFrontal }
    if (!best || r.passes > best.passes || (r.passes === best.passes && (r.positions > best.positions || (r.positions === best.positions && r.views > best.views)))) best = r
  }
  return best
}
const segment = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
export const touches = (a, b, gap = .9) => [[a, b], [b, a]].some(([x, y]) => x.ring.some(p => y.ring.some((q, i) => segment(p, q, y.ring[(i + 1) % y.ring.length]) < gap)))
/** Groups of touching buildings. */
export function groupsOf(features, near) {
  const set = new Set(features), groups = []
  while (set.size) { const [first] = set; set.delete(first); const g = [first]; for (const f of g) { const xs = f.ring.map(p => p[0]), ys = f.ring.map(p => p[1]); for (const n of near(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1)) if (set.has(n) && touches(f, n)) { set.delete(n); g.push(n) } } groups.push(g) }
  return groups.sort((a, b) => b.length - a.length)
}
