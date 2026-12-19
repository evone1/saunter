// Phase 04E: four clicked corners of a wall of known length -> camera pose and wall height; then every other mark in metres.
// Assumes a flat, upright, rectangular wall and a known lens. Scale comes from the footprint, so it is only as good as the OSM outline.
import { facadeFrame, facadePoint, matrixToQuat, pixelToFacade } from './geometry.mjs'

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), scale = (a, k) => a.map(v => v * k), add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]), norm = a => scale(a, 1 / Math.hypot(...a))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** Pixel -> the pixel an ideal lens with the same K would give. */
export function undistort([px, py], K) {
  const xd = (px - K.cx) / K.fx, yd = (py - K.cy) / K.fy; let x = xd, y = yd
  for (let i = 0; i < 30; i++) { const r2 = x * x + y * y, f = 1 + (K.k1 ?? 0) * r2 + (K.k2 ?? 0) * r2 * r2; x = xd / f; y = yd / f }
  return [x * K.fx + K.cx, y * K.fy + K.cy]
}
/** Columns of the homography taking (0,0) (1,0) (1,1) (0,1) to four points. */
function unitHomography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1
  if (Math.abs(D) < 1e-9) throw Error('the corners are nearly on one line')
  const g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D
  return [[x1 - x0 + g * x1, y1 - y0 + g * y1, g], [x3 - x0 + h * x3, y3 - y0 + h * y3, h], [x0, y0, 1]]
}
/** corners: bottom-A, bottom-B, top-B, top-A (A is on the left, seen from outside). Heights are relative to the foot of the wall. */
export function alignFacade({ a, b, corners, intrinsics: K }) {
  const f = facadeFrame(a, b), n = corners.map(p => undistort(p, K)).map(([x, y]) => [(x - K.cx) / K.fx, (y - K.cy) / K.fy]), [h1, h2, h3] = unitHomography(n)
  const s = f.lengthM / Math.hypot(...h1), heightM = s * Math.hypot(...h2), e1 = norm(h1), e2 = norm(h2), skewDeg = Math.abs(90 - Math.acos(dot(e1, e2)) * 180 / Math.PI)
  if ([h1, h2].some(h => 1 + h[2] <= 0)) throw Error('part of the wall is behind the camera; check the corner order')
  // Split what is left of the skew evenly between the two wall axes.
  const p = norm(add(e1, e2)), m = norm(add(e1, e2, -1)), along = norm(add(p, m)), up = norm(add(p, m, -1)), out = cross(along, up), foot = scale(h3, s)
  const [u, v, d] = [along, up, out].map(r => -dot(r, foot)); if (d <= 0) throw Error('the corners are mirrored; start at the bottom left, seen from outside')
  const inCamera = (x, y, z) => add(add(scale(along, x), up, y), out, z) // facade axes -> camera axes
  const R = [inCamera(f.dir[0], 0, f.out[0]), inCamera(f.dir[1], 0, f.out[1]), inCamera(0, 1, 0)]
  return { center: facadePoint(f, u, v, d), quaternion: matrixToQuat(R), heightM, skewDeg, frame: f, distanceM: d }
}
/** Pixels of one mark -> [u, v] on the wall. */
export const markToFacade = (pose, frame, pixels) => pixels.map(px => {
  const [x, y] = undistort(px, pose.intrinsics), q = pixelToFacade({ ...pose, intrinsics: { ...pose.intrinsics, k1: 0, k2: 0 } }, frame, x, y)
  if (!q) throw Error('a mark does not meet the wall'); return [+q.u.toFixed(3), +q.v.toFixed(3)]
})
