// EPSG:3826 (TWD97 / TM2 zone 121) coordinates are used for GIS analysis.
// MapLibre GeoJSON is WGS84, so convert only the display geometry at the edge.
const a = 6378137
const e2 = 0.0066943800229
const ep2 = e2 / (1 - e2)
const k0 = 0.9999
const lon0 = 121 * Math.PI / 180
const falseEasting = 250000

export function twd97ToWgs84([easting, northing]: [number, number]): [number, number] {
  const M = northing / k0
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
  const j1 = 3 * e1 / 2 - 27 * e1 ** 3 / 32
  const j2 = 21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32
  const j3 = 151 * e1 ** 3 / 96
  const j4 = 1097 * e1 ** 4 / 512
  const fp = mu + j1 * Math.sin(2 * mu) + j2 * Math.sin(4 * mu) + j3 * Math.sin(6 * mu) + j4 * Math.sin(8 * mu)
  const sin = Math.sin(fp), cos = Math.cos(fp), tan = Math.tan(fp)
  const C = ep2 * cos * cos, T = tan * tan
  const N = a / Math.sqrt(1 - e2 * sin * sin)
  const R = a * (1 - e2) / (1 - e2 * sin * sin) ** 1.5
  const D = (easting - falseEasting) / (N * k0)
  const lat = fp - (N * tan / R) * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T + 298 * C + 45 * T * T - 252 * ep2 - 3 * C * C) * D ** 6 / 720)
  const lon = lon0 + (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * ep2 + 24 * T * T) * D ** 5 / 120) / cos
  return [lon * 180 / Math.PI, lat * 180 / Math.PI]
}

export function transformTwd97Geometry<T extends { type: string; coordinates: any }>(geometry: T): T {
  const walk = (coordinates: any): any => Array.isArray(coordinates?.[0])
    ? coordinates.map(walk)
    : twd97ToWgs84(coordinates as [number, number])
  return { ...geometry, coordinates: walk(geometry.coordinates) }
}
