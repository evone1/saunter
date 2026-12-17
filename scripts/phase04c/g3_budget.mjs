// Phase 04C-G3-2: SceneChunk cost calibration against Codex's measured F4 costs, four geometry versions per chunk.
// Inputs (read-only):
//   Codex F4 (git object, never checked out): d537209:artifacts/phase04c/04c-f-next/{chunk-index.json,cost/*.json}
//   bench (Claude): artifacts/phase04c/04c-g3/budget/bench-g3-{painted,unpainted}.json  (experiments/phase04c-g/bench-build.mjs --all --g3 [--unpainted])
// Output: artifacts/phase04c/04c-g3/budget/{budget.json,chunks.csv,scenechunk-cost-v2.draft.json}
// Chunk ids, building ownership and the budgets (16 calls, 160k triangles, 300 ms) are NOT changed; the draft is a proposal.
// Usage: node scripts/phase04c/g3_budget.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..')
const OUT = path.join(ROOT, 'artifacts/phase04c/04c-g3/budget')
const F4 = 'd537209', F4DIR = 'artifacts/phase04c/04c-f-next'
const git = p => JSON.parse(execFileSync('git', ['show', `${F4}:${p}`], { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8'))
const BUDGET = { triangles: 160000, drawCalls: 16, buildMs: 300 }

// ---------------------------------------------------------------- measured
const index = git(`${F4DIR}/chunk-index.json`)
const files = new Map()
const measured = new Map()
for (const e of index.index) {
  if (!files.has(e.file)) files.set(e.file, git(`${F4DIR}/${e.file}`))
  const f = files.get(e.file)
  measured.set(`${e.tile}/${e.id}`, { ...e, painted: f.painted, row: e.row == null ? null : f.rows[e.row] })
}
const budgetF4 = [...files.values()][0].budget
// ---------------------------------------------------------------- model
const bench = name => JSON.parse(fs.readFileSync(path.join(OUT, `bench-g3-${name}.json`), 'utf8'))
const painted = bench('painted'), unpainted = bench('unpainted')
// a SceneChunk is keyed by [tile, id] (Codex F4 index key): the same 125 m id appears in neighbouring tiles
const byId = run => new Map(run.chunks.map(c => [`${c.tile}/${c.chunkId}`, c]))
const P = byId(painted), U = byId(unpainted)

const q = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + .5))] : null }
const r2 = x => Math.round(x * 100) / 100
const stats = a => ({ n: a.length, min: r2(Math.min(...a)), p10: r2(q(a, .1)), p50: r2(q(a, .5)), p90: r2(q(a, .9)), max: r2(Math.max(...a)) })
function fit(xs, ys) {   // least squares y = a + b x and r^2
  const n = xs.length, mx = xs.reduce((s, x) => s + x, 0) / n, my = ys.reduce((s, y) => s + y, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2 }
  const b = sxy / sxx, a = my - b * mx
  return { a: r2(a), b: Math.round(b * 1000) / 1000, r2: r2(sxy * sxy / (sxx * syy)) }
}

// ---------------------------------------------------------------- calibration (current runtime = V0 full, no merge)
const pairs = []
for (const m of measured.values()) {
  const id = m.id
  if (!m.row) continue
  const c = (m.painted ? P : U).get(`${m.tile}/${id}`)
  if (!c) { pairs.push({ id, tile: m.tile, missing: true }); continue }
  pairs.push({ id, tile: m.tile, painted: m.painted, m: m.row, c })
}
const ok = pairs.filter(p => !p.missing)
const triRatio = ok.map(p => p.m.near.triangles / Math.max(1, p.c.full.triangles))
const byteRatio = ok.map(p => p.m.near.geometryBytes / Math.max(1, p.c.full.vertexBytes))
const callDelta = ok.map(p => p.m.near.drawCalls - p.c.full.drawCalls)
const bldDelta = ok.map(p => p.m.buildings - p.c.full.buildings)
const workerFit = fit(ok.map(p => p.c.buildMs.full), ok.map(p => p.m.workerMs))
const workerRatio = ok.filter(p => p.c.buildMs.full > 2).map(p => p.m.workerMs / p.c.buildMs.full)
const uploadRate = ok.filter(p => p.m.near.bufferUploadBytes > 1e6).map(p => p.m.near.bufferUploadCpuMs / (p.m.near.bufferUploadBytes / 2 ** 20))
const calibration = {
  measuredRows: ok.length, missingInModel: pairs.filter(p => p.missing).map(p => p.id),
  buildingsMatch: bldDelta.filter(d => d === 0).length,
  triangles: { exact: ok.filter(p => p.m.near.triangles === p.c.full.triangles).length, ratio: stats(triRatio) },
  geometryBytes: { ratio: stats(byteRatio), note: 'measured near.geometryBytes vs model triangles × 3 × 44 B (position, normal, uv, colour, non-indexed Float32)' },
  drawCalls: { exact: callDelta.filter(d => d === 0).length, delta: stats(callDelta), histogram: Object.fromEntries([...new Set(callDelta)].sort((a, b) => a - b).map(d => [d, callDelta.filter(x => x === d).length])) },
  workerMs: { fit: workerFit, ratioToNode: stats(workerRatio),
    note: 'Codex workerMs (browser Worker, one diagnostic run per chunk) vs Node build time of the same buildings (median of 3). Used as a per-chunk scale: worker_v = workerMs × node_v / node_full' },
  bufferUploadCpuMsPerMiB: stats(uploadRate),
}

