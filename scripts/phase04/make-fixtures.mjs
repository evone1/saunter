// Generates Phase 04B asset-gate fixtures: small GLBs plus valid / invalid record bundles.
// Usage: node scripts/phase04/make-fixtures.mjs   (rewrites data-src/phase04/fixtures/**)
import fs from 'node:fs'
import path from 'node:path'

const DIR = 'data-src/phase04/fixtures'
fs.rmSync(DIR, { recursive: true, force: true })
for (const d of ['valid', 'invalid', 'glb']) fs.mkdirSync(path.join(DIR, d), { recursive: true })

// ---------------------------------------------------------------- tiny GLB writer
function glb({ w = 6, h = 8, d = 10, offset = [0, 0, 0], normals = true, uv = true, texture = null, grid = 0 }) {
  const P = [], N = [], T = [], I = []
  const quad = (a, b, c, e, n) => { const k = P.length / 3; for (const p of [a, b, c, e]) P.push(p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]); for (let i = 0; i < 4; i++) N.push(...n); T.push(0, 0, 1, 0, 1, 1, 0, 1); I.push(k, k + 1, k + 2, k, k + 2, k + 3) }
  const x = w / 2, z = d / 2
  quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], [0, 0, 1]); quad([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], [0, 0, -1])
  quad([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], [1, 0, 0]); quad([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], [-1, 0, 0])
  quad([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], [0, 1, 0])
  // optional dense roof grid to blow a triangle budget
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    const u0 = -x + w * i / grid, u1 = -x + w * (i + 1) / grid, v0 = -z + d * j / grid, v1 = -z + d * (j + 1) / grid
    quad([u0, h + .01, v1], [u1, h + .01, v1], [u1, h + .01, v0], [u0, h + .01, v0], [0, 1, 0])
  }
  const f32 = a => Buffer.from(new Float32Array(a).buffer), u32 = a => Buffer.from(new Uint32Array(a).buffer)
  const chunks = [], views = [], accessors = []
  let offsetBytes = 0
  const push = (buf, target) => { const pad = (4 - buf.length % 4) % 4; views.push({ buffer: 0, byteOffset: offsetBytes, byteLength: buf.length, ...(target ? { target } : {}) }); chunks.push(buf, Buffer.alloc(pad)); offsetBytes += buf.length + pad; return views.length - 1 }
  const min = [0, 1, 2].map(i => Math.min(...P.filter((_, k) => k % 3 === i))), max = [0, 1, 2].map(i => Math.max(...P.filter((_, k) => k % 3 === i)))
  const attributes = {}
  accessors.push({ bufferView: push(f32(P), 34962), componentType: 5126, count: P.length / 3, type: 'VEC3', min, max }); attributes.POSITION = 0
  if (normals) { accessors.push({ bufferView: push(f32(N), 34962), componentType: 5126, count: N.length / 3, type: 'VEC3' }); attributes.NORMAL = accessors.length - 1 }
  if (uv) { accessors.push({ bufferView: push(f32(T), 34962), componentType: 5126, count: T.length / 2, type: 'VEC2' }); attributes.TEXCOORD_0 = accessors.length - 1 }
  accessors.push({ bufferView: push(u32(I), 34963), componentType: 5125, count: I.length, type: 'SCALAR' })
  const gltf = { asset: { version: '2.0', generator: 'saunter-phase04b-fixtures' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'body', mesh: 0 }],
    meshes: [{ name: 'body', primitives: [{ attributes, indices: accessors.length - 1, material: 0 }] }],
    materials: [{ name: 'wall', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.86, 0.8, 1], ...(texture ? { baseColorTexture: { index: 0 } } : {}) } }],
    accessors, bufferViews: views, buffers: [{ byteLength: offsetBytes }] }
  if (texture === 'embedded') {
    // 1x1 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
    gltf.images = [{ bufferView: push(png), mimeType: 'image/png' }]; gltf.textures = [{ source: 0 }]; gltf.buffers[0].byteLength = offsetBytes
  } else if (texture === 'external') { gltf.images = [{ uri: 'textures/missing-wall.png' }]; gltf.textures = [{ source: 0 }] }
  else if (texture === 'dangling') { gltf.textures = [{ source: 3 }]; gltf.images = [] }
  let json = Buffer.from(JSON.stringify(gltf)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)])
  const bin = Buffer.concat(chunks)
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  const file = Buffer.concat([header, jh, json, bh, bin])
  return { file, triangles: I.length / 3, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] }
}
const glbs = {}
const writeGlb = (name, opts) => { const g = glb(opts); fs.writeFileSync(path.join(DIR, 'glb', `${name}.glb`), g.file); glbs[name] = g; return g }
writeGlb('good-building', { texture: 'embedded' })
writeGlb('good-building-lod1', { texture: 'embedded' })
writeGlb('landmark-too-dense', { w: 14, h: 9, d: 20, grid: 175 })   // > 60k tris
writeGlb('no-normals', { normals: false })
writeGlb('textured-no-uv', { uv: false, texture: 'embedded' })
writeGlb('external-texture', { texture: 'external' })
writeGlb('dangling-texture', { texture: 'dangling' })
writeGlb('centimetres', { w: 600, h: 800, d: 1000 })
writeGlb('pivot-offset', { offset: [4, 2.5, 0] })
writeGlb('rotated-90', { w: 10, d: 6 })
fs.writeFileSync(path.join(DIR, 'glb', 'not-a-glb.glb'), Buffer.from('this is not a binary glTF'))

