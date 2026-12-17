// Phase 04C-C gate fixtures: RegionProfile usability rules and the synthetic-data guard on recipe datasets.
// Usage: node scripts/phase04/make-region-fixtures.mjs   (called by make-fixtures.mjs)
import fs from 'node:fs'
import path from 'node:path'
await import('../phase04c/make-synthetic-village.mjs')   // fixtures/ is wiped by make-fixtures.mjs: regenerate first
import { loadRecipe, loadRegion, loadStyle, syntheticInputs, generate } from '../phase04c/region-harness.mjs'

const DIR = 'data-src/phase04/fixtures'
const good = loadRegion('taiwan-west-coast-fishing-village-v1')
const mutate = fn => { const x = structuredClone(good); fn(x); return x }
const write = (kind, name, note, records, expectCodes) => fs.writeFileSync(path.join(DIR, kind, `${name}.json`),
  JSON.stringify({ $type: 'Bundle', note, expect: kind === 'valid' ? 'pass' : 'block', ...(expectCodes ? { expectCodes } : {}), records }, null, 2) + '\n')

write('valid', 'region-profile-valid', 'Second region template (fishing village) is usable by the generic generator', [good])
write('invalid', 'region-no-fallback', 'No catch-all rule: an unmatched building would fall back to an undefined typology',
  [mutate(x => { x.typologyRules = x.typologyRules.filter(r => Object.keys(r.when).length) })], ['region.no-fallback'])
write('invalid', 'region-unknown-typology', 'Rule points at a typology that does not exist',
  [mutate(x => { x.typologyRules[0].typology = 'lighthouse' })], ['region.unknown-typology'])
write('invalid', 'region-unknown-condition', 'Misspelt rule condition would be ignored and match everything',
  [mutate(x => { x.typologyRules[2].when = { tag: { building: ['shed'] } } })], ['region.unknown-condition'])
write('invalid', 'region-palette-missing', 'Palette slot used by the generator is missing (silent grey fallback)',
  [mutate(x => { delete x.palettes.tileWall })], ['region.palette-missing'])
write('invalid', 'region-temple-spec', 'Temple module without temple proportions',
  [mutate(x => { delete x.typologies.temple.temple })], ['region.temple-spec'])

// 04C-C1: RegionProfileVariant (experimental patches over a profile)
const variant = JSON.parse(fs.readFileSync('data-src/phase04/region-variants/taiwan-subtropical-island-v1-arcade-v2.json', 'utf8'))
const vmut = fn => { const x = structuredClone(variant); fn(x); return x }
write('valid', 'region-variant-valid', 'Arcade v2 experiment patches the production profile without touching it', [variant])
write('invalid', 'region-variant-base-unknown', 'Variant of a profile that does not exist', [vmut(x => { x.baseProfileId = 'no-such-profile' })], ['variant.base-unknown'])
write('invalid', 'region-variant-path-missing', 'Patch path matches nothing (typo would silently do nothing)', [vmut(x => { x.patches[0].path = 'typologies.*.arcades.fit' })], ['variant.path-missing'])
write('invalid', 'region-variant-id-collision', 'Variant reuses the production id (its recipes would pass as production recipes)', [vmut(x => { x.id = x.baseProfileId })], ['variant.id-collision'])
write('invalid', 'region-variant-bad-fit', 'Unknown arcade fit rule', [vmut(x => { x.patches[0].value = 'always' })], ['region.unknown-arcade-fit'])

// A recipe set built from synthetic GIS must never enter a recipe dataset, even with valid provenance.
const mod = await loadRecipe()
const recipes = generate(mod, syntheticInputs(), good, loadStyle('painted-coast-v1')).slice(0, 2)
const provenance = { $type: 'AssetProvenance', id: 'prov-fixture-synthetic', assetKind: 'produced-work',
  inputs: [{ kind: 'manual', id: 'synthetic-fishing-village-v1', license: 'project-owned' }], licenseChain: ['project-owned'], outputLicense: 'project-owned',
  attribution: 'synthetic test data', tools: [{ name: 'saunter-phase04b-procedural', version: recipes[0].generator, license: 'project-owned', kind: 'deterministic' }],
  aiUsed: false, aiFields: [], createdAt: '2026-12-16', createdBy: 'scripts/phase04/make-region-fixtures.mjs' }
const set = { $type: 'BuildingRecipeSet', schemaVersion: 1, tileId: recipes[0].tileId, regionProfileId: good.id, styleProfileId: 'painted-coast-v1',
  generator: recipes[0].generator, provenanceId: provenance.id, recipes: Object.fromEntries(recipes.map(r => [r.geographicFeatureId, { $type: 'BuildingRecipe', ...r }])) }
write('invalid', 'recipe-synthetic-in-dataset', 'Recipes generated from synthetic GIS submitted as a dataset', [provenance, set], ['evidence.synthetic-in-dataset'])
console.log('region fixtures: 2 valid, 10 invalid')