// ---------------------------------------------------------------- versions
// keys of the merge maps are defined in experiments/phase04c-g/bench-build.mjs (G2 options); C1 = the two G2 trims as Codex
// integrates them (framed window in the window batch, ironwork own batch); C3 = mask atlas v2; C3M = C3 + M1 (metal merge).
const VERSIONS = [
  { id: 'v0-full', label: '原始完整幾何（現行執行期）', variant: 'full', merge: 'A' },
  { id: 'v2-near', label: '近景精簡幾何（V2，LOD0）', variant: 'trim', merge: 'A' },
  { id: 'v2-near-mask', label: '近景精簡幾何＋遮罩圖集 v2＋M1', variant: 'trim', merge: 'C3M' },
  { id: 'v5-mid-g2', label: '中距離圖集（G2：有框窗戶＋鐵件 trim）', variant: 'atlas', merge: 'C1' },
  { id: 'v5-mid-mask', label: '中距離＋第二版遮罩圖集（C3）', variant: 'atlas', merge: 'C3' },
  { id: 'v5-mid-mask-m1', label: '中距離＋第二版遮罩圖集＋M1（C3M）', variant: 'atlas', merge: 'C3M' },
]
const rows = []
for (const p of ok) {
  const delta = p.m.near.drawCalls - p.c.full.drawCalls
  const row = { tile: p.tile, id: p.id, painted: p.painted, buildings: p.m.buildings, measured: { triangles: p.m.near.triangles, drawCalls: p.m.near.drawCalls, geometryBytes: p.m.near.geometryBytes, workerMs: r2(p.m.workerMs), readyMs: r2(p.m.readyMs), mainMs: r2(p.m.mainMs) }, versions: {} }
  for (const v of VERSIONS) {
    const c = p.c[v.variant], calls = c.g2[v.merge]
    const node = p.c.buildMs[v.variant] ?? p.c.buildMs.full, scale = p.c.buildMs.full > 0 ? node / p.c.buildMs.full : 1
    row.versions[v.id] = {
      triangles: c.triangles, drawCalls: calls, drawCallsCalibrated: calls + delta, vertexBytes: c.vertexBytes,
      workerMsEst: r2(p.m.workerMs * scale), nodeMs: node,
    }
  }
  rows.push(row)
}
const summary = {}
for (const v of VERSIONS) {
  const a = rows.map(r => r.versions[v.id])
  summary[v.id] = {
    label: v.label, variant: v.variant, merge: v.merge,
    triangles: stats(a.map(x => x.triangles)), drawCalls: stats(a.map(x => x.drawCalls)), drawCallsCalibrated: stats(a.map(x => x.drawCallsCalibrated)),
    vertexMiB: stats(a.map(x => x.vertexBytes / 2 ** 20)), workerMsEst: stats(a.map(x => x.workerMsEst)),
    over: { triangles: a.filter(x => x.triangles > BUDGET.triangles).length, drawCalls: a.filter(x => x.drawCalls > BUDGET.drawCalls).length,
      drawCallsCalibrated: a.filter(x => x.drawCallsCalibrated > BUDGET.drawCalls).length, workerMs: a.filter(x => x.workerMsEst > BUDGET.buildMs).length },
    overIds: { drawCallsCalibrated: rows.filter(r => r.versions[v.id].drawCallsCalibrated > BUDGET.drawCalls).map(r => `${r.id} (${r.versions[v.id].drawCallsCalibrated})`),
      workerMs: rows.filter(r => r.versions[v.id].workerMsEst > BUDGET.buildMs).map(r => `${r.id} (${r.versions[v.id].workerMsEst} ms)`) },
  }
}
// all-painted projection: what the draw calls would be if every tile used the painted recipe (the plan after 04C-F)
const projection = {}
for (const v of VERSIONS) {
  const a = [...P.values()].filter(c => measured.get(`${c.tile}/${c.chunkId}`)?.row).map(c => c[v.variant].g2[v.merge])
  projection[v.id] = { drawCalls: stats(a), over16: a.filter(x => x > BUDGET.drawCalls).length, chunks: a.length }
}
// textures: scene-level, de-duplicated (never summed across chunks)
const MiB = (w, h) => r2(w * h * 4 * 4 / 3 / 2 ** 20)
const textures = {
  note: 'GPU RGBA8 with mips (×4/3), one copy per scene; shared textures are not additive across chunks (Codex F4 note)',
  v1Separate: { 'ironwork-near': MiB(2048, 1024), 'ridge-near': MiB(2048, 636), 'beam-near': MiB(1556, 724) },
  maskV2: { near: MiB(2048, 2048), far: MiB(1024, 1024) },
  windowFramed: { near: MiB(2048, 2048), far: MiB(1024, 1024), replaces: { 'window-atlas runtime': MiB(2048, 1024) } },
  streamedNow: 'Codex streaming loads beam and ridge far (776×360, 1024×320) only: ' + r2(MiB(776, 360) + MiB(1024, 320)) + ' MiB',
}
textures.maskV2.deltaNearVsV1Separate = r2(textures.maskV2.near - Object.values(textures.v1Separate).reduce((s, x) => s + x, 0))
textures.maskV2.deltaFarVsStreamedNow = r2(textures.maskV2.far - (MiB(1024, 512) + MiB(776, 360) + MiB(1024, 320)))

