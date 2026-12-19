// Phase 04E contract v1.0 (docs/phase-04e-0-data-contract.md): footprint identity, facade frames and camera geometry.
// Pure functions, no dependencies. World axes are the EPSG:3826 GRID axes: x = E, y = N, z = H (metres).
import crypto from 'node:crypto'

const cm = v => { const r = Math.round(v * 100) / 100; return r === 0 ? 0 : r }
export const sha256 = text => crypto.createHash('sha256').update(text).digest('hex')
/** JSON with sorted keys, so a hash does not depend on property order. */
export const canonicalJson = v => Array.isArray(v) ? `[${v.map(canonicalJson).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`
    : JSON.stringify(v)

// ------------------------------------------------------------------ E01 footprints
export const signedArea = r => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0) / 2
/** The ring exactly as src/scene/structure.ts uses it: closing point dropped, counter-clockwise, source order kept. */
export function runtimeRing(ring) {
  let r = ring.map(p => [p[0], p[1]])
  if (r.length > 1 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < .002) r = r.slice(0, -1)
  if (signedArea(r) < 0) r.reverse()
  return r
}
/** Canonical ring: runtime ring on a 1 cm grid, starting at the smallest (E, N) vertex. */
export function canonicalRing(ring) {
  const r = runtimeRing(ring).map(p => p.map(cm))
  let k = 0
  for (let i = 1; i < r.length; i++) if (r[i][0] < r[k][0] || (r[i][0] === r[k][0] && r[i][1] < r[k][1])) k = i
  return [...r.slice(k), ...r.slice(0, k)]
}
const pointText = p => p.map(v => cm(v).toFixed(2)).join(' ')
export const footprintSha256 = ring => sha256(`EPSG:3826;${canonicalRing(ring).map(pointText).join(',')}`)

// ------------------------------------------------------------------ E02 facades
/** Stable id of one directed footprint edge A -> B (counter-clockwise footprint, so the outside is on the right). */
export const facadeIdFor = (featureId, a, b) => `${featureId}#f-${sha256(`${pointText(a)}>${pointText(b)}`).slice(0, 10)}`
export function facadesOf(featureId, ring) {
  const r = runtimeRing(ring)
  return r.map((a, edge) => { const b = r[(edge + 1) % r.length]; return { facadeId: facadeIdFor(featureId, a, b), edge, a, b, lengthM: Math.hypot(b[0] - a[0], b[1] - a[1]) } })
}
export function inRing([x, y], r) {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** Local frame of a facade: u along A->B, v up from baseH, d outwards. */
export function facadeFrame(a, b, baseH = 0) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
  return { a, b, baseH, lengthM: L, dir, out: [dir[1], -dir[0]] }
}
export const facadePoint = (f, u, v, d = 0) => [f.a[0] + f.dir[0] * u + f.out[0] * d, f.a[1] + f.dir[1] * u + f.out[1] * d, f.baseH + v]
export function facadeCoords(f, [e, n, h]) {
  const x = e - f.a[0], y = n - f.a[1]
  return { u: x * f.dir[0] + y * f.dir[1], v: h - f.baseH, d: x * f.out[0] + y * f.out[1] }
}
/** Match a segment to a footprint edge (2 cm). reversed = the segment runs B -> A. */
export function matchEdge(ring, a, b, tol = .02) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol, r = runtimeRing(ring)
  for (let edge = 0; edge < r.length; edge++) {
    const p = r[edge], q = r[(edge + 1) % r.length]
    if (near(a, p) && near(b, q)) return { edge, reversed: false }
    if (near(a, q) && near(b, p)) return { edge, reversed: true }
  }
  return null
}
/** Coordinates measured on a reversed segment, re-expressed on the canonical one. d keeps pointing away from the building. */
export const flipU = (u, lengthM) => lengthM - u
export const polygonArea = p => Math.abs(signedArea(p))
/** Area of a convex-or-not polygon clipped to an axis-aligned rectangle (Sutherland-Hodgman). */
export function clippedArea(poly, [u0, v0, u1, v1]) {
  let p = poly
  for (const [k, lim, sign] of [[0, u0, 1], [0, u1, -1], [1, v0, 1], [1, v1, -1]]) {
    const inside = q => sign * (q[k] - lim) >= 0, out = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length]
      if (inside(a)) out.push(a)
      if (inside(a) !== inside(b)) { const t = (lim - a[k]) / (b[k] - a[k]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) }
    }
    p = out; if (p.length < 3) return 0
  }
  return polygonArea(p)
}

// ------------------------------------------------------------------ WGS84 <-> EPSG:3826
const A = 6378137, E2 = 0.0066943800229, EP2 = E2 / (1 - E2), K0 = .9999, LON0 = 121 * Math.PI / 180, rad = Math.PI / 180
export function wgs84ToTwd97(lon, lat) {
  const p = lat * rad, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p), N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, q = (lon * rad - LON0) * c
  const M = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p))
  return [250000 + K0 * N * (q + (1 - T + C) * q ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * q ** 5 / 120),
    K0 * (M + N * t * (q * q / 2 + (5 - T + 9 * C + 4 * C * C) * q ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * q ** 6 / 720))]
}
/** Grid convergence (degrees): true azimuth = grid azimuth + convergence. About -0.24 deg at Xiaoliuqiu. */
export const convergenceDeg = (lon, lat) => Math.atan(Math.tan((lon - 121) * rad) * Math.sin(lat * rad)) / rad