// ---------------------------------------------------------------- records
const now = '2026-12-16'
const prov = (id, over = {}) => ({ $type: 'AssetProvenance', id, inputs: [{ kind: 'gis', id: 'osm-2026-12-09', license: 'ODbL-1.0' }, { kind: 'manual', id: 'phase04b-modeling', license: 'project-owned' }],
  licenseChain: ['ODbL-1.0', 'project-owned'], outputLicense: 'project-owned', attribution: '© OpenStreetMap contributors (ODbL)',
  tools: [{ name: 'saunter-phase04b-procedural', version: '1', license: 'project-owned', kind: 'deterministic' }], aiUsed: false, createdAt: now, createdBy: 'phase04b-fixtures', reviewedBy: 'fixture-reviewer', reviewedAt: now, ...over })
const asset = (assetId, glbName, over = {}) => ({ $type: 'ReconstructionAsset', assetId, method: 'procedural', lodClass: 'building',
  files: { glb: `data-src/phase04/fixtures/glb/${glbName}.glb`, textures: [] }, boundsM: glbs[glbName]?.size.map(v => +v.toFixed(2)) ?? [6, 8, 10],
  pivot: 'bottom-center', forward: '-Z', triangles: glbs[glbName]?.triangles ?? 0, bytes: glbs[glbName]?.file.length ?? 0, styleProfileId: 'painted-coast-v1', provenanceId: 'prov-fixture', status: 'ready', ...over })
const recipeSet = (recipes, provenanceId = 'prov-fixture') => ({ $type: 'BuildingRecipeSet', schemaVersion: 1, tileId: '3826-E186000-N2472000', regionProfileId: 'taiwan-subtropical-island-v1',
  styleProfileId: 'painted-coast-v1', generator: 'saunter-phase04b-procedural-v1', provenanceId, recipes })
const claim = (value, kind = 'regional-template', reference) => ({ value, evidence: { kind, ...(reference ? { reference } : {}) } })
const recipe = (id, over = {}) => ({ $type: 'BuildingRecipe', schemaVersion: 1, geographicFeatureId: `osm:way:${id}`, tileId: '3826-E186000-N2472000', regionProfileId: 'taiwan-subtropical-island-v1',
  styleProfileId: 'painted-coast-v1', seed: 1234, generator: 'saunter-phase04b-procedural-v1', module: 'townhouse', footprint: claim('osm', 'gis', 'osm-2026-12-09'),
  typology: claim('street-house', 'data-inferred'), storeys: claim(3), roof: claim('flat-parapet'), palette: claim({ wall: '#efe6d6' }), ...over })
const bundle = (name, expect, codes, records, note) => fs.writeFileSync(path.join(DIR, expect === 'pass' ? 'valid' : 'invalid', `${name}.json`),
  JSON.stringify({ $type: 'Bundle', note, expect, expectCodes: codes, records }, null, 2) + '\n')

// valid
bundle('procedural-building', 'pass', [], [prov('prov-fixture'), asset('fx-good', 'good-building', { files: { glb: 'data-src/phase04/fixtures/glb/good-building.glb', lod: [{ path: 'data-src/phase04/fixtures/glb/good-building-lod1.glb', maxDistanceM: 200, triangles: 10 }] } })], 'OSM + project modelling, budgets met, embedded texture.')
bundle('cc-by-sa-photo-calibrated', 'pass', [], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'commons:File:Example.jpg', license: 'CC-BY-SA-4.0', privacy: 'blurred', allowsAIProcessing: 'yes' }, { kind: 'gis', id: 'osm-2026-12-09', license: 'ODbL-1.0' }],
  licenseChain: ['CC-BY-SA-4.0', 'ODbL-1.0'], outputLicense: 'CC-BY-SA-4.0', attribution: 'Photo: Example (CC BY-SA 4.0); © OpenStreetMap contributors' }), asset('fx-sa', 'good-building', { method: 'photo-calibrated' })], 'ShareAlike input, output stays CC BY-SA 4.0.')
