// Phase 04C-B interface tests: SceneChunkIndex invariants on all real tiles + reference policy behaviour.
// Usage: node scripts/phase04c/test-chunks.mjs   (exit 1 on failure). Reads GIS tiles read-only.
import fs from 'node:fs'
import path from 'node:path'
import { buildChunkIndex, chunkIdFor, ownerOf, loadWholeBuildings, DETAIL_M } from './export-chunks.mjs'
import { plan, transition, TRANSITIONS, spawnOrder, frameBudget, retryDelayS, priorityDistance } from './chunk-policy.mjs'
import { loadPath, validateBundle } from '../phase04/validate.mjs'

let pass = 0, fail = 0
const ok = (cond, name, detail = '') => { if (cond) { pass++; console.log(`ok   ${name}`) } else { fail++; console.log(`FAIL ${name} ${detail}`) } }

// ------------------------------------------------------------ 1. real tiles
const DIR = 'public/assets/scenes/liu-qiu'
const tiles = fs.readdirSync(DIR).filter(n => n.endsWith('.json')).sort().map(n => ({ rel: `${DIR}/${n}`, tile: JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8')) }))
const whole = loadWholeBuildings()
const globalOwner = new Map()
let crossTileShared = 0, crossTileConflicts = 0, totalBuildings = 0, maxChunk = 0
for (const { rel, tile } of tiles) {
  const a = buildChunkIndex(tile, rel, whole), b = buildChunkIndex(tile, rel, whole)
  ok(JSON.stringify(a) === JSON.stringify(b), `${tile.id}: export is deterministic`)
  const ids = a.chunks.flatMap(c => c.buildings)
  const unique = new Set(ids)
  const expected = new Set(tile.buildings.filter(x => x.geometry?.[0]?.length >= 3).map(x => `osm:way:${x.osmId}`))
  ok(ids.length === unique.size && unique.size === expected.size && [...expected].every(id => unique.has(id)), `${tile.id}: every building owned exactly once (${unique.size})`)
  const origin = a.tileOrigin
  const bad = a.chunks.filter(c => c.buildings.some(id => ownerOf(tile.buildings.find(x => `osm:way:${x.osmId}` === id).geometry[0], origin, whole[id.split(':')[2]]) !== c.chunkId))
  ok(!bad.length, `${tile.id}: owners match the centroid rule`, bad.map(c => c.chunkId).join(','))
  ok(a.chunks.every(c => c.cell[0] % DETAIL_M === 0 && c.cell[1] % DETAIL_M === 0), `${tile.id}: chunks aligned to the global ${DETAIL_M} m grid`)
  ok(a.chunks.every(c => !c.overBudget), `${tile.id}: no chunk over the per-chunk budget`)
  maxChunk = Math.max(maxChunk, ...a.chunks.map(c => c.counts.buildings))
  totalBuildings += unique.size
  for (const c of a.chunks) for (const id of c.buildings) {
    if (globalOwner.has(id)) { crossTileShared++; if (globalOwner.get(id) !== c.chunkId) crossTileConflicts++ }
    else globalOwner.set(id, c.chunkId)
  }
}
ok(crossTileConflicts === 0, `buildings shared by overlapping tiles get the same chunk id (${crossTileShared} shared)`, `${crossTileConflicts} conflicts`)

// ------------------------------------------------------------ 2. ownership edge cases
ok(chunkIdFor(186125, 2472250) === '3826-c125-E186125-N2472250', 'centroid exactly on a boundary belongs to the east/north cell')
ok(chunkIdFor(186124.9995, 2472249.9995) === '3826-c125-E186125-N2472250', 'sub-millimetre jitter rounds onto the boundary (stable owner)')
ok(chunkIdFor(186124.998, 2472249.998) === '3826-c125-E186000-N2472125', 'a centroid 2 mm inside stays in its cell')
const lShape = [[0, 0], [30, 0], [30, 5], [5, 5], [5, 30], [0, 30]] // centroid lies inside the L's bounding box near the corner
ok(ownerOf(lShape, [186000, 2472000]) === '3826-c125-E186000-N2472000', 'area centroid (not bbox) decides ownership')

// ------------------------------------------------------------ 3. gate on the committed indexes
const committed = validateBundle(loadPath(path.resolve('data-src/phase04/chunks')))
ok(committed.length === tiles.length && committed.every(r => !r.blocked && r.type === 'SceneChunkIndex'), `committed SceneChunkIndex files pass the gate (${committed.length})`,
  committed.filter(r => r.blocked).map(r => r.issues.map(i => i.code).join(',')).join(';'))

// ------------------------------------------------------------ 4. reference policy
const index = JSON.parse(fs.readFileSync('data-src/phase04/chunks/3826-E186000-N2472000.json', 'utf8'))
const byId = new Map(index.chunks.map(c => [c.chunkId, c]))
const states = new Map()
const apply = (decision, now) => {
  for (const id of decision.load) states.set(id, { state: states.get(id)?.state === 'retiring' ? 'ready' : 'ready', since: now })
  for (const id of decision.cancel) states.delete(id)
  for (const id of decision.release) states.set(id, { state: 'retiring', since: now })
  for (const id of decision.expire) states.delete(id)
}
const centre = c => [(c.cellLocal[0] + c.cellLocal[2]) / 2, (c.cellLocal[1] + c.cellLocal[3]) / 2]
const dense = index.chunks.reduce((a, b) => b.counts.buildings > a.counts.buildings ? b : a)
let d = plan(index, { position: centre(dense), velocity: [0, 0] }, states, 0)
ok(d.load.includes(dense.chunkId) && d.load[0] === dense.chunkId, 'standing in a chunk loads it first')
ok(d.load.every(id => byId.get(id)), 'plan only returns known chunk ids')
apply(d, 0)
// hysteresis: step out to between load and unload radius -> keep; beyond unload -> release after dwell
const loadedNow = d.load.length
const p0 = centre(dense)
let thrash = 0
for (let t = 1; t <= 40; t++) { // oscillate +-20 m around a point ~nearLoad away
  const dec = plan(index, { position: [p0[0] + (t % 2 ? 20 : -20), p0[1]], velocity: [0, 0] }, states, t)
  thrash += dec.release.length + dec.cancel.length
  apply(dec, t)
}
ok(thrash === 0, 'oscillating +-20 m does not thrash (hysteresis)', `releases ${thrash}`)
d = plan(index, { position: [p0[0] + 1000, p0[1] + 1000], velocity: [0, 0] }, states, 41)
ok(d.release.length === states.size, 'leaving the area releases every ready chunk (after min dwell)')
apply(d, 41)
d = plan(index, { position: [p0[0] + 1000, p0[1] + 1000], velocity: [0, 0] }, states, 41 + index.radii.minDwellS)
ok(d.expire.length > 0 && d.expire.length === [...states.values()].filter(s => s.state === 'retiring').length, 'retiring chunks expire after the dwell time')
// coming back before expiry revives without rebuilding
const s2 = new Map([[dense.chunkId, { state: 'retiring', since: 0 }]])
d = plan(index, { position: centre(dense), velocity: [0, 0] }, s2, 1)
ok(d.load.includes(dense.chunkId) && TRANSITIONS.retiring.request === 'ready', 'returning before expiry revives a retiring chunk (no rebuild)')
// look-ahead: equal distance ahead vs behind
const box = [100, -10, 110, 10], boxBehind = [-110, -10, -100, 10]
ok(priorityDistance([0, 0], [4.5, 0], box, 2.5) < priorityDistance([0, 0], [4.5, 0], boxBehind, 2.5), 'chunk in the direction of travel outranks one behind at the same distance')
ok(priorityDistance([0, 0], [0, 0], box, 2.5) === 100, 'standing still: priority = real distance')
// cancellation: a building chunk that falls out of range is cancelled, not finished
const s3 = new Map([[dense.chunkId, { state: 'building', since: 0 }]])
d = plan(index, { position: [p0[0] + 1000, p0[1]], velocity: [0, 0] }, s3, 1)
ok(d.cancel.includes(dense.chunkId), 'out-of-range in-flight build is cancelled')
// overview: no near detail
d = plan(index, { position: centre(dense), velocity: [0, 0], overview: true }, new Map(), 0)
ok(d.load.length === 0, 'overview mode requests no near chunks (massing only)')
// budget: tiny cap keeps only the nearest
const tight = { ...index, budgets: { ...index.budgets, scene: { ...index.budgets.scene, nearTriangles: dense.estimate.triangles } } }
d = plan(tight, { position: centre(dense), velocity: [0, 0] }, new Map(), 0)
ok(d.load.length === 1 && d.load[0] === dense.chunkId && d.deferredByBudget.length > 0, 'scene triangle cap keeps the nearest chunk and defers the rest')
// full harbor worst case stays within the scene budget at every chunk centre
let worst = 0
for (const c of index.chunks) { const dec = plan(index, { position: centre(c), velocity: [0, 0] }, new Map(), 0); worst = Math.max(worst, dec.load.reduce((n, id) => n + byId.get(id).estimate.triangles, 0)) }
ok(worst <= index.budgets.scene.nearTriangles, `harbor: near triangles at any chunk centre <= scene budget (worst ${worst})`)
// spawn order and frame budget
const so = spawnOrder(index, centre(dense))
ok(so[0] === dense.chunkId, 'spawn chunk is built first')
ok(frameBudget(index, { moving: true, lastFrameMs: 8 }) === 4 && frameBudget(index, { moving: false, lastFrameMs: 8 }) === 8 && frameBudget(index, { moving: true, lastFrameMs: 30 }) === 2, 'frame budget: 4 ms moving, 8 ms idle, 2 ms after a slow frame')
ok(retryDelayS(1) === 1 && retryDelayS(2) === 4 && retryDelayS(3) === null, 'failed builds retry after 1 s / 4 s and are abandoned on the 3rd failure (massing stays)')
// state machine
let illegal = 0
try { transition('ready', 'built') } catch { illegal++ }
try { transition('idle', 'uploaded') } catch { illegal++ }
ok(illegal === 2 && transition(transition(transition(transition('idle', 'request'), 'start'), 'built'), 'uploaded') === 'ready', 'state machine accepts the happy path and rejects illegal transitions')
ok(transition('building', 'cancel') === 'cancelling' && transition('cancelling', 'settled') === 'idle', 'cancel during build disposes partial output before returning to idle')

console.log(`\n${pass}/${pass + fail} chunk tests passed (${tiles.length} tiles, ${totalBuildings} building ownerships, max ${maxChunk} per chunk)`)
process.exitCode = fail ? 1 : 0
