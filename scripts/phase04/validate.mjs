// Phase 04B data validator and asset gate.
//
//   node scripts/phase04/validate.mjs                 validate everything under data-src/phase04 (fixtures excluded)
//   node scripts/phase04/validate.mjs <file|dir> ...  validate given JSON records / bundles / GLBs
//   --json                                            machine-readable report
//
// Exit code 1 when any record is BLOCKED. Library use: import { validateBundle, inspectGlb } from this file.
// No third-party dependencies: a JSON Schema (2020-12 subset) checker, a GLB reader and the gate rules.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/schemas/phase04.schema.json'), 'utf8'))
export const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/policy/license-policy.json'), 'utf8'))

// ---------------------------------------------------------------- JSON Schema subset
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
function checkSchema(value, schema, at, out) {
  if (schema.$ref) return checkSchema(value, SCHEMA.$defs[schema.$ref.split('/').pop()], at, out)
  if (schema.const !== undefined && value !== schema.const) return out.push(`${at}: expected ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.some(e => e === value)) return out.push(`${at}: ${JSON.stringify(value)} not in [${schema.enum.join(', ')}]`)
  if (schema.type) {
    const types = [].concat(schema.type), t = typeOf(value)
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return out.push(`${at}: expected ${types.join('|')}, got ${t}`)
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${at}: ${value} < ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${at}: ${value} > ${schema.maximum}`)
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) out.push(`${at}: ${value} <= ${schema.exclusiveMinimum}`)
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) out.push(`${at}: ${value} >= ${schema.exclusiveMaximum}`)
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at}: "${value}" does not match ${schema.pattern}`)
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${at}: fewer than ${schema.minItems} items`)
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at}: more than ${schema.maxItems} items`)
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) out.push(`${at}: duplicate items`)
    if (schema.items) value.forEach((v, i) => checkSchema(v, schema.items, `${at}[${i}]`, out))
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at}: missing required "${k}"`)
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) checkSchema(v, schema.properties[k], `${at}.${k}`, out)
      else if (schema.additionalProperties === false) out.push(`${at}: unknown property "${k}"`)
      else if (typeof schema.additionalProperties === 'object') checkSchema(v, schema.additionalProperties, `${at}.${k}`, out)
    }
  }
}
export function schemaErrors(record, type) {
  const def = SCHEMA.$defs[type]
  if (!def) return [`no schema for type "${type}"`]
  const out = []; checkSchema(record, def, type, out); return out
}

// ---------------------------------------------------------------- GLB inspection
const COMPONENTS = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
export function inspectGlb(buffer) {
  const r = { ok: false, errors: [], bytes: buffer.length }
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== 0x46546c67) { r.errors.push('not a GLB (bad magic)'); return r }
  if (buffer.readUInt32LE(4) !== 2) r.errors.push(`glTF version ${buffer.readUInt32LE(4)} (need 2)`)
  const len = buffer.readUInt32LE(8)
  if (len !== buffer.length) r.errors.push(`header length ${len} != file length ${buffer.length}`)
  const jsonLen = buffer.readUInt32LE(12)
  if (buffer.readUInt32LE(16) !== 0x4e4f534a) { r.errors.push('first chunk is not JSON'); return r }
  let gltf
  try { gltf = JSON.parse(buffer.subarray(20, 20 + jsonLen).toString('utf8')) } catch (e) { r.errors.push('JSON chunk does not parse'); return r }
  r.gltf = gltf
  const acc = gltf.accessors ?? []
  let triangles = 0, primitives = 0, noNormals = 0, noUv = 0
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const textured = new Set()
  for (const mesh of gltf.meshes ?? []) for (const p of mesh.primitives ?? []) {
    primitives++
    const mode = p.mode ?? 4
    const pos = acc[p.attributes?.POSITION]
    if (!pos) { r.errors.push(`mesh "${mesh.name ?? '?'}" primitive without POSITION`); continue }
    const count = p.indices !== undefined ? acc[p.indices]?.count ?? 0 : pos.count
    if (mode === 4) triangles += Math.floor(count / 3)
    else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2)
    if (!('NORMAL' in (p.attributes ?? {}))) noNormals++
    const mat = gltf.materials?.[p.material]
    const texIndex = mat?.pbrMetallicRoughness?.baseColorTexture?.index
    if (texIndex !== undefined) { textured.add(texIndex); if (!('TEXCOORD_0' in p.attributes)) noUv++ }
    if (pos.min && pos.max) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], pos.min[i]); max[i] = Math.max(max[i], pos.max[i]) }
    else r.errors.push('POSITION accessor without min/max')
  }
  // textures -> images -> bufferView or uri
  const missingTextures = []
  for (const t of textured) {
    const tex = gltf.textures?.[t], img = gltf.images?.[tex?.source]
    if (!tex || !img) missingTextures.push(`texture ${t}`)
    else if (img.bufferView === undefined && !img.uri) missingTextures.push(`image ${tex.source} has neither bufferView nor uri`)
    else if (img.uri && !img.uri.startsWith('data:')) missingTextures.push(`image ${tex.source} references external "${img.uri}" (GLB must be self-contained)`)
  }
  // nodes with transforms on the root are fine; record node name duplicates
  const names = (gltf.nodes ?? []).map(n => n.name).filter(Boolean)
  const dupNames = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))]
  Object.assign(r, { ok: r.errors.length === 0, triangles, primitives, primitivesWithoutNormals: noNormals, texturedWithoutUv: noUv,
    missingTextures, duplicateNodeNames: dupNames, bounds: { min, max }, extras: gltf.asset?.extras ?? {} })
  return r
}

