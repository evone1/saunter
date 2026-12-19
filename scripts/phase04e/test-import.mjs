// Phase 04E import, Mapillary client and coverage tests. Offline: the API is mocked and every place is made up.
//   node scripts/phase04e/test-import.mjs      exit 1 on failure
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { validateRecords } from './lib/gate.mjs'
import { fromManifest, fromMapillary, mergeRecords, withdraw } from './lib/import.mjs'
import { FIELDS, cameraOf, quaternionOf, searchImages } from './lib/mapillary.mjs'
import { buildingIndex, facadeViews, groupsOf } from './lib/coverage.mjs'

let failed = 0, count = 0
const test = async (name, fn) => { count++; try { await fn(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message) } }
const blocks = records => [...new Set(validateRecords(records, { synthetic: true }).filter(i => i.level === 'block').map(i => i.code))]
// Level camera looking grid-true east: OpenCV right = south, down = -up, forward = east. World-to-camera rows are those axes.
const item = (o = {}) => ({ id: '1', geometry: { coordinates: [120.37, 22.34] }, computed_geometry: { coordinates: [120.37, 22.34] }, computed_compass_angle: 90, computed_rotation: [1.2091995761561, -1.2091995761561, 1.2091995761561], computed_altitude: 12, captured_at: 1.7e12, camera_type: 'perspective', camera_parameters: [.8, .01, -.02], width: 4000, height: 3000, sequence: 's', ...o })
const ok = data => ({ ok: true, status: 200, json: async () => ({ data }) }), bad = (status, code) => ({ ok: false, status, json: async () => ({ error: { code } }) })

await test('import: records pass the gate, every purpose undecided', () => {
  const { records } = fromMapillary([item()], '2026-12-19T00:00:00Z'); assert.deepEqual(blocks(records), [])
  const p = records.find(r => r.$type === 'RightsRecord').purposes; for (const k of ['view', 'deriveAttributes', 'aiProcess', 'publishDerived']) assert.equal(p[k], 'unclear'); assert.equal(p.publishImage, 'no')
})
await test('import: an observation on an undecided image is blocked', () => {
  const { records } = fromMapillary([item()], '2026-12-19T00:00:00Z')
  const base = JSON.parse(fs.readFileSync(new URL('../../data-src/phase04e/fixtures/valid/reviewed-building.json', import.meta.url), 'utf8')).records, seen = base.find(r => r.$type === 'FacadeObservation')
  assert.ok(blocks([...records, ...base.filter(r => r.$type === 'FeatureRecord'), { ...seen, imageId: 'img-mapillary-1', poseId: 'pose-mapillary-1' }]).includes('rights.not-granted'))
})
await test('import: platform rotation becomes a grid quaternion that agrees with the platform heading', () => {
  const i = item(), [x, y, z, w] = quaternionOf(i), az = (Math.atan2(2 * (x * z + w * y), 2 * (y * z - w * x)) * 180 / Math.PI + 360) % 360
  assert.ok(Math.abs(Math.hypot(x, y, z, w) - 1) < 1e-9); assert.ok(Math.abs(az - cameraOf(i).heading) < 1e-3, `${az} vs ${cameraOf(i).heading}`); assert.ok(Math.abs(az - 90) > .1, 'convergence applied')
})
await test('import: no altitude or panorama gives an image without a pose, and a note', () => {
  const r = fromMapillary([item({ computed_altitude: undefined }), item({ id: '2', camera_type: 'spherical' })], 'x'); assert.equal(r.records.filter(x => x.$type === 'CameraPoseRecord').length, 0); assert.equal(r.records.filter(x => x.$type === 'EvidenceImage').length, 2); assert.equal(r.notes.length, 2)
})
await test('import: contributor names are neither requested nor stored', () => { assert.ok(!FIELDS.some(f => /creator|user|thumb|url/i.test(f))); assert.ok(!JSON.stringify(fromMapillary([item({ creator: { username: 'someone' } })], 'x')).includes('someone')) })
const rights = { id: 'r', source: 'user', license: 'user-owned-with-consent', licenseUrl: 'local', decidedBy: 'owner-1', decidedAt: '2026-12-19', purposes: { view: 'yes' } }
const photo = { file: 'C:/private/a.jpg', id: 'img-a', rightsId: 'r', source: 'user', capturedAt: null, author: 'owner-1', license: 'user-owned-with-consent', licenseUrl: 'local', shareAlike: false, allowsDerivatives: true, privacy: { status: 'blurred' } }, probe = async () => ({ width: 100, height: 80, sha256: 'a'.repeat(64), rotated: true })
await test('manifest: hash and size are stored, the local path is not, unset purposes stay unclear', async () => {
  const { records, notes } = await fromManifest({ rights: [rights], images: [photo] }, '2026-12-19', probe); assert.deepEqual(blocks(records), []); assert.ok(!JSON.stringify(records).includes('private')); assert.equal(records[0].purposes.deriveAttributes, 'unclear'); assert.equal(records[1].spaces[0].sha256, 'a'.repeat(64)); assert.equal(notes.length, 1)
})
await test('manifest: missing licence is refused, unblurred is blocked by the gate', async () => {
  await assert.rejects(fromManifest({ rights: [rights], images: [{ ...photo, license: undefined }] }, 'x', probe), /missing license/)
  assert.ok(blocks((await fromManifest({ rights: [rights], images: [{ ...photo, privacy: { status: 'raw' } }] }, 'x', probe)).records).includes('privacy.unchecked'))
})
await test('merge: a stored decision or withdrawal survives re-import; a changed file is refused', async () => {
  const first = fromMapillary([item()], 'x').records, gone = withdraw(first, { rightsIds: ['rights-mapillary'] }, '2026-12-20'), again = mergeRecords(gone, first); assert.equal(again.added, 0); assert.equal(again.records.find(r => r.$type === 'RightsRecord').status, 'withdrawn')
  const a = (await fromManifest({ rights: [rights], images: [photo] }, 'x', probe)).records, b = (await fromManifest({ rights: [rights], images: [photo] }, 'x', async () => ({ width: 100, height: 80, sha256: 'b'.repeat(64) }))).records; assert.throws(() => mergeRecords(a, b), /changed/)
  assert.throws(() => withdraw(first, { imageIds: ['typo'] }, 'x'), /not found/)
})
await test('client: token only in the header, full boxes are split, results are unique', async () => {
  const seen = []; let first = true
  const out = await searchImages([0, 0, .05, .05], { token: 'SECRET', fetcher: async (url, o) => { seen.push(url); assert.ok(!url.includes('SECRET')); assert.equal(o.headers.Authorization, 'OAuth SECRET'); if (first) { first = false; return ok(Array.from({ length: 2000 }, (_, i) => ({ id: `x${i}` }))) } return ok([{ id: 'a' }]) } })
  assert.equal(seen.length, 5); assert.deepEqual(out, [{ id: 'a' }])
})
await test('client: a refused token stops at once and is not in the message', async () => { let n = 0; await assert.rejects(searchImages([0, 0, .01, .01], { token: 'SECRET', fetcher: async () => { n++; return bad(401, 190) } }), e => /refused/.test(e.message) && !e.message.includes('SECRET')); assert.equal(n, 1) })
await test('client: persistent failure is an error, never an empty result', async () => { await assert.rejects(searchImages([0, 0, .01, .01], { token: 't', fetcher: async () => bad(500, 1) }), /still fails/) })

