// Phase 04E contract samples for Codex: synthetic, de-identified records. Every invalid sample is one mutation of a valid one.
//   node scripts/phase04e/make-fixtures.mjs            write data-src/phase04e/fixtures/{valid,invalid}/*.json + SHA256SUMS
//   node scripts/phase04e/make-fixtures.mjs --check    fail when the files on disk differ
import fs from 'node:fs'
import path from 'node:path'
import { chunkIdFor, centroid } from '../phase04c/export-chunks.mjs'
import { facadeFrame, facadePoint, facadesOf, footprintSha256, project, quatFromHeading, sha256 } from './lib/geometry.mjs'
import { contentHash } from './lib/gate.mjs'
import { buildBundle, buildIndex } from './lib/bundle.mjs'
import { ROOT } from './lib/registry.mjs'

const REV = 'synthetic-2026-12-19', AT = '2026-12-19T00:00:00Z', clone = structuredClone
const feature = (n, ring) => { const c = centroid(ring), id = `synthetic:way:${n}`
  return { $type: 'FeatureRecord', schemaVersion: 1, id, footprintRevision: REV, footprintSha256: footprintSha256(ring), ownerChunkId: chunkIdFor(...c), tileIds: ['synthetic'], ring } }
// Two row houses sharing a wall; the south side (edge 0) faces the street.
const E = 186600, N = 2472510
const F1 = feature(1, [[E, N], [E + 8, N], [E + 8, N + 12], [E, N + 12]]), F2 = feature(2, [[E + 8, N], [E + 14, N], [E + 14, N + 12], [E + 8, N + 12]])
const registry = new Map([F1, F2].map(f => [f.id, f])), front = facadesOf(F1.id, F1.ring)[0], BASE_H = 5.2, frame = facadeFrame(front.a, front.b, BASE_H)
const fake = t => sha256(`synthetic image ${t}`)
const rights = { $type: 'RightsRecord', schemaVersion: 1, id: 'rights-synthetic', source: 'synthetic', license: 'CC-BY-SA-4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', attribution: 'Synthetic contract sample',
  purposes: { view: 'yes', deriveAttributes: 'yes', aiProcess: 'yes', publishDerived: 'yes', publishImage: 'no' }, status: 'active', decidedBy: 'fixture', decidedAt: AT }
const image = n => ({ $type: 'EvidenceImage', schemaVersion: 1, id: `img-${n}`, rightsId: rights.id, status: 'active', source: 'other', capturedAt: '2025-05-01', retrievedAt: AT, author: 'synthetic', license: 'CC-BY-SA-4.0',
  licenseUrl: rights.licenseUrl, allowsDerivatives: true, shareAlike: true, allowsAIProcessing: 'yes', width: 2048, height: 1536, privacy: { status: 'blurred', method: 'synthetic', checkedBy: 'fixture' },
  spaces: [{ id: 'original', kind: 'original', width: 2048, height: 1536, sha256: fake(`${n}-original`) }, { id: 'undistorted', kind: 'undistorted', parentId: 'original', width: 2048, height: 1536, sha256: fake(`${n}-undistorted`) }] })
const pose = (n, e, heading) => ({ $type: 'CameraPoseRecord', schemaVersion: 1, id: `pose-${n}`, imageId: `img-${n}`, spaceId: 'undistorted', spaceSha256: fake(`${n}-undistorted`), crs: 'EPSG:3826', verticalDatum: 'saunter-scene-dem', projection: 'pinhole',
  center: [E + e, N - 9, BASE_H + 1.6], quaternion: quatFromHeading(heading, 4).map(v => +v.toFixed(12)), intrinsics: { fx: 1500, fy: 1500, cx: 1010, cy: 780, width: 2048, height: 1536 }, method: 'sfm-colmap',
  quality: { positionSigmaM: .05, rotationSigmaDeg: .1, reprojectionRmsPx: .8, scaleKnown: true, controlPoints: 6, heldOutPoints: 3, heldOutRmsM: .06 } })
const poses = [pose(1, 3, 0), pose(2, 7.5, -22)]
const rect = (u, v, w, h) => [[u - w / 2, v], [u + w / 2, v], [u + w / 2, v + h], [u - w / 2, v + h]]
const review = { status: 'accepted', by: 'reviewer-1', at: AT, selfReviewed: false }
const observe = (id, n, cls, state, poly, extra = {}) => ({ $type: 'FacadeObservation', schemaVersion: 1, id, imageId: `img-${n}`, poseId: `pose-${n}`, facadeId: front.facadeId, class: cls, state, facadePolygon: poly,
  pixelPolygon: poly.map(([u, v]) => { const p = project(poses[n - 1], facadePoint(frame, u, v)); return [+p.x.toFixed(2), +p.y.toFixed(2)] }), method: 'human-annotation', by: 'annotator-1', at: AT, review, ...extra })