bundle('ai-estimated-labelled', 'pass', [], [prov('prov-fixture', { aiUsed: true, aiFields: ['storeys'], tools: [{ name: 'depth-anything-v2-small', version: '2', license: 'Apache-2.0', weightsLicense: 'Apache-2.0', outputTerms: 'Apache-2.0' }] }),
  recipeSet({ 'osm:way:1': recipe(1, { storeys: claim(3, 'ai-estimated') }) })], 'AI-estimated storeys stay labelled ai-estimated.')
bundle('recipe-set-regional', 'pass', [], [prov('prov-fixture'), recipeSet({ 'osm:way:1': recipe(1), 'osm:way:2': recipe(2) })], 'Plain procedural recipes.')

// invalid (each must be blocked with the listed code)
const inv = (name, codes, records, note) => bundle(name, 'block', codes, records, note)
inv('license-nc-input', ['license.input-blocked'], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'flickr:123', license: 'CC-BY-NC-4.0', privacy: 'blurred', allowsAIProcessing: 'yes' }], licenseChain: ['CC-BY-NC-4.0'] }), asset('fx-nc', 'good-building')], 'Non-commercial photo.')
inv('license-unknown-input', ['license.input-blocked'], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'web:found.jpg', license: 'unknown', privacy: 'blurred' }], licenseChain: ['unknown'] }), asset('fx-unknown', 'good-building')], 'Unknown licence.')
inv('google-street-view', ['license.input-blocked'], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'gsv-screenshot-01', license: 'Google Street View screenshot', privacy: 'blurred' }], licenseChain: ['Google Street View screenshot'] }), asset('fx-gsv', 'good-building')], 'Street View screenshots are never allowed.')
inv('sharealike-relicensed', ['license.sharealike'], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'commons:File:X.jpg', license: 'CC-BY-SA-4.0', privacy: 'blurred', allowsAIProcessing: 'yes' }], licenseChain: ['CC-BY-SA-4.0'], outputLicense: 'project-owned' }), asset('fx-sa-bad', 'good-building')], 'SA input cannot be closed.')
inv('attribution-missing', ['license.attribution-missing'], [prov('prov-fixture', { attribution: '' }), asset('fx-attr', 'good-building')], 'ODbL requires attribution.')
inv('tool-code-mit-weights-nc', ['license.tool-output-terms'], [prov('prov-fixture', { aiUsed: true, aiFields: ['texture'], tools: [{ name: 'some-diffusion-model', version: '1', license: 'MIT', weightsLicense: 'CC-BY-NC-4.0' }] }), asset('fx-tool', 'good-building')], 'Code MIT does not clear NC weights.')
inv('tool-output-terms-missing', ['license.tool-output-terms-missing'], [prov('prov-fixture', { aiUsed: true, aiFields: ['texture'], tools: [{ name: 'diffusion-xl', version: '1', license: 'Apache-2.0' }] }), asset('fx-tool2', 'good-building')], 'AI tool without output terms.')
inv('privacy-raw-photo', ['privacy.unchecked'], [prov('prov-fixture', { inputs: [{ kind: 'image', id: 'user:IMG_0001', license: 'user-owned-with-consent', privacy: 'raw' }], licenseChain: ['user-owned-with-consent'] }), asset('fx-privacy', 'good-building')], 'Faces/plates not blurred.')
inv('ai-processing-not-allowed', ['license.ai-processing'], [prov('prov-fixture', { aiUsed: true, aiFields: ['texture'], inputs: [{ kind: 'image', id: 'commons:File:Y.jpg', license: 'CC-BY-4.0', privacy: 'blurred', allowsAIProcessing: 'unclear' }], licenseChain: ['CC-BY-4.0'], outputLicense: 'CC-BY-4.0', tools: [{ name: 'local-sd', version: '1', license: 'MIT', weightsLicense: 'CreativeML-OpenRAIL-M', outputTerms: 'OpenRAIL-M use restrictions, commercial ok' }] }), asset('fx-ai', 'good-building')], 'Image AI-processing permission unclear.')
inv('ai-promoted-to-measured', ['evidence.ai-promoted'], [prov('prov-fixture', { aiUsed: true, aiFields: ['storeys'], tools: [{ name: 'depth-anything-v2-small', version: '2', license: 'Apache-2.0', outputTerms: 'Apache-2.0' }] }),
  recipeSet({ 'osm:way:1': recipe(1, { storeys: claim(4, 'measured', 'depth-run-7') }) })], 'AI output relabelled as measured.')