// ---------------------------------------------------------------- gate rules
const tokens = s => String(s ?? '').split(/[-_ /:,()]+/)
function blockedBy(license, patterns) {
  const lower = String(license ?? '').toLowerCase()
  if (!license) return 'missing'
  return patterns.find(p => (p === p.toUpperCase() && p.length <= 3) ? tokens(license).includes(p) : lower.includes(p.toLowerCase()))
}
const issue = (list, level, code, message) => list.push({ level, code, message })

function gateProvenance(p, ctx, out) {
  const P = POLICY
  for (const input of p.inputs ?? []) {
    const bad = blockedBy(input.license, P.inputLicenses.blockedPatterns)
    if (bad) issue(out, 'block', 'license.input-blocked', `${p.id}: input ${input.id} licence "${input.license}" is blocked (${bad})`)
    else if (!P.inputLicenses.allowed.includes(input.license)) issue(out, 'block', 'license.input-unlisted', `${p.id}: input ${input.id} licence "${input.license}" is not in the allow-list`)
    if (input.kind === 'image') {
      if (!P.privacy.imageInputsMustBe.includes(input.privacy ?? 'raw')) issue(out, 'block', 'privacy.unchecked', `${p.id}: image ${input.id} privacy "${input.privacy ?? 'unset'}" (must be blurred/cropped)`)
      if (p.aiUsed && input.allowsAIProcessing !== 'yes') issue(out, 'block', 'license.ai-processing', `${p.id}: image ${input.id} does not allow AI processing (${input.allowsAIProcessing ?? 'unset'})`)
    }
    if (P.inputLicenses.attributionRequired.includes(input.license) && !(p.attribution ?? '').trim()) issue(out, 'block', 'license.attribution-missing', `${p.id}: ${input.license} requires attribution`)
  }
  if (!P.outputLicenses.includes(p.outputLicense)) issue(out, 'block', 'license.output-invalid', `${p.id}: output licence "${p.outputLicense}" not allowed`)
  for (const input of p.inputs ?? []) {
    const compat = P.shareAlikeCompatible[input.license]
    // ODbL share-alike binds derived databases; produced works (geometry, renders) only need the attribution notice
    const producedWork = input.license === 'ODbL-1.0' && ctx.assetKind !== 'database'
    if (compat && !producedWork && !compat.includes(p.outputLicense)) issue(out, 'block', 'license.sharealike', `${p.id}: ShareAlike input ${input.id} (${input.license}) cannot become "${p.outputLicense}"`)
    if (input.license === 'ODbL-1.0' && p.outputLicense === 'project-owned' && ctx.assetKind === 'database') issue(out, 'block', 'license.sharealike', `${p.id}: ODbL-derived database must stay ODbL`)
  }
  // licenseChain must cover every input licence
  for (const input of p.inputs ?? []) if (!(p.licenseChain ?? []).includes(input.license)) issue(out, 'block', 'license.chain-incomplete', `${p.id}: licenseChain does not list ${input.license}`)
  for (const t of p.tools ?? []) {
    // the tool's own (code) licence is informational; what ships depends on output terms / weights licence
    const terms = t.outputTerms ?? (t.weightsLicense ? `weights ${t.weightsLicense}` : undefined)
    if (p.aiUsed && t.kind !== 'deterministic' && terms === undefined && /model|diffusion|ai|sam|depth|clip|llm|gpt/i.test(t.name)) issue(out, 'block', 'license.tool-output-terms-missing', `${p.id}: AI tool ${t.name} has a code licence (${t.license}) but no outputTerms/weightsLicense`)
    const bad = terms && blockedBy(terms, POLICY.toolOutputTerms.blockedPatterns)
    if (bad) issue(out, 'block', 'license.tool-output-terms', `${p.id}: ${t.name} output terms "${terms}" (${bad}) — code licence ${t.license} does not clear outputs`)
  }
  if (p.aiUsed && !(p.aiFields ?? []).length) issue(out, 'block', 'evidence.ai-fields-missing', `${p.id}: aiUsed but aiFields is empty`)
}

