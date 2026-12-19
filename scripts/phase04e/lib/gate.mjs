// Phase 04E gate (contract v1.0): schema, identity, geometry, evidence, rights, privacy, pose and bundle rules.
import fs from 'node:fs'
import path from 'node:path'
import { POLICY, checkSchema, schemaErrors } from '../../phase04/validate.mjs'
import { canonicalJson, clippedArea, facadeIdFor, footprintSha256, matchEdge, sha256 } from './geometry.mjs'
import { ROOT } from './registry.mjs'

const DEFS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/schemas/phase04e.schema.json'), 'utf8')).$defs
export const LEVELS = ['none', 'E0', 'E1', 'E2', 'E3', 'E4', 'E5']
export const rank = l => LEVELS.indexOf(l)
export const TYPES = ['FeatureRecord', 'FeatureLineage', 'RightsRecord', 'EvidenceImage', 'CameraPoseRecord', 'FacadeObservation', 'BuildingStructure', 'ReconstructionBundle', 'ReconstructionIndex']
// Strongest level a method can reach [without an accepted review, with one]. Nothing is promoted by relabelling.
const { $comment, ...ceiling } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/evidence-levels.v1.json'), 'utf8')).methodCeiling
export const METHOD_CEILING = ceiling
export const TOL = { edgeM: .05, heightM: .3 }
export const contentHash = bundle => { const { contentSha256, ...rest } = bundle; return sha256(canonicalJson(rest)) }
const accepted = r => r?.status === 'accepted' && !!r.by && !!r.at

/** Every claim of a structure with a readable path. */
export function* claimsOf(s) {
  const of = function* (o, prefix) { for (const [k, v] of Object.entries(o)) if (v?.evidence && 'value' in v) yield [`${prefix}${k}`, v] }
  yield* of(s, 'building:')
  for (const f of s.facades ?? []) {
    yield* of(f, `facade:${f.facadeId}.`)
    for (const kind of ['visible', 'occluded', 'absent']) for (const [i, r] of (f[kind] ?? []).entries()) yield [`facade:${f.facadeId}.${kind}[${i}]`, { value: true, evidence: r.evidence }]
    for (const c of f.components ?? []) yield* of(c, `component:${c.componentId}.`)
  }
}

