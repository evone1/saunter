// Phase 04C-G cost validation (CPU side): runs the REAL builders (read-only) on real production buildings and applies the
// component LOD variants of experiments/phase04c-g/variants.ts. Measures triangles, vertices, draw batches, textures,
// vertex bytes and build time per variant; for the heaviest 125 m chunk (3826-c125-E184750-N2471375) and, with --all,
// for all 1,919 buildings / 310 chunks. Writes artifacts/phase04c/04c-g/bench/ (chunk-scene.json feeds the bench page).
// Usage: node experiments/phase04c-g/bench-build.mjs [--all] [--out <file>]  (--out leaves the 04C-G artifacts untouched)
// 04C-G3: --g3 adds per-chunk batch keys and Node build time (median of 3) for full / trim / atlas, for the calibration
// against Codex's measured F4 costs; --unpainted builds without the painted palette (the streaming recipe of the 10 tiles
// that Codex measured without hand-painted textures).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { ROOT, loadRecipe, loadRegion, loadStyle, tileInputs, generate } from '../../scripts/phase04c/region-harness.mjs'
import { componentOf, paint, windowCells } from '../../scripts/phase04c/kit-harness.mjs'

process.setSourceMapsEnabled(true)
const ALL = process.argv.includes('--all'), G3 = process.argv.includes('--g3'), UNPAINTED = process.argv.includes('--unpainted')
const OUT = path.join(ROOT, 'artifacts/phase04c/04c-g/bench')
const TILE = '3826-E184000-N2471000', CHUNK = '3826-c125-E184750-N2471375'
const BYTES_PER_VERTEX = 44      // non-indexed Float32 position 12 + normal 12 + uv 8 + colour 12 (worker batches)
const REPEAT = 5

async function loadBench() {
  const dir = path.join(ROOT, 'node_modules/.cache/saunter-04c-g'), src = path.join(ROOT, 'src/scene/phase04b').replaceAll('\\', '/')
  fs.mkdirSync(dir, { recursive: true })
  const entry = path.join(dir, 'entry.ts')
  fs.writeFileSync(entry, [`export {Kit} from '${src}/kit'`, `export {buildTownhouse,buildShelter} from '${src}/building'`, `export {buildTemple} from '${src}/temple'`,
    `export {paintings} from '${src}/paint'`, `export {partyEdges} from '${src}/index'`,
    `export * from '${path.join(ROOT, 'experiments/phase04c-g/variants').replaceAll('\\', '/')}'`].join('\n'))
  const out = path.join(dir, 'bench.bundle.mjs')
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, sourcemap: 'inline', external: ['three'], logLevel: 'silent' })
  return import(pathToFileURL(out).href)
}

const mod = await loadBench(); mod.install(mod.Kit)
const rec = await loadRecipe(), island = loadRegion('taiwan-subtropical-island-v1')
const styleBase = loadStyle('painted-coast-v1'), style = structuredClone(styleBase); if (!UNPAINTED) paint(mod, style, windowCells())
const texManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/phase04/textures/manifest.json'), 'utf8')).textures
const envManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/environment/manifest.json'), 'utf8'))

// ---- texture cost of a set of batches (GPU RGBA8 + full mip chain = 4/3)
const PAINTED = { brick: 'p04-tex-temple-brick-v1', 'tile-roof': 'p04-tex-temple-roof-tile-v1', plaster: 'p04-tex-plaster-warm-v1', tile: 'p04-tex-mosaic-tile-v1',
  concrete: 'p04-tex-roof-concrete-v1', beam: 'p04-card-painted-beam-v1', ridge: 'p04-card-swallowtail-ridge-v1' }
const TEX_SIZE = { ...Object.fromEntries(Object.entries(PAINTED).map(([k, id]) => [k, texManifest[id].nearSize])), window: envManifest.atlases['window-atlas'].runtimeSize,
  ironwork: [1024, 512], 'window-framed': [2048, 2048] }
