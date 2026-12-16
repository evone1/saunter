// Phase 04C-B: build SceneChunkIndex files (one per tile) from the read-only GIS tile JSON.
//   node scripts/phase04c/export-chunks.mjs            -> data-src/phase04/chunks/<tileId>.json
//   node scripts/phase04c/export-chunks.mjs --publish  -> also public/assets/phase04/chunks/<tileId>.json
// Library use (tests): import { buildChunkIndex, chunkIdFor, ownerOf } from this file.
//
// Contract (docs/phase-04c-streaming-contract.md §3):
// - Global EPSG:3826 grid anchored at E=0, N=0: detail cells 125 m, group cells 250 m (2x2 detail).
//   Tile origins are multiples of 1000 m, so every tile cuts the same global grid and IDs are stable
//   across overlapping tiles (a building shared by two tiles gets the same chunk in both).
// - Ownership: a building belongs to exactly one detail chunk, the one containing the area centroid of
//   its outer ring in absolute EPSG:3826 metres, rounded to the millimetre; cells are half-open
//   [min, max) so a centroid on a boundary belongs to the east / north cell.
// - Buildings cut by a tile border are stored per tile as clipped fragments; the catalog keeps the whole
//   ring (catalog.wholeBuildings). Ownership always uses the WHOLE ring, so a fragment gets the same chunk
//   id in every tile (the chunk may then lie just outside the tile; visual bounds use the local fragment).
// - IDs: building `osm:way:<id>`; chunk `3826-c125-E<minE>-N<minN>`; group `3826-c250-E<minE>-N<minN>`.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const DETAIL_M = 125
export const GROUP_M = 250
// Measured on the harbor tile with ?phase04b=tile (artifacts/phase04c/04c-b/load-stages.json):
// 537 buildings -> 1,616,163 near triangles, 3.42-3.52 s build => ~3,010 tris and ~6.5 ms per building.
export const COST = { trianglesPerBuilding: 3010, buildMsPerBuilding: 6.5, drawCallsPerChunk: 15, source: 'artifacts/phase04c/04c-b/load-stages.json (phase04b-tile, harbor)' }
export const RADII = { nearLoadM: 150, nearUnloadM: 200, midLoadM: 400, midUnloadM: 480, lookaheadS: 2.5, minDwellS: 3 }
export const BUDGETS = {
  chunk: { triangles: 160000, drawCalls: 16, buildMs: 300 },
  frame: { buildMsMoving: 4, buildMsIdle: 8, attachPerFrame: 1, textureUploadsPerFrame: 2, textureUploadBytesPerFrame: 4194304 },
  scene: { nearTriangles: 900000, drawCalls: 300, gpuTextureMB: 256 },
}

const mm = v => Math.round(v * 1000) / 1000
export function centroid(ring) {
  let a = 0, x = 0, y = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
    a += f; x += (ring[j][0] + ring[i][0]) * f; y += (ring[j][1] + ring[i][1]) * f
  }
  if (Math.abs(a) < 1e-9) return ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0])
  return [x / (3 * a), y / (3 * a)]
}
/** Absolute EPSG:3826 point -> SW corner of its cell (half-open). */
export const cellOf = (e, n, size) => [Math.floor(mm(e) / size) * size, Math.floor(mm(n) / size) * size]
export const chunkIdFor = (e, n) => { const [ce, cn] = cellOf(e, n, DETAIL_M); return `3826-c${DETAIL_M}-E${ce}-N${cn}` }
export const groupIdFor = (e, n) => { const [ce, cn] = cellOf(e, n, GROUP_M); return `3826-c${GROUP_M}-E${ce}-N${cn}` }
/** Owner chunk of a building ring given in tile-local metres (or its whole absolute ring, when cut by a tile border). */
export function ownerOf(ringLocal, origin, wholeAbsolute) {
  if (wholeAbsolute?.length >= 3) { const c = centroid(wholeAbsolute); return chunkIdFor(c[0], c[1]) }
  const c = centroid(ringLocal)
  return chunkIdFor(origin[0] + c[0], origin[1] + c[1])
}
export const CATALOG = 'public/assets/scenes/liu-qiu.catalog.json'
export function loadWholeBuildings(root = ROOT, rel = CATALOG) {
  const file = path.join(root, rel)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).wholeBuildings ?? {} : {}
}

