// Phase 04E E01: footprint registry and remap proposals.
//   node scripts/phase04e/feature-registry.mjs                     write data-src/phase04e/registry/liu-qiu.json
//   node scripts/phase04e/feature-registry.mjs --diff <old.json>   list buildings whose footprint changed since an older registry file
import fs from 'node:fs'
import path from 'node:path'
import { FOOTPRINT_REVISION, ROOT, loadRegistry } from './lib/registry.mjs'

const reg = loadRegistry(), i = process.argv.indexOf('--diff')
if (i > 0) {
  const old = JSON.parse(fs.readFileSync(path.resolve(process.argv[i + 1]), 'utf8')), out = { from: old.footprintRevision, to: FOOTPRINT_REVISION, geometry: [], added: [], removed: [] }
  for (const [id, [hash]] of Object.entries(old.features)) if (!reg.has(id)) out.removed.push(id); else if (reg.get(id).footprintSha256 !== hash) out.geometry.push(id)
  for (const id of reg.keys()) if (!old.features[id]) out.added.push(id)
  console.log(JSON.stringify(out, null, 1)); console.error('Splits, merges and replacements need a person: record them in a reviewed FeatureLineage.')
} else {
  const rows = [...reg.values()].sort((a, b) => a.id < b.id ? -1 : 1).map(r => `  ${JSON.stringify(r.id)}: ${JSON.stringify([r.footprintSha256, r.ownerChunkId])}`)
  const file = path.join(ROOT, 'data-src/phase04e/registry/liu-qiu.json'); fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `{\n "$type": "FeatureRegistryFile", "schemaVersion": 1, "regionId": "liu-qiu", "footprintRevision": ${JSON.stringify(FOOTPRINT_REVISION)},\n "columns": ["footprintSha256", "ownerChunkId"],\n "features": {\n${rows.join(',\n')}\n }\n}\n`)
  console.log(`${rows.length} buildings`)
}
