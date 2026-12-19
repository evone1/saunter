// Phase 04B data validator and asset gate.
//
//   node scripts/phase04/validate.mjs                 validate everything under data-src/phase04 (fixtures excluded)
//   node scripts/phase04/validate.mjs <file|dir> ...  validate given JSON records / bundles / GLBs
//   --json                                            machine-readable report
//
// Exit code 1 when any record is BLOCKED. Library use: import { validateBundle, inspectGlb } from this file.
// No third-party dependencies: a JSON Schema (2020-12 subset) checker, a GLB reader and the gate rules.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/schemas/phase04.schema.json'), 'utf8'))
export const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/policy/license-policy.json'), 'utf8'))

// ---------------------------------------------------------------- JSON Schema subset
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
// `defs` lets other phases (scripts/phase04e) reuse the checker with their own schema file.
export function checkSchema(value, schema, at, out, defs = SCHEMA.$defs) {
  if (schema.$ref) return checkSchema(value, defs[schema.$ref.split('/').pop()], at, out, defs)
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
    if (schema.items) value.forEach((v, i) => checkSchema(v, schema.items, `${at}[${i}]`, out, defs))
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at}: missing required "${k}"`)
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) checkSchema(v, schema.properties[k], `${at}.${k}`, out, defs)
      else if (schema.additionalProperties === false) out.push(`${at}: unknown property "${k}"`)
      else if (typeof schema.additionalProperties === 'object') checkSchema(v, schema.additionalProperties, `${at}.${k}`, out, defs)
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

// 04C-C: a RegionProfile must be usable by the generic recipe generator without silent fallbacks.
const RULE_KEYS = ['tags', 'poiKinds', 'areaM2', 'frontageMaxM', 'partyWalls']
const ROOF_KINDS = ['flat-parapet', 'flat-addition', 'gabled-tile', 'hipped-tile', 'shed-metal', 'gabled-metal', 'temple-swallowtail', 'temple-canopy']
const BASE_PALETTES = ['wall', 'trim', 'plinth', 'door', 'shutter', 'tileRoof', 'awning', 'tank', 'metalRoof']
function gateRegionProfile(region, out) {
  const types = region.typologies ?? {}, rules = region.typologyRules ?? []
  if (!rules.some(r => r.when && !Object.keys(r.when).length)) issue(out, 'block', 'region.no-fallback', `${region.id}: no catch-all rule (when: {})`)
  for (const r of rules) {
    if (!types[r.typology]) issue(out, 'block', 'region.unknown-typology', `${region.id}: rule -> "${r.typology}" is not defined`)
    for (const k of Object.keys(r.when ?? {})) if (!RULE_KEYS.includes(k)) issue(out, 'block', 'region.unknown-condition', `${region.id}: rule "${r.typology}" has unknown condition "${k}" (ignored by the generator)`)
  }
  const used = new Set(rules.map(r => r.typology))
  for (const id of Object.keys(types)) if (!used.has(id)) issue(out, 'warn', 'region.unused-typology', `${region.id}: typology "${id}" is never selected`)
  const need = new Set(BASE_PALETTES)
  for (const [id, t] of Object.entries(types)) {
    for (const r of t.roof ?? []) if (!ROOF_KINDS.includes(r.value)) issue(out, 'block', 'region.unknown-roof', `${region.id}/${id}: roof "${r.value}"`)
    if (t.module === 'temple') { ['templeWall', 'templeRoof', 'templeAccent'].forEach(k => need.add(k)); if (!t.temple) issue(out, 'block', 'region.temple-spec', `${region.id}/${id}: temple module without temple block`) }
    if ((t.wallFinish ?? []).some(w => w.value === 'tile')) need.add('tileWall')
  }
  for (const k of need) if (!region.palettes?.[k]?.length) issue(out, 'block', 'region.palette-missing', `${region.id}: palette "${k}" is used by the generator but missing (would fall back to grey)`)
  for (const [id, t] of Object.entries(types)) if (t.arcade?.fit !== undefined && !['obb', 'frontage-depth'].includes(t.arcade.fit)) issue(out, 'block', 'region.unknown-arcade-fit', `${region.id}/${id}: arcade.fit "${t.arcade.fit}"`)
}

/** Apply a RegionProfileVariant: dotted paths, '*' matches every key at that level. Returns { profile, missing }. */
export function applyVariant(base, variant) {
  const profile = structuredClone(base), missing = []
  profile.id = variant.id
  for (const { path: p, value } of variant.patches) {
    const keys = p.split('.')
    const walk = (node, i) => {
      if (i === keys.length - 1) { if (node && typeof node === 'object' && (keys[i] in node || i > 0)) { node[keys[i]] = structuredClone(value); return 1 } return 0 }
      const targets = keys[i] === '*' ? Object.values(node ?? {}) : node?.[keys[i]] !== undefined ? [node[keys[i]]] : []
      return targets.reduce((s, t) => s + walk(t, i + 1), 0)
    }
    if (!walk(profile, 0)) missing.push(p)
  }
  return { profile, missing }
}
function gateRegionVariant(variant, ctx, out) {
  const base = ctx.regionProfiles.get(variant.baseProfileId)
  if (!base) { issue(out, 'block', 'variant.base-unknown', `${variant.id}: base profile ${variant.baseProfileId} not found`); return }
  if (variant.id === base.id) issue(out, 'block', 'variant.id-collision', `${variant.id}: must not reuse the base id (recipes would look like production recipes)`)
  const { profile, missing } = applyVariant(base, variant)
  for (const p of missing) issue(out, 'block', 'variant.path-missing', `${variant.id}: patch path "${p}" matches nothing in ${base.id}`)
  for (const e of schemaErrors(profile, 'RegionProfile')) issue(out, 'block', 'variant.invalid-result', `${variant.id}: ${e}`)
  const sub = []; gateRegionProfile(profile, sub)
  for (const i of sub) issue(out, i.level, i.code, `${variant.id} (patched): ${i.message}`)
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

// ---------------------------------------------------------------- 2D texture / card assets (Phase 04C-A)
/** Reads width/height/alpha from a PNG or WebP header (no decoding). */
export function inspectImage(buf) {
  if (buf.length >= 26 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString('ascii', 12, 16) === 'IHDR') {
    const colorType = buf[25]
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: colorType === 4 || colorType === 6 || buf.includes(Buffer.from('tRNS')) }
  }
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16)
    if (chunk === 'VP8X') return { format: 'webp', alpha: !!(buf[20] & 0x10), width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) }
    if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { format: 'webp', width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff), alpha: !!((b >> 28) & 1) } }
    if (chunk === 'VP8 ') return { format: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, alpha: false }
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) return { format: 'jpg' }
  return null
}
const sha256Of = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const WRAP_BY_KIND = { tileable: ['repeat', 'repeat'], strip: ['repeat', 'clamp'], card: ['clamp', 'clamp'], trim: ['clamp', 'clamp'], atlas: ['clamp', 'clamp'] }
// 04C-G2: trim / atlas layout. Cells sit in power-of-two slots aligned to their size, so a box-filtered mip level L keeps every
// slot separate while slot / 2^L >= 1; bilinear filtering stays inside the slot while the padding at that level is >= 1 texel.
function gateAtlas(t, out) {
  const id = t.assetId, L = t.atlasLayout, cells = t.cells ?? []
  const near = (t.outputs ?? []).find(o => o.role === 'near')
  if ((t.kind === 'trim' || t.kind === 'atlas') && (!L || !cells.length)) { issue(out, 'block', 'atlas.layout-missing', `${id}: ${t.kind} needs atlasLayout and cells`); return }
  if (t.kind === 'atlas' && !(t.derivedFrom ?? []).length) issue(out, 'block', 'atlas.derived-missing', `${id}: atlas without derivedFrom`)
  if (!L) return
  const pow2 = n => n > 0 && (n & (n - 1)) === 0
  if (!pow2(L.slotPx)) issue(out, 'block', 'atlas.slot-unaligned', `${id}: slotPx ${L.slotPx} is not a power of two`)
  if (L.paddingPx < 2 ** L.maxMipLevel) issue(out, 'block', 'atlas.mip-bleed', `${id}: paddingPx ${L.paddingPx} < 2^maxMipLevel (${2 ** L.maxMipLevel}); level ${L.maxMipLevel} would sample the neighbouring slot`)
  if (L.slotPx / 2 ** L.maxMipLevel < 2) issue(out, 'block', 'atlas.mip-bleed', `${id}: maxMipLevel ${L.maxMipLevel} shrinks a ${L.slotPx} px slot below 2 texels`)
  // 04C-G3 grid rule: rectangular slots are safe while every slot edge sits on a 2^maxMipLevel grid (whole texels at every level)
  const grid = (L.slotRule ?? 'square') === 'grid'
  if (grid && !(pow2(L.gridPx) && L.gridPx >= 2 ** L.maxMipLevel)) issue(out, 'block', 'atlas.slot-unaligned', `${id}: gridPx ${L.gridPx} must be a power of two >= 2^maxMipLevel (${2 ** L.maxMipLevel})`)
  if (L.paddingMode === 'per-cell') for (const c of cells) if (!c.padU || !c.padV) issue(out, 'block', 'atlas.padding-undeclared', `${id}/${c.id}: paddingMode per-cell needs padU and padV on every cell`)
  const seen = new Set()
  for (const c of cells) {
    if (seen.has(c.id)) issue(out, 'block', 'atlas.cell-duplicate', `${id}: cell id ${c.id} repeated`); seen.add(c.id)
    const [x, y, w, h] = c.slot, [cx, cy, cw, ch] = c.content
    if (grid) {
      const g = L.gridPx
      if (x % g || y % g || w % g || h % g || w < L.slotPx && h < L.slotPx) issue(out, 'block', 'atlas.slot-unaligned', `${id}/${c.id}: slot ${c.slot} is not on the ${g} px grid (or smaller than slotPx ${L.slotPx})`)
      if (Math.min(w, h) / 2 ** L.maxMipLevel < 2) issue(out, 'block', 'atlas.mip-bleed', `${id}/${c.id}: maxMipLevel ${L.maxMipLevel} shrinks slot ${c.slot} below 2 texels`)
    } else if (w !== L.slotPx || h !== L.slotPx || x % L.slotPx || y % L.slotPx) issue(out, 'block', 'atlas.slot-unaligned', `${id}/${c.id}: slot ${c.slot} is not a ${L.slotPx} px square aligned to its size`)
    if (near && (x + w > near.size[0] || y + h > near.size[1])) issue(out, 'block', 'atlas.cell-bounds', `${id}/${c.id}: slot ${c.slot} outside the ${near.size.join('x')} output`)
    if (cx - x < L.paddingPx || cy - y < L.paddingPx || x + w - cx - cw < L.paddingPx || y + h - cy - ch < L.paddingPx)
      issue(out, 'block', 'atlas.cell-bounds', `${id}/${c.id}: content ${c.content} leaves less than ${L.paddingPx} px padding inside slot ${c.slot}`)
  }
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    const [ax, ay, aw, ah] = cells[i].slot, [bx, by, bw, bh] = cells[j].slot
    if (ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah) issue(out, 'block', 'atlas.cell-overlap', `${id}: slots of ${cells[i].id} and ${cells[j].id} overlap`)
  }
}

// Phase 04C final: texel-density acceptance for cards with a known mapping (usage.texelDensity). The threshold comes
// from the policy reference (one texel per screen pixel at the closest camera distance); a record may only be stricter.
function gateTexelDensity(t, out) {
  const d = t.usage?.texelDensity
  if (!d) return
  const id = t.assetId, ref = POLICY.textures.nearTexelDensity?.reference, r = d.reference ?? {}
  if (!ref) { issue(out, 'block', 'texture.density-policy-missing', `${id}: usage.texelDensity but no textures.nearTexelDensity in the policy`); return }
  const need = ref.viewportHeightPx / (2 * ref.minCameraDistanceM * Math.tan(ref.fovDeg * Math.PI / 360))
  if (r.viewportHeightPx < ref.viewportHeightPx || r.minCameraDistanceM > ref.minCameraDistanceM || r.fovDeg > ref.fovDeg || d.minPxPerM < need - 0.05)
    issue(out, 'block', 'texture.density-threshold-lowered', `${id}: minPxPerM ${d.minPxPerM} / reference ${JSON.stringify(r)} is weaker than the policy (${need.toFixed(1)} px/m)`)
  const maxAniso = Math.min(d.maxAnisotropyPct ?? Infinity, POLICY.textures.nearTexelDensity.maxAnisotropyPct)
  const min = Math.max(d.minPxPerM ?? 0, need)
  const near = (t.outputs ?? []).find(o => o.role === 'near')
  for (const s of d.surfaces ?? []) {
    const [x, y, w, h] = s.rectPx, [mw, mh] = s.worldSizeM
    if (near && (x < 0 || y < 0 || x + w > near.size[0] || y + h > near.size[1])) issue(out, 'block', 'texture.density-rect', `${id}: ${s.id} rect ${s.rectPx} outside the near output ${near.size}`)
    const u = w / mw, v = h / mh
    if (Math.min(u, v) < min - 0.05) issue(out, 'block', 'texture.density-low', `${id}: ${s.id} ${u.toFixed(1)}x${v.toFixed(1)} px/m < ${min.toFixed(1)} px/m`)
    if (Math.abs(u / v - 1) * 100 > maxAniso + 1e-9) issue(out, 'block', 'texture.density-stretched', `${id}: ${s.id} U/V density differ by ${(Math.abs(u / v - 1) * 100).toFixed(2)}% > ${maxAniso}%`)
    if (s.pxPerM && (Math.abs(s.pxPerM[0] - u) > 0.5 || Math.abs(s.pxPerM[1] - v) > 0.5)) issue(out, 'block', 'record.density-mismatch', `${id}: ${s.id} declares ${s.pxPerM} px/m, rect gives ${u.toFixed(1)}x${v.toFixed(1)}`)
  }
}

function gateTexture(t, ctx, out) {
  const id = t.assetId
  const prov = ctx.provenanceById.get(t.provenanceId)
  if (!prov) issue(out, 'block', 'provenance.unknown', `${id}: provenance ${t.provenanceId} not found`)
  if (prov?.aiUsed) {
    if (!(prov.aiFields ?? []).includes('texture')) issue(out, 'block', 'evidence.ai-fields-missing', `${id}: AI-generated texture but provenance.aiFields lacks "texture"`)
    // an AI picture is never the documented appearance of a real object (e.g. a specific temple)
    if (t.depicts === 'documented-real-object') issue(out, 'block', 'evidence.ai-as-real', `${id}: AI-generated image declared as documented-real-object`)
    const g = prov.generation
    if (!g) issue(out, 'block', 'provenance.generation-missing', `${id}: AI-generated asset without provenance.generation (record missing facts as missing)`)
    else {
      if (g.referenceImages === 'used' && !(prov.inputs ?? []).some(i => i.kind === 'image')) issue(out, 'block', 'provenance.reference-images-undeclared', `${id}: generation used reference images but no image input is declared`)
      if (g.referenceImages === 'not-recorded') issue(out, 'warn', 'provenance.reference-images-unrecorded', `${id}: whether reference images were uploaded is not recorded`)
      if (g.promptStatus === 'verbatim-record' && !g.prompt) issue(out, 'block', 'provenance.prompt-claimed', `${id}: promptStatus verbatim-record without the prompt`)
      if (g.promptStatus !== 'verbatim-record' && g.prompt) issue(out, 'block', 'provenance.prompt-claimed', `${id}: a prompt is given but promptStatus is ${g.promptStatus}; use requestedPrompt for the spec`)
      if (g.promptStatus !== 'verbatim-record') issue(out, 'warn', 'provenance.prompt-missing', `${id}: original prompt not recorded (${g.promptStatus})`)
      if (g.dateStatus === 'recorded' && !g.generatedAt) issue(out, 'block', 'provenance.date-claimed', `${id}: dateStatus recorded without generatedAt`)
      if (g.dateStatus === 'c2pa-unverified' && !(g.generatedAt && g.c2pa?.manifestId)) issue(out, 'block', 'provenance.date-claimed', `${id}: dateStatus c2pa-unverified needs generatedAt and the c2pa manifest id it was read from`)
      if (g.dateStatus === 'c2pa-unverified') issue(out, 'warn', 'provenance.date-unverified', `${id}: generation time ${g.generatedAt} read from an embedded C2PA manifest whose signature was not verified`)
      if (g.c2pa?.signatureVerified) issue(out, 'warn', 'provenance.c2pa-verified-claim', `${id}: c2pa.signatureVerified true - keep the verification report with the record`)
      if (g.dateStatus === 'missing') issue(out, 'warn', 'provenance.date-missing', `${id}: generation date not recorded${g.firstSeen ? ` (first seen ${g.firstSeen})` : ''}`)
    }
  }
  // source: must exist unchanged
  const src = ctx.resolve(t.source?.path ?? '')
  if (!src || !fs.existsSync(src)) issue(out, 'block', 'file.missing', `${id}: source ${t.source?.path} not found`)
  else {
    if (sha256Of(src) !== t.source.sha256) issue(out, 'block', 'file.hash-mismatch', `${id}: source ${t.source.path} sha256 differs from the record (original modified?)`)
    const info = inspectImage(fs.readFileSync(src))
    if (info?.width && (info.width !== t.source.size[0] || info.height !== t.source.size[1])) issue(out, 'block', 'record.size-mismatch', `${id}: source is ${info.width}x${info.height}, record says ${t.source.size.join('x')}`)
  }
  const [ws, wt] = WRAP_BY_KIND[t.kind] ?? []
  if (ws && (t.usage?.wrapS !== ws || t.usage?.wrapT !== wt)) issue(out, 'block', 'texture.wrap-mismatch', `${id}: ${t.kind} needs wrap ${ws}/${wt}, record has ${t.usage?.wrapS}/${t.usage?.wrapT}`)
  const published = (t.outputs ?? []).filter(o => String(o.path).replaceAll('\\', '/').startsWith('public/'))
  if (t.status !== 'ready' && published.length) issue(out, 'block', 'texture.unapproved-published', `${id}: status ${t.status} but ${published.length} output(s) are under public/`)
  for (const o of t.outputs ?? []) {
    const file = ctx.resolve(o.path)
    if (!file || !fs.existsSync(file)) { issue(out, 'block', 'file.missing', `${id}: output ${o.path} not found`); continue }
    if (sha256Of(file) !== o.sha256) issue(out, 'block', 'file.hash-mismatch', `${id}: output ${o.path} sha256 differs from the record`)
    if (fs.statSync(file).size !== o.bytes) issue(out, 'block', 'record.bytes-mismatch', `${id}: output ${o.path} is ${fs.statSync(file).size} bytes, record says ${o.bytes}`)
    const info = inspectImage(fs.readFileSync(file))
    if (!info?.width) { issue(out, 'block', 'texture.unreadable', `${id}: ${o.path} is not a PNG/WebP the gate can read`); continue }
    if (info.format !== o.format) issue(out, 'block', 'record.format-mismatch', `${id}: ${o.path} is ${info.format}, record says ${o.format}`)
    if (info.width !== o.size[0] || info.height !== o.size[1]) issue(out, 'block', 'record.size-mismatch', `${id}: ${o.path} is ${info.width}x${info.height}, record says ${o.size.join('x')}`)
    if (info.alpha !== o.alpha) issue(out, 'block', 'texture.alpha-mismatch', `${id}: ${o.path} alpha=${info.alpha}, record says ${o.alpha}`)
    if (t.usage?.alphaMode !== 'opaque' && !info.alpha) issue(out, 'block', 'texture.alpha-mismatch', `${id}: alphaMode ${t.usage?.alphaMode} but ${o.path} has no alpha channel`)
    if (Math.max(info.width, info.height) > POLICY.textures.maxDimension) issue(out, 'block', 'budget.texture-size', `${id}: ${o.path} ${info.width}x${info.height} > ${POLICY.textures.maxDimension}`)
    if (info.width % 4 || info.height % 4) issue(out, 'warn', 'texture.not-multiple-of-4', `${id}: ${o.path} ${info.width}x${info.height} (block compression needs multiples of 4)`)
    if (o.bytes > POLICY.textures.maxBytes) issue(out, 'block', 'budget.texture-bytes', `${id}: ${o.path} ${o.bytes} bytes > ${POLICY.textures.maxBytes}`)
  }
  if (t.status === 'ready') {
    if (t.colorSpace !== 'srgb') issue(out, 'block', 'texture.color-space', `${id}: base-colour texture must be srgb`)
    if (!(t.outputs ?? []).some(o => o.role === 'near')) issue(out, 'block', 'texture.no-output', `${id}: ready without a near output`)
    if (!t.review?.reviewedBy || !prov?.reviewedBy) issue(out, 'block', 'review.missing', `${id}: ready requires review.reviewedBy and provenance.reviewedBy`)
    if (t.review?.visual === 'fail' || t.review?.styleConsistency === 'fail') issue(out, 'block', 'review.failed', `${id}: ready but the visual review failed`)
    const tiles = t.kind === 'tileable' || t.kind === 'strip' || String(t.atlasLayout?.paddingMode).startsWith('wrap-u') ||
      (t.atlasLayout?.paddingMode === 'per-cell' && (t.cells ?? []).some(c => c.padU === 'wrap' || c.padV === 'wrap'))
    if (tiles && t.review?.seamless !== 'pass') issue(out, 'block', 'texture.seam-unverified', `${id}: ${t.kind} texture${t.atlasLayout ? ' with modules repeating in U' : ''} must have review.seamless = pass`)
    if (t.usage?.alphaMode !== 'opaque' && t.review?.alphaEdges !== 'pass') issue(out, 'block', 'texture.alpha-unverified', `${id}: transparent card must have review.alphaEdges = pass`)
  }
  gateAtlas(t, out)
  gateTexelDensity(t, out)
  for (const d of t.derivedFrom ?? []) {
    const src = ctx.textureById?.get(d)
    if (!src) issue(out, 'block', 'texture.derived-unknown', `${id}: derivedFrom ${d} is not a TextureAsset in this bundle`)
    else if (t.status === 'ready' && src.status !== 'ready') issue(out, 'block', 'texture.derived-not-ready', `${id}: ready but derives from ${d} (${src.status})`)
  }
  if ((t.status === 'needs-regeneration' || t.status === 'rejected') && !t.regeneration) issue(out, 'block', 'texture.regeneration-missing', `${id}: ${t.status} needs regeneration.reasons and a new prompt`)
}

// ---------------------------------------------------------------- SceneChunkIndex (Phase 04C-B)
async function loadChunkLib() { return import('../phase04c/export-chunks.mjs') }
const chunkLib = await loadChunkLib()
function gateChunkIndex(x, ctx, out) {
  const tag = `chunks ${x.tileId}`
  const r = x.radii ?? {}
  if (!(r.nearUnloadM - r.nearLoadM >= 20)) issue(out, 'block', 'chunk.hysteresis', `${tag}: nearUnloadM ${r.nearUnloadM} must exceed nearLoadM ${r.nearLoadM} by >= 20 m`)
  if (r.midLoadM !== undefined && !(r.midUnloadM - r.midLoadM >= 20)) issue(out, 'block', 'chunk.hysteresis', `${tag}: midUnloadM must exceed midLoadM by >= 20 m`)
  if (r.midLoadM !== undefined && r.midLoadM <= r.nearUnloadM) issue(out, 'block', 'chunk.radii-order', `${tag}: mid ring must lie outside the near unload ring`)
  const g = x.grid ?? {}
  if (g.groupSizeM % g.detailSizeM || g.anchor?.[0] !== 0 || g.anchor?.[1] !== 0) issue(out, 'block', 'chunk.grid', `${tag}: group size must be a multiple of the detail size and the grid anchored at EPSG:3826 0,0`)
  const owner = new Map()
  for (const c of x.chunks ?? []) {
    const [e0, n0, e1, n1] = c.cell
    const expectId = `3826-c${g.detailSizeM}-E${e0}-N${n0}`
    if (c.chunkId !== expectId || e1 - e0 !== g.detailSizeM || n1 - n0 !== g.detailSizeM || e0 % g.detailSizeM || n0 % g.detailSizeM) issue(out, 'block', 'chunk.id-cell', `${tag}: ${c.chunkId} does not match its cell ${c.cell.join(',')}`)
    const ge = Math.floor(e0 / g.groupSizeM) * g.groupSizeM, gn = Math.floor(n0 / g.groupSizeM) * g.groupSizeM
    if (c.groupId !== `3826-c${g.groupSizeM}-E${ge}-N${gn}`) issue(out, 'block', 'chunk.group', `${tag}: ${c.chunkId} group ${c.groupId} is wrong`)
    if (c.cellLocal.some((v, i) => Math.abs(v - (c.cell[i] - x.tileOrigin[i % 2])) > 1e-6)) issue(out, 'block', 'chunk.local-mismatch', `${tag}: ${c.chunkId} cellLocal != cell - tileOrigin`)
    if (c.counts.buildings !== c.buildings.length) issue(out, 'block', 'chunk.count-mismatch', `${tag}: ${c.chunkId} counts ${c.counts.buildings} != ${c.buildings.length}`)
    if (!c.buildings.length) issue(out, 'block', 'chunk.empty', `${tag}: ${c.chunkId} owns no building (omit empty chunks)`)
    for (const id of c.buildings) {
      if (owner.has(id)) issue(out, 'block', 'chunk.duplicate-owner', `${tag}: ${id} owned by ${owner.get(id)} and ${c.chunkId}`)
      owner.set(id, c.chunkId)
    }
    const over = c.estimate.triangles > x.budgets.chunk?.triangles || c.estimate.buildMs > x.budgets.chunk?.buildMs
    if (over && !c.overBudget) issue(out, 'block', 'chunk.budget-unflagged', `${tag}: ${c.chunkId} exceeds the chunk budget but overBudget is not set`)
    if (over) issue(out, 'warn', 'chunk.over-budget', `${tag}: ${c.chunkId} estimate ${c.estimate.triangles} tris / ${c.estimate.buildMs} ms exceeds the chunk budget`)
  }
  // Recompute from the GIS tile (read-only) when it is available: stale or hand-edited indexes are blocked.
  const src = ctx.resolve(x.source?.path ?? '')
  if (src && fs.existsSync(src)) {
    const tile = JSON.parse(fs.readFileSync(src, 'utf8'))
    const fresh = chunkLib.buildChunkIndex(tile, x.source.path, chunkLib.loadWholeBuildings(ROOT, x.source.wholeBuildingsPath ?? chunkLib.CATALOG), x.source.wholeBuildingsPath ?? chunkLib.CATALOG)
    if (fresh.source.buildingsSha256 !== x.source.buildingsSha256) issue(out, 'block', 'chunk.stale-source', `${tag}: GIS buildings changed since the index was exported (re-run export-chunks.mjs)`)
    const want = new Map(fresh.chunks.flatMap(c => c.buildings.map(id => [id, c.chunkId])))
    for (const [id, chunk] of want) {
      if (!owner.has(id)) issue(out, 'block', 'chunk.unowned-building', `${tag}: ${id} is in the tile but in no chunk`)
      else if (owner.get(id) !== chunk) issue(out, 'block', 'chunk.ownership-mismatch', `${tag}: ${id} belongs to ${chunk} (centroid rule), index says ${owner.get(id)}`)
    }
    for (const id of owner.keys()) if (!want.has(id)) issue(out, 'block', 'chunk.unknown-building', `${tag}: ${id} is not a building of ${x.tileId}`)
  } else if (x.source?.path) issue(out, 'warn', 'chunk.source-unavailable', `${tag}: ${x.source.path} not found; ownership not re-verified`)
}

// ---------------------------------------------------------------- bundles
const FOLDER_TYPES = { 'texture-assets': 'TextureAsset', 'region-profiles': 'RegionProfile', 'region-variants': 'RegionProfileVariant', 'style-profiles': 'StyleProfile', provenance: 'AssetProvenance', 'reconstruction-assets': 'ReconstructionAsset',
  'scene-objects': 'SceneObject', 'street-segments': 'StreetSegment', observations: 'SemanticObservation', 'camera-poses': 'CameraPose', images: 'StreetImageRecord',
  chunks: 'SceneChunk', 'building-appearances': 'BuildingRecipeSet' }

/** records: [{type, record, source, previous?}] ; resolve(path) -> absolute file path */
export function validateBundle(records, resolve = p => path.resolve(ROOT, p)) {
  const results = []
  const provenanceById = new Map(records.filter(r => r.type === 'AssetProvenance').map(r => [r.record.id, r.record]))
  const textureById = new Map(records.filter(r => r.type === 'TextureAsset').map(r => [r.record.assetId, r.record]))
  // variants may patch a profile from the real tree even when validated alone (fixtures)
  const regionProfiles = new Map(loadPath(path.join(ROOT, 'data-src/phase04/region-profiles')).map(r => [r.record.id, r.record]))
  for (const r of records) if (r.type === 'RegionProfile') regionProfiles.set(r.record.id, r.record)
  const ids = new Map()
  for (const { type, record, source, previous } of records) {
    const out = []
    for (const e of schemaErrors(record, type)) issue(out, 'block', 'schema', e)
    const id = record.id ?? record.assetId ?? record.geographicFeatureId ?? record.chunkId ?? record.tileId
    const idKey = `${type}:${id}`
    if (id !== undefined) { if (ids.has(idKey)) issue(out, 'block', 'id.duplicate', `${type} id "${id}" also in ${ids.get(idKey)}`); else ids.set(idKey, source) }
    if (type === 'AssetProvenance') gateProvenance(record, { assetKind: record.assetKind }, out)
    if (type === 'ReconstructionAsset') gateAsset(record, { provenanceById, resolve }, out)
    if (type === 'TextureAsset') gateTexture(record, { provenanceById, textureById, resolve }, out)
    if (type === 'SceneChunkIndex') gateChunkIndex(record, { resolve }, out)
    if (type === 'RegionProfile') gateRegionProfile(record, out)
    if (type === 'RegionProfileVariant') gateRegionVariant(record, { regionProfiles }, out)
    if (type === 'BuildingRecipeSet') {
      const prov = provenanceById.get(record.provenanceId)
      if (!prov) issue(out, 'block', 'provenance.unknown', `recipe set ${record.tileId}: provenance ${record.provenanceId} not found`)
      for (const [fid, recipe] of Object.entries(record.recipes ?? {})) {
        if (recipe.geographicFeatureId !== fid) issue(out, 'block', 'id.mismatch', `recipe key ${fid} != ${recipe.geographicFeatureId}`)
        gateEvidence(recipe, `BuildingRecipe[${fid}]`, { provenance: prov, previous: previous?.recipes?.[fid] }, out)
        if (JSON.stringify(recipe).includes('"kind":"synthetic"')) issue(out, 'block', 'evidence.synthetic-in-dataset', `${fid}: synthetic test data must not enter a recipe dataset`)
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
