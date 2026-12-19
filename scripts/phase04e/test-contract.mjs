// Phase 04E contract tests: gate samples, geometry round trips, registry, public bundle and withdrawal.
//   node scripts/phase04e/test-contract.mjs      exit 1 on failure
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { twd97ToWgs84 } from '../../src/data/geography/liuqiu-projection.ts'
import * as g from './lib/geometry.mjs'
import { buildBundle } from './lib/bundle.mjs'
import { METHOD_CEILING, claimsOf, facadeCoverage, traceWithdrawal, validateRecords } from './lib/gate.mjs'
import { ROOT, loadRegistry } from './lib/registry.mjs'

let failed = 0, count = 0
const test = (name, fn) => { count++; try { fn(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message) } }
const close = (a, b, tol, what = '') => [].concat(a).forEach((v, i) => assert.ok(Math.abs(v - [].concat(b)[i]) <= tol, `${what}[${i}] ${v} vs ${[].concat(b)[i]}`))
const DIR = path.join(ROOT, 'data-src/phase04e/fixtures'), load = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))

// ---- gate samples
for (const kind of ['valid', 'invalid']) for (const n of fs.readdirSync(path.join(DIR, kind)).sort()) test(`${kind}/${n}`, () => {
  const spec = load(`${kind}/${n}`), codes = [...new Set(validateRecords(spec.records, { synthetic: true }).filter(i => i.level === 'block').map(i => i.code))]
  if (kind === 'valid') assert.deepEqual(codes, []); else for (const c of spec.expectCodes) assert.ok(codes.includes(c), `expected ${c}, got ${codes.join(', ') || 'nothing'}`)
})
const base = load('valid/reviewed-building.json').records, S = base.find(r => r.$type === 'BuildingStructure'), features = new Map(base.filter(r => r.$type === 'FeatureRecord').map(f => [f.id, f])), P = base.filter(r => r.$type === 'CameraPoseRecord')
test('synthetic features are rejected outside fixtures', () => assert.ok(validateRecords(base).some(i => i.code === 'feature.synthetic')))

// ---- E01 / E02
const ring = features.get(S.id).ring
test('footprint hash ignores direction, start vertex and closing point, not a moved corner', () => {
  const h = g.footprintSha256(ring)
  assert.equal(g.footprintSha256([...ring].reverse()), h); assert.equal(g.footprintSha256([...ring.slice(2), ...ring.slice(0, 2)]), h); assert.equal(g.footprintSha256([...ring, ring[0]]), h)
  assert.notEqual(g.footprintSha256(ring.map((p, i) => i ? p : [p[0] + .05, p[1]])), h)
})
test('facade normals point away from the footprint, also for a clockwise source ring', () => {
  for (const r of [ring, [...ring].reverse()]) for (const f of g.facadesOf(S.id, r)) { const k = g.facadeFrame(f.a, f.b), p = g.facadePoint(k, f.lengthM / 2, 0, .1); assert.ok(!g.inRing(p, r)); assert.ok(g.inRing(g.facadePoint(k, f.lengthM / 2, 0, -.1), r)) }
})
const F = S.facades[0], frame = g.facadeFrame(F.a, F.b, F.baseH.value)
test('facade coordinates round trip and reversed edge (u -> L - u)', () => {
  const w = g.facadePoint(frame, 2, 3.9, .4); close(Object.values(g.facadeCoords(frame, w)), [2, 3.9, .4], 1e-6)
  const rev = g.facadeFrame(F.b, F.a, F.baseH.value), c = g.facadeCoords(rev, w); close(g.flipU(c.u, rev.lengthM), 2, 1e-6); close(-c.d, .4, 1e-6); assert.ok(g.matchEdge(ring, F.b, F.a).reversed)
})

// ---- coordinates
test('WGS84 -> EPSG:3826 inverts the project function within 1 mm', () => { for (const p of [[183000, 2469000], [186591, 2472502.8], [250000, 2700000]]) close(g.wgs84ToTwd97(...twd97ToWgs84(p)), p, .001) })
test('grid convergence agrees with a finite difference', () => {
  const lon = 120.383, lat = 22.35, a = g.wgs84ToTwd97(lon, lat), b = g.wgs84ToTwd97(lon, lat + .001), gridAz = Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI
  close(gridAz, -g.convergenceDeg(lon, lat), 1e-3); const v = g.apply(g.trueToGrid([[1, 0, 0], [0, 1, 0], [0, 0, 1]], g.convergenceDeg(lon, lat)), [0, 1, 0]); close(Math.atan2(v[0], v[1]) * 180 / Math.PI, gridAz, 1e-3)
})