// ------------------------------------------------------------------ E04 cameras
// Quaternion: [x, y, z, w], unit, ACTIVE rotation taking OpenCV camera axes (x right, y down, z forward) to grid axes (E, N, H).
export const mul = (p, q) => p.map(r => q[0].map((_, j) => r.reduce((s, v, k) => s + v * q[k][j], 0)))
export const transpose = m => m[0].map((_, j) => m.map(r => r[j]))
export const apply = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
export const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
export function quatToMatrix([x, y, z, w]) {
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
}
export function matrixToQuat(m) {
  if (Math.abs(det(m) - 1) > 1e-3) throw Error(`not a rotation (det ${det(m).toFixed(3)}): mirrored or scaled axes`)
  const t = m[0][0] + m[1][1] + m[2][2]; let q
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4] }
  else {
    const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3
    const s = 2 * Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]); q = [0, 0, 0, (m[k][j] - m[j][k]) / s]
    q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s
  }
  const sign = q[3] < 0 ? -1 : 1, n = Math.hypot(...q)
  return q.map(v => sign * v / n)
}
/** Level camera prior from a GRID azimuth (clockwise from +N), pitch up, roll clockwise. */
export function quatFromHeading(gridAzimuthDeg, pitchDeg = 0, rollDeg = 0) {
  const h = gridAzimuthDeg * rad, p = pitchDeg * rad, r = rollDeg * rad
  const fwd = [Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p)], right0 = [Math.cos(h), -Math.sin(h), 0]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const down0 = cross(fwd, right0), right = right0.map((v, i) => v * Math.cos(r) + down0[i] * Math.sin(r)), down = cross(fwd, right)
  return matrixToQuat(transpose([right, down, fwd]))
}
/** World-to-camera extrinsics (X_cam = R X + t) -> centre and quaternion of this contract. */
export function fromWorldToCamera(Rcw, t) {
  const R = transpose(Rcw)
  return { center: apply(R, t).map(v => -v), quaternion: matrixToQuat(R) }
}
export function rotationVectorToMatrix(v) {
  const a = Math.hypot(...v); if (a < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const s = Math.sin(a / 2) / a; return quatToMatrix([v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)])
}
/** Rotation expressed on true-north ENU axes -> grid axes (turn about the vertical by the convergence). */
export function trueToGrid(R, convergence) {
  const c = Math.cos(convergence * rad), s = Math.sin(convergence * rad)
  return mul([[c, -s, 0], [s, c, 0], [0, 0, 1]], R)
}
/** World point -> pixel (origin = top-left corner of the top-left pixel; its centre is 0.5, 0.5). depth <= 0 is behind the camera. */
export function project(pose, point) {
  const c = apply(transpose(quatToMatrix(pose.quaternion)), point.map((v, i) => v - pose.center[i])), K = pose.intrinsics
  if (c[2] <= 0) return { x: NaN, y: NaN, depth: c[2] }
  const x = c[0] / c[2], y = c[1] / c[2], r2 = x * x + y * y, f = 1 + (K.k1 ?? 0) * r2 + (K.k2 ?? 0) * r2 * r2
  return { x: K.fx * x * f + K.cx, y: K.fy * y * f + K.cy, depth: c[2] }
}
/** Ray of a pixel of an UNDISTORTED image, intersected with the facade plane d = 0. null when parallel or behind. */
export function pixelToFacade(pose, f, px, py) {
  const K = pose.intrinsics; if (K.k1 || K.k2) throw Error('pixelToFacade needs an undistorted image')
  const ray = apply(quatToMatrix(pose.quaternion), [(px - K.cx) / K.fx, (py - K.cy) / K.fy, 1])
  const den = ray[0] * f.out[0] + ray[1] * f.out[1], start = facadeCoords(f, pose.center)
  if (Math.abs(den) < 1e-9 || -start.d / den <= 0) return null
  const t = -start.d / den
  return facadeCoords(f, pose.center.map((v, i) => v + ray[i] * t))
}
// Three.js: position (E-E0, H-H0, -(N-N0)); camera looks along -Z with +Y up.
const B = [[1, 0, 0], [0, 0, 1], [0, -1, 0]], FLIP = [[1, 0, 0], [0, -1, 0], [0, 0, -1]]
export const toThreePoint = ([e, n, h], [e0, n0, h0]) => [e - e0, h - h0, -(n - n0)]
export const toThreeQuaternion = q => matrixToQuat(mul(mul(B, quatToMatrix(q)), FLIP))
/** makePerspective bounds at `near`; keeps an off-centre principal point. */
export const frustum = ({ fx, fy, cx, cy, width, height }, near) =>
  ({ left: -cx / fx * near, right: (width - cx) / fx * near, top: cy / fy * near, bottom: -(height - cy) / fy * near })