function walkClaims(obj, at, cb) {
  if (!obj || typeof obj !== 'object') return
  if ('value' in obj && obj.evidence && typeof obj.evidence === 'object') cb(at, obj)
  for (const [k, v] of Object.entries(obj)) if (v && typeof v === 'object' && k !== 'evidence') walkClaims(v, `${at}.${k}`, cb)
}
function gateEvidence(record, type, ctx, out) {
  const aiFields = new Set(ctx.provenance?.aiFields ?? [])
  const prev = ctx.previous
  walkClaims(record, type, (at, claim) => {
    const field = at.split('.').slice(1).join('.')
    const kind = claim.evidence.kind
    if ((kind === 'measured' || kind === 'photo-checked') && !claim.evidence.reference) issue(out, 'block', 'evidence.unreferenced', `${at}: "${kind}" without evidence.reference`)
    if (aiFields.has(field) && kind !== 'ai-estimated') issue(out, 'block', 'evidence.ai-promoted', `${at}: field produced by AI (provenance.aiFields) is labelled "${kind}", must stay ai-estimated`)
    if (prev) {
      const before = field.split('.').reduce((o, k) => o?.[k], prev)?.evidence?.kind
      const forbidden = POLICY.evidence.neverAutoPromote[before]
      if (forbidden?.includes(kind) && !claim.evidence.reference) issue(out, 'block', 'evidence.auto-promoted', `${at}: "${before}" -> "${kind}" without a new reference`)
    }
  })
}

