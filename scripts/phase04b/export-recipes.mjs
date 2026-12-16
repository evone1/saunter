// Exports the runtime-generated Phase 04B pilot recipes as a reviewed-data skeleton:
//   data-src/phase04/building-appearances/<tile>.json   (BuildingRecipeSet, one recipe per footprint)
//   data-src/phase04/provenance/prov-phase04b-pilot-<tile>.json
// then validates the tree and publishes the set to public/assets/phase04/pilot/<tile>.json.
// Usage: node scripts/phase04b/export-recipes.mjs [radiusM=100]
// Requires the dev server and Chrome CDP like capture.mjs. Publishing is skipped if validation blocks.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openTab, BASE } from '../phase04a/cdp.mjs'

const radius = Number(process.argv[2] ?? 100)
const TILE = '3826-E186000-N2472000', CENTER = [632.2, 600.7]
const tab = await openTab({ width: 900, height: 700 })
await tab.navigate(`${BASE}?phase04b=pilot&phase04b-radius=${radius}&phase04b-fresh=1`)
await tab.until('!!document.querySelector("#app")?.__vue_app__', 60000)
await tab.run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true')
await tab.run(`app.enterGridById(${JSON.stringify(TILE)});true`)
await tab.until('sc.islandGeneration?.phase04b?.recipes?.size>0', 180000)
const data = JSON.parse(await tab.run(`JSON.stringify({recipes:[...sc.islandGeneration.phase04b.recipes.values()],stats:sc.islandGeneration.phase04b.stats})`))
await tab.close()
if (data.stats.published) throw Error('runtime used an already-published set; the fresh flag did not take effect')

const provenanceId = `prov-phase04b-pilot-${TILE}`
const today = new Date().toISOString().slice(0, 10)
const recipes = Object.fromEntries(data.recipes.sort((a, b) => a.geographicFeatureId.localeCompare(b.geographicFeatureId)).map(r => [r.geographicFeatureId, { $type: 'BuildingRecipe', ...r }]))
const first = data.recipes[0]
const set = { $type: 'BuildingRecipeSet', schemaVersion: 1, tileId: TILE, regionProfileId: first.regionProfileId, styleProfileId: first.styleProfileId,
  generator: first.generator, provenanceId, center: CENTER, radiusM: radius,
  note: 'Generated skeleton. Every field keeps its own evidence label; edit values here and keep/upgrade evidence only with a reference (photo-checked/measured).',
  recipes }
const provenance = { $type: 'AssetProvenance', id: provenanceId, assetKind: 'produced-work',
  inputs: [{ kind: 'gis', id: 'osm-2026-12-09', license: 'ODbL-1.0' }, { kind: 'manual', id: 'region-profile:taiwan-subtropical-island-v1', license: 'project-owned' }],
  licenseChain: ['ODbL-1.0', 'project-owned'], outputLicense: 'project-owned', attribution: '© OpenStreetMap contributors (ODbL 1.0)',
  tools: [{ name: 'saunter-phase04b-procedural', version: first.generator, license: 'project-owned', kind: 'deterministic' }],
  aiUsed: false, aiFields: [], createdAt: today, createdBy: 'scripts/phase04b/export-recipes.mjs' }
fs.writeFileSync(`data-src/phase04/building-appearances/${TILE}.json`, JSON.stringify(set, null, 1) + '\n')
fs.writeFileSync(`data-src/phase04/provenance/${provenanceId}.json`, JSON.stringify(provenance, null, 2) + '\n')
console.log(`exported ${data.recipes.length} recipes`, JSON.stringify(data.stats))
try { execFileSync(process.execPath, ['scripts/phase04/validate.mjs', 'data-src/phase04'], { stdio: 'inherit' }) }
catch { console.error('validation blocked: NOT publishing'); process.exit(1) }
fs.mkdirSync('public/assets/phase04/pilot', { recursive: true })
fs.writeFileSync(`public/assets/phase04/pilot/${TILE}.json`, JSON.stringify(set) + '\n')
console.log(`published public/assets/phase04/pilot/${TILE}.json`)
process.exit(0)