const R = { window: rect(2, 3.9, 1.6, 1.3), door: rect(4, .05, 1.2, 2.2), blank: [[4.6, 3.4], [8, 3.4], [8, 6.2], [4.6, 6.2]], pole: [[6.2, 0], [7.4, 0], [7.4, 3], [6.2, 3]], all: [[0, 0], [8, 0], [8, 6.2], [0, 6.2]] }
const observations = [observe('obs-window-1', 1, 'window', 'present', R.window), observe('obs-window-2', 2, 'window', 'present', R.window),
  observe('obs-door-1', 1, 'door', 'present', R.door, { method: 'ai-detection', confidence: .91, model: { name: 'synthetic-detector', version: '0', weightsLicense: 'Apache-2.0' } }),
  observe('obs-blank-1', 1, 'window', 'confirmed-absent', R.blank), observe('obs-pole-1', 1, 'scooter', 'occluded', R.pole), observe('obs-wall-1', 1, 'wall', 'present', R.all)]
const seen = (...ids) => ({ level: 'E4', method: 'human-annotation', observationIds: ids, review }), C = (value, evidence) => ({ value, evidence }), unknown = { value: null, evidence: { level: 'none', method: 'none' } }
const component = (componentId, cls, [u, v, w, h], evidence, extra = {}) => ({ componentId, class: cls, exists: C(true, evidence), u: C(u, evidence), v: C(v, evidence), w: C(w, evidence), h: C(h, evidence), depth: unknown, ...extra })
const structure = { $type: 'BuildingStructure', schemaVersion: 1, id: F1.id, footprintSha256: F1.footprintSha256, ownerChunkId: F1.ownerChunkId, observedFrom: '2025-05-01', observedTo: '2025-05-01',
  heightM: C(6.5, seen('obs-wall-1')), storeyHeightsM: C([3.4, 3], seen('obs-wall-1')), roofForm: unknown,
  facades: [{ facadeId: front.facadeId, a: front.a, b: front.b, baseH: C(BASE_H, { level: 'E2', method: 'gis-geometry', sourceRevision: 'saunter-scene-dem' }), groundProfile: [[0, 0], [8, -.15]],
    visible: [{ polygon: R.all, evidence: seen('obs-wall-1') }], occluded: [{ polygon: R.pole, evidence: seen('obs-pole-1') }], absent: [{ polygon: R.blank, classes: ['window', 'balcony', 'air-conditioner'], evidence: seen('obs-blank-1') }],
    wallColour: C('#e9dfcb', seen('obs-wall-1')),
    components: [component('c-window-1', 'window', [2, 3.9, 1.6, 1.3], seen('obs-window-1', 'obs-window-2')), component('c-door-1', 'door', [4, .05, 1.2, 2.2], { ...seen('obs-door-1'), method: 'ai-detection' })] }], conflicts: [] }
const base = [F1, F2, rights, image(1), image(2), ...poses, ...observations, structure]
const get = (records, id) => records.find(r => r.id === id), S = r => get(r, F1.id + '') && r.find(x => x.$type === 'BuildingStructure'), fc = r => S(r).facades[0], win = r => fc(r).components[0]
const mutate = (fn, from = base) => { const r = clone(from); const out = fn(r); return Array.isArray(out) ? out : r }
const bundleOf = (records, channel) => { const s = records.filter(r => r.$type === 'BuildingStructure'); return buildBundle({ ownerChunkId: F1.ownerChunkId, structures: s, records, registry, channel, footprintRevision: REV }) }
const published = [F1, F2, bundleOf(base), buildIndex('synthetic', REV, [bundleOf(base)])], B = r => r.find(x => x.$type === 'ReconstructionBundle')
const rehash = r => { B(r).contentSha256 = contentHash(B(r)); const i = r.find(x => x.$type === 'ReconstructionIndex'); if (i) i.chunks[0].contentSha256 = B(r).contentSha256 }
const measure = r => { win(r).u.evidence = { level: 'E5', method: 'multi-view-triangulation', observationIds: ['obs-window-1', 'obs-window-2'], uncertainty: .04, reference: 'synthetic two-view triangulation', review } }