function gateAsset(asset, ctx, out) {
  const budget = POLICY.budgets[asset.lodClass ?? 'building']
  const g = POLICY.geometry
  if (!asset.provenanceId) issue(out, 'block', 'provenance.missing', `${asset.assetId}: no provenanceId`)
  else if (!ctx.provenanceById.has(asset.provenanceId)) issue(out, 'block', 'provenance.unknown', `${asset.assetId}: provenance ${asset.provenanceId} not found`)
  if (asset.method === 'ai-image-to-3d' && !(asset.aiEstimatedRegions ?? []).length) issue(out, 'block', 'evidence.ai-regions-missing', `${asset.assetId}: AI image-to-3D without aiEstimatedRegions`)
  if (asset.pivot !== g.pivot) issue(out, 'block', 'geometry.pivot-declared', `${asset.assetId}: pivot "${asset.pivot}" (need ${g.pivot})`)
  if (asset.forward !== g.forward) issue(out, 'block', 'geometry.forward-declared', `${asset.assetId}: forward "${asset.forward}" (need ${g.forward})`)
  const glbs = [{ path: asset.files?.glb, lod: 0 }, ...(asset.files?.lod ?? []).map((l, i) => ({ path: l.path, lod: i + 1, declared: l.triangles }))]
  for (const { path: p, lod, declared } of glbs) {
    if (!p) continue
    const file = ctx.resolve(p)
    if (!file || !fs.existsSync(file)) { issue(out, 'block', 'file.missing', `${asset.assetId}: ${p} not found`); continue }
    const buf = fs.readFileSync(file), info = inspectGlb(buf)
    for (const e of info.errors) issue(out, 'block', 'glb.invalid', `${asset.assetId} ${p}: ${e}`)
    if (!info.ok && !info.gltf) continue
    const limit = lod === 0 ? budget.lod0Triangles : budget.lod1Triangles
    if (info.triangles > limit) issue(out, 'block', 'budget.triangles', `${asset.assetId} LOD${lod}: ${info.triangles} tris > ${limit}`)
    if (lod === 0 && info.bytes > budget.glbBytes) issue(out, 'block', 'budget.bytes', `${asset.assetId}: ${info.bytes} bytes > ${budget.glbBytes}`)
    if (lod === 0 && asset.triangles !== undefined && Math.abs(asset.triangles - info.triangles) > Math.max(10, info.triangles * .02)) issue(out, 'block', 'record.triangles-mismatch', `${asset.assetId}: record says ${asset.triangles} tris, GLB has ${info.triangles}`)
    if (declared !== undefined && Math.abs(declared - info.triangles) > Math.max(10, info.triangles * .02)) issue(out, 'block', 'record.triangles-mismatch', `${asset.assetId} LOD${lod}: declared ${declared}, GLB has ${info.triangles}`)
    if (info.primitivesWithoutNormals) issue(out, 'block', 'geometry.normals', `${asset.assetId} ${p}: ${info.primitivesWithoutNormals} primitive(s) without NORMAL`)
    if (info.texturedWithoutUv) issue(out, 'block', 'geometry.uv', `${asset.assetId} ${p}: textured primitive(s) without TEXCOORD_0`)
    for (const m of info.missingTextures) issue(out, 'block', 'texture.missing', `${asset.assetId} ${p}: ${m}`)
    if (info.duplicateNodeNames.length) issue(out, 'warn', 'glb.duplicate-node-names', `${asset.assetId} ${p}: duplicate node names ${info.duplicateNodeNames.join(', ')}`)
    const { min, max } = info.bounds, size = max.map((v, i) => v - min[i])
    if (size.some(s => !Number.isFinite(s))) continue
    const extent = Math.max(...size)
    if (extent > g.maxExtentM) issue(out, 'block', 'geometry.units', `${asset.assetId} ${p}: extent ${extent.toFixed(1)} m > ${g.maxExtentM} m (centimetres or wrong units?)`)
    if (extent < g.minExtentM) issue(out, 'block', 'geometry.units', `${asset.assetId} ${p}: extent ${extent} m is implausibly small`)
    const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2
    if (Math.abs(min[1]) > g.pivotToleranceM || Math.hypot(cx, cz) > Math.max(g.pivotToleranceM, extent * .05)) issue(out, 'block', 'geometry.pivot', `${asset.assetId} ${p}: pivot not bottom-centre (minY ${min[1].toFixed(2)}, centre ${cx.toFixed(2)},${cz.toFixed(2)})`)
    if (asset.boundsM && lod === 0) {
      const [w, h, d] = asset.boundsM
      if (Math.abs(size[0] - w) > .5 + w * .05 || Math.abs(size[1] - h) > .5 + h * .05 || Math.abs(size[2] - d) > .5 + d * .05) {
        const swapped = Math.abs(size[0] - d) < .5 + d * .05 && Math.abs(size[2] - w) < .5 + w * .05
        issue(out, 'block', swapped ? 'geometry.orientation' : 'record.bounds-mismatch', `${asset.assetId}: GLB size ${size.map(s => s.toFixed(2)).join('x')} vs record ${asset.boundsM.join('x')}${swapped ? ' (rotated 90°: forward axis is not -Z)' : ''}`)
      }
    }
  }
  if (asset.status === 'ready') {
    const prov = ctx.provenanceById.get(asset.provenanceId)
    if (prov && !prov.reviewedBy) issue(out, 'block', 'review.missing', `${asset.assetId}: status ready but provenance ${prov.id} has no reviewedBy`)
  }
}