// Draw-call merges: M1 = C3 proposal (metal-roof -> metal-wall, ridge -> beam); M2 = M1 + one alpha-tested card atlas
// shared by beam / ridge / ironwork, and the framed window atlas replacing the glazing atlas (same batch).
const MERGE = { m1: { 'metal-roof': 'metal-wall', ridge: 'beam' }, m2: { 'metal-roof': 'metal-wall', ridge: 'beam', ironwork: 'beam', 'window-framed': 'window' },
  // 04C-G2 atlas options (docs/phase-04c-g2-atlas-design.md). A = each new texture its own material (no merge);
  // B = one shared alpha-tested atlas for windows, framed windows, ironwork, ridge and beam;
  // C1 = by render state: framed-window atlas replaces the glazing atlas (opaque, same batch), ironwork mask atlas own batch;
  // C2 = C1 + ridge band moved into the ironwork mask atlas; C2M = C2 + the C3 metal-roof -> metal-wall merge; C3 / C3M below.
  A: {}, B: { 'window-framed': 'lod-atlas', window: 'lod-atlas', ironwork: 'lod-atlas', ridge: 'lod-atlas', beam: 'lod-atlas' },
  C1: { 'window-framed': 'window' }, C2: { 'window-framed': 'window', ridge: 'ironwork' }, C2M: { 'window-framed': 'window', ridge: 'ironwork', 'metal-roof': 'metal-wall' },
  // C3 = C2 + painted-beam texels in the mask atlas (beam drawn with the alpha-tested material, its texels opaque) = M2 without the metal merge
  C3: { 'window-framed': 'window', ridge: 'ironwork', beam: 'ironwork' }, C3M: { 'window-framed': 'window', ridge: 'ironwork', beam: 'ironwork', 'metal-roof': 'metal-wall' } }
const G2 = ['A', 'B', 'C1', 'C2', 'C2M', 'C3', 'C3M']
const merged = (keys, m) => new Set([...keys].map(k => MERGE[m][k] ?? k)).size
const textureCost = keys => { const t = keys.filter(k => TEX_SIZE[k]); return { textures: t.length, gpuBytes: Math.round(t.reduce((s, k) => s + TEX_SIZE[k][0] * TEX_SIZE[k][1] * 4 * 4 / 3, 0)) } }

function buildOne(b, recipe, variant, comps, attribute) {
  const kit = new mod.Kit(style), low = new mod.Kit(style)
  const input = { ring: b.input.ring, base: 0, foundation: -0.18, recipe, party: mod.partyEdges(b.input.ring, b.neighbours) }
  kit.__g = mod.hook(variant, b.input.ring, comps, attribute)
  if (recipe.module === 'temple' && recipe.temple) mod.buildTemple(kit, low, input)
  else if (recipe.module === 'shelter') mod.buildShelter(kit, low, input)
  else mod.buildTownhouse(kit, low, input)
  mod.finish(kit)
  const h = kit.__g; kit.__g = undefined
  if (!attribute && variant !== 'full' && h.i !== comps.length) throw Error(`${b.input.id} ${variant}: replayed ${h.i} of ${comps.length} calls`)
  const batches = {}
  for (const [k, p] of [...kit.parts, ...kit['details']]) if (p.pos.length) batches[k] = p.pos.length / 9
  if (variant === 'lod2') return { triangles: low.triangles(), batches: Object.fromEntries([...low.parts].filter(([, p]) => p.pos.length).map(([k, p]) => [k, p.pos.length / 9])), cards: [], input, comps: h.comps }
  return { triangles: kit.triangles(), batches, cards: h.cards, input, comps: h.comps }
}
const attributeOnce = (b, recipe) => buildOne(b, recipe, 'full', [], () => componentOf(new Error().stack)).comps

function measureSet(list, variant) {
  // list: [{b, recipe, comps}]; returns totals + per-building rows; timing excludes attribution (replayed tags)
  const rows = list.map(x => ({ id: x.recipe.geographicFeatureId, typology: x.recipe.typology.value, ...buildOne(x.b, x.recipe, variant, x.comps) }))
  const keys = new Set(rows.flatMap(r => Object.keys(r.batches)))
  const triangles = rows.reduce((s, r) => s + r.triangles, 0)
  return { variant, buildings: rows.length, triangles, vertices: triangles * 3, vertexBytes: triangles * 3 * BYTES_PER_VERTEX, drawCalls: keys.size, drawCallsM1: merged(keys, 'm1'), drawCallsM2: merged(keys, 'm2'), g2: Object.fromEntries(G2.map(m => [m, merged(keys, m)])), batches: [...keys].sort(),
    cards: rows.reduce((s, r) => s + r.cards.length, 0), ...textureCost([...keys]), rows }
}
function timeSet(list, variant) {
  const t = []
  for (let k = 0; k < REPEAT; k++) { const t0 = performance.now(); for (const x of list) buildOne(x.b, x.recipe, variant, x.comps); t.push(performance.now() - t0) }
  t.sort((a, b) => a - b); return +t[t.length >> 1].toFixed(1)
}

function timeSet3(list, variant) {
  const t = []
  for (let k = 0; k < 3; k++) { const t0 = performance.now(); for (const x of list) buildOne(x.b, x.recipe, variant, x.comps); t.push(performance.now() - t0) }
  return +t.sort((a, b) => a - b)[1].toFixed(2)
}

