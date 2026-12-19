// Phase 04E: the current footprint of every building, read from the read-only scene files.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG, loadWholeBuildings, ownerOf } from '../../phase04c/export-chunks.mjs'
import { footprintSha256, runtimeRing } from './geometry.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const FOOTPRINT_REVISION = 'osm-2026-12-09'
/** Map featureId -> FeatureRecord (ring in absolute EPSG:3826, in the order the runtime uses). */
export function loadRegistry(root = ROOT, catalogRel = CATALOG) {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, catalogRel), 'utf8')), whole = loadWholeBuildings(root, catalogRel), map = new Map()
  for (const m of catalog.manifests) {
    const tile = JSON.parse(fs.readFileSync(path.join(root, `public/assets/scenes/${m.regionId}/${m.tileId}.json`), 'utf8'))
    const origin = [tile.properties.gridEasting, tile.properties.gridNorthing]
    for (const b of tile.buildings) {
      const local = b.geometry?.[0]; if (!local || local.length < 3) continue
      const id = `osm:way:${b.osmId}`
      if (map.has(id)) { map.get(id).tileIds.push(m.tileId); continue }
      const w = whole[String(b.osmId)], ring = runtimeRing(w ?? local.map(([x, y]) => [origin[0] + x, origin[1] + y]))
      map.set(id, { $type: 'FeatureRecord', schemaVersion: 1, id, footprintRevision: FOOTPRINT_REVISION, footprintSha256: footprintSha256(ring),
        ownerChunkId: ownerOf(local, origin, w), tileIds: [m.tileId], ring })
    }
  }
  return map
}
