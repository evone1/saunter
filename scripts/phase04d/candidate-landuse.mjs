// Phase 04D-1 (U-08): candidate land-use whitelist.
//
// Builds the land-use list the catalog generator would produce with an expanded OSM
// whitelist, WITHOUT touching public/assets/scenes (the official catalog). Output:
//   data-src/phase04d/candidates/liu-qiu.landuse-candidate.json
//
// The baseline list is rebuilt here with the exact rules of scripts/generate-scene-catalog.mjs
// and compared with the published catalog, so a drift in either file is caught.
// Road, building and POI IDs are not touched: only `landUse` is extended.
//
// Usage: node scripts/phase04d/candidate-landuse.mjs [--check]
import fs from 'node:fs/promises'
import path from 'node:path'
import { projectTwd97 } from '../project-twd97.mjs'

const read = async file => JSON.parse(await fs.readFile(file, 'utf8'))
const osm = await read('src/data/geography/liuqiu-osm.json')
const published = await read('public/assets/scenes/liu-qiu.catalog.json')
const target = 'data-src/phase04d/candidates/liu-qiu.landuse-candidate.json'

const project = points => points.map(p => projectTwd97([p.lon, p.lat]).map(v => Math.round(v * 100) / 100))
function closedRing(points) {
  const a = points?.[0], b = points?.at(-1)
  if (!points || points.length < 4 || a.lat !== b.lat || a.lon !== b.lon) return null
  return project(points)
}

// ---- baseline: identical to generate-scene-catalog.mjs
const baselineKeep = tags =>
  ['grass', 'farmland', 'orchard', 'forest', 'meadow', 'harbour', 'residential', 'commercial', 'industrial'].includes(tags.landuse) ||
  ['scrub', 'wood', 'grassland', 'sand', 'beach', 'bare_rock', 'shingle'].includes(tags.natural) ||
  (tags.area === 'yes' && /paving_stones|concrete|asphalt|gravel|compacted|rock|sand/.test(tags.surface ?? ''))
const baseline = osm.elements.filter(e => e.type === 'way' && baselineKeep(e.tags ?? {})).flatMap(e => {
  const ring = closedRing(e.geometry)
  if (!ring || e.tags.natural === 'water') return []
  return [{ id: `osm:way:${e.id}`, kind: e.tags.natural || e.tags.landuse || 'paved', surface: e.tags.surface ?? '', ring }]
})
const same = JSON.stringify(baseline) === JSON.stringify(published.landUse)
if (!same) throw new Error('Baseline rebuild differs from the published catalog landUse; the generator changed.')

// ---- candidate additions (tags seen in the 2026-12-09 snapshot; see docs/phase-04d-landuse-candidate.md)
// Each rule: kind written to landUse, semantic class (docs/phase-04d-surface-semantics.md), and a test.
// `kind` values are new on purpose: current runtime code falls them through to its default
// (grass), so the candidate cannot change the look before 04D-1b maps them.
const RULES = [
  { kind: 'cemetery', semantic: 'S11', test: t => t.landuse === 'cemetery' || t.amenity === 'grave_yard' },
  { kind: 'parking', semantic: 'S05', test: t => t.amenity === 'parking' || t.amenity === 'motorcycle_parking' },
  { kind: 'pedestrian-area', semantic: 'S06', test: t => (t.highway === 'pedestrian' || t.highway === 'footway') && t.area === 'yes' },
  { kind: 'park', semantic: 'S10', test: t => t.leisure === 'park' || t.leisure === 'garden' },
  { kind: 'pitch', semantic: 'S13', test: t => t.leisure === 'pitch' || t.leisure === 'track' || t.leisure === 'playground' },
  { kind: 'swimming-pool', semantic: 'S13', test: t => t.leisure === 'swimming_pool' },
  { kind: 'school-grounds', semantic: 'S13', test: t => t.amenity === 'school' },
  { kind: 'pond', semantic: 'S15', test: t => t.natural === 'water' && t.leisure !== 'marina' && t.landuse !== 'harbour' },
  { kind: 'wetland', semantic: 'S15', test: t => t.natural === 'wetland' },
  { kind: 'military', semantic: 'S14', test: t => t.landuse === 'military' },
]
// Not added, with the reason (reported, not silently dropped).
const SKIP = [
  ['highway=service (closed loop)', t => t.highway === 'service' && t.area !== 'yes', 'road loop drawn as a road, not an area'],
  ['natural=water + marina/harbour', t => t.natural === 'water' && (t.leisure === 'marina' || t.landuse === 'harbour'), 'already carved out of land as harbour water'],
  ['amenity=fuel / shelter', t => t.amenity === 'fuel' || t.amenity === 'shelter', 'facility outline; surface not implied'],
  ['tourism=*', t => !!t.tourism, 'POI outline; surface not implied'],
  ['natural=stone', t => t.natural === 'stone', 'single rock feature, kept as a POI'],
]

