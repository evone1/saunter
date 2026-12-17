// Phase 04C-C3: SceneChunk budget review. Compares the contract budgets (data-src/phase04/chunks/*.json) with the
// measured chunk costs (artifacts/phase04c/04c-c2, real builders) and Codex's 04C-F runtime summary (read-only from
// origin/codex/phase04c). Proposes changes; writes NOTHING under data-src or public (contract changes need Codex).
// Writes artifacts/phase04c/04c-c3/budget-review.json. Usage: node scripts/phase04c/budget-review.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { ROOT } from './region-harness.mjs'

const OUT = path.join(ROOT, 'artifacts/phase04c/04c-c3')
const cost = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/phase04c/04c-c2/cost.json'), 'utf8'))
const chunks = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/phase04c/04c-c2/chunks.json'), 'utf8'))
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/chunks/3826-E186000-N2472000.json'), 'utf8'))
let runtime = null
try { runtime = JSON.parse(execFileSync('git', ['show', 'origin/codex/phase04c:artifacts/phase04c/04c-f/summary.json'], { cwd: ROOT, maxBuffer: 1 << 26 }).toString()) } catch {}
const B = index.budgets, MiB = 1048576
const BYTES = { current: 44, packed: 28 }   // per vertex: f32 pos3+nor3+uv2+col3 -> f32 pos3, snorm8 nor4, f32 uv2, unorm8 col4
const MERGES = { 'metal-roof': 'metal-wall', ridge: 'beam' }
const max = a => Math.max(...a), p95 = a => [...a].sort((x, y) => x - y)[Math.floor(0.95 * (a.length - 1))]
const callsMerged = chunks.map(c => new Set(c.batches.map(k => MERGES[k] ?? k)).size)
const e1Max = max(chunks.map(c => c.trianglesE1))
const s = runtime?.stream, o = runtime?.official, t = runtime?.tile