// ---- E04 camera
const pose = P[1], axis = v => g.apply(g.quatToMatrix(pose.quaternion), v), at = v => v.map((x, i) => x + pose.center[i])
test('forward hits the principal point, right goes right, up goes up', () => {
  const c = g.project(pose, at(axis([0, 0, 10]))), r = g.project(pose, at(axis([1, 0, 10]))), K = pose.intrinsics; close([c.x, c.y, c.depth], [K.cx, K.cy, 10], 1e-6)
  assert.ok(r.x > c.x); close(r.y, c.y, 1e-6); const q = at(axis([0, 0, 10])); assert.ok(g.project(pose, [q[0], q[1], q[2] + 1]).y < c.y)
  assert.ok(g.project(pose, at(axis([0, 0, -5]))).depth < 0)
})
test('heading prior: 90 deg looks east, positive pitch looks up, positive roll turns clockwise', () => {
  const f = (...a) => g.apply(g.quatToMatrix(g.quatFromHeading(...a)), [0, 0, 1]); close(f(90), [1, 0, 0], 1e-9); close(f(0), [0, 1, 0], 1e-9); assert.ok(f(0, 10)[2] > 0)
  assert.ok(g.apply(g.quatToMatrix(g.quatFromHeading(0, 0, 10)), [1, 0, 0])[2] < 0)
})
test('mirrored axes are refused', () => assert.throws(() => g.matrixToQuat([[-1, 0, 0], [0, 1, 0], [0, 0, 1]]), /not a rotation/))
test('matrix <-> quaternion for all branches', () => { for (const q of [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [.5, .5, -.5, .5], [.9, .1, .2, .05]]) { const n = Math.hypot(...q), m = g.quatToMatrix(q.map(v => v / n)); g.quatToMatrix(g.matrixToQuat(m)).forEach((r, i) => close(r, m[i], 1e-9)) } })
test('world-to-camera extrinsics convert to centre and rotation', () => {
  const R = g.transpose(g.quatToMatrix(pose.quaternion)), t = g.apply(R, pose.center).map(v => -v), r = g.fromWorldToCamera(R, t); close(r.center, pose.center, 1e-3); close(r.quaternion.map(Math.abs), pose.quaternion.map(Math.abs), 1e-9)
})
test('pixel -> facade -> pixel for every window corner', () => { for (const p of P) for (const [u, v] of [[1.2, 3.9], [2.8, 5.2], [4, .05]]) { const q = g.project(p, g.facadePoint(frame, u, v)), b = g.pixelToFacade(p, frame, q.x, q.y); close([b.u, b.v, b.d], [u, v, 0], 1e-6) } })
test('real three.js camera gives the same pixels (off-centre principal point, tile origin, H0)', () => {
  const o = [186000, 2472000, 1.5], K = pose.intrinsics, b = g.frustum(K, .1), cam = new THREE.PerspectiveCamera()
  cam.position.set(...g.toThreePoint(pose.center, o)); cam.quaternion.set(...g.toThreeQuaternion(pose.quaternion)); cam.updateMatrixWorld()
  cam.projectionMatrix.makePerspective(b.left, b.right, b.top, b.bottom, .1, 500); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  for (const [u, v, d] of [[0, 0, 0], [8, 6.2, 0], [2, 4, .8]]) { const w = g.facadePoint(frame, u, v, d), n = new THREE.Vector3(...g.toThreePoint(w, o)).project(cam), e = g.project(pose, w); close([(n.x + 1) / 2 * K.width, (1 - n.y) / 2 * K.height], [e.x, e.y], .01) }
})
test('two tiles place the same point identically', () => { const w = g.facadePoint(frame, 2, 3), a = [186000, 2472000, 0], b = [185000, 2472000, 0], p = g.toThreePoint(w, a), q = g.toThreePoint(w, b); close([p[0] + a[0], p[1], a[1] - p[2]], [q[0] + b[0], q[1], b[1] - q[2]], 1e-6) })