// ---------------------------------------------------------------- bundles
const FOLDER_TYPES = { 'region-profiles': 'RegionProfile', 'style-profiles': 'StyleProfile', provenance: 'AssetProvenance', 'reconstruction-assets': 'ReconstructionAsset',
  'scene-objects': 'SceneObject', 'street-segments': 'StreetSegment', observations: 'SemanticObservation', 'camera-poses': 'CameraPose', images: 'StreetImageRecord',
  chunks: 'SceneChunk', 'building-appearances': 'BuildingRecipeSet' }

/** records: [{type, record, source, previous?}] ; resolve(path) -> absolute file path */
export function validateBundle(records, resolve = p => path.resolve(ROOT, p)) {
  const results = []
  const provenanceById = new Map(records.filter(r => r.type === 'AssetProvenance').map(r => [r.record.id, r.record]))
  const ids = new Map()
  for (const { type, record, source, previous } of records) {
    const out = []
    for (const e of schemaErrors(record, type)) issue(out, 'block', 'schema', e)
    const id = record.id ?? record.assetId ?? record.geographicFeatureId ?? record.chunkId ?? record.tileId
    const idKey = `${type}:${id}`
    if (id !== undefined) { if (ids.has(idKey)) issue(out, 'block', 'id.duplicate', `${type} id "${id}" also in ${ids.get(idKey)}`); else ids.set(idKey, source) }
    if (type === 'AssetProvenance') gateProvenance(record, { assetKind: record.assetKind }, out)
    if (type === 'ReconstructionAsset') gateAsset(record, { provenanceById, resolve }, out)
    if (type === 'BuildingRecipeSet') {
      const prov = provenanceById.get(record.provenanceId)
      if (!prov) issue(out, 'block', 'provenance.unknown', `recipe set ${record.tileId}: provenance ${record.provenanceId} not found`)
      for (const [fid, recipe] of Object.entries(record.recipes ?? {})) {
        if (recipe.geographicFeatureId !== fid) issue(out, 'block', 'id.mismatch', `recipe key ${fid} != ${recipe.geographicFeatureId}`)
        gateEvidence(recipe, `BuildingRecipe[${fid}]`, { provenance: prov, previous: previous?.recipes?.[fid] }, out)
      }
    }
    if (['ReconstructionAsset', 'SceneObject', 'BuildingRecipe'].includes(type)) gateEvidence(record, type, { provenance: provenanceById.get(record.provenanceId), previous }, out)
    results.push({ type, id, source, issues: out, blocked: out.some(i => i.level === 'block') })
  }
  return results
}

export function loadPath(target, list = [], options = {}) {
  const stat = fs.statSync(target)
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target).sort()) {
      if (options.skipFixtures && name === 'fixtures') continue
      if (['schemas', 'policy'].includes(name)) continue
      loadPath(path.join(target, name), list, options)
    }
    return list
  }
  if (!target.endsWith('.json')) return list
  const json = JSON.parse(fs.readFileSync(target, 'utf8'))
  const items = json.$type === 'Bundle' ? json.records : [json]
  for (const record of items) {
    const folder = path.basename(path.dirname(target))
    const type = record.$type ?? FOLDER_TYPES[folder]
    if (!type) continue
    const { $previous, ...clean } = record
    list.push({ type, record: type === 'Bundle' ? clean : clean, source: path.relative(ROOT, target).replaceAll('\\', '/'), previous: $previous })
  }
  return list
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), asJson = args.includes('--json')
  const targets = args.filter(a => !a.startsWith('--'))
  const records = []
  for (const t of targets.length ? targets : ['data-src/phase04']) loadPath(path.resolve(ROOT, t), records, { skipFixtures: !t.includes('fixtures') })
  const results = validateBundle(records)
  if (asJson) console.log(JSON.stringify(results, null, 2))
  else {
    for (const r of results) {
      console.log(`${r.blocked ? 'BLOCK' : 'PASS '} ${r.type} ${r.id ?? ''} (${r.source})`)
      for (const i of r.issues) console.log(`   ${i.level === 'block' ? '✗' : '!'} [${i.code}] ${i.message}`)
    }
    const blocked = results.filter(r => r.blocked).length
    console.log(`\n${results.length} record(s), ${blocked} blocked`)
  }
  process.exitCode = results.some(r => r.blocked) ? 1 : 0
}