export function validateRecords(records, { registry = new Map(), synthetic = false } = {}) {
  const issues = [], add = (code, id, message, level = 'block') => issues.push({ level, code, id, message })
  const by = Object.fromEntries(TYPES.map(t => [t, new Map()])), valid = []
  for (const r of records) {
    if (!TYPES.includes(r?.$type)) { add('schema.type', r?.id ?? '?', `unknown $type ${r?.$type}`); continue }
    const id = r.id ?? r.ownerChunkId ?? r.regionId ?? '?', errors = []
    checkSchema(r, DEFS[r.$type], r.$type, errors, DEFS)
    if (r.$type === 'EvidenceImage') errors.push(...schemaErrors(r, 'StreetImageRecord'))
    for (const e of errors) add('schema', id, e)
    if (by[r.$type].has(id)) add(r.$type === 'ReconstructionBundle' ? 'bundle.duplicate-owner' : 'id.duplicate', id, `${r.$type} appears more than once`)
    else by[r.$type].set(id, r)
    if (!errors.length) valid.push(r)
  }
  const features = new Map([...registry, ...by.FeatureRecord])
  const { RightsRecord: rights, EvidenceImage: images, CameraPoseRecord: poses, FacadeObservation: observations } = by
  const feature = (id, hash, owner, at) => {
    const f = features.get(id)
    if (id.startsWith('synthetic:') && !synthetic) add('feature.synthetic', at, `${id} is synthetic and only allowed in fixtures`)
    if (!f) { add('feature.unknown', at, `${id} is not in the footprint registry`); return }
    if (hash !== f.footprintSha256) add('feature.footprint-stale', at, `${id}: footprint changed; remap through a FeatureLineage record first`)
    if (owner && owner !== f.ownerChunkId) add('feature.owner-mismatch', at, `${id}: owner ${owner}, expected ${f.ownerChunkId}`)
    return f
  }
  /** Why an image may not be used for a purpose, or null. */
  const denied = (imageId, purpose) => {
    const image = images.get(imageId); if (!image) return ['rights.image-missing', `image ${imageId} is not in the record set`]
    const r = rights.get(image.rightsId); if (!r) return ['rights.missing', `image ${imageId} has no rights record`]
    if (r.status === 'withdrawn' || image.status === 'withdrawn') return ['rights.withdrawn', `image ${imageId} was withdrawn`]
    return r.purposes?.[purpose] === 'yes' ? null : ['rights.not-granted', `image ${imageId}: ${purpose} is "${r.purposes?.[purpose]}"`]
  }

  for (const r of valid) switch (r.$type) {
    case 'FeatureRecord': if (footprintSha256(r.ring) !== r.footprintSha256) add('feature.hash', r.id, 'footprintSha256 does not match the ring'); break
    case 'FeatureLineage': for (const [i, c] of r.changes.entries()) if (!accepted(c.review)) add('lineage.unreviewed', r.id, `changes[${i}] (${c.kind}) is not reviewed`, 'warn'); break
    case 'RightsRecord': {
      const P = POLICY.inputLicenses, words = r.license.split(/[-_ /:,()]+/)
      if (P.blockedPatterns.some(p => p.length <= 3 ? words.includes(p) : `${r.license} ${r.source}`.toLowerCase().includes(p)) || !P.allowed.includes(r.license)) add('license.blocked', r.id, `licence "${r.license}" from ${r.source} is not allowed`)
      if (P.attributionRequired.includes(r.license) && !r.attribution?.trim()) add('license.attribution-missing', r.id, `${r.license} requires attribution`)
      if (r.status === 'withdrawn' && !r.withdrawnAt) add('rights.withdrawn-date', r.id, 'withdrawn without a date')
      break
    }
    case 'EvidenceImage': {
      const right = rights.get(r.rightsId)
      if (!right) add('rights.missing', r.id, `rights record ${r.rightsId} not found`)
      else if (right.license !== r.license) add('rights.license-mismatch', r.id, `image says ${r.license}, rights record says ${right.license}`)
      if (!['blurred', 'cropped'].includes(r.privacy.status)) add('privacy.unchecked', r.id, `privacy status "${r.privacy.status}"`)
      const ids = new Set(r.spaces.map(s => s.id))
      if (ids.size !== r.spaces.length) add('image.space-duplicate', r.id, 'duplicate pixel space id')
      for (const s of r.spaces) if (s.kind === 'original' ? s.parentId : !ids.has(s.parentId)) add('image.space-chain', r.id, `space ${s.id} (${s.kind}) has a broken parent link`)
      break
    }
    case 'CameraPoseRecord': {
      const space = images.get(r.imageId)?.spaces?.find(s => s.id === r.spaceId), K = r.intrinsics, q = r.quality
      if (!space) add('pose.image-missing', r.id, `pixel space ${r.imageId}/${r.spaceId} not found`)
      else {
        if (space.sha256 !== r.spaceSha256) add('pose.image-mismatch', r.id, 'pose was computed for a different version of the image')
        if (space.width !== K.width || space.height !== K.height) add('pose.size-mismatch', r.id, `intrinsics are for ${K.width}x${K.height}, image space is ${space.width}x${space.height}`)
        if (space.kind === 'undistorted' && (K.k1 || K.k2)) add('pose.double-distortion', r.id, 'distortion coefficients given for an undistorted image')
      }
      if (Math.abs(Math.hypot(...r.quaternion) - 1) > 1e-4) add('pose.quaternion', r.id, 'quaternion is not unit length')
      if (K.cx < 0 || K.cy < 0 || K.cx > K.width || K.cy > K.height) add('pose.principal-point', r.id, 'principal point lies outside the image')
      if (r.verticalDatum === 'unknown') add('pose.datum-unknown', r.id, 'vertical datum unknown: heights from this pose cannot exceed E3', 'warn')
      if (r.method === 'gps-prior' && q.heldOutRmsM !== undefined) add('pose.prior-as-result', r.id, 'a GPS prior cannot claim a held-out accuracy')
      break
    }
    case 'FacadeObservation': {
      const pose = poses.get(r.poseId)
      if (!pose) add('observation.pose-missing', r.id, `pose ${r.poseId} not found`)
      else if (pose.imageId !== r.imageId) add('observation.pose-image', r.id, 'the pose belongs to another image')
      for (const purpose of ['deriveAttributes', ...(r.method === 'ai-detection' ? ['aiProcess'] : [])]) { const why = denied(r.imageId, purpose); if (why) add(why[0], r.id, why[1]) }
      if (r.method === 'ai-detection') {
        if (!r.model || r.confidence === undefined) add('observation.model-missing', r.id, 'AI detection without model, version and confidence')
        else if (POLICY.toolOutputTerms.blockedPatterns.some(p => p.length <= 2 ? r.model.weightsLicense.split(/[-_ ]/).includes(p) : r.model.weightsLicense.toLowerCase().includes(p))) add('license.model-weights', r.id, `weights licence "${r.model.weightsLicense}" is blocked`)
      }
      if ((r.facadeCandidates?.length ?? 0) > 1 && r.review.status === 'accepted') add('observation.ambiguous-facade', r.id, 'accepted while several facades are still possible')
      if (r.review.status === 'accepted' && !accepted(r.review)) add('review.incomplete', r.id, 'accepted review needs by and at')
      break
    }
    case 'BuildingStructure': gateStructure(r); break
    case 'ReconstructionBundle': gateBundle(r); break
    case 'ReconstructionIndex': {
      const owners = r.chunks.map(c => c.ownerChunkId), buildings = r.chunks.flatMap(c => c.buildingIds)
      if (new Set(owners).size !== owners.length || new Set(buildings).size !== buildings.length) add('bundle.duplicate-owner', r.regionId, 'a chunk or building is listed twice')
      for (const c of r.chunks) { const b = by.ReconstructionBundle.get(c.ownerChunkId); if (b && b.contentSha256 !== c.contentSha256) add('bundle.hash', r.regionId, `index hash of ${c.ownerChunkId} does not match the bundle`) }
    }
  }

  function gateClaim(at, claim) {
    const e = claim.evidence, ok = accepted(e.review), obs = (e.observationIds ?? []).map(id => [id, observations.get(id)]), photo = ['human-annotation', 'ai-detection', 'multi-view-triangulation'].includes(e.method)
    if (rank(e.level) > rank(METHOD_CEILING[e.method][ok ? 1 : 0])) add('evidence.promotion', at, `${e.level} is too strong for ${e.method}${ok ? '' : ' without an accepted review'}`)
    if ((claim.value === null) !== (e.level === 'none')) add('evidence.unknown-value', at, 'an unknown value must be null with level "none", and the reverse')
    if (e.level === 'E2' && !e.sourceRevision) add('evidence.source-missing', at, 'E2 needs sourceRevision')
    if (photo && !obs.length) add('evidence.observation-missing', at, `${e.method} needs observationIds`)
    for (const [id, o] of obs) {
      if (!o) { add('evidence.observation-missing', at, `observation ${id} not found`); continue }
      const why = denied(o.imageId, 'deriveAttributes'); if (why) add(why[0], at, why[1])
      if (rank(e.level) >= rank('E4') && o.review.status !== 'accepted') add('evidence.unreviewed-observation', at, `${e.level} rests on observation ${id} (${o.review.status})`)
      if (o.review.status === 'rejected') add('evidence.rejected-observation', at, `observation ${id} was rejected`)
    }
    if (e.level === 'E5') {
      if (e.uncertainty === undefined || !e.reference) add('evidence.measurement-incomplete', at, 'E5 needs uncertainty and reference')
      if (e.method === 'multi-view-triangulation') {
        const used = obs.map(([, o]) => o && poses.get(o.poseId)).filter(Boolean)
        if (new Set(obs.map(([, o]) => o?.imageId)).size < 2) add('evidence.single-view', at, 'triangulation needs at least two images')
        if (used.some(p => !p.quality.scaleKnown || p.method === 'gps-prior')) add('evidence.scale-unknown', at, 'E5 needs poses with a known scale, not a GPS prior')
      }
    }
    if (e.derivedFrom?.length && rank(e.level) > Math.min(...e.derivedFrom.map(rank))) add('evidence.weakest-link', at, `${e.level} is stronger than its weakest input`)
  }
  function gateStructure(s) {
    const f = feature(s.id, s.footprintSha256, s.ownerChunkId, s.id), ids = new Set()
    for (const [at, claim] of claimsOf(s)) gateClaim(`${s.id} ${at}`, claim)
    const H = s.heightM?.value, storeys = s.storeyHeightsM?.value
    if (typeof H === 'number' && Array.isArray(storeys)) { const sum = storeys.reduce((a, b) => a + b, 0); if (sum > H + TOL.heightM) add('structure.height-mismatch', s.id, `storeys add up to ${sum.toFixed(2)} m, height is ${H} m`) }
    for (const c of s.conflicts) if (c.status === 'resolved' && (!c.resolution || !c.by)) add('conflict.incomplete', s.id, `${c.field}: resolved without resolution and reviewer`)
    for (const fc of s.facades) {
      const at = fc.facadeId, L = Math.hypot(fc.b[0] - fc.a[0], fc.b[1] - fc.a[1])
      if (facadeIdFor(s.id, fc.a, fc.b) !== fc.facadeId) add('facade.id', at, 'facadeId does not match its endpoints')
      const edge = f && matchEdge(f.ring, fc.a, fc.b)
      if (f && !edge) add('facade.not-on-footprint', at, 'segment is not an edge of the footprint')
      else if (edge?.reversed) add('facade.reversed', at, 'segment runs B -> A; normalise with u = L - u first')
      for (const r of fc.absent) if (!r.classes?.length) add('facade.absent-classes', at, 'confirmed-absent area without classes')
      for (const r of fc.absent) if (rank(r.evidence.level) < rank('E4')) add('facade.absent-unreviewed', at, 'an area is only confirmed absent after review (E4 or better)')
      for (const c of fc.components) {
        const cid = `${at} ${c.componentId}`
        if (ids.has(c.componentId)) add('id.duplicate', cid, 'componentId used twice'); ids.add(c.componentId)
        const [u, v, w, h] = [c.u, c.v, c.w, c.h].map(x => x.value)
        if ([u, v, w, h].some(x => typeof x !== 'number') ) { if (rank(c.exists.evidence.level) >= rank('E4')) add('component.unplaced', cid, 'exists but has no complete position; runtime cannot place it', 'warn'); continue }
        if (w <= 0 || h <= 0 || u - w / 2 < -TOL.edgeM || u + w / 2 > L + TOL.edgeM) { add('component.out-of-facade', cid, `u ${u} +- ${w / 2} does not fit 0..${L.toFixed(2)}`); continue }
        if (typeof H === 'number' && v + h > H + TOL.heightM && !['water-tank', 'roof-vent', 'sign'].includes(c.class)) add('component.above-building', cid, `top at ${(v + h).toFixed(2)} m, building is ${H} m`)
        const rect = [u - w / 2, v, u + w / 2, v + h], cover = list => list.reduce((m, r) => Math.max(m, clippedArea(r.polygon, rect) / (w * h)), 0)
        if (c.exists.value === true && cover(fc.absent.filter(r => r.classes?.includes(c.class))) > .1) add('component.in-absent-area', cid, 'placed where this class is confirmed absent')
        if (rank(c.exists.evidence.level) >= rank('E4') && cover(fc.occluded) > .9 && cover(fc.visible) < .1) add('component.in-occluded-area', cid, 'confirmed although the area is fully occluded')
      }
      const all = new Set(s.facades.flatMap(x => x.components.map(c => c.componentId)))
      for (const c of fc.components) if (c.parentId && !all.has(c.parentId)) add('component.parent-missing', `${at} ${c.componentId}`, `parent ${c.parentId} not found`)
    }
  }
  function gateBundle(b) {
    if (contentHash(b) !== b.contentSha256) add('bundle.hash', b.ownerChunkId, 'contentSha256 does not match the content')
    const seen = new Set()
    for (const x of b.buildings) {
      if (seen.has(x.id)) add('bundle.duplicate-building', b.ownerChunkId, `${x.id} listed twice`); seen.add(x.id)
      const f = feature(x.id, x.footprintSha256, b.ownerChunkId, `${b.ownerChunkId} ${x.id}`)
      for (const fc of x.facades) if (f && facadeIdFor(x.id, f.ring[fc.edge] ?? [0, 0], f.ring[(fc.edge + 1) % f.ring.length]) !== fc.facadeId) add('facade.edge-index', fc.facadeId, `edge ${fc.edge} is not this facade`)
      const levels = [...JSON.stringify(x).matchAll(/"level":"(\w+)"/g)].map(m => m[1])
      if (b.channel === 'release' && levels.some(l => !['E2', 'E4', 'E5'].includes(l))) add('bundle.unreviewed', b.ownerChunkId, `${x.id}: a release bundle may only contain E2, E4 and E5`)
    }
    if (!POLICY.outputLicenses.includes(b.outputLicense)) add('license.output-invalid', b.ownerChunkId, `output licence "${b.outputLicense}"`)
    for (const a of b.attributions) { const compat = POLICY.shareAlikeCompatible[a.license]; if (a.license.startsWith('CC-BY-SA') && !compat?.includes(b.outputLicense)) add('license.sharealike', b.ownerChunkId, `${a.license} source cannot be published as ${b.outputLicense}`) }
  }
  return issues
}