const valid = {
  'reviewed-building': base,
  'pending-review': mutate(r => { for (const o of r.filter(x => x.$type === 'FacadeObservation')) if (o.id.startsWith('obs-window')) o.review = { status: 'pending' }; for (const k of ['exists', 'u', 'v', 'w', 'h']) win(r)[k].evidence = { level: 'E3', method: 'human-annotation', observationIds: ['obs-window-1', 'obs-window-2'] } }),
  'measured-position': mutate(measure),
  'open-conflict': mutate(r => { S(r).conflicts = [{ field: 'building:heightM', observationIds: ['obs-wall-1', 'obs-window-2'], status: 'open' }] }),
  'release-bundle': published,
  'lineage-split': [F1, F2, { $type: 'FeatureLineage', schemaVersion: 1, id: 'lineage-1', fromRevision: REV, toRevision: 'synthetic-next', changes: [{ kind: 'split', from: [F1.id], to: [F1.id, F2.id], review }] }],
}
const I = (codes, records) => ({ codes: [].concat(codes), records })
const invalid = {
  'schema-wrong-version': I('schema', mutate(r => { S(r).schemaVersion = 2 })),
  'footprint-stale': I('feature.footprint-stale', mutate(r => { S(r).footprintSha256 = F2.footprintSha256 })),
  'feature-unknown': I('feature.unknown', mutate(r => r.filter(x => x !== get(r, F1.id) || x.$type !== 'FeatureRecord'))),
  'owner-mismatch': I('feature.owner-mismatch', mutate(r => { S(r).ownerChunkId = '3826-c125-E0-N0' })),
  'reversed-edge': I('facade.reversed', mutate(r => { const f = fc(r), [x] = facadesOf(F1.id, F1.ring); f.a = x.b; f.b = x.a; f.facadeId = `${F1.id}#f-${sha256(`${f.a.map(v => v.toFixed(2)).join(' ')}>${f.b.map(v => v.toFixed(2)).join(' ')}`).slice(0, 10)}` })),
  'facade-id-forged': I('facade.id', mutate(r => { fc(r).facadeId = `${F1.id}#f-0000000000` })),
  'component-outside-facade': I('component.out-of-facade', mutate(r => { win(r).u.value = 7.8 })),
  'component-in-absent-area': I('component.in-absent-area', mutate(r => { win(r).u.value = 6; win(r).w.value = 1 })),
  'component-in-occluded-area': I('component.in-occluded-area', mutate(r => { fc(r).visible = [{ polygon: [[0, 0], [6, 0], [6, 6.2], [0, 6.2]], evidence: seen('obs-wall-1') }]; Object.assign(win(r), component('c-window-1', 'window', [6.8, 1, .8, 1], seen('obs-window-1'))) })),
  'absent-unreviewed': I('facade.absent-unreviewed', mutate(r => { const e = fc(r).absent[0].evidence; e.level = 'E3'; delete e.review })),
  'height-contradiction': I('structure.height-mismatch', mutate(r => { S(r).storeyHeightsM.value = [3.4, 3, 3] })),
  'component-above-roof': I('component.above-building', mutate(r => { S(r).heightM.value = 4; S(r).storeyHeightsM.value = [4] })),
  'ai-promoted-without-review': I('evidence.promotion', mutate(r => { for (const k of ['exists', 'u', 'v', 'w', 'h']) delete fc(r).components[1][k].evidence.review })),
  'annotation-treated-as-checked': I(['evidence.promotion', 'evidence.unreviewed-observation'], mutate(r => { get(r, 'obs-window-1').review = { status: 'pending' }; delete win(r).u.evidence.review })),
  'random-as-open-data': I('evidence.promotion', mutate(r => { S(r).heightM.evidence = { level: 'E2', method: 'seeded-random', sourceRevision: REV } })),
  'weakest-link': I('evidence.weakest-link', mutate(r => { S(r).heightM.evidence.derivedFrom = ['E4', 'E1'] })),
  'unknown-with-value': I('evidence.unknown-value', mutate(r => { win(r).depth = { value: .12, evidence: { level: 'none', method: 'none' } } })),
  'measured-single-view': I('evidence.single-view', mutate(r => { measure(r); win(r).u.evidence.observationIds = ['obs-window-1'] })),
  'measured-no-scale': I('evidence.scale-unknown', mutate(r => { measure(r); get(r, 'pose-2').quality.scaleKnown = false })),
  'rejected-observation': I('evidence.rejected-observation', mutate(r => { get(r, 'obs-window-2').review = { status: 'rejected', by: 'reviewer-1', at: AT } })),
  'rights-unclear': I('rights.not-granted', mutate(r => { get(r, rights.id).purposes.deriveAttributes = 'unclear' })),
  'ai-processing-denied': I('rights.not-granted', mutate(r => { get(r, rights.id).purposes.aiProcess = 'no' })),
  'rights-withdrawn': I('rights.withdrawn', mutate(r => { Object.assign(get(r, rights.id), { status: 'withdrawn', withdrawnAt: AT }) })),
  'license-non-commercial': I('license.blocked', mutate(r => { get(r, rights.id).license = 'CC-BY-NC-SA-4.0' })),
  'license-google': I('license.blocked', mutate(r => { get(r, rights.id).source = 'google-street-view' })),
  'model-weights-nc': I('license.model-weights', mutate(r => { get(r, 'obs-door-1').model.weightsLicense = 'CC-BY-NC-4.0' })),
  'privacy-raw': I('privacy.unchecked', mutate(r => { get(r, 'img-1').privacy.status = 'raw' })),
  'reviewer-personal-data': I('schema', mutate(r => { get(r, 'obs-window-1').by = 'someone@example.com' })),
  'pose-other-image-version': I('pose.image-mismatch', mutate(r => { get(r, 'pose-1').spaceSha256 = fake('other') })),
  'pose-wrong-size': I('pose.size-mismatch', mutate(r => { Object.assign(get(r, 'pose-1').intrinsics, { width: 1024, height: 768, cx: 505, cy: 390 }) })),
  'pose-double-distortion': I('pose.double-distortion', mutate(r => { get(r, 'pose-1').intrinsics.k1 = -.1 })),
  'pose-not-unit': I('pose.quaternion', mutate(r => { get(r, 'pose-1').quaternion = [0, 0, 0, 2] })),
  'ambiguous-facade-accepted': I('observation.ambiguous-facade', mutate(r => { get(r, 'obs-window-1').facadeCandidates = [front.facadeId, facadesOf(F2.id, F2.ring)[0].facadeId] })),
  'bundle-tampered': I('bundle.hash', mutate(r => { B(r).buildings[0].facades[0].components[0].u = 3 }, published)),
  'bundle-duplicate-owner': I('bundle.duplicate-owner', mutate(r => { r.push(clone(B(r))) }, published)),
  'bundle-private-field': I('schema', mutate(r => { B(r).buildings[0].facades[0].components[0].observationIds = ['obs-window-1']; rehash(r) }, published)),
  'bundle-unreviewed': I('bundle.unreviewed', mutate(r => { B(r).buildings[0].heightM.level = 'E3'; rehash(r) }, published)),
  'bundle-relicensed': I('license.sharealike', mutate(r => { B(r).outputLicense = 'project-owned'; rehash(r) }, published)),
  'bundle-wrong-edge': I('facade.edge-index', mutate(r => { B(r).buildings[0].facades[0].edge = 2; rehash(r) }, published)),
}

const DIR = path.join(ROOT, 'data-src/phase04e/fixtures'), files = {}
for (const [n, records] of Object.entries(valid)) files[`valid/${n}.json`] = { contract: 'saunter-04e-1.0', synthetic: true, expect: 'pass', records }
for (const [n, { codes, records }] of Object.entries(invalid)) files[`invalid/${n}.json`] = { contract: 'saunter-04e-1.0', synthetic: true, expect: 'block', expectCodes: codes, records }
const text = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, JSON.stringify(v) + '\n']))
text.SHA256SUMS = Object.keys(text).sort().map(k => `${sha256(text[k])}  ${k}`).join('\n') + '\n'
if (process.argv.includes('--check')) {
  const norm = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : ''
  const stale = Object.entries(text).filter(([k, v]) => norm(path.join(DIR, k)) !== v).map(([k]) => k)
  console.log(stale.length ? `stale: ${stale.join(', ')}` : `${Object.keys(files).length} fixtures up to date`); process.exitCode = stale.length ? 1 : 0
} else {
  for (const [k, v] of Object.entries(text)) { const f = path.join(DIR, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v) }
  console.log(`${Object.keys(valid).length} valid, ${Object.keys(invalid).length} invalid`)
}
