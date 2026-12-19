// Phase 04E: annotation, alignment, fusion and candidate-row tests on made-up cameras. Offline, no image.
//   node scripts/phase04e/test-annotate.mjs      exit 1 on failure
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { alignFacade, markToFacade, undistort } from './lib/align.mjs'
import { applyReviews, fromAnnotation, fuseStructure } from './lib/annotate.mjs'
import { buildBundle } from './lib/bundle.mjs'
import { buildingIndex } from './lib/coverage.mjs'
import { validateRecords } from './lib/gate.mjs'
import { apply, facadeFrame, facadeIdFor, facadePoint, footprintSha256, project, quatFromHeading, quatToMatrix, transpose } from './lib/geometry.mjs'
import { ROOT } from './lib/registry.mjs'
import { judgeRow } from './lib/review.mjs'
import { facadeRows, frameFacade, union } from './lib/rows.mjs'
import { cropCamera, panoPixel, resample, wallOutline } from './lib/views.mjs'
import { lookUp, withFile } from './fetch-images.mjs'

let failed = 0, count = 0
const test = async (name, fn) => { count++; try { await fn(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message) } }
const close = (a, b, tol) => [].concat(a).forEach((v, i) => assert.ok(Math.abs(v - [].concat(b)[i]) <= tol, `[${i}] ${v} vs ${[].concat(b)[i]}`))
const A = [301000, 2772000], B = [301005.2, 2772000.9], H = 12.4, ring = [A, B, [301003.8, 2772009], [300998.6, 2772008.1]], F = facadeFrame(A, B), id = 'osm:way:1', facadeId = facadeIdFor(id, A, B)
const K = { fx: 3000, fy: 3000, cx: 2010, cy: 1490, k1: .05, k2: -.04, width: 4000, height: 3000 }
/** Camera at (u, v, d) of the facade frame, turned by yaw from facing the wall. */
const camera = (u, v, d, yaw, pitch, roll) => ({ center: facadePoint(F, u, v, d), quaternion: quatFromHeading(Math.atan2(-F.out[0], -F.out[1]) * 180 / Math.PI + yaw, pitch, roll), intrinsics: K })
const px = (cam, u, v) => { const p = project(cam, facadePoint(F, u, v)); return [p.x, p.y] }, rect = (cam, u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(q => px(cam, ...q))
const cams = [camera(-3, 1.6, 14, 25, 12, 2), camera(3, 1.7, 17, 0, 14, -1), camera(9, 1.5, 13, -27, 13, 1)]

await test('undistort inverts the lens model', () => { const c = { ...cams[0], intrinsics: { ...K, k1: 0, k2: 0 } }; close(undistort(px(cams[0], 2, 5), K), px(c, 2, 5), 1e-3) })
for (const [i, c] of cams.entries()) await test(`align: camera ${i + 1} and wall height come back from four corners`, () => {
  const r = alignFacade({ a: A, b: B, corners: rect(c, 0, 0, F.lengthM, H), intrinsics: K }); close(r.center, c.center, 2e-3); close(r.heightM, H, 2e-3); assert.ok(r.skewDeg < .01); close(r.quaternion, c.quaternion, 1e-4)
  close(markToFacade({ ...r, intrinsics: K }, F, [px(c, 1.3, 7.7)])[0], [1.3, 7.7], 3e-3)
})
await test('align: mirrored corners are refused', () => { const [a, b, c, d] = rect(cams[0], 0, 0, F.lengthM, H); assert.throws(() => alignFacade({ a: A, b: B, corners: [b, a, d, c], intrinsics: K }), /mirrored/) })
await test('align: 2 px of click noise moves the wall height by less than 2 %', () => { let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647 - .5; for (let i = 0; i < 50; i++) { const r = alignFacade({ a: A, b: B, corners: rect(cams[i % 3], 0, 0, F.lengthM, H).map(p => p.map(v => v + rnd() * 4)), intrinsics: K }); assert.ok(Math.abs(r.heightM - H) < .02 * H, String(r.heightM)) } })

// ---- annotation -> records
const at = '2026-12-19T00:00:00Z', yes = { view: 'yes', deriveAttributes: 'yes', aiProcess: 'no', publishDerived: 'yes', publishImage: 'no' }
const rights = { $type: 'RightsRecord', schemaVersion: 1, id: 'r', source: 'user', license: 'project-owned', licenseUrl: 'local', purposes: yes, status: 'active', decidedBy: 'owner-1', decidedAt: at }
const image = n => ({ $type: 'EvidenceImage', schemaVersion: 1, id: `img-${n}`, rightsId: 'r', status: 'active', source: 'user', capturedAt: `2025-06-1${n}T00:00:00Z`, retrievedAt: at, author: 'owner-1', license: 'project-owned', licenseUrl: 'local', allowsDerivatives: true, shareAlike: false, allowsAIProcessing: 'no', width: 4000, height: 3000, privacy: { status: 'blurred' }, spaces: [{ id: 'original', kind: 'original', width: 4000, height: 3000, sha256: null }] })
const feature = { $type: 'FeatureRecord', schemaVersion: 1, id, footprintRevision: 'test', footprintSha256: footprintSha256(ring), ownerChunkId: '3826-c125-E301000-N2772000', ring }, facade = { facadeId, a: A, b: B }
const annotate = (c, n, { du = 0, shift = 0, w = 1 } = {}) => ({ imageId: String(n), width: 4000, height: 3000, sha256: String(n).repeat(64), by: 'annotator-1', at, marks: [{ facadeId, class: 'facade-outline', pixels: rect(c, shift, 0, shift + F.lengthM, H) }, { facadeId, class: 'check-point', pixels: [px(c, shift + F.lengthM / 2, 0)] }, { facadeId, class: 'window', componentId: 'c-window-1', pixels: rect(c, 1 + du, 4, 1 + du + w, 5.5) }, { facadeId, class: 'occluded', pixels: rect(c, 3, 0, 5, 2) }] })
const convert = (list = cams.map((c, i) => annotate(c, i + 1))) => list.map((a, i) => fromAnnotation(a, { image: image(i + 1), facades: [facade], prior: cams[i] }))
const all = results => { const rec = results.flatMap(r => r.records); return [feature, rights, ...rec, fuseStructure({ feature, facades: [facade], observations: rec.filter(r => r.$type === 'FacadeObservation'), images: rec.filter(r => r.$type === 'EvidenceImage') })] }
const blocks = r => [...new Set(validateRecords(r).filter(i => i.level === 'block').map(i => i.code))], structure = r => r.find(x => x.$type === 'BuildingStructure')
const accept = results => results.map(r => ({ records: r.records.map(x => x.$type === 'FacadeObservation' ? { ...x, review: { status: 'accepted', by: 'reviewer-1', at } } : x) }))

await test('convert: clean annotations pass the gate, no warnings, small check error', () => { const r = convert(); assert.deepEqual(r.flatMap(x => x.warnings), []); assert.deepEqual(blocks(all(r)), []); assert.ok(r[0].records.find(x => x.$type === 'CameraPoseRecord').quality.heldOutRmsM < .01) })
await test('convert: everything stays E3 until a separate review', () => { const s = structure(all(convert())), levels = [...JSON.stringify(s).matchAll(/"level":"(\w+)"/g)].map(m => m[1]); assert.ok(levels.every(l => ['E3', 'none'].includes(l))); const c = s.facades[0].components[0]; close([c.u.value, c.v.value, c.w.value, c.h.value], [1.5, 4, 1, 1.5], .01) })
await test('convert: accepted observations give E4; unknown depth and ground height stay unknown', () => { const r = all(accept(convert())); assert.deepEqual(blocks(r), []); const s = structure(r); assert.equal(s.heightM.evidence.level, 'E4'); close(s.heightM.value, H, .01); assert.equal(s.facades[0].components[0].depth.value, null); assert.equal(s.facades[0].baseH.value, null) })
await test('bundle: without a ground height the facade is withheld, never placed at a guess', () => { const r = all(accept(convert())), b = buildBundle({ ownerChunkId: feature.ownerChunkId, structures: [structure(r)], records: r, registry: new Map([[id, feature]]), footprintRevision: 'test' }); assert.equal(b.buildings[0].facades.length, 0); assert.ok(b.buildings[0].withheld > 0); assert.ok(b.buildings[0].heightM) })
await test('convert: the neighbour annotated by mistake raises a warning', () => assert.match(convert([annotate(cams[0], 1, { shift: F.lengthM })])[0].warnings.join(), /right building/))
await test('fuse: images that disagree open a conflict', () => { const s = structure(all(convert([annotate(cams[0], 1), annotate(cams[1], 2, { du: .6 }), annotate(cams[2], 3)]))); assert.ok(s.conflicts.some(c => c.field === 'component:c-window-1.u' && c.status === 'open')) })
await test('convert: wrong file shape or a changed file is refused', () => { assert.throws(() => convert([{ ...annotate(cams[0], 1), width: 3000, height: 4000 }]), /wrong file/); const i = image(1); i.spaces[0].sha256 = 'f'.repeat(64); assert.throws(() => fromAnnotation(annotate(cams[0], 1), { image: i, facades: [facade], prior: cams[0] }), /not the file/) })
await test('convert: a floor line across the wall is enough when the roof is out of the picture; no building height is claimed', () => {
  const part = cams.map((c, i) => { const a = annotate(c, i + 1); a.marks[0] = { facadeId, class: 'wall-reference', pixels: rect(c, 0, 0, F.lengthM, 3.4) }; return a }), r = all(convert(part)), s = structure(r); assert.deepEqual(blocks(r), []); assert.equal(s.heightM.value, null); close(s.facades[0].components[0].v.value, 4, .01)
})
await test('convert: any corner 200 px off is refused, raises a warning, or disagrees with a second photo', () => {
  for (const [n, c] of cams.entries()) for (let k = 0; k < 4; k++) for (const axis of [0, 1]) for (const d of [-200, 200]) { const a = annotate(c, 1); a.marks = a.marks.slice(0, 1); a.marks[0].pixels[k][axis] += d; let caught; try { const bad = fromAnnotation(a, { image: image(1), facades: [facade], prior: c }), m = (n + 1) % 3, good = fromAnnotation(annotate(cams[m], 2), { image: image(2), facades: [facade], prior: cams[m] }); caught = bad.warnings.length > 0 || structure(all([bad, good])).conflicts.some(x => x.field === 'building:heightM') } catch { caught = true } assert.ok(caught, `camera ${n + 1} corner ${k} axis ${axis} ${d}`) }
})
await test('convert: a panorama crop uses its own camera and pixel space', () => {
  const cam = cropCamera({ center: facadePoint(F, 1, 1.7, 9) }, facade, H, 6000), K2 = cam.intrinsics, img = image(1); img.spaces.push({ id: 'crop-1', kind: 'perspective-crop', parentId: 'original', width: K2.width, height: K2.height, sha256: '1'.repeat(64) })
  const r = fromAnnotation({ ...annotate(cam, 1), width: K2.width, height: K2.height, spaceId: 'crop-1' }, { image: img, facades: [facade], prior: cam }); assert.deepEqual(r.warnings, []); assert.deepEqual(blocks(all([r])), []); const q = r.records.find(x => x.$type === 'CameraPoseRecord'); assert.equal(q.spaceId, 'crop-1'); close(q.center, cam.center, .01)
})
await test('convert: undecided rights are stopped by the gate', () => { const r = all(convert()).map(x => x.$type === 'RightsRecord' ? { ...x, purposes: { ...yes, deriveAttributes: 'unclear' } } : x); assert.ok(blocks(r).includes('rights.not-granted')) })

// ---- reviews
await test('review: accepted becomes E4 and self review is recorded; rejected is dropped; unreviewed stays E3', () => {
  const rec = convert().flatMap(r => r.records), obs = rec.filter(r => r.$type === 'FacadeObservation'), run = reviews => { const o = applyReviews(obs, { by: 'annotator-1', at, selfReviewed: true, reviews }); return fuseStructure({ feature, facades: [facade], observations: o, images: rec.filter(r => r.$type === 'EvidenceImage') }) }, win = obs.filter(o => o.class === 'window')
  const s = run(Object.fromEntries(obs.map(o => [o.id, 'accepted']))); assert.equal(s.facades[0].components[0].u.evidence.level, 'E4'); assert.equal(s.facades[0].components[0].u.evidence.review.selfReviewed, true)
  assert.equal(run({ [win[0].id]: 'accepted' }).facades[0].components[0].u.evidence.level, 'E3'); assert.equal(run(Object.fromEntries(win.map(o => [o.id, 'rejected']))).facades[0].components.length, 0)
  assert.throws(() => applyReviews(obs, { by: 'annotator-1', at, reviews: { [obs[0].id]: 'accepted' } }), /selfReviewed/); assert.throws(() => applyReviews(obs, { by: 'reviewer-1', at, reviews: { nope: 'accepted' } }), /unknown/)
})

// ---- photos and predicted outlines
await test('outline: corners land where the camera sees them; a wall behind the camera gives none', () => { const o = wallOutline(cams[1], facade, H); assert.equal(o.length, 32); close(o[0], px(cams[1], 0, 0), 1); close(o[16], px(cams[1], F.lengthM, H), 1); assert.equal(wallOutline(camera(3, 1.7, 17, 180, 0, 0), facade, H), null) })
await test('panorama: a crop shows each wall corner where the crop camera predicts it', () => {
  const W = 720, Hp = 360, pano = { center: facadePoint(F, 3, 1.7, 9), quaternion: quatFromHeading(40, 3, -2) }, cam = cropCamera(pano, facade, H, W), data = Buffer.alloc(W * Hp * 3)
  // Paint every panorama pixel with its own viewing direction, then read the directions back from the crop.
  const R = quatToMatrix(pano.quaternion); for (let j = 0; j < Hp; j++) for (let i = 0; i < W; i++) { const lon = ((i + .5) / W - .5) * 2 * Math.PI, lat = ((j + .5) / Hp - .5) * Math.PI, d = apply(R, [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]); for (let c = 0; c < 3; c++) data[(j * W + i) * 3 + c] = Math.round((d[c] + 1) * 127) }
  const out = resample({ data, width: W, height: Hp, quaternion: pano.quaternion }, cam), K = cam.intrinsics
  for (const [u, v] of [[.2, .2], [F.lengthM - .2, .2], [F.lengthM - .2, H - .2], [.2, H - .2]]) { const p = facadePoint(F, u, v), q = project(cam, p), n = p.map((x, i) => x - pano.center[i]), L = Math.hypot(...n), k = (Math.floor(q.y) * K.width + Math.floor(q.x)) * 3; assert.ok(q.x > 0 && q.y > 0 && q.x < K.width && q.y < K.height); for (let c = 0; c < 3; c++) assert.ok(Math.abs(out[k + c] / 127 - 1 - n[c] / L) < .03) }
  close(panoPixel(apply(transpose(R), apply(R, [0, 0, 1])), W, Hp), [W / 2, Hp / 2], 1e-6)
})
await test('download: only Mapillary hosts; token stays in the header; author, hash and path are kept', async () => {
  const reply = url => async (u, o) => { assert.ok(!u.includes('SECRET')); assert.equal(o.headers.Authorization, 'OAuth SECRET'); return { ok: true, json: async () => ({ thumb_original_url: url, creator: { username: 'someone' } }) } }
  assert.equal((await lookUp('12', { token: 'SECRET', fetcher: reply('https://scontent.xx.fbcdn.net/a.jpg') })).creator, 'someone'); await assert.rejects(lookUp('12', { token: 'SECRET', fetcher: reply('https://fbcdn.net.example.com/a.jpg') }), /unexpected/); await assert.rejects(lookUp('../x', { token: 'SECRET' }), /number/)
  const r = withFile({ id: 'img-mapillary-12', author: 'Mapillary contributor' }, { width: 4, height: 3, sha256: 'a'.repeat(64), creator: 'someone', at }); assert.equal(r.author, 'someone'); assert.equal(r.storagePath, 'images/mapillary-12.jpg'); assert.equal(r.spaces[0].sha256.length, 64)
})
await test('rights decision: reading by a person is allowed; AI and publication are not yet', () => { const r = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/rights/mapillary.json'), 'utf8')); assert.deepEqual(blocks([r]), []); assert.equal(r.purposes.deriveAttributes, 'yes'); for (const k of ['aiProcess', 'publishDerived', 'publishImage']) assert.notEqual(r.purposes[k], 'yes') })

// ---- rows
const house = (n, x, y = 0, w = 5) => ({ id: `h${n}`, ring: [[x, y], [x + w, y], [x + w, y + 8], [x, y + 8]] })
await test('rows: neighbours on one street form a row; back-to-back houses do not', () => { const list = [house(1, 0), house(2, 5), house(3, 10), house(4, 0, 8), house(5, 5, 8)], rows = facadeRows(list, buildingIndex(list)).map(r => r.map(x => x.feature.id)); assert.ok(rows.some(r => r.join() === 'h1,h2,h3')); assert.ok(rows.every(r => !(r.includes('h1') && r.includes('h4')))) })
await test('rows: a camera too close cannot frame the upper floors', () => {
  const h = house(1, 0), near = buildingIndex([h]), f = { a: [0, 0], b: [5, 0], lengthM: 5 }, cam = d => ({ id: String(d), en: [2.5, -d], center: [2.5, -d, 1.7], quaternion: quatFromHeading(0), capturedAt: 0, intrinsics: { ...K, cx: 2000, cy: 1500, k1: 0, k2: 0 } })
  const close4 = frameFacade(cam(4), f, 12.8, near), far = frameFacade(cam(28), f, 12.8, near); assert.ok(close4.share < .5); assert.equal(far.share, 1); assert.equal(union([close4, far]), 1)
})
// ---- human judgement
const pack = { buildings: [{}, {}, {}], images: [1, 2, 3].map(n => ({ id: `i${n}`, pass: n < 3 ? 1 : 2, expects: [0, 1, 2].map(building => ({ building, angleDeg: 20 })) })) }
const look = (o = {}) => ({ images: Object.fromEntries(pack.images.map(i => [i.id, { sharp: 'yes', privacy: 'ok', buildings: [0, 1, 2].map(() => ({ match: 'yes', occlusion: 'none', upper: 'full', ...o })) }])) })
await test('judge: needs a person for every building; heavy occlusion or a mismatch fails', () => {
  assert.equal(judgeRow(pack, undefined).ok, false); assert.equal(judgeRow(pack, look()).ok, true); assert.equal(judgeRow(pack, look({ occlusion: 'heavy' })).ok, false); assert.equal(judgeRow(pack, look({ upper: 'partial' })).ok, false); assert.equal(judgeRow(pack, look({ occlusion: undefined })).ok, false)
  const j = look(); j.images.i1.buildings[1].match = 'no'; assert.deepEqual(judgeRow(pack, j).run, []); const p = look(); p.images.i2.privacy = 'problem'; assert.equal(judgeRow(pack, p).ok, false)
})
await test('validation cases: footprints pass the gate and stay apart from the island registry', () => {
  const dir = path.join(ROOT, 'data-src/phase04e/validation'), island = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/registry/liu-qiu.json'), 'utf8')).features, files = fs.readdirSync(dir).filter(n => n.endsWith('.json')); assert.ok(files.length)
  for (const n of files) { const c = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); assert.deepEqual(blocks(c.records), []); for (const [i, a] of c.attributes.entries()) { assert.ok(!island[a.id]); assert.equal(facadeIdFor(a.id, a.a, a.b), a.facadeId); assert.equal(c.records[i].id, a.id) } assert.ok(!/mapillary|image/i.test(JSON.stringify(c))) }
})
console.log(`\n${count - failed}/${count} passed`); process.exitCode = failed ? 1 : 0