export function buildChunkIndex(tile, sourceRel, wholeBuildings = {}, catalogRel = CATALOG) {
  const origin = [tile.properties.gridEasting, tile.properties.gridNorthing]
  const W = tile.properties.widthMeters, H = tile.properties.heightMeters
  const chunks = new Map()
  const seen = new Map()
  const duplicates = []
  let fragments = 0
  for (const b of tile.buildings) {
    const ring = b.geometry?.[0]
    if (!ring || ring.length < 3) continue
    const id = `osm:way:${b.osmId}`
    if (seen.has(id)) { duplicates.push(id); continue }
    const whole = wholeBuildings[String(b.osmId)]
    const c = whole?.length >= 3 ? centroid(whole) : (([x, y]) => [origin[0] + x, origin[1] + y])(centroid(ring))
    const E = c[0], N = c[1]
    const chunkId = chunkIdFor(E, N)
    if (whole) fragments++
    seen.set(id, chunkId)
    let ch = chunks.get(chunkId)
    if (!ch) {
      const [ce, cn] = cellOf(E, N, DETAIL_M)
      ch = { chunkId, level: 'detail', groupId: groupIdFor(E, N), cell: [ce, cn, ce + DETAIL_M, cn + DETAIL_M],
        cellLocal: [ce - origin[0], cn - origin[1], ce - origin[0] + DETAIL_M, cn - origin[1] + DETAIL_M],
        visualBoundsLocal: [Infinity, Infinity, -Infinity, -Infinity], buildings: [] }
      chunks.set(chunkId, ch)
    }
    ch.buildings.push(id)
    const vb = ch.visualBoundsLocal
    for (const [x, y] of ring) { vb[0] = Math.min(vb[0], x); vb[1] = Math.min(vb[1], y); vb[2] = Math.max(vb[2], x); vb[3] = Math.max(vb[3], y) }
  }
  const list = [...chunks.values()].sort((a, b) => a.chunkId.localeCompare(b.chunkId)).map(ch => {
    const n = ch.buildings.length
    ch.buildings.sort()
    // visual bounds: owned footprints + 2 m for eaves, arcades and cards (purely visual overhang)
    ch.visualBoundsLocal = ch.visualBoundsLocal.map((v, i) => +(i < 2 ? v - 2 : v + 2).toFixed(2))
    const estimate = { triangles: Math.round(n * COST.trianglesPerBuilding), buildMs: Math.round(n * COST.buildMsPerBuilding), drawCalls: COST.drawCallsPerChunk }
    const over = estimate.triangles > BUDGETS.chunk.triangles || estimate.buildMs > BUDGETS.chunk.buildMs
    return { ...ch, counts: { buildings: n }, estimate, ...(over ? { overBudget: true } : {}) }
  })
  const sourceHash = crypto.createHash('sha256').update(JSON.stringify(tile.buildings.map(b => [b.osmId, b.geometry?.[0]]))).digest('hex')
  return {
    $type: 'SceneChunkIndex', schemaVersion: 1, tileId: tile.id, crs: 'EPSG:3826', tileOrigin: origin, tileSizeM: [W, H],
    grid: { detailSizeM: DETAIL_M, groupSizeM: GROUP_M, anchor: [0, 0] },
    ownership: 'footprint-area-centroid, absolute EPSG:3826 rounded to 1 mm, half-open cells',
    source: { path: sourceRel, buildingsSha256: sourceHash, buildings: seen.size, duplicateIds: duplicates,
      wholeBuildingsPath: catalogRel, fragmentsOwnedByWholeRing: fragments },
    generator: 'scripts/phase04c/export-chunks.mjs@1', cost: COST, radii: RADII, budgets: BUDGETS,
    chunks: list,
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const publish = process.argv.includes('--publish')
  const dir = path.join(ROOT, 'public/assets/scenes/liu-qiu')
  const whole = loadWholeBuildings()
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
    const rel = `public/assets/scenes/liu-qiu/${name}`
    const index = buildChunkIndex(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')), rel, whole)
    const text = JSON.stringify(index, null, 2) + '\n'
    fs.mkdirSync(path.join(ROOT, 'data-src/phase04/chunks'), { recursive: true })
    fs.writeFileSync(path.join(ROOT, 'data-src/phase04/chunks', name), text)
    if (publish) { fs.mkdirSync(path.join(ROOT, 'public/assets/phase04/chunks'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'public/assets/phase04/chunks', name), text) }
    const over = index.chunks.filter(c => c.overBudget).length
    console.log(index.tileId, 'buildings', index.source.buildings, 'chunks', index.chunks.length, 'max/chunk', Math.max(...index.chunks.map(c => c.counts.buildings)), 'overBudget', over, index.source.duplicateIds.length ? `dupIds ${index.source.duplicateIds.length}` : '')
  }
}
