// Phase 04C-C2: building generation cost, measured with the REAL builders (kit/building/temple, read-only) in Node.
// For every production building (11 tiles): triangles per component, real draw batches, massing (LOD2) triangles and
// build time, in 04B and 04C-E painted mode; aggregated by typology, by 125 m chunk and by 250 m group, and checked
// against Codex's runtime chunk events (04C-F coverage run, read from origin/codex/phase04c without checking it out).
// Writes artifacts/phase04c/04c-c2/cost.json. Usage: node scripts/phase04c/cost-analysis.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { ROOT, loadRecipe, loadRegion, loadStyle, tileInputs, syntheticInputs, generate } from './region-harness.mjs'
import { loadKit, instrument, measure, paint, windowCells } from './kit-harness.mjs'

const OUT = path.join(ROOT, 'artifacts/phase04c/04c-c2')
const BYTES_PER_TRI = 3 * (3 + 3 + 2 + 3) * 4   // non-indexed position, normal, uv, colour as Float32 (worker batches)
const rec = await loadRecipe(), kit = await loadKit(); instrument(kit)
const island = loadRegion('taiwan-subtropical-island-v1'), village = loadRegion('taiwan-west-coast-fishing-village-v1')
const styleBase = loadStyle('painted-coast-v1'), stylePaint = structuredClone(styleBase); paint(kit, stylePaint, windowCells())
const tiles = fs.readdirSync(path.join(ROOT, 'public/assets/scenes/liu-qiu')).filter(n => /^3826-E\d+-N\d+\.json$/.test(n)).map(n => n.slice(0, -5)).sort()
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))] : 0 }
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0
const add = (o, src, k = 1) => { for (const [n, v] of Object.entries(src)) o[n] = (o[n] ?? 0) + v * k }
const round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]))

// ---- per building
const rows = []
for (const tile of tiles) {
  const inp = tileInputs(tile), recipes = generate(rec, inp, island, styleBase)
  recipes.forEach((r, i) => {
    const b = inp.buildings[i]
    const plain = measure(kit, styleBase, b.input.ring, r, b.neighbours)
    const painted = measure(kit, stylePaint, b.input.ring, r, b.neighbours)
    const e1 = measure(kit, stylePaint, b.input.ring, r, b.neighbours, null, { capless: 0.01 })
    const area = Math.abs(b.input.ring.reduce((s, p, k) => { const q2 = b.input.ring[(k + 1) % b.input.ring.length]; return s + p[0] * q2[1] - q2[0] * p[1] }, 0) / 2)
    rows.push({ tile, id: r.geographicFeatureId, typology: r.typology.value, module: r.module, storeys: r.storeys.value, area: +area.toFixed(1),
      plain: plain.triangles, painted: painted.triangles, e1: e1.triangles, low: painted.low, ms: +painted.ms.toFixed(2),
      comp: painted.comp, calls: painted.calls, batches: painted.batches })
  })
}
const N = rows.length

// ---- components (painted mode is what 04C-F streams)
const comp = {}, calls = {}
for (const r of rows) { add(comp, r.comp); add(calls, r.calls) }
const total = rows.reduce((s, r) => s + r.painted, 0)
const components = Object.entries(comp).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ component: k, triangles: v, share: +(v / total).toFixed(4), perBuilding: +(v / N).toFixed(1), calls: calls[k] }))

// ---- typologies
const byType = {}
for (const r of rows) (byType[r.typology] ??= []).push(r)
const typologies = Object.entries(byType).map(([t, list]) => {
  const tri = list.map(r => r.painted), c = {}
  for (const r of list) add(c, r.comp, 1 / list.length)
  return { typology: t, module: list[0].module, buildings: list.length, mean: Math.round(mean(tri)), p50: q(tri, .5), p95: q(tri, .95), max: Math.max(...tri),
    meanPlain: Math.round(mean(list.map(r => r.plain))), meanLow: Math.round(mean(list.map(r => r.low))), meanStoreys: +mean(list.map(r => r.storeys)).toFixed(2),
    trianglesPerM2Footprint: +(mean(list.map(r => r.painted / Math.max(1, r.area)))).toFixed(1),
    top: Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round(v)}`) }
}).sort((a, b) => b.buildings - a.buildings)
const top = [...rows].sort((a, b) => b.painted - a.painted).slice(0, 12).map(r => ({ id: r.id, tile: r.tile, typology: r.typology, storeys: r.storeys, area: r.area, triangles: r.painted,
  top: Object.entries(r.comp).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`) }))