// ---- E03 coverage, E05, E06
test('coverage: visible + occluded + unobserved = 1 and overlaps count once', () => {
  const c = facadeCoverage(F, 6.2), twice = facadeCoverage({ ...F, visible: [...F.visible, ...F.visible] }, 6.2); assert.deepEqual(c, twice); close(c.visible + c.occluded + c.unobserved, 1, 1e-3)
  assert.equal(facadeCoverage({ ...F, visible: [], occluded: [] }, 6.2).unobserved, 1)
})
test('no method reaches E4 or E5 without a review', () => { for (const [m, [plain]] of Object.entries(METHOD_CEILING)) assert.ok(!['E4', 'E5'].includes(plain), m) })
const make = (records, channel) => { const s = records.filter(r => r.$type === 'BuildingStructure'); return buildBundle({ ownerChunkId: s[0].ownerChunkId, structures: s, records, registry: features, channel, footprintRevision: 'synthetic-2026-12-19' }) }
test('public bundle holds no private identifiers', () => { const t = JSON.stringify(make(base)); for (const bad of ['obs-', 'img-', 'pose-', 'reviewer', 'annotator', 'observationIds', 'center', 'quaternion']) assert.ok(!t.includes(bad), bad) })
test('bundle does not depend on record order', () => assert.equal(make([...base].reverse()).contentSha256, make(base).contentSha256))
test('unknown depth stays out of the bundle and is counted', () => { const b = make(base).buildings[0]; assert.ok(b.facades[0].components.every(c => !c.depth)); assert.ok(b.withheld > 0) })
test('pending observations appear only in the review channel', () => { const r = load('valid/pending-review.json').records; assert.ok(!make(r).buildings[0].facades[0].components.some(c => c.id === 'c-window-1')); assert.ok(make(r, 'review').buildings[0].facades[0].components.some(c => c.id === 'c-window-1')) })
test('an open conflict withholds the field', () => assert.equal(make(load('valid/open-conflict.json').records).buildings[0].heightM, undefined))
test('withdrawal: trace finds everything and a rebuild drops it', () => {
  const t = traceWithdrawal(base, { rightsIds: ['rights-synthetic'] }); assert.deepEqual(t.images, ['img-1', 'img-2']); assert.equal(t.observations.length, 6); assert.deepEqual(t.chunks, [S.ownerChunkId]); assert.ok(t.claims.length > 10)
  const one = traceWithdrawal(base, { imageIds: ['img-2'] }); assert.deepEqual(one.observations, ['obs-window-2']); assert.equal(one.claims.length, 5)
  const after = structuredClone(base); after.find(r => r.$type === 'RightsRecord').status = 'withdrawn'; const b = make(after).buildings[0]; assert.equal(b.facades[0].components.length, 0); assert.equal(b.heightM, undefined); assert.equal(make(after).attributions.length, 0)
})
test('every claim path has the documented prefix', () => { for (const [at] of claimsOf(S)) assert.match(at, /^(building:\w|facade:.+\.\w|component:.+\.\w)/) })

// ---- real registry
const registry = loadRegistry()
test('registry: 1,868 buildings, owners equal the published chunk index, unique facade ids', () => {
  assert.equal(registry.size, 1868); const dir = path.join(ROOT, 'data-src/phase04/chunks')
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) for (const c of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).chunks) for (const b of c.buildings ?? []) assert.equal(registry.get(b).ownerChunkId, c.chunkId)
  const ids = [...registry.values()].flatMap(r => g.facadesOf(r.id, r.ring).map(f => f.facadeId)); assert.equal(new Set(ids).size, ids.length)
})
test('registry file on disk matches the scene files', () => { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/registry/liu-qiu.json'), 'utf8')); assert.equal(Object.keys(j.features).length, registry.size); for (const [id, [hash, owner]] of Object.entries(j.features)) { assert.equal(registry.get(id).footprintSha256, hash); assert.equal(registry.get(id).ownerChunkId, owner) } })

console.log(`\n${count - failed}/${count} passed`); process.exitCode = failed ? 1 : 0
