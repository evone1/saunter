// Phase 04C-B asset-gate fixtures for SceneChunkIndex: a tiny synthetic tile plus valid / invalid bundles.
// Usage: node scripts/phase04/make-chunk-fixtures.mjs   (also run at the end of make-fixtures.mjs)
import fs from 'node:fs'
import path from 'node:path'
import { buildChunkIndex } from '../phase04c/export-chunks.mjs'

const DIR = 'data-src/phase04/fixtures'
const TILE_DIR = path.join(DIR, 'chunk-tiles')
fs.mkdirSync(TILE_DIR, { recursive: true })
for (const d of ['valid', 'invalid']) for (const f of fs.readdirSync(path.join(DIR, d))) if (f.startsWith('chunk-')) fs.rmSync(path.join(DIR, d, f))

// Synthetic tile (not real GIS): origin E900000 N2900000, three square buildings; #3's centroid sits exactly on
// the x = 125 m boundary so it must belong to the east cell.
const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]
const tile = {
  id: 'fixture-E900000-N2900000', properties: { gridEasting: 900000, gridNorthing: 2900000, widthMeters: 1000, heightMeters: 1000 },
  buildings: [{ osmId: 1, geometry: [sq(10, 10, 8)] }, { osmId: 2, geometry: [sq(200, 40, 10)] }, { osmId: 3, geometry: [sq(120, 300, 10)] }],
}
const tileRel = `${TILE_DIR}/tile-fixture.json`.replaceAll('\\', '/')
fs.writeFileSync(tileRel, JSON.stringify(tile, null, 2) + '\n')
const good = buildChunkIndex(tile, tileRel, {}, 'data-src/phase04/fixtures/chunk-tiles/no-catalog.json')
const clone = () => JSON.parse(JSON.stringify(good))
const mutate = fn => { const x = clone(); fn(x); return x }

const cases = {
  valid: { 'chunk-index-valid': ['Synthetic tile: centroid-owned, boundary centroid goes east', good] },
  invalid: {
    'chunk-duplicate-owner': ['One building listed in two chunks', ['chunk.duplicate-owner'], mutate(x => { x.chunks[1].buildings.push(x.chunks[0].buildings[0]); x.chunks[1].counts.buildings++ })],
    'chunk-ownership-mismatch': ['Building moved to a chunk its centroid is not in', ['chunk.ownership-mismatch'], mutate(x => { const id = x.chunks[0].buildings.shift(); x.chunks[0].counts.buildings--; x.chunks[1].buildings.push(id); x.chunks[1].counts.buildings++ })],
    'chunk-unowned-building': ['A tile building missing from every chunk', ['chunk.unowned-building'], mutate(x => { x.chunks = x.chunks.slice(1) })],
    'chunk-stale-source': ['GIS changed after export', ['chunk.stale-source'], mutate(x => { x.source.buildingsSha256 = '0'.repeat(64) })],
    'chunk-hysteresis': ['Unload radius equal to load radius (thrashing)', ['chunk.hysteresis'], mutate(x => { x.radii.nearUnloadM = x.radii.nearLoadM })],
    'chunk-id-cell': ['Chunk id does not match its cell', ['chunk.id-cell'], mutate(x => { x.chunks[0].chunkId = '3826-c125-E900125-N2900000' })],
    'chunk-budget-unflagged': ['Over-budget chunk not flagged', ['chunk.budget-unflagged'], mutate(x => { x.chunks[0].estimate.triangles = 10_000_000 })],
  },
}
for (const [name, [note, record]] of Object.entries(cases.valid))
  fs.writeFileSync(path.join(DIR, 'valid', `${name}.json`), JSON.stringify({ $type: 'Bundle', note, expect: 'pass', records: [record] }, null, 2) + '\n')
for (const [name, [note, expectCodes, record]] of Object.entries(cases.invalid))
  fs.writeFileSync(path.join(DIR, 'invalid', `${name}.json`), JSON.stringify({ $type: 'Bundle', note, expect: 'block', expectCodes, records: [record] }, null, 2) + '\n')
console.log(`chunk fixtures: ${Object.keys(cases.valid).length} valid, ${Object.keys(cases.invalid).length} invalid (synthetic tile ${tile.id})`)