// ---- chunks (125 m) and groups (250 m) from the committed SceneChunkIndex files
const byId = new Map(rows.map(r => [r.id, r]))
const chunks = [], groups = new Map()
for (const tile of tiles) {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, `data-src/phase04/chunks/${tile}.json`), 'utf8'))
  for (const ch of index.chunks) {
    const list = ch.buildings.map(id => byId.get(id)).filter(Boolean)
    const keys = new Set(list.flatMap(r => Object.keys(r.batches)))
    const tri = list.reduce((s, r) => s + r.painted, 0)
    const c = { tile, chunkId: ch.chunkId, groupId: ch.groupId, buildings: list.length, missing: ch.buildings.length - list.length, triangles: tri,
      trianglesPlain: list.reduce((s, r) => s + r.plain, 0), trianglesE1: list.reduce((s, r) => s + r.e1, 0), low: list.reduce((s, r) => s + r.low, 0),
      drawCalls: keys.size, batches: [...keys].sort(), vertexBytes: tri * BYTES_PER_TRI, buildMs: +list.reduce((s, r) => s + r.ms, 0).toFixed(1),
      estimate: ch.estimate }
    chunks.push(c)
    const g = groups.get(`${tile}|${ch.groupId}`) ?? { tile, groupId: ch.groupId, chunks: 0, buildings: 0, triangles: 0, low: 0, keys: new Set() }
    g.chunks++; g.buildings += c.buildings; g.triangles += tri; g.low += c.low; c.batches.forEach(k => g.keys.add(k)); groups.set(`${tile}|${ch.groupId}`, g)
  }
}
const dist = (list, f) => { const v = list.map(f); return { max: Math.max(...v), p95: q(v, .95), p50: q(v, .5), mean: Math.round(mean(v)) } }
const groupList = [...groups.values()].map(g => ({ ...g, drawCalls: g.keys.size, keys: undefined }))

// ---- batches
const batchFreq = {}, batchTri = {}
for (const r of rows) for (const [k, v] of Object.entries(r.batches)) { batchFreq[k] = (batchFreq[k] ?? 0) + 1; batchTri[k] = (batchTri[k] ?? 0) + v }
const batchTable = Object.keys(batchFreq).sort((a, b) => batchTri[b] - batchTri[a]).map(k => ({ batch: k, buildings: batchFreq[k], triangles: batchTri[k],
  chunksWithIt: chunks.filter(c => c.batches.includes(k)).length }))

// ---- runtime cross-check: Codex 04C-F coverage events (first ready per chunk, painted streaming on the harbour tile)
let runtime = null
try {
  const cov = JSON.parse(execFileSync('git', ['show', 'origin/codex/phase04c:artifacts/phase04c/04c-f/coverage.json'], { cwd: ROOT, maxBuffer: 1 << 26 }).toString())
  const first = new Map()
  for (const e of cov.events) if (e.event === 'ready' && !first.has(e.id)) first.set(e.id, e)
  const pairs = [...first.values()].map(e => { const c = chunks.find(x => x.tile === '3826-E186000-N2472000' && x.chunkId === e.id); return c && { chunkId: e.id, runtimeTriangles: e.triangles, harnessTriangles: c.triangles, runtimeCalls: e.calls, harnessCalls: c.drawCalls } }).filter(Boolean)
  const exact = pairs.filter(p => p.runtimeTriangles === p.harnessTriangles).length
  runtime = { source: 'origin/codex/phase04c artifacts/phase04c/04c-f/coverage.json (read-only)', chunks: pairs.length, exactTriangleMatches: exact,
    callsMatch: pairs.filter(p => p.runtimeCalls === p.harnessCalls).length, maxAbsDiff: Math.max(...pairs.map(p => Math.abs(p.runtimeTriangles - p.harnessTriangles))),
    runtimeMaxTriangles: Math.max(...pairs.map(p => p.runtimeTriangles)), runtimeMaxCalls: Math.max(...pairs.map(p => p.runtimeCalls)), sample: pairs.slice(0, 6) }
} catch (e) { runtime = { unavailable: e.message } }