const rows = [
  { budget: 'chunk.triangles', current: B.chunk.triangles, measured: { max: cost.chunks.triangles.max, p95: cost.chunks.triangles.p95, p50: cost.chunks.triangles.p50, runtimeMax: s?.work?.maxTriangles },
    status: 'ok', proposal: 'keep 160000 (max 109,924; E1 would give ' + e1Max + ')' },
  { budget: 'chunk.drawCalls', current: B.chunk.drawCalls, measured: { max: cost.chunks.drawCalls.max, over: cost.chunks.overCallBudget16, afterMerges: { max: max(callsMerged), over: callsMerged.filter(x => x > 16).length } },
    status: 'over', proposal: 'keep 16; merge metal-roof->metal-wall (identical material) and beam+ridge (one card atlas) -> 0 chunks over. Needs Codex (builder/material keys).' },
  { budget: 'chunk.buildMs', current: B.chunk.buildMs, measured: { runtimeWorkerMaxMs: s?.work?.maxWorkerMs, runtimeWorkerMsPerBuilding: s?.work?.workerMsPerBuilding, runtimeReadyMaxMs: s?.work?.maxMs },
    status: 'redefine', proposal: 'contract assumed main-thread slicing; 04C-F builds in a Worker. Split into workerMs (off-thread, latency vs lookahead) and attachMs (main thread, per frame). Values UNVERIFIED until Codex measures attach/upload per frame.' },
  { budget: 'chunk.vertexBytes (new)', current: null, measured: { maxMiB: +(cost.chunks.vertexMB.max).toFixed(2), p95MiB: cost.chunks.vertexMB.p95, e1MaxMiB: +(e1Max * 3 * BYTES.current / MiB).toFixed(2), e1PackedMaxMiB: +(e1Max * 3 * BYTES.packed / MiB).toFixed(2) },
    status: 'proposed', proposal: '8 MiB per chunk; met only after E1 + attribute packing (6.8 MiB). Today 14 chunks exceed it.' },
  { budget: 'frame.geometryUploadBytesPerFrame (new)', current: null, measured: { heaviestChunkMiB: +(cost.chunks.vertexMB.max).toFixed(2) },
    status: 'proposed-unverified', proposal: '4 MiB like textures: a 13.8 MiB chunk uploaded in one frame is a long-frame candidate. Hypothesis only: Codex saw 47 long frames with no chunk event nearby, so upload is not the main cause.' },
  { budget: 'scene.nearTriangles', current: B.scene.nearTriangles, measured: { runtimeWalkMean: s?.walk?.triangles, runtimeMaxDetail: s?.walk?.maxDetail, coverageSampleMax: 795583 },
    status: 'ok', proposal: 'keep 900000' },
  { budget: 'scene.drawCalls', current: B.scene.drawCalls, measured: { streamWalkMean: s?.walk?.calls, streamWalkMax: s?.walk?.maxCalls, officialWalkMean: o?.walk?.calls, wholeTileWalkMean: t?.walk?.calls },
    status: 'ok-but-watch', proposal: 'keep 300. Streaming averages 158 calls vs 88 for the merged whole tile, whose P99 (30.6 ms) was best despite 2.27 M triangles: on this GPU calls, not triangles, track the tail (correlation, not proven cause).' },
  { budget: 'scene.vertexMB (new)', current: null, measured: { at900kTrianglesMiB: +(900000 * 3 * BYTES.current / MiB).toFixed(1), e1PackedMiB: +(900000 * 0.79 * 3 * BYTES.packed / MiB).toFixed(1) },
    status: 'proposed', proposal: '64 MiB of building vertex data in the near ring (today ~113 MiB at the triangle cap).' },
  { budget: 'scene.gpuTextureMB', current: B.scene.gpuTextureMB, measured: null, status: 'unverified', proposal: 'no reliable measurement (Codex: no GPU memory counters); keep value, keep marked unverified' },
]
const review = {
  generatedBy: 'scripts/phase04c/budget-review.mjs', contractTile: index.tileId, sources: { cost: 'artifacts/phase04c/04c-c2/cost.json', runtime: runtime ? 'origin/codex/phase04c artifacts/phase04c/04c-f/summary.json' : 'unavailable' },
  costModel: {
    current: index.cost, measuredPerBuilding: cost.perBuilding.painted, harbourOnly: 3161,
    estimateVsMeasured: cost.chunks.estimateVsMeasured,
    proposal: 'replace the flat per-building constant by the deterministic per-chunk measurement (same generator + style + paint mode), recorded with the generator id so the gate can flag stale estimates. Draft only; schema change needs Codex confirmation.',
  },
  rows,
  levels: {
    detail125: { chunks: cost.chunks.count, triangles: cost.chunks.triangles, drawCalls: cost.chunks.drawCalls, buildings: cost.chunks.buildings },
    group250: { groups: cost.groups.count, triangles: cost.groups.triangles, drawCalls: cost.groups.drawCalls, massingTriangles: cost.groups.low, over160k: [...chunks.reduce((m, c) => m.set(c.tile + '|' + c.groupId, (m.get(c.tile + '|' + c.groupId) ?? 0) + c.triangles), new Map()).values()].filter(v => v > 160000).length },
    note: 'A 250 m mid tier with LOD1 geometry (~44 % of LOD0) would add ~0.3-0.5 M triangles in the 150-400 m ring; use massing (+ facade texture) there instead.',
  },
  heaviestVsTypical: { heaviest: cost.chunks.heaviest[0], p50Triangles: cost.chunks.triangles.p50, ratio: +(cost.chunks.triangles.max / cost.chunks.triangles.p50).toFixed(1) },
  regions: cost.regionCost,
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'budget-review.json'), JSON.stringify(review, null, 1) + '\n')
for (const r of rows) console.log(r.status.padEnd(20), r.budget.padEnd(40), JSON.stringify(r.measured))
