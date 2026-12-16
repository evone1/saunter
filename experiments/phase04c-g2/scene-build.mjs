// Phase 04C-G2: picks the real buildings for the art comparison bench and writes their footprints, recipes and builder
// component tags (same attribution as experiments/phase04c-g/bench-build.mjs). Builders are run read-only.
//   sets: chunk    = heaviest 125 m chunk 3826-c125-E184750-N2471375 (30 buildings; street-house row + target)
//         temple   = 城隍廟 site osm:way:727901180 with its published pilot recipe (regional template, not a record of the real temple)
//         detached = detached-house with balcony railing and window grilles (most railing + grille tags)
//         large    = large-block with the most window panels
// Usage: node experiments/phase04c-g2/scene-build.mjs  -> artifacts/phase04c/04c-g2/bench/g2-scene.json
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { ROOT, loadRecipe, loadRegion, loadStyle, tileInputs, generate } from '../../scripts/phase04c/region-harness.mjs'
import { componentOf, paint, windowCells } from '../../scripts/phase04c/kit-harness.mjs'

const OUT = path.join(ROOT, 'artifacts/phase04c/04c-g2/bench')
const HEAVY_TILE = '3826-E184000-N2471000', CHUNK = '3826-c125-E184750-N2471375'

async function loadBench() {
  const dir = path.join(ROOT, 'node_modules/.cache/saunter-04c-g2'), src = path.join(ROOT, 'src/scene/phase04b').replaceAll('\\', '/')
  fs.mkdirSync(dir, { recursive: true })
  const entry = path.join(dir, 'entry.ts')
  fs.writeFileSync(entry, [`export {Kit} from '${src}/kit'`, `export {buildTownhouse,buildShelter} from '${src}/building'`, `export {buildTemple} from '${src}/temple'`,
    `export {paintings} from '${src}/paint'`, `export {partyEdges} from '${src}/index'`, `export * from '${path.join(ROOT, 'experiments/phase04c-g/variants').replaceAll('\\', '/')}'`].join('\n'))
  const out = path.join(dir, 'bench.bundle.mjs')
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, sourcemap: 'inline', external: ['three'], logLevel: 'silent' })
  return import(pathToFileURL(out).href)
}
process.setSourceMapsEnabled(true)
const mod = await loadBench(); mod.install(mod.Kit)
const rec = await loadRecipe(), island = loadRegion('taiwan-subtropical-island-v1')
const styleBase = loadStyle('painted-coast-v1'), style = structuredClone(styleBase); paint(mod, style, windowCells())

function attribute(b, recipe) {
  const kit = new mod.Kit(style), low = new mod.Kit(style)
  const input = { ring: b.input.ring, base: 0, foundation: -0.18, recipe, party: mod.partyEdges(b.input.ring, b.neighbours) }
  kit.__g = mod.hook('full', b.input.ring, [], () => componentOf(new Error().stack))
  if (recipe.module === 'temple' && recipe.temple) mod.buildTemple(kit, low, input)
  else if (recipe.module === 'shelter') mod.buildShelter(kit, low, input)
  else mod.buildTownhouse(kit, low, input)
  mod.finish(kit)
  return kit.__g.comps
}
const entry = (x, names) => ({ id: x.recipe.geographicFeatureId, tile: x.tile, typology: x.recipe.typology.value, ring: x.b.input.ring,
  party: mod.partyEdges(x.b.input.ring, x.b.neighbours), recipe: x.recipe, comps: x.comps.map(c => { if (!names.includes(c)) names.push(c); return names.indexOf(c) }) })

const tiles = fs.readdirSync(path.join(ROOT, 'public/assets/scenes/liu-qiu')).filter(n => /^3826-E\d+-N\d+\.json$/.test(n)).map(n => n.slice(0, -5)).sort()
const pool = []
for (const tile of tiles) {
  const ti = tileInputs(tile), rs = generate(rec, ti, island, styleBase)
  ti.buildings.forEach((b, i) => pool.push({ tile, b, recipe: rs[i] }))
}
const count = (comps, c) => comps.filter(x => x === c).length
const pick = (filter, score, n = 40) => {
  const cand = pool.filter(filter).slice(0, 4000)
  // attribute only a bounded candidate list (attribution runs the builder once each)
  const scored = cand.sort((a, b) => b.recipe.storeys.value - a.recipe.storeys.value).slice(0, n).map(x => ({ ...x, comps: attribute(x.b, x.recipe) }))
  return scored.sort((a, b) => score(b) - score(a))[0]
}
const names = []
const index = JSON.parse(fs.readFileSync(path.join(ROOT, `data-src/phase04/chunks/${HEAVY_TILE}.json`), 'utf8'))
const ids = new Set(index.chunks.find(c => c.chunkId === CHUNK).buildings)
const chunk = pool.filter(x => x.tile === HEAVY_TILE && ids.has(x.recipe.geographicFeatureId)).map(x => ({ ...x, comps: attribute(x.b, x.recipe) }))
const target = [...chunk].filter(x => x.recipe.module !== 'temple').sort((a, b) => (count(b.comps, 'grille') + 2 * count(b.comps, 'balcony-railing')) - (count(a.comps, 'grille') + 2 * count(a.comps, 'balcony-railing')))[0]
// 城隍廟 (osm:way:727901180): the published pilot recipe (building-appearances), footprint from the production tile
const TEMPLE = 'osm:way:727901180'
const templeRecipe = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/building-appearances/3826-E186000-N2472000.json'), 'utf8')).recipes[TEMPLE]
const tp = pool.find(x => x.recipe.geographicFeatureId === TEMPLE)
const temple = { ...tp, recipe: templeRecipe }; temple.comps = attribute(temple.b, temple.recipe)
const detached = pick(x => x.recipe.typology.value === 'detached-house' && x.recipe.balconies.value, x => count(x.comps, 'grille') + 2 * count(x.comps, 'balcony-railing') + (count(x.comps, 'grille') && count(x.comps, 'balcony-railing') ? 1000 : 0), 80)
const large = pick(x => x.recipe.typology.value === 'large-block', x => count(x.comps, 'window-frame'), 40)
const scene = {
  synthetic: false, note: 'Real production footprints and recipes (island profile). Bench only; not part of the site build.',
  generatedBy: 'experiments/phase04c-g2/scene-build.mjs', names,
  sets: {
    chunk: { tile: HEAVY_TILE, chunkId: CHUNK, target: target.recipe.geographicFeatureId, buildings: chunk.map(x => entry(x, names)) },
    temple: { tile: temple.tile, target: temple.recipe.geographicFeatureId, buildings: [entry(temple, names)] },
    detached: { tile: detached.tile, target: detached.recipe.geographicFeatureId, buildings: [entry(detached, names)] },
    large: { tile: large.tile, target: large.recipe.geographicFeatureId, buildings: [entry(large, names)] },
  },
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'g2-scene.json'), JSON.stringify(scene))
for (const [k, s] of Object.entries(scene.sets)) {
  const t = s.buildings.find(b => b.id === s.target)
  console.log(k, s.tile, s.target, t.typology, 'storeys', t.recipe.storeys.value, 'grille', count(t.comps.map(i => names[i]), 'grille'), 'railing', count(t.comps.map(i => names[i]), 'balcony-railing'), 'buildings', s.buildings.length)
}