// ---- region profiles: same GIS, other region (cost follows recipe features, not the region name)
const regionCost = {}
for (const [name, region] of [['island', island], ['village', village]]) {
  const list = []
  for (const tile of ['3826-E186000-N2472000', '3826-E185000-N2471000']) {
    const inp = tileInputs(tile)
    generate(rec, inp, region, styleBase).forEach((r, i) => list.push({ t: r.typology.value, tri: measure(kit, stylePaint, inp.buildings[i].input.ring, r, inp.buildings[i].neighbours).triangles }))
  }
  const syn = syntheticInputs()
  const synList = generate(rec, syn, region, styleBase).map((r, i) => measure(kit, stylePaint, syn.buildings[i].input.ring, r, syn.buildings[i].neighbours).triangles)
  const by = {}
  for (const x of list) (by[x.t] ??= []).push(x.tri)
  regionCost[name] = { realGisMean: Math.round(mean(list.map(x => x.tri))), syntheticMean: Math.round(mean(synList)),
    byTypology: Object.fromEntries(Object.entries(by).map(([t, v]) => [t, { n: v.length, mean: Math.round(mean(v)) }])) }
}

const result = {
  generatedBy: 'scripts/phase04c/cost-analysis.mjs', region: island.id, style: styleBase.id, buildings: N, tiles: tiles.length,
  note: 'Real Phase 04B/04C-E builders run in Node; painted mode mirrors src/scene/streaming/geometry.worker.ts. Build times are Node single-thread, for relative comparison only.',
  perBuilding: { painted: +(total / N).toFixed(1), plain: +(rows.reduce((s, r) => s + r.plain, 0) / N).toFixed(1), e1: +(rows.reduce((s, r) => s + r.e1, 0) / N).toFixed(1), low: +(rows.reduce((s, r) => s + r.low, 0) / N).toFixed(1),
    p50: q(rows.map(r => r.painted), .5), p95: q(rows.map(r => r.painted), .95), max: Math.max(...rows.map(r => r.painted)), meanMs: +mean(rows.map(r => r.ms)).toFixed(2) },
  components, typologies, top, batches: batchTable,
  chunks: { count: chunks.length, triangles: dist(chunks, c => c.triangles), trianglesE1: dist(chunks, c => c.trianglesE1), drawCalls: dist(chunks, c => c.drawCalls),
    vertexMB: dist(chunks, c => +(c.vertexBytes / 1048576).toFixed(2)), low: dist(chunks, c => c.low), buildings: dist(chunks, c => c.buildings),
    overCallBudget16: chunks.filter(c => c.drawCalls > 16).length, overTriBudget160k: chunks.filter(c => c.triangles > 160000).length,
    estimateVsMeasured: { meanRatio: +mean(chunks.filter(c => c.triangles).map(c => c.estimate.triangles / c.triangles)).toFixed(3), worstUnder: Math.min(...chunks.filter(c => c.triangles).map(c => +(c.estimate.triangles / c.triangles).toFixed(3))) },
    heaviest: [...chunks].sort((a, b) => b.triangles - a.triangles).slice(0, 10).map(({ batches, ...c }) => c) },
  groups: { count: groupList.length, triangles: dist(groupList, g => g.triangles), drawCalls: dist(groupList, g => g.drawCalls), low: dist(groupList, g => g.low), buildings: dist(groupList, g => g.buildings),
    heaviest: [...groupList].sort((a, b) => b.triangles - a.triangles).slice(0, 5) },
  runtime, regionCost,
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'cost.json'), JSON.stringify(result, null, 1) + '\n')
fs.writeFileSync(path.join(OUT, 'chunks.json'), JSON.stringify(chunks.map(({ batches, ...c }) => ({ ...c, batches })), null, 0) + '\n')
console.log(JSON.stringify({ perBuilding: result.perBuilding, chunks: { ...result.chunks, heaviest: undefined }, groups: { ...result.groups, heaviest: undefined }, runtime: { ...runtime, sample: undefined } }, null, 1))