const out = { generatedBy: 'scripts/phase04c/g3_budget.mjs', f4: { commit: F4, runtime: index.runtime, rows: index.index.length, measured: ok.length, empty: index.index.filter(e => e.row == null).map(e => e.id), budget: budgetF4 },
  bench: { painted: painted.generatedBy, unpainted: unpainted.generatedBy, buildingsPainted: painted.island.buildings, chunks: painted.island.chunks },
  budget: BUDGET, calibration, versions: summary, projectionAllPainted: projection, textures, rows }
fs.writeFileSync(path.join(OUT, 'budget.json'), JSON.stringify(out, null, 1))
const csv = ['tile,id,painted,buildings,measuredTriangles,measuredCalls,workerMs,' + VERSIONS.map(v => `${v.id}.tri,${v.id}.calls,${v.id}.callsCal,${v.id}.workerEst`).join(',')]
for (const r of rows) csv.push([r.tile, r.id, r.painted, r.buildings, r.measured.triangles, r.measured.drawCalls, r.measured.workerMs, ...VERSIONS.flatMap(v => { const x = r.versions[v.id]; return [x.triangles, x.drawCalls, x.drawCallsCalibrated, x.workerMsEst] })].join(','))
fs.writeFileSync(path.join(OUT, 'chunks.csv'), csv.join('\n') + '\n')

// ---------------------------------------------------------------- contract change DRAFT (not applied; needs Codex)
const draft = {
  status: 'DRAFT for Codex review (04C-G3). Not applied: data-src/phase04/chunks/*.json, the schema and export-chunks.mjs are unchanged.',
  why: 'SceneChunk.estimate holds one model (triangles, buildMs, drawCalls). F4 measured near + massing only; the LOD versions need separate fields so the gate can check each tier against the SAME budgets.',
  proposal: {
    'SceneChunk.estimate (unchanged fields kept)': { triangles: 'int (v0 full, as today)', buildMs: 'number', drawCalls: 'int' },
    'SceneChunk.estimate.versions (new, optional)': {
      'v0-full': { triangles: 'int', drawCalls: 'int', vertexBytes: 'int', workerMs: 'number' },
      'v2-near': '{ same fields }', 'v5-mid': '{ same fields; drawCalls under the declared batch rule }',
    },
    'SceneChunk.estimate.batchRule (new, optional)': "enum 'none' | 'C1' | 'C3' | 'C3M' — the merge rule the drawCalls of v2-near / v5-mid assume (docs/phase-04c-g3-atlas.md)",
    'SceneChunk.estimate.calibration (new, optional)': { source: `F4 ${F4} (runtime ${index.runtime})`, workerScale: 'number (p50 measured/Node)', drawCallDelta: 'int (measured − model for v0)' },
    'SceneChunkIndex.sharedTextures (new, optional)': "['p04-trim-window-framed-v1', 'p04-atlas-lod-mask-v2'] — scene-level, ref-counted; never summed per chunk",
  },
  budgetsUnchanged: BUDGET,
  gateRules: ['each declared version must satisfy drawCalls <= 16 and triangles <= 160000 on its own', 'workerMs > 300 is a warning until Codex confirms the measurement protocol (single diagnostic run)', 'chunkId, groupId and buildings[] must be byte-identical to the current index'],
  compatibility: 'additive and optional: current readers ignore unknown fields only if the schema allows them — today SceneChunk.estimate has additionalProperties false, so the schema change and the exporter must ship together after Codex agrees',
}
fs.writeFileSync(path.join(OUT, 'scenechunk-cost-v2.draft.json'), JSON.stringify(draft, null, 1))
console.log('calibration', JSON.stringify(calibration))
for (const [k, v] of Object.entries(summary)) console.log(k.padEnd(16), 'calls p50', v.drawCalls.p50, 'max', v.drawCalls.max, 'over16', v.over.drawCalls, 'cal over16', v.over.drawCallsCalibrated, 'tri max', v.triangles.max, 'worker>300', v.over.workerMs)
console.log('projection', JSON.stringify(projection))
