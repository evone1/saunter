// Phase 04E: rows of neighbouring street facades and how much of each facade the cameras can frame. Metadata and footprints only.
import { facadeFrame, facadePoint, facadesOf, project } from './geometry.mjs'
import { CRITERIA } from './coverage.mjs'
import { cameraOf, quaternionOf } from './mapillary.mjs'

export const ASSUME = { cameraHeightM: 1.7, storeyM: 3.2, defaultStoreys: 3 }
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const hits = (p, q, a, b) => cross(p, q, a) * cross(p, q, b) < 0 && cross(a, b, p) * cross(a, b, q) < 0
const deg = 180 / Math.PI
/** Camera with the platform rotation, standing on flat ground: position from the platform, height assumed, true lens. Panoramas see every direction. null for items without a pose. */
export function poseOf(item) {
  const c = cameraOf(item), f = item.camera_parameters?.[0]; if (c?.pano) return { ...c, center: [...c.en, ASSUME.cameraHeightM], pxPerRad: item.width / 2 / Math.PI }
  if (!c || c.type !== 'perspective' || !item.computed_rotation || !(f > 0)) return null
  const F = f * c.longSide
  return { ...c, center: [...c.en, ASSUME.cameraHeightM], quaternion: quaternionOf(item), intrinsics: { fx: F, fy: F, cx: item.width / 2, cy: item.height / 2, k1: item.camera_parameters[1], k2: item.camera_parameters[2], width: item.width, height: item.height } }
}
/** What one camera frames of a facade: sample grid of visible points, angle from the normal, pixels per metre. null when nothing useful. */
export function frameFacade(cam, f, heightM, near, grid = [12, 8]) {
  const fr = facadeFrame(f.a, f.b), mid = facadePoint(fr, f.lengthM / 2, 0), dx = mid[0] - cam.en[0], dy = mid[1] - cam.en[1], dist = Math.hypot(dx, dy)
  const d = -(dx * fr.out[0] + dy * fr.out[1]); if (d < 1.5 || dist > CRITERIA.distanceM[1]) return null
  const angle = Math.acos(Math.min(1, d / dist)) * deg; if (angle > CRITERIA.obliqueDeg) return null
  const walls = near(Math.min(f.a[0], f.b[0], cam.en[0]), Math.min(f.a[1], f.b[1], cam.en[1]), Math.max(f.a[0], f.b[0], cam.en[0]), Math.max(f.a[1], f.b[1], cam.en[1])), seen = new Set()
  for (let i = 0; i < grid[0]; i++) {
    const u = (i + .5) / grid[0] * f.lengthM, p = facadePoint(fr, u, 0, .05)
    if (walls.some(b => b.ring.some((q, k) => hits(cam.en, p, q, b.ring[(k + 1) % b.ring.length])))) continue
    for (let j = 0; j < grid[1]; j++) { if (cam.pano) { seen.add(i * grid[1] + j); continue } const q = project(cam, facadePoint(fr, u, (j + .5) / grid[1] * heightM)), K = cam.intrinsics; if (q.depth > 0 && q.x >= 0 && q.y >= 0 && q.x <= K.width && q.y <= K.height) seen.add(i * grid[1] + j) }
  }
  return seen.size ? { id: cam.id, en: cam.en, pano: cam.pano, sequence: cam.sequence, date: new Date(cam.capturedAt).toISOString().slice(0, 10), capturedAt: cam.capturedAt, distM: +dist.toFixed(1), angleDeg: +angle.toFixed(0), side: Math.sign((cam.en[0] - mid[0]) * fr.dir[0] + (cam.en[1] - mid[1]) * fr.dir[1]), pxPerM: Math.round((cam.pxPerRad ?? cam.intrinsics.fx) / dist * Math.cos(angle / deg)), share: seen.size / grid[0] / grid[1], seen } : null
}
export const union = views => { const s = new Set(); for (const v of views) for (const k of v.seen) s.add(k); return s.size / 96 }
/** Chains of facades that face the same way and meet end to end: [[{ feature, facade }...]]. */
export function facadeRows(features, near, { gapM = .9, turnDeg = 15, minLengthM = 2.5, maxLengthM = 15 } = {}) {
  const all = features.flatMap(feature => facadesOf(feature.id, feature.ring).filter(f => f.lengthM >= minLengthM && f.lengthM <= maxLengthM).map(facade => ({ feature, facade, dir: facadeFrame(facade.a, facade.b).dir }))), byId = new Map()
  for (const x of all) { if (!byId.has(x.feature)) byId.set(x.feature, []); byId.get(x.feature).push(x) }
  const next = new Map(), prev = new Map()
  for (const x of all) { const [e, n] = x.facade.b; let best, bd = gapM
    for (const g of near(e - 2, n - 2, e + 2, n + 2)) if (g !== x.feature) for (const y of byId.get(g) ?? []) { const gap = Math.hypot(y.facade.a[0] - e, y.facade.a[1] - n); if (gap < bd && x.dir[0] * y.dir[0] + x.dir[1] * y.dir[1] > Math.cos(turnDeg / deg)) { best = y; bd = gap } }
    if (best && !prev.has(best)) { next.set(x, best); prev.set(best, x) } }
  const rows = []; for (const x of all) if (!prev.has(x)) { const r = []; for (let y = x; y && !r.includes(y); y = next.get(y)) r.push(y); if (r.length > 2) rows.push(r) }
  return rows
}
