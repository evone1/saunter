// Phase 04E: Mapillary metadata through the official Graph API only. No image, thumbnail or creator field is ever requested.
import { convergenceDeg, rotationVectorToMatrix, transpose, trueToGrid, matrixToQuat, wgs84ToTwd97 } from './geometry.mjs'

export const FIELDS = ['id', 'geometry', 'computed_geometry', 'captured_at', 'compass_angle', 'computed_compass_angle', 'computed_rotation', 'computed_altitude', 'camera_type', 'camera_parameters', 'width', 'height', 'sequence', 'quality_score']
const LIMIT = 2000, MAX_DEG2 = .0099
/** All images in [west, south, east, north]; splits the box when it is too large, full, or the server gives up. */
export async function searchImages(bbox, { token, fetcher = fetch, onRequest = () => {}, depth = 0 }) {
  const [w, s, e, n] = bbox, split = async () => {
    if (depth > 8) throw Error(`bbox ${bbox.map(v => v.toFixed(4))} still fails after 8 splits`)
    const x = (w + e) / 2, y = (s + n) / 2, found = new Map()
    for (const b of [[w, s, x, y], [x, s, e, y], [w, y, x, n], [x, y, e, n]]) for (const i of await searchImages(b, { token, fetcher, onRequest, depth: depth + 1 })) found.set(i.id, i)
    return [...found.values()]
  }
  if ((e - w) * (n - s) >= MAX_DEG2) return split()
  for (let attempt = 0; ; attempt++) {
    onRequest(bbox)
    const r = await fetcher(`https://graph.mapillary.com/images?${new URLSearchParams({ bbox: bbox.join(','), fields: FIELDS.join(','), limit: String(LIMIT) })}`, { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(60000) })
    if (r.ok) { const { data } = await r.json(); return data.length >= LIMIT ? split() : data }
    const error = (await r.json().catch(() => ({}))).error ?? {}
    if (r.status === 401 || r.status === 403 || error.code === 190) throw Error(`Mapillary refused the token (HTTP ${r.status}, code ${error.code ?? '-'})`)
    if (r.status === 429 && attempt < 3) { await new Promise(ok => setTimeout(ok, 2000 * 2 ** attempt)); continue }
    if (r.status >= 500 || error.code === 100 || error.code === 1) return split()
    throw Error(`Mapillary HTTP ${r.status}, code ${error.code ?? '-'}`)
  }
}
/** API item -> grid position, grid heading and field of view. A panorama counts as one 90-degree crop, so its usable long side is width / 4. Platform headings are from true north. */
export function cameraOf(item) {
  const g = (item.computed_geometry ?? item.geometry)?.coordinates; if (!g) return null
  const [lon, lat] = g, conv = convergenceDeg(lon, lat), heading = item.computed_compass_angle ?? item.compass_angle
  const pano = ['spherical', 'equirectangular'].includes(item.camera_type), f = item.camera_parameters?.[0], W = item.width, M = Math.max(W, item.height)
  return { id: item.id, en: wgs84ToTwd97(lon, lat), refined: !!item.computed_geometry, heading: heading === undefined ? null : (heading - conv + 360) % 360, pano, type: item.camera_type ?? 'unknown',
    hfovDeg: pano ? 360 : f > 0 && item.camera_type === 'perspective' ? 2 * Math.atan(W / M / 2 / f) * 180 / Math.PI : 60, longSide: pano ? Math.round(W / 4) : M, capturedAt: item.captured_at, sequence: item.sequence }
}
/** computed_rotation (axis-angle, world-to-camera, true-north ENU) -> contract quaternion. */
export function quaternionOf(item) {
  const [lon, lat] = (item.computed_geometry ?? item.geometry).coordinates
  return matrixToQuat(trueToGrid(transpose(rotationVectorToMatrix(item.computed_rotation)), convergenceDeg(lon, lat)))
}
