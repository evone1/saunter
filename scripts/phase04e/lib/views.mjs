// Phase 04E: where a wall should appear in a photo, and flat crops from panoramas. Plain geometry, no image recognition.
import { apply, facadeFrame, facadePoint, project, quatFromHeading, quatToMatrix, transpose } from './geometry.mjs'

/** Outline of a wall in image pixels, with the edges subdivided because lenses bend them. null when a corner is behind the camera. Positions are predictions and can be metres off. */
export function wallOutline(pose, { a, b }, heightM, steps = 8) {
  const f = facadeFrame(a, b), L = f.lengthM, at = (u, v) => project(pose, facadePoint(f, u, v)), pts = []
  for (const [[u0, v0], [u1, v1]] of [[[0, 0], [L, 0]], [[L, 0], [L, heightM]], [[L, heightM], [0, heightM]], [[0, heightM], [0, 0]]]) for (let i = 0; i < steps; i++) pts.push(at(u0 + (u1 - u0) * i / steps, v0 + (v1 - v0) * i / steps))
  return pts.every(p => p.depth > .3) ? pts.map(p => [Math.round(p.x), Math.round(p.y)]) : null
}
/** Flat camera inside a panorama, aimed at the middle of a wall and wide enough for all of it (at most 110 degrees). */
export function cropCamera(pano, { a, b }, heightM, imageWidth) {
  const f = facadeFrame(a, b), mid = facadePoint(f, f.lengthM / 2, heightM / 2), d = mid.map((v, i) => v - pano.center[i]), rad = Math.PI / 180
  const quaternion = quatFromHeading(Math.atan2(d[0], d[1]) / rad, Math.min(45, Math.atan2(d[2], Math.hypot(d[0], d[1])) / rad)), inv = transpose(quatToMatrix(quaternion)); let x = .2, y = .2
  for (const [u, v] of [[0, 0], [f.lengthM, 0], [f.lengthM, heightM], [0, heightM]]) { const c = apply(inv, facadePoint(f, u, v).map((q, i) => q - pano.center[i])); if (c[2] > .1) { x = Math.max(x, Math.abs(c[0] / c[2])); y = Math.max(y, Math.abs(c[1] / c[2])) } else x = y = 9 }
  const max = Math.tan(55 * rad); x = Math.min(max, x * 1.25); y = Math.min(max, y * 1.2)
  const fx = Math.min(imageWidth / 2 / Math.PI, 1100 / Math.max(x, y)), width = Math.round(2 * x * fx), height = Math.round(2 * y * fx)
  return { center: pano.center, quaternion, intrinsics: { fx, fy: fx, cx: width / 2, cy: height / 2, width, height } }
}
/** Pixel of a full equirectangular panorama (x right of the centre, y down) for a direction in its camera axes. */
export const panoPixel = ([x, y, z], W, H) => [(Math.atan2(x, z) / 2 / Math.PI + .5) * W, (Math.atan2(y, Math.hypot(x, z)) / Math.PI + .5) * H]
/** Resample a panorama (raw RGB) into a crop camera, bilinear. */
export function resample({ data, width: W, height: H, quaternion }, cam) {
  const toPano = transpose(quatToMatrix(quaternion)), R = quatToMatrix(cam.quaternion), K = cam.intrinsics, out = Buffer.alloc(K.width * K.height * 3)
  for (let j = 0; j < K.height; j++) for (let i = 0; i < K.width; i++) {
    const [px, py] = panoPixel(apply(toPano, apply(R, [(i + .5 - K.cx) / K.fx, (j + .5 - K.cy) / K.fy, 1])), W, H), x = px - .5, y = Math.max(0, Math.min(H - 1.001, py - .5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, l = (x0 + W) % W, r = (x0 + 1) % W
    for (let c = 0; c < 3; c++) { const p = (cx, cy) => data[(cy * W + cx) * 3 + c]; out[(j * K.width + i) * 3 + c] = (p(l, y0) * (1 - fx) + p(r, y0) * fx) * (1 - fy) + (p(l, y0 + 1) * (1 - fx) + p(r, y0 + 1) * fx) * fy }
  }
  return out
}
