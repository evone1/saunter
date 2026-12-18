// Phase 04D-2: Asset Gate records for the street modules.
//
//   node scripts/phase04d/module-records.mjs          write the records
//   node scripts/phase04d/module-records.mjs --check  exit 1 if the written records are stale
//
// Writes one ReconstructionAsset per module (data-src/phase04/reconstruction-assets/p04d-<assetId>.json) and one
// AssetProvenance for the set (data-src/phase04/provenance/prov-p04d-street-modules-v1.json), so that
// scripts/phase04/validate.mjs checks the GLBs with the ordinary Asset Gate rules (pivot, forward, units, budget,
// normals, bytes) on top of the module Gate (scripts/phase04d/validate-modules.mjs).
// Status stays `review`: `ready` needs a reviewer (provenance.reviewedBy), which is the user's call.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectGlb } from '../phase04/validate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04d/modules/street-modules.catalog.json'), 'utf8'))
const PROV_ID = 'prov-p04d-street-modules-v1'
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex')
const generator = 'scripts/phase04d/build_street_modules.py'

const files = new Map()
files.set(`data-src/phase04/provenance/${PROV_ID}.json`, {
  $type: 'AssetProvenance',
  id: PROV_ID,
  assetKind: 'produced-work',
  inputs: [
    { kind: 'manual', id: 'design-spec:data-src/phase04d/modules/street-modules.catalog.json', license: 'project-owned' },
    { kind: 'manual', id: 'design-spec:docs/phase-04d-blender-modules.md', license: 'project-owned' },
  ],
  licenseChain: ['project-owned'],
  outputLicense: 'project-owned',
  attribution: 'Saunter project. Parametric geometry written by Claude Code (scripts/phase04d/build_street_modules.py); no images, scans, photographs or third-party models were used.',
  tools: [
    { name: 'Blender', version: '5.3.1', license: 'GPL-3.0-or-later', kind: 'deterministic',
      outputTerms: 'Files created with Blender are owned by the user and are not covered by the GPL (https://www.blender.org/about/license/).' },
    { name: 'saunter-phase04d-build-street-modules', version: `${generator} sha256 ${sha(generator)}`, license: 'project-owned', kind: 'deterministic' },
  ],
  aiUsed: false,
  createdAt: '2026-12-18',
  createdBy: `Claude Code (${generator})`,
  note: 'Forms follow regional building practice described in the module catalog (evidence: regional-template); no module is a survey of a specific real object.',
})
for (const m of cat.modules) {
  const glb = `${cat.output.dir}/${m.assetId}.glb`
  const buf = fs.readFileSync(path.join(ROOT, glb)), info = inspectGlb(buf)
  const size = info.bounds.max.map((v, i) => +(v - info.bounds.min[i]).toFixed(3))
  files.set(`data-src/phase04/reconstruction-assets/p04d-${m.assetId}.json`, {
    $type: 'ReconstructionAsset',
    assetId: `p04d-${m.assetId}`,
    method: 'procedural',
    lodClass: 'prop',
    files: { glb },
    boundsM: size,
    pivot: 'bottom-center',
    forward: '-Z',
    triangles: info.triangles,
    bytes: buf.length,
    styleProfileId: 'painted-coast-v1',
    provenanceId: PROV_ID,
    status: 'review',
  })
}

const check = process.argv.includes('--check')
let stale = 0
for (const [p, rec] of files) {
  const text = JSON.stringify(rec, null, 2) + '\n'
  const abs = path.join(ROOT, p)
  if (check) { if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== text) { stale++; console.log('STALE', p) } }
  else fs.writeFileSync(abs, text)
}
console.log(check ? (stale ? `${stale} stale` : `${files.size} records fresh`) : `${files.size} records written`)
process.exitCode = stale ? 1 : 0