// ---------------------------------------------------------------- heaviest chunk
fs.mkdirSync(OUT, { recursive: true })
const inp = tileInputs(TILE), recipes = generate(rec, inp, island, styleBase)
const index = JSON.parse(fs.readFileSync(path.join(ROOT, `data-src/phase04/chunks/${TILE}.json`), 'utf8'))
const chunkIds = new Set(index.chunks.find(c => c.chunkId === CHUNK).buildings)
const list = inp.buildings.map((b, i) => ({ b, recipe: recipes[i] })).filter(x => chunkIds.has(x.recipe.geographicFeatureId))
for (const x of list) x.comps = attributeOnce(x.b, x.recipe)
const chunk = {}
for (const v of mod.VARIANTS) { chunk[v] = measureSet(list, v); chunk[v].buildMs = timeSet(list, v) }
const full = chunk.full
console.log(`chunk ${CHUNK}: ${list.length} buildings (index lists ${chunkIds.size})`)
for (const v of mod.VARIANTS) {
  const r = chunk[v]
  console.log(`${v.padEnd(7)} tri ${String(r.triangles).padStart(7)} (${(100 * r.triangles / full.triangles).toFixed(1).padStart(5)}%)  calls ${String(r.drawCalls).padStart(2)}  tex ${r.textures} ${(r.gpuBytes / 2 ** 20).toFixed(1)} MiB  vtx ${(r.vertexBytes / 2 ** 20).toFixed(2)} MiB  cards ${r.cards}  build ${r.buildMs} ms`)
}

// per-component triangles of the full chunk (from the attribution tags) and per-variant delta by component for the target
const compTri = {}
for (const x of list) {
  // count full-geometry triangles per replayed tag (mask=true forces the replay path; geometry is unchanged)
  const kit = new mod.Kit(style), low = new mod.Kit(style), counts = {}
  const proto = mod.Kit.prototype, add = proto.add
  proto.add = function (key, g, ...rest) { const before = this.triangles(); const r = add.call(this, key, g, ...rest); const c = this.__g?.comps[this.__g.i - 1] ?? 'other'; counts[c] = (counts[c] ?? 0) + this.triangles() - before; return r }
  kit.__g = mod.hook('full', x.b.input.ring, x.comps); kit.__g.mask = true
  const input = { ring: x.b.input.ring, base: 0, foundation: -0.18, recipe: x.recipe, party: mod.partyEdges(x.b.input.ring, x.b.neighbours) }
  if (x.recipe.module === 'temple' && x.recipe.temple) mod.buildTemple(kit, low, input); else if (x.recipe.module === 'shelter') mod.buildShelter(kit, low, input); else mod.buildTownhouse(kit, low, input)
  proto.add = add
  for (const [k, v] of Object.entries(counts)) compTri[k] = (compTri[k] ?? 0) + v
}

// target building for the visual bench: townhouse with the most grille + railing tags
const score = x => x.comps.filter(c => c === 'grille').length + 2 * x.comps.filter(c => c === 'balcony-railing').length
const target = [...list].filter(x => x.recipe.module !== 'temple').sort((a, b) => score(b) - score(a))[0]
const names = [...new Set(list.flatMap(x => x.comps))]
const scene = {
  synthetic: false, note: 'Real production footprints and recipes (island profile). Bench only; not part of the site build.',
  tile: TILE, chunkId: CHUNK, target: target.recipe.geographicFeatureId, names,
  buildings: list.map(x => ({ id: x.recipe.geographicFeatureId, ring: x.b.input.ring, party: mod.partyEdges(x.b.input.ring, x.b.neighbours), recipe: x.recipe, comps: x.comps.map(c => names.indexOf(c)) })),
}
const slim = Object.fromEntries(Object.entries(chunk).map(([v, r]) => [v, { ...r, rows: r.rows.map(x => ({ id: x.id, typology: x.typology, triangles: x.triangles })) }]))
const result = { generatedBy: 'experiments/phase04c-g/bench-build.mjs', tile: TILE, chunkId: CHUNK, buildings: list.length, target: target.recipe.geographicFeatureId,
  bytesPerVertex: BYTES_PER_VERTEX, repeat: REPEAT, components: Object.fromEntries(Object.entries(compTri).sort((a, b) => b[1] - a[1])), chunk: slim }

