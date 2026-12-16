// Phase 04C-C: second RegionProfile tests. Runs the real recipe generator offline and checks that
//  - the offline harness reproduces the runtime (committed pilot recipe set),
//  - the generalised recipe.ts is byte-identical to the pre-04C-C generator on every production tile,
//  - generic code holds no place-specific rules,
//  - the second region (fishing village) selects sensible typologies on synthetic GIS, stays labelled synthetic,
//  - the same StyleProfile works under both regions, and both regions survive both GIS inputs.
// Writes evidence to artifacts/phase04c/04c-c/. Usage: node scripts/phase04c/test-region.mjs
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadRecipe, loadRegion, loadStyle, tileInputs, syntheticInputs, generate, sha, summarise } from './region-harness.mjs'

const BASE_REV = '11b4303'   // develop before 04C-C: last pushed recipe.ts without the source parameter
const ISLAND = 'taiwan-subtropical-island-v1', VILLAGE = 'taiwan-west-coast-fishing-village-v1', STYLE = 'painted-coast-v1'
const OUT = path.join(ROOT, 'artifacts/phase04c/04c-c')
let pass = 0, fail = 0
const ok = (cond, name, detail = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`) }

const mod = await loadRecipe(), old = await loadRecipe(BASE_REV)
const island = loadRegion(ISLAND), village = loadRegion(VILLAGE), style = loadStyle(STYLE)
const tiles = fs.readdirSync(path.join(ROOT, 'public/assets/scenes/liu-qiu')).filter(n => /^3826-E\d+-N\d+\.json$/.test(n)).map(n => n.slice(0, -5)).sort()

// 1. harness fidelity: the committed pilot set was exported from the browser runtime
const pilot = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/building-appearances/3826-E186000-N2472000.json'), 'utf8'))
const harbor = tileInputs('3826-E186000-N2472000')
const harborIsland = generate(mod, harbor, island, style)
const strip = ({ $type, ...r }) => JSON.stringify(r)
const same = Object.entries(pilot.recipes).filter(([fid, r]) => strip(r) === strip(harborIsland.find(x => x.geographicFeatureId === fid) ?? {})).length
ok(same === Object.keys(pilot.recipes).length, 'offline harness reproduces the runtime pilot recipe set', `${same}/${Object.keys(pilot.recipes).length}`)

// 2. regression: generalisation changed nothing for production data
let total = 0, identical = 0
const islandByTile = {}
for (const t of tiles) {
  const inp = t === harbor.tileId ? harbor : tileInputs(t)
  const now = t === harbor.tileId ? harborIsland : generate(mod, inp, island, style)
  const before = generate(old, inp, island, style)
  total += now.length; identical += now.filter((r, i) => JSON.stringify(r) === JSON.stringify(before[i])).length
  islandByTile[t] = { inp, recipes: now }
}
ok(identical === total, `recipe.ts byte-identical to ${BASE_REV} on all production tiles`, `${identical}/${total} buildings, ${tiles.length} tiles`)

// 3. no place-specific rules in generic generator code
const generic = ['recipe.ts', 'seed.ts', 'types.ts'].map(f => [f, fs.readFileSync(path.join(ROOT, 'src/scene/phase04b', f), 'utf8')])
const placeWords = /琉球|liu-?qiu|白沙|baisha|東港|donggang|城隍|osm:way:\d/i
const hits = generic.flatMap(([f, s]) => s.split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => placeWords.test(l)))
ok(!hits.length, 'generic generator (recipe/seed/types) has no place names or hard-coded feature ids', hits.map(h => `${h[0]}:${h[1]}`).join(' '))
const osmRefs = generic.flatMap(([f, s]) => (s.match(/osm-2026-12-09/g) ?? []).map(() => f))
ok(osmRefs.length === 1 && osmRefs[0] === 'recipe.ts', 'data-source id appears only as the OSM_SOURCE default', osmRefs.join(','))

// 4. second region on synthetic GIS
const syn = syntheticInputs()
const synVillage = generate(mod, syn, village, style), synIsland = generate(mod, syn, island, style)
const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/fixtures/region-c/synthetic-fishing-village.json'), 'utf8'))
const byId = new Map(synVillage.map(r => [Number(r.geographicFeatureId.split(':').pop()), r]))
const tagOf = id => doc.buildings.find(b => b.id === id)
const ids = f => doc.buildings.filter(f).map(b => b.id)
const typ = id => byId.get(id).typology.value
const all = (list, want, name) => { const bad = list.filter(id => ![].concat(want).includes(typ(id))); ok(!bad.length, name, bad.length ? `wrong: ${bad.map(id => `${id}=${typ(id)}`).join(' ')}` : `${list.length} buildings`) }
const quay = ids(b => b.ring[0][1] === 14 && b.building !== 'roof')
all(quay, 'fishery-shed', 'quay warehouses / sheds / boathouse -> fishery-shed')
all(ids(b => b.building === 'roof'), 'harbor-shelter', 'fish market, oyster shed, forecourt -> harbor-shelter')
const forecourt = synVillage.find(r => r.module === 'shelter' && r.roof.value === 'temple-canopy')
ok(!!forecourt && forecourt.roof.evidence.kind === 'synthetic', 'forecourt pavilion holding the temple node gets the temple canopy', forecourt?.geographicFeatureId)
const temple = synVillage.find(r => r.module === 'temple')
ok(!!temple?.temple && village.palettes.templeWall.some(p => p.value === temple.palette.value.wall), 'temple: temple module, proportions and temple palette', temple?.geographicFeatureId)
const southRow = ids(b => b.ring[0][1] === 58)
all(southRow, 'street-house', 'party-wall row -> street-house')
const shops = doc.places.filter(p => p.tags.shop || p.tags.amenity === 'restaurant').map(p => doc.buildings.find(b => b.ring[0][0] <= p.center[0] && p.center[0] <= b.ring[1][0] && b.ring[0][1] <= p.center[1] && p.center[1] <= b.ring[2][1]).id)
all(shops, 'shophouse', 'buildings holding shop / restaurant POIs -> shophouse')
const guest = doc.places.find(p => p.tags.tourism)
all(ids(b => b.ring[0][0] <= guest.center[0] && guest.center[0] <= b.ring[1][0] && b.ring[0][1] === 84), 'guesthouse', 'guest_house POI -> guesthouse')
all(ids(b => b.ring.length > 4), 'brick-courtyard', 'U / L houses -> brick-courtyard')
ok(ids(b => b.ring.length > 4).every(id => { const r = byId.get(id); return r.storeys.value === 1 && r.roof.value === 'gabled-tile' && r.wallFinish.value === 'brick' }), 'brick-courtyard: one storey, gabled tile roof, brick')
all(ids(b => b.building === 'house' && b.ring.length === 4), 'detached-house', 'free-standing 120 m2 houses -> detached-house')
all(ids(b => b.building === 'school'), 'civic-block', 'large school footprint -> civic-block')
all(ids(b => ['yes', 'hut'].includes(b.building) && b.ring[0][1] >= 176), 'fishery-shed', 'tiny huts (< 34 m2) -> fishery-shed')
const tagged = byId.get(doc.buildings.find(b => b.levels).id)
ok(tagged.storeys.value === 5 && tagged.storeys.evidence.kind === 'synthetic', 'levels tag wins and stays labelled synthetic', `${tagged.storeys.value} ${tagged.storeys.evidence.kind}`)
ok(synVillage.every(r => r.storeys.value >= 1 && r.storeys.value <= 12 && village.typologies[r.typology.value]), 'every recipe: defined typology, 1-12 storeys')

// 5. synthetic data stays labelled
const synText = JSON.stringify(synVillage)
ok(synVillage.every(r => r.geographicFeatureId.startsWith('synthetic:way:') && r.footprint.value === 'synthetic' && r.footprint.evidence.kind === 'synthetic'), 'synthetic ids and footprint evidence')
ok(!synText.includes('osm-2026-12-09') && !synText.includes('"kind":"gis"') && !synText.includes('"kind":"data-inferred"'), 'no synthetic recipe claims OSM / GIS / data-inferred evidence')

// 6. RegionProfile drives the result; StyleProfile is shared
const sumV = summarise(synVillage), sumI = summarise(synIsland)
ok(synVillage.every((r, i) => r.seed === synIsland[i].seed && r.styleProfileId === STYLE && synIsland[i].styleProfileId === STYLE), 'same seeds and same StyleProfile under both regions')
const changed = synVillage.filter((r, i) => r.typology.value !== synIsland[i].typology.value).length
ok(changed >= 15 && !Object.keys(sumI.typology).some(t => ['brick-courtyard', 'fishery-shed', 'harbor-shelter', 'civic-block'].includes(t)), 'same GIS, different region -> different typologies', `${changed}/${synVillage.length} changed`)
ok(sumV.flatAdditionShare > sumI.flatAdditionShare, 'fishing village has more rooftop sheet-metal additions', `${sumV.flatAdditionShare} vs ${sumI.flatAdditionShare}`)
const inPalette = (r, reg) => ['trim', 'plinth', 'door', 'shutter', 'awning', 'tank'].every(k => reg.palettes[k].some(p => p.value === r.palette.value[k]))
ok(synVillage.every(r => inPalette(r, village)) && synIsland.every(r => inPalette(r, island)), 'every colour comes from its own region palette')
const hsl = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b); return { l: (mx + mn) / 2, s: mx ? (mx - mn) / mx : 0 } }
const walls = [...village.palettes.wall, ...village.palettes.tileWall].map(p => ({ hex: p.value, ...hsl(p.value) }))
const off = walls.filter(w => w.l < style.palette.wallLightness[0] || w.l > style.palette.wallLightness[1] || w.s > style.palette.maxSaturation)
ok(!off.length, `village wall palettes within ${STYLE} wallLightness / maxSaturation`, off.map(w => `${w.hex} L${w.l.toFixed(2)}`).join(' '))

// 7. cross test: both regions over real GIS (robustness only; the village profile is NOT a claim about Liuqiu)
let crossN = 0, crossErr = []
const crossVillage = []
for (const t of tiles) {
  try { const r = generate(mod, islandByTile[t].inp, village, style); crossN += r.length; crossVillage.push(...r) } catch (e) { crossErr.push(`${t}: ${e.message}`) }
}
ok(!crossErr.length && crossN === total && crossVillage.every(r => village.typologies[r.typology.value]), 'village profile runs over all production GIS without errors', `${crossN} buildings`)

// 8. determinism
ok(sha(generate(mod, syn, village, style)) === sha(synVillage), 'deterministic (same inputs -> identical recipes)')

// evidence
fs.mkdirSync(OUT, { recursive: true })
const islandAll = Object.values(islandByTile).flatMap(x => x.recipes)
const summary = {
  generator: mod.GENERATOR_ID, baseRev: BASE_REV, style: STYLE,
  harness: { pilotMatches: same, pilotSize: Object.keys(pilot.recipes).length },
  regression: { tiles: tiles.length, buildings: total, identical },
  synthetic: { fixture: 'data-src/phase04/fixtures/region-c/synthetic-fishing-village.json', village: sumV, island: sumI, typologyChanged: changed },
  realGisCross: { note: 'robustness only, not a reconstruction claim', island: summarise(islandAll), village: summarise(crossVillage) },
}
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1) + '\n')
const geometry = Object.fromEntries(syn.buildings.map(b => [b.input.id, b.input.ring]))
fs.writeFileSync(path.join(OUT, 'synthetic-recipes.json'), JSON.stringify({ note: 'SYNTHETIC test data (not a real place)', roads: doc.roads, geometry, village: synVillage, island: synIsland }) + '\n')
console.log(`\n${pass}/${pass + fail} region tests passed`)
process.exitCode = fail ? 1 : 0