inv('auto-promotion', ['evidence.auto-promoted'], [prov('prov-fixture'), { ...recipeSet({ 'osm:way:1': recipe(1, { storeys: claim(4, 'measured') }) }), $previous: recipeSet({ 'osm:way:1': recipe(1, { storeys: claim(4, 'ai-estimated') }) }) }], 'ai-estimated silently became measured.')
inv('measured-without-reference', ['evidence.unreferenced'], [prov('prov-fixture'), recipeSet({ 'osm:way:1': recipe(1, { storeys: claim(4, 'measured') }) })], 'Measured needs a reference.')
inv('budget-landmark-triangles', ['budget.triangles'], [prov('prov-fixture'), asset('fx-dense', 'landmark-too-dense', { lodClass: 'landmark' })], 'Landmark LOD0 > 60k triangles.')
inv('budget-lod1', ['budget.triangles'], [prov('prov-fixture'), asset('fx-lod1', 'good-building', { lodClass: 'landmark', files: { glb: 'data-src/phase04/fixtures/glb/good-building.glb', lod: [{ path: 'data-src/phase04/fixtures/glb/landmark-too-dense.glb', maxDistanceM: 250, triangles: glbs['landmark-too-dense'].triangles }] } })], 'Landmark LOD1 > 10k.')
inv('budget-bytes', ['budget.bytes'], [prov('prov-fixture'), asset('fx-bytes', 'landmark-too-dense', { lodClass: 'prop', triangles: glbs['landmark-too-dense'].triangles })], 'Prop GLB over 1 MiB.')
inv('missing-normals', ['geometry.normals'], [prov('prov-fixture'), asset('fx-normals', 'no-normals')], 'No NORMAL attribute.')
inv('textured-without-uv', ['geometry.uv'], [prov('prov-fixture'), asset('fx-uv', 'textured-no-uv')], 'Texture but no TEXCOORD_0.')
inv('external-texture', ['texture.missing'], [prov('prov-fixture'), asset('fx-ext', 'external-texture')], 'GLB references an external image.')
inv('dangling-texture', ['texture.missing'], [prov('prov-fixture'), asset('fx-dangling', 'dangling-texture')], 'Texture points to a missing image.')
inv('units-centimetres', ['geometry.units'], [prov('prov-fixture'), asset('fx-cm', 'centimetres', { lodClass: 'landmark' })], 'Exported in centimetres.')
inv('pivot-offset', ['geometry.pivot'], [prov('prov-fixture'), asset('fx-pivot', 'pivot-offset')], 'Pivot not bottom-centre.')
inv('orientation-rotated', ['geometry.orientation'], [prov('prov-fixture'), asset('fx-rot', 'rotated-90', { boundsM: [6, 8, 10] })], 'Model is rotated 90° (forward not -Z).')
inv('declared-forward-wrong', ['geometry.forward-declared'], [prov('prov-fixture'), asset('fx-fwd', 'good-building', { forward: '+X' })], 'Declared forward axis wrong.')
inv('not-a-glb', ['glb.invalid'], [prov('prov-fixture'), asset('fx-bad', 'not-a-glb')], 'Corrupt GLB.')
inv('missing-file', ['file.missing'], [prov('prov-fixture'), asset('fx-missing', 'does-not-exist')], 'GLB path missing.')
inv('provenance-missing', ['provenance.unknown'], [asset('fx-noprov', 'good-building', { provenanceId: 'prov-nowhere' })], 'No provenance record.')
inv('duplicate-asset-id', ['id.duplicate'], [prov('prov-fixture'), asset('fx-dup', 'good-building'), asset('fx-dup', 'good-building')], 'Two assets share an id.')
inv('ready-without-review', ['review.missing'], [prov('prov-fixture', { reviewedBy: undefined }), asset('fx-review', 'good-building')], 'Shipping without human review.')
inv('triangle-count-mismatch', ['record.triangles-mismatch'], [prov('prov-fixture'), asset('fx-tri', 'good-building', { triangles: 9000 })], 'Record lies about triangles.')
inv('schema-bad-override', ['schema'], [{ $type: 'BuildingOverride', groupIds: ['way 12'], collision: 'mesh', scale3: [1, 0, 1] }], 'Malformed BuildingOverride.')
inv('schema-bad-region', ['schema'], [{ $type: 'RegionProfile', schemaVersion: 1, id: 'Bad Id', label: 'x', evidenceDefault: 'measured', sources: [], storeyHeightM: [3], groundStoreyHeightM: [3, 4], palettes: { wall: [{ value: 'white', weight: 1 }] }, typologyRules: [], typologies: {} }], 'Malformed RegionProfile.')
console.log('fixtures written:', fs.readdirSync(path.join(DIR, 'valid')).length, 'valid,', fs.readdirSync(path.join(DIR, 'invalid')).length, 'invalid,', Object.keys(glbs).length + 1, 'GLBs')

// Phase 04C-A: TextureAsset fixtures live in the same folders (the rmSync above removed them)
await import('./make-texture-fixtures.mjs')
await import('./make-chunk-fixtures.mjs')
await import('./make-region-fixtures.mjs')
