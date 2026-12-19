// Canonical POI key used to attach photos to a place. It never depends on the
// POI name, the scene tile, a screen index or a Three.js object, so the same
// place resolves to the same photos after reloads, GIS updates and re-tiling.
//
//   OSM element      -> its OSM id, globally unique:      "osm:node:10777496102"
//   curated/other id -> "<regionId>:<id>", region-scoped:  "liu-qiu:cave"
//
// Region ids are permanent slugs (see docs/feature-poi-photo-memories.md §2.1).
// Must match POI_KEY in server/services/photos.mjs.

export type PoiKeySource = { id: string; regionId?: string; isDemo?: boolean }

const OSM = /^osm:(?:node|way|relation):[1-9]\d{0,15}$/
const REGION = /^[a-z][a-z0-9-]{1,31}$/
const LOCAL = /^[a-z0-9][a-z0-9_-]{0,63}$/

/** The photo key for a POI, or null when the POI cannot carry photos (demo places, no region). */
export function poiKey(poi: PoiKeySource): string | null {
  if (poi.isDemo) return null
  if (OSM.test(poi.id)) return poi.id
  if (!poi.regionId || !REGION.test(poi.regionId) || !LOCAL.test(poi.id)) return null
  return `${poi.regionId}:${poi.id}`
}

export function isPoiKey(value: string): boolean {
  if (OSM.test(value)) return true
  const index = value.indexOf(':')
  return index > 0 && REGION.test(value.slice(0, index)) && LOCAL.test(value.slice(index + 1))
}

/** Finds the POI a key points at; works for both key forms. */
export function findPoiByKey<T extends PoiKeySource>(pois: readonly T[], key: string): T | undefined {
  return pois.find(poi => poiKey(poi) === key)
}
