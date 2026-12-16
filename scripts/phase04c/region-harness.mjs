// Phase 04C-C offline harness: runs the real Phase 04B recipe generator (src/scene/phase04b/recipe.ts, bundled with
// esbuild; no Three.js, no browser) over GIS inputs prepared the same way the runtime does (structure.ts / phase04b/index.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..')
const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'))

/** Bundle recipe.ts (current file, or the version at a git revision) and import it. */
export async function loadRecipe(rev) {
  let entry = path.join(ROOT, 'src/scene/phase04b/recipe.ts')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saunter-04c-recipe-'))
  if (rev) {
    for (const f of ['recipe.ts', 'seed.ts', 'types.ts'])
      fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `${rev}:src/scene/phase04b/${f}`], { cwd: ROOT }))
    entry = path.join(dir, 'recipe.ts')
  }
  const out = path.join(dir, 'recipe.bundle.mjs')
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' })
  return import(pathToFileURL(out).href)
}

export const loadRegion = id => readJson(`data-src/phase04/region-profiles/${id}.json`)
export const loadStyle = id => readJson(`data-src/phase04/style-profiles/${id}.json`)

const signedArea = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1] } return s / 2 }
const centroid = r => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0])
function segmentDistance(segments) {
  return p => {
    let best = Infinity
    for (const [a, b] of segments) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
      const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
    }
    return best
  }
}
// structure.ts: nearest road edge within 35 m, edges shorter than 2.4 m ignored
function frontOf(ring, roadDistance) {
  let front
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 2.4) continue
    const distance = roadDistance([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    if (distance < 35 && (!front || distance < front.distance)) front = { index: i, distance }
  }
  return front
}
function prepare(tileId, list, places, segments, source) {
  const roadDistance = segmentDistance(segments)
  const items = list.map(b => {
    let ring = b.ring.slice()
    if (Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < 0.002) ring = ring.slice(0, -1)
    if (signedArea(ring) < 0) ring.reverse()
    return { ...b, ring, c: centroid(ring), front: frontOf(ring, roadDistance) }
  })
  return {
    tileId, places, source, roadDistance,
    buildings: items.map(item => ({
      input: { id: item.id, tileId, ring: item.ring, buildingTag: item.building ?? '', levels: item.levels ?? null, heightM: item.heightM ?? null, front: item.front },
      // phase04b/index.ts: neighbours = other footprints whose centroid is within 45 m
      neighbours: items.filter(x => x.id !== item.id && Math.hypot(x.c[0] - item.c[0], x.c[1] - item.c[1]) < 45).map(x => x.ring),
    })),
  }
}

/** A real production tile, prepared like structure.ts (whole rings from the catalog, local metres). */
export function tileInputs(tileId) {
  const tile = readJson(`public/assets/scenes/liu-qiu/${tileId}.json`)
  const whole = readJson('public/assets/scenes/liu-qiu.catalog.json').wholeBuildings ?? {}
  const origin = [tile.properties.gridEasting, tile.properties.gridNorthing]
  const list = tile.buildings.filter(b => b.geometry?.[0]?.length >= 3 && Math.abs(signedArea(b.geometry[0])) >= 0.05).map(b => ({
    id: b.osmId, building: b.building ?? '', levels: b.levels ?? null, heightM: b.heightM ?? null,
    ring: whole[b.osmId] ? whole[b.osmId].map(p => [p[0] - origin[0], p[1] - origin[1]]) : b.geometry[0],
  }))
  const segments = tile.roads.flatMap(r => r.geometry.flatMap(line => line.slice(1).map((p, i) => [line[i], p])))
  return prepare(tileId, list, tile.places, segments, undefined)
}

export const SYNTHETIC_FIXTURE = 'data-src/phase04/fixtures/region-c/synthetic-fishing-village.json'
export function syntheticInputs() {
  const doc = readJson(SYNTHETIC_FIXTURE)
  if (!doc.synthetic) throw Error('fixture is not flagged synthetic')
  const segments = doc.roads.flatMap(r => r.line.slice(1).map((p, i) => [r.line[i], p]))
  return prepare(`synthetic:${doc.id}`, doc.buildings, doc.places, segments, { id: doc.id, kind: 'synthetic', namespace: 'synthetic:way' })
}

export function generate(mod, inputs, region, style, { runs = false } = {}) {
  const ctx = { places: inputs.places, roadDistance: inputs.roadDistance, ...(inputs.source ? { source: inputs.source } : {}) }
  const keys = runs ? mod.frontageRuns(inputs.buildings.map(b => b.input)) : null
  return inputs.buildings.map(b => mod.buildRecipe(b.input, { ...ctx, neighbours: b.neighbours, ...(keys ? { rowKey: keys.get(b.input.id) } : {}) }, region, style))
}

export const sha = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')
export function summarise(recipes) {
  const count = (f) => recipes.reduce((m, r) => { const k = f(r); m[k] = (m[k] ?? 0) + 1; return m }, {})
  const n = recipes.length
  return {
    buildings: n,
    typology: count(r => r.typology.value), module: count(r => r.module), roof: count(r => r.roof.value),
    storeys: count(r => r.storeys.value), wallFinish: count(r => r.wallFinish.value), groundFloor: count(r => r.groundFloor.value),
    meanStoreys: +(recipes.reduce((s, r) => s + r.storeys.value, 0) / n).toFixed(2),
    arcadeShare: +(recipes.filter(r => r.arcade.value).length / n).toFixed(3),
    balconyShare: +(recipes.filter(r => r.balconies.value).length / n).toFixed(3),
    flatAdditionShare: +(recipes.filter(r => r.roof.value === 'flat-addition').length / n).toFixed(3),
    evidence: count(r => r.typology.evidence.kind),
  }
}