/** Everything that rests on the given rights record or images (E05 withdrawal). Returns ids to re-review and chunks to rebuild. */
export function traceWithdrawal(records, { rightsIds = [], imageIds = [] }) {
  const of = t => records.filter(r => r.$type === t)
  const images = new Set([...imageIds, ...of('EvidenceImage').filter(i => rightsIds.includes(i.rightsId)).map(i => i.id)])
  const poses = of('CameraPoseRecord').filter(p => images.has(p.imageId)).map(p => p.id), observations = new Set(of('FacadeObservation').filter(o => images.has(o.imageId)).map(o => o.id))
  const claims = [], buildings = new Set(), chunks = new Set()
  for (const s of of('BuildingStructure')) for (const [at, c] of claimsOf(s)) if (c.evidence.observationIds?.some(id => observations.has(id))) { claims.push(`${s.id} ${at}`); buildings.add(s.id); chunks.add(s.ownerChunkId) }
  return { images: [...images], poses, observations: [...observations], claims, buildings: [...buildings], chunks: [...chunks] }
}
/** Coverage of a facade: share of [0,L]x[0,H] that is visible / occluded; the rest is unobserved. Overlaps are rasterised once (10 cm). */
export function facadeCoverage(f, heightM, step = .1) {
  const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), nu = Math.max(1, Math.round(L / step)), nv = Math.max(1, Math.round(heightM / step)), n = { visible: 0, occluded: 0, unobserved: 0 }
  const inside = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if ((b > p[1]) !== (d > p[1]) && p[0] < (c - a) * (p[1] - b) / (d - b) + a) r = !r } return r }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = [(i + .5) / nu * L, (j + .5) / nv * heightM]; n[f.visible.some(r => inside(p, r.polygon)) ? 'visible' : f.occluded.some(r => inside(p, r.polygon)) ? 'occluded' : 'unobserved']++ }
  return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, +(v / (nu * nv)).toFixed(4)]))
}