const baseIds = new Set(baseline.map(a => a.id))
const additions = [], skipped = [], unmatched = []
for (const e of osm.elements) {
  if (e.type !== 'way') continue
  const t = e.tags ?? {}
  if (t.building || baseIds.has(`osm:way:${e.id}`)) continue
  const ring = closedRing(e.geometry)
  if (!ring) continue
  const rule = RULES.find(r => r.test(t))
  if (rule) { additions.push({ id: `osm:way:${e.id}`, kind: rule.kind, surface: t.surface ?? '', ring, semantic: rule.semantic, evidence: 'osm-mapped', sourceTags: t }); continue }
  const skip = SKIP.find(([, test]) => test(t))
  if (skip) skipped.push({ id: `osm:way:${e.id}`, rule: skip[0], reason: skip[2], tags: t })
  else if (Object.keys(t).some(k => ['landuse', 'natural', 'leisure', 'amenity', 'area'].includes(k))) unmatched.push({ id: `osm:way:${e.id}`, tags: t })
}
// Multipolygon relations: each closed outer member becomes one ring; inner rings are kept as holes.
for (const r of osm.elements.filter(e => e.type === 'relation' && e.tags?.type === 'multipolygon')) {
  const rule = RULES.find(x => x.test(r.tags))
  if (!rule) { unmatched.push({ id: `osm:relation:${r.id}`, tags: r.tags }); continue }
  const inner = r.members.filter(m => m.role === 'inner').map(m => closedRing(m.geometry)).filter(Boolean)
  r.members.filter(m => m.role === 'outer').forEach((m, i) => {
    const ring = closedRing(m.geometry)
    if (!ring) return skipped.push({ id: `osm:relation:${r.id}#${i}`, rule: 'open outer member', reason: 'member not closed; would need ring assembly', tags: r.tags })
    additions.push({ id: `osm:relation:${r.id}#outer${i}`, kind: rule.kind, surface: r.tags.surface ?? '', ring, holes: inner, semantic: rule.semantic, evidence: 'osm-mapped', sourceTags: r.tags })
  })
}

const out = {
  schemaVersion: 1,
  status: 'candidate',
  note: 'Candidate land-use list for review (U-08). Not read by the runtime. The official catalog is public/assets/scenes/liu-qiu.catalog.json.',
  source: { snapshot: osm.osm3s?.timestamp_osm_base ?? 'liuqiu-osm.json', license: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' },
  baseline: { count: baseline.length, matchesPublished: same },
  rules: RULES.map(({ kind, semantic, test }) => ({ kind, semantic, test: test.toString() })),
  landUse: [...baseline.map(a => ({ ...a, evidence: 'osm-mapped' })), ...additions],
  added: additions.map(a => a.id),
  skipped, unmatched,
}
const serialized = JSON.stringify(out) + '\n'
if (process.argv.includes('--check')) {
  if (await fs.readFile(target, 'utf8') !== serialized) throw new Error(`${target} is stale; rerun without --check.`)
} else {
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, serialized)
}
const byKind = additions.reduce((m, a) => (m[a.kind] = (m[a.kind] ?? 0) + 1, m), {})
console.log(`baseline ${baseline.length} (matches published: ${same}); added ${additions.length}`, byKind,
  `skipped ${skipped.length}, unmatched ${unmatched.length}`)