// Building 10 x 8 m; its south wall lies on y = 0 and faces a street to the south.
const house = { id: 'h', ring: [[0, 0], [10, 0], [10, 8], [0, 8]] }, cam = (x, y, o = {}) => ({ en: [x, y], heading: 0, hfovDeg: 70, pano: false, longSide: 4000, capturedAt: 1.7e12, ...o })
const row = [cam(2, -8, { heading: 20 }), cam(5, -8), cam(8, -8, { heading: -20 + 360 })]
await test('coverage: three positions with a frontal view pass', () => { const r = facadeViews(house, row, buildingIndex([house])); assert.equal(r.positions, 3); assert.ok(r.frontal >= 1 && r.passes); assert.equal(r.lengthM, 10) })
await test('coverage: looking away, standing on one spot, or low resolution does not pass', () => {
  const near = buildingIndex([house]); assert.equal(facadeViews(house, row.map(c => ({ ...c, heading: 180 })), near).views, 0)
  assert.equal(facadeViews(house, [cam(5, -8), cam(5.3, -8), cam(5.6, -8)], near).passes, false); assert.equal(facadeViews(house, row.map(c => ({ ...c, longSide: 1024 })), near).passes, false)
})
await test('coverage: another building in front blocks the view', () => { const wall = { id: 'w', ring: [[-20, -4], [30, -4], [30, -3], [-20, -3]] }; assert.equal(facadeViews(house, row, buildingIndex([house, wall])).views, 0) })
await test('coverage: groups need touching walls', () => { const b = { id: 'b', ring: [[10.1, 0], [20, 0], [20, 8], [10.1, 8]] }, c = { id: 'c', ring: [[23, 0], [30, 0], [30, 8], [23, 8]] }, all = [house, b, c]; assert.deepEqual(groupsOf(all, buildingIndex(all)).map(x => x.length), [2, 1]) })
console.log(`\n${count - failed}/${count} passed`); process.exitCode = failed ? 1 : 0