// ---------------------------------------------------------------- whole island (optional, ~10 min)
if (ALL) {
  const tiles = fs.readdirSync(path.join(ROOT, 'public/assets/scenes/liu-qiu')).filter(n => /^3826-E\d+-N\d+\.json$/.test(n)).map(n => n.slice(0, -5)).sort()
  const per = Object.fromEntries(mod.VARIANTS.map(v => [v, []])), chunks = []
  const t0 = performance.now()
  for (const tile of tiles) {
    const ti = tileInputs(tile), rs = generate(rec, ti, island, styleBase)
    const items = ti.buildings.map((b, i) => ({ b, recipe: rs[i] }))
    for (const x of items) x.comps = attributeOnce(x.b, x.recipe)
    const rowsBy = {}
    for (const v of mod.VARIANTS) { const m = measureSet(items, v); rowsBy[v] = new Map(m.rows.map(r => [r.id, r])); per[v].push(...m.rows.map(r => ({ id: r.id, typology: r.typology, triangles: r.triangles }))) }
    const idx = JSON.parse(fs.readFileSync(path.join(ROOT, `data-src/phase04/chunks/${tile}.json`), 'utf8'))
    for (const ch of idx.chunks) {
      const c = { tile, chunkId: ch.chunkId }
      for (const v of mod.VARIANTS) {
        const rows = ch.buildings.map(id => rowsBy[v].get(id)).filter(Boolean), keys = new Set(rows.flatMap(r => Object.keys(r.batches)))
        const tri = rows.reduce((s, r) => s + r.triangles, 0)
        c[v] = { triangles: tri, drawCalls: keys.size, drawCallsM1: merged(keys, 'm1'), drawCallsM2: merged(keys, 'm2'), g2: Object.fromEntries(G2.map(m => [m, merged(keys, m)])), vertexBytes: tri * 3 * BYTES_PER_VERTEX, ...textureCost([...keys]) }
        if (G3) { c[v].keys = [...keys].sort(); c[v].buildings = rows.length }
      }
      if (G3) {
        const list = items.filter(x => ch.buildings.includes(x.recipe.geographicFeatureId))
        c.buildMs = list.length ? Object.fromEntries(['full', 'trim', 'atlas'].map(v => [v, timeSet3(list, v)])) : null
      }
      chunks.push(c)
    }
    console.log(`${tile} ${items.length} buildings ${((performance.now() - t0) / 1000).toFixed(0)} s`)
  }
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + .5))] }
  const typ = {}
  for (const v of mod.VARIANTS) for (const r of per[v]) { const t = (typ[r.typology] ??= {}); (t[v] ??= []).push(r.triangles) }
  if (G3) result.chunks = chunks
  result.painted = !UNPAINTED
  result.island = {
    buildings: per.full.length, chunks: chunks.length,
    variants: Object.fromEntries(mod.VARIANTS.map(v => {
      const tri = per[v].map(r => r.triangles), ch = chunks.map(c => c[v])
      return [v, { meanPerBuilding: Math.round(tri.reduce((s, x) => s + x, 0) / tri.length), total: tri.reduce((s, x) => s + x, 0),
        chunkMax: Math.max(...ch.map(c => c.triangles)), chunkP95: q(ch.map(c => c.triangles), .95), chunkP50: q(ch.map(c => c.triangles), .5),
        vertexMiBMax: +(Math.max(...ch.map(c => c.vertexBytes)) / 2 ** 20).toFixed(2), drawCallsMax: Math.max(...ch.map(c => c.drawCalls)),
        over16: ch.filter(c => c.drawCalls > 16).length, drawCallsMaxM1: Math.max(...ch.map(c => c.drawCallsM1)), over16M1: ch.filter(c => c.drawCallsM1 > 16).length,
        drawCallsMaxM2: Math.max(...ch.map(c => c.drawCallsM2)), over16M2: ch.filter(c => c.drawCallsM2 > 16).length, g2: Object.fromEntries(G2.map(m => [m, { max: Math.max(...ch.map(c => c.g2[m])), over16: ch.filter(c => c.g2[m] > 16).length, p50: q(ch.map(c => c.g2[m]), .5) }])),
        texturesMax: Math.max(...ch.map(c => c.textures)), textureMiBMax: +(Math.max(...ch.map(c => c.gpuBytes)) / 2 ** 20).toFixed(1) }]
    })),
    typologies: Object.fromEntries(Object.entries(typ).map(([t, o]) => [t, Object.fromEntries(Object.entries(o).map(([v, a]) => [v, Math.round(a.reduce((s, x) => s + x, 0) / a.length)]))])),
  }
  for (const [v, r] of Object.entries(result.island.variants)) console.log(v.padEnd(7), JSON.stringify(r))
}
const outArg = process.argv.indexOf('--out')
const outFile = outArg > 0 ? path.resolve(ROOT, process.argv[outArg + 1]) : path.join(OUT, ALL ? 'bench-island.json' : 'bench-chunk.json')
fs.mkdirSync(path.dirname(outFile), { recursive: true })
if (outArg < 0) fs.writeFileSync(path.join(OUT, 'chunk-scene.json'), JSON.stringify(scene))
fs.writeFileSync(outFile, JSON.stringify(result, null, 1))
console.log('components (full chunk):', JSON.stringify(result.components))
