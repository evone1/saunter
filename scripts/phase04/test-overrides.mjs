// Phase 04B standalone tests for BuildingOverride resolution (src/scene/buildingOverrides.ts).
// Usage: node scripts/phase04/test-overrides.mjs   (exit 1 on any failure)
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'saunter-04b-')), 'overrides.mjs')
await build({ entryPoints: ['src/scene/buildingOverrides.ts'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'warning' })
const { resolveBuildingOverrides, yawFor, scaleFor, overrideActive } = await import(pathToFileURL(out).href)

const sq = (e, n, s = 4) => [[e, n], [e + s, n], [e + s, n + s], [e, n + s]]
const fp = [{ id: 1, ring: sq(0, 0) }, { id: 2, ring: sq(5, 0) }, { id: 3, ring: sq(10, 0) }, { id: 4, ring: sq(30, 30) }]
const models = new Set(['asset-a', 'asset-b'])
const has = id => models.has(id)
let passed = 0
const test = (name, fn) => { fn(); passed++; console.log('ok', name) }

test('no overrides = legacy: nothing hidden, no warnings', () => {
  const r = resolveBuildingOverrides({}, fp, has)
  assert.equal(r.hidden.size, 0); assert.equal(r.ownerOf.size, 0); assert.equal(r.warnings.length, 0)
})
test('legacy override without group keeps only its own footprint', () => {
  const r = resolveBuildingOverrides({ 'osm:way:1': { assetId: 'asset-a', reference: 'x' } }, fp, has)
  assert.equal(r.ownerOf.get('osm:way:1'), 'osm:way:1'); assert.equal(r.hidden.size, 0)
  assert.equal(r.collision.get('osm:way:1'), 'footprint')
})
test('inactive override (no model / no reference) changes nothing', () => {
  assert.equal(overrideActive({ assetId: 'missing', reference: 'x' }, has), false)
  const r = resolveBuildingOverrides({ 'osm:way:1': { assetId: 'missing', reference: 'x', groupIds: ['osm:way:2'] },
    'osm:way:3': { assetId: 'asset-a', groupIds: ['osm:way:2'] } }, fp, has)
  assert.equal(r.hidden.size, 0)
})
test('groupIds hide members exactly once (no double display)', () => {
  const r = resolveBuildingOverrides({ 'osm:way:1': { assetId: 'asset-a', reference: 'x', groupIds: ['osm:way:2', 'osm:way:3'] } }, fp, has)
  assert.deepEqual([...r.hidden].sort(), ['osm:way:2', 'osm:way:3'])
  assert.equal(r.ownerOf.get('osm:way:3'), 'osm:way:1'); assert.ok(!r.hidden.has('osm:way:1'))
})
test('exclusionPolygon claims footprints by centroid', () => {
  const r = resolveBuildingOverrides({ 'osm:way:1': { assetId: 'asset-a', reference: 'x', exclusionPolygon: [[-1, -1], [9.5, -1], [9.5, 5], [-1, 5]] } }, fp, has)
  assert.deepEqual([...r.hidden], ['osm:way:2'])
})
test('two groups claiming one member = conflict, member stays visible', () => {
  const r = resolveBuildingOverrides({
    'osm:way:1': { assetId: 'asset-a', reference: 'x', groupIds: ['osm:way:2'] },
    'osm:way:3': { assetId: 'asset-b', reference: 'y', groupIds: ['osm:way:2'] } }, fp, has)
  assert.equal(r.conflicts.length, 1); assert.ok(!r.hidden.has('osm:way:2'))
})
test('an owner is never hidden by another group', () => {
  const r = resolveBuildingOverrides({
    'osm:way:1': { assetId: 'asset-a', reference: 'x', groupIds: ['osm:way:3'] },
    'osm:way:3': { assetId: 'asset-b', reference: 'y' } }, fp, has)
  assert.ok(!r.hidden.has('osm:way:3')); assert.equal(r.ownerOf.get('osm:way:3'), 'osm:way:3'); assert.equal(r.conflicts.length, 1)
})
test('unknown ids warn instead of breaking', () => {
  const r = resolveBuildingOverrides({ 'osm:way:9': { assetId: 'asset-a', reference: 'x' },
    'osm:way:1': { assetId: 'asset-a', reference: 'x', groupIds: ['osm:way:77'] } }, fp, has)
  assert.equal(r.warnings.length, 2); assert.equal(r.hidden.size, 0)
})
test('collision proxy without path falls back to footprint', () => {
  const r = resolveBuildingOverrides({ 'osm:way:1': { assetId: 'asset-a', reference: 'x', collision: 'proxy' } }, fp, has)
  assert.equal(r.collision.get('osm:way:1'), 'footprint'); assert.equal(r.warnings.length, 1)
})
test('legacy headingDegrees keeps historic yaw; bearing is clockwise from north', () => {
  assert.equal(yawFor({ headingDegrees: 90 }), Math.PI / 2)
  assert.equal(yawFor({}), 0)
  assert.ok(Math.abs(yawFor({ bearingDegrees: 90, headingDegrees: 10 }) + Math.PI / 2) < 1e-12)
  // bearing 90 (east): model forward -Z (north) must end up at +X (east)
  const y = yawFor({ bearingDegrees: 90 }), fx = -Math.sin(y), fz = -Math.cos(y)
  assert.ok(Math.abs(fx - 1) < 1e-9 && Math.abs(fz) < 1e-9)
})
test('scale3 over scale, legacy scale unchanged', () => {
  assert.deepEqual(scaleFor({ scale: 2 }), [2, 2, 2]); assert.deepEqual(scaleFor({}), [1, 1, 1])
  assert.deepEqual(scaleFor({ scale: 2, scale3: [1, 3, 1] }), [1, 3, 1])
})
test('deterministic regardless of key order', () => {
  const a = { 'osm:way:1': { assetId: 'asset-a', reference: 'x', groupIds: ['osm:way:2'] }, 'osm:way:3': { assetId: 'asset-b', reference: 'y', groupIds: ['osm:way:4'] } }
  const b = Object.fromEntries(Object.entries(a).reverse())
  assert.deepEqual([...resolveBuildingOverrides(a, fp, has).hidden].sort(), [...resolveBuildingOverrides(b, fp, has).hidden].sort())
})
console.log(`${passed} override tests passed`)
