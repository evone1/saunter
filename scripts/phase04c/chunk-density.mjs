// Phase 04C-B: building / road density per candidate chunk size, used to choose the SceneChunk grid.
// Usage: node scripts/phase04c/chunk-density.mjs   -> artifacts/phase04c/04c-b/density.json + console table
// Reads public/assets/scenes/liu-qiu/*.json (read-only). Ownership rule tested: footprint centroid.
import fs from 'node:fs'
import path from 'node:path'

const DIR = 'public/assets/scenes/liu-qiu'
const SIZES = [100, 125, 200, 250]
// Phase 04B measured cost: 35 pilot buildings -> ~128k triangles, ~1.0 s build incl. profile fetch (final-report §4)
const TRIS_PER_BUILDING = 128000 / 35
const MS_PER_BUILDING = 1000 / 35

const ringArea = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2) }
function centroid(r) {
  let a = 0, x = 0, y = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]
    a += f; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f
  }
  if (Math.abs(a) < 1e-9) return r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0])
  return [x / (3 * a), y / (3 * a)]
}
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] }

const out = { generatedBy: 'scripts/phase04c/chunk-density.mjs', ownership: 'footprint centroid', costModel: { trisPerBuilding: Math.round(TRIS_PER_BUILDING), msPerBuilding: +MS_PER_BUILDING.toFixed(1), source: 'docs/phase-04b-final-report.md §4' }, tiles: {}, summary: {} }
const agg = Object.fromEntries(SIZES.map(s => [s, { counts: [], crossing: 0, buildings: 0, roadM: [], maxExtent: 0 }]))
for (const name of fs.readdirSync(DIR).filter(n => n.endsWith('.json')).sort()) {
  const tile = JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8'))
  const { widthMeters: W, heightMeters: H } = tile.properties
  const blds = tile.buildings.filter(b => b.geometry?.[0]?.length >= 3).map(b => {
    const r = b.geometry[0], xs = r.map(p => p[0]), ys = r.map(p => p[1])
    return { c: centroid(r), area: ringArea(r), bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  })
  const rec = { id: tile.id, size: [W, H], buildings: blds.length, roads: tile.roads.length, maxFootprintExtentM: 0, sizes: {} }
  for (const b of blds) rec.maxFootprintExtentM = Math.max(rec.maxFootprintExtentM, b.bbox[2] - b.bbox[0], b.bbox[3] - b.bbox[1])
  rec.maxFootprintExtentM = +rec.maxFootprintExtentM.toFixed(1)
  for (const s of SIZES) {
    const cells = new Map(), key = (x, y) => `${Math.floor(x / s)},${Math.floor(y / s)}`
    let crossing = 0
    for (const b of blds) {
      const k = key(...b.c); cells.set(k, (cells.get(k) ?? 0) + 1)
      if (key(b.bbox[0], b.bbox[1]) !== key(b.bbox[2], b.bbox[3])) crossing++
    }
    // road length per cell (segment midpoint ownership)
    const roadCells = new Map()
    // road geometry is a list of polylines (usually 2-point segments)
    for (const r of tile.roads) for (const line of r.geometry ?? []) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const k = key(...m); roadCells.set(k, (roadCells.get(k) ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]))
    }
    const counts = [...cells.values()]
    rec.sizes[s] = {
      gridCells: Math.ceil(W / s) * Math.ceil(H / s), occupied: cells.size, max: Math.max(0, ...counts), p95: pct(counts, 95), median: pct(counts, 50),
      crossingPct: blds.length ? +(crossing / blds.length * 100).toFixed(1) : 0,
      maxRoadM: Math.round(Math.max(0, ...roadCells.values())),
      worstChunkTris04b: Math.round(Math.max(0, ...counts) * TRIS_PER_BUILDING), worstChunkBuildMs04b: Math.round(Math.max(0, ...counts) * MS_PER_BUILDING),
    }
    const A = agg[s]; A.counts.push(...counts); A.crossing += crossing; A.buildings += blds.length; A.roadM.push(...roadCells.values()); A.maxExtent = Math.max(A.maxExtent, rec.maxFootprintExtentM)
  }
  out.tiles[tile.id] = rec
}
for (const s of SIZES) {
  const A = agg[s]
  out.summary[s] = { occupiedChunks: A.counts.length, maxBuildings: Math.max(...A.counts), p95Buildings: pct(A.counts, 95), medianBuildings: pct(A.counts, 50),
    crossingPct: +(A.crossing / A.buildings * 100).toFixed(1), maxRoadM: Math.round(Math.max(...A.roadM)),
    worstTris04b: Math.round(Math.max(...A.counts) * TRIS_PER_BUILDING), worstBuildMs04b: Math.round(Math.max(...A.counts) * MS_PER_BUILDING),
    p95Tris04b: Math.round(pct(A.counts, 95) * TRIS_PER_BUILDING), largestFootprintM: A.maxExtent }
}
fs.mkdirSync('artifacts/phase04c/04c-b', { recursive: true })
fs.writeFileSync('artifacts/phase04c/04c-b/density.json', JSON.stringify(out, null, 2) + '\n')
console.log('tile                    bldgs  roads  maxExtent')
for (const t of Object.values(out.tiles)) console.log(t.id.padEnd(24), String(t.buildings).padStart(5), String(t.roads).padStart(6), String(t.maxFootprintExtentM).padStart(9))
console.log('\nsize  occupied  max  p95  median  crossing%  maxRoadM  worstTris(04B)  worstBuild(04B)  p95Tris')
for (const [s, v] of Object.entries(out.summary)) console.log(String(s).padEnd(5), String(v.occupiedChunks).padStart(8), String(v.maxBuildings).padStart(4), String(v.p95Buildings).padStart(4), String(v.medianBuildings).padStart(7), String(v.crossingPct).padStart(10), String(v.maxRoadM).padStart(9), String(v.worstTris04b).padStart(15), (v.worstBuildMs04b + ' ms').padStart(16), String(v.p95Tris04b).padStart(8))
