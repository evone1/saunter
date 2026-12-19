// Phase 04E-0: island-wide building feature source report.
// For every building, classifies where each generated feature comes from, using the unified evidence levels in
// data-src/phase04e/evidence-levels.v1.json. The classification mirrors the default runtime path
// (src/scene/structure.ts, src/scene/buildingAppearance.ts, src/scene/buildingFacades.ts) as of develop c86d3ee;
// it does not run Three.js. Offline only: reads repository files, writes artifacts/phase04e/.
//
//   node scripts/phase04e/feature-source-report.mjs
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..')
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'))
const exists = p => fs.existsSync(path.join(root, p))

// ---------- island-wide OSM tag availability (data side)
const osm = read('src/data/geography/liuqiu-osm.json')
const osmBuildings = (osm.elements ?? []).filter(e => e.tags?.building)
const tagKeys = ['building:levels', 'height', 'min_height', 'roof:shape', 'roof:colour', 'roof:material', 'building:material',
  'building:colour', 'name', 'addr:housenumber']
const tagAvailability = Object.fromEntries(tagKeys.map(k => [k, osmBuildings.filter(e => e.tags[k]).length]))
const islandOther = {
  'barrier=*': (osm.elements ?? []).filter(e => e.tags?.barrier).length,
  'natural=tree': (osm.elements ?? []).filter(e => e.tags?.natural === 'tree').length,
  'highway=steps': (osm.elements ?? []).filter(e => e.tags?.highway === 'steps').length,
}

// ---------- candidate rows for the first validation case (3-5 contiguous street-front buildings)
// Geometry only (no imagery): buildings whose centroid lies within 15 m of a drivable OSM way, grouped when they share a
// wall (< 0.9 m). Rows of 6+ are kept too: any 3-5 building window of them qualifies. Local metres are an equirectangular
// approximation around 22.34 N, adequate at this scale.
function candidateRows() {
  const lat0 = 22.34, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540
  const P = g => [(g.lon - 120.37) * kx, (g.lat - lat0) * ky]
  const segD = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
  }
  const lineD = (p, l) => { let m = Infinity; for (let i = 0; i < l.length - 1; i++) m = Math.min(m, segD(p, l[i], l[i + 1])); return m }
  const items = osmBuildings.filter(e => e.geometry).map(e => {
    const ring = e.geometry.map(P), pts = ring.slice(0, -1)
    return { id: e.id, ring, c: pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]),
      ll: [+(e.geometry.reduce((s, g) => s + g.lat, 0) / e.geometry.length).toFixed(6), +(e.geometry.reduce((s, g) => s + g.lon, 0) / e.geometry.length).toFixed(6)] }
  })
  const roads = (osm.elements ?? []).filter(e => e.tags?.highway && e.geometry && !/steps|footway|path|track|cycleway/.test(e.tags.highway)).map(e => e.geometry.map(P))
  const front = items.filter(b => roads.some(l => lineD(b.c, l) < 15))
  const touch = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) < 40 && a.ring.some(q => lineD(q, b.ring) < .9)
  const seen = new Set(), rows = []
  for (const b of front) {
    if (seen.has(b.id)) continue
    const g = [b]; seen.add(b.id)
    for (let k = 0; k < g.length; k++) for (const c of front) if (!seen.has(c.id) && touch(g[k], c)) { seen.add(c.id); g.push(c) }
    if (g.length >= 3) rows.push({ size: g.length, osmWayIds: g.map(x => x.id).sort((a, b) => a - b), centroidsLatLon: g.map(x => x.ll) })
  }
  return { frontageBuildings: front.length, rows: rows.sort((a, b) => a.size - b.size) }
}
const candidates = candidateRows()

// ---------- production tiles (runtime side)
const catalog = read('public/assets/scenes/liu-qiu.catalog.json')
const env = read('public/assets/environment/manifest.json')
const overrides = env.buildingOverrides ?? {}

const inRing = ([x, y], r) => {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const outerRing = g => {
  const c = g?.coordinates ?? g
  if (!Array.isArray(c)) return []
  if (typeof c[0]?.[0] === 'number') return c
  if (typeof c[0]?.[0]?.[0] === 'number') return c[0]
  if (typeof c[0]?.[0]?.[0]?.[0] === 'number') return c[0][0]
  return []
}

// Mirrors describeBuilding() type detection (buildingAppearance.ts).
function tagType(use, places) {
  if (/temple|religious|shrine/.test(use) || places.some(p => p.tags.amenity === 'place_of_worship')) return 'temple'
  if (/hotel|guest_house/.test(use) || places.some(p => /hotel|guest_house|hostel/.test(p.tags.tourism ?? ''))) return 'guesthouse'
  if (/commercial|retail|shop/.test(use) || places.some(p => p.tags.shop || /restaurant|cafe/.test(p.tags.amenity ?? ''))) return 'shop'
  if (/warehouse|industrial|shed/.test(use)) return 'harbor'
  return undefined
}
const awningTypes = new Set(['guesthouse', 'shop']), balconyTypes = new Set(['townhouse', 'guesthouse'])
const weakest = (...levels) => {
  const order = ['none', 'E0', 'E1', 'E2', 'E3', 'E4', 'E5']
  return levels.reduce((a, b) => (order.indexOf(a) <= order.indexOf(b) ? a : b))
}

const buildings = new Map()
for (const manifest of catalog.manifests) {
  const tile = read(`public/assets/scenes/${manifest.regionId ?? 'liu-qiu'}/${manifest.tileId}.json`)
  for (const b of tile.buildings) {
    if (buildings.has(b.osmId)) { buildings.get(b.osmId).tiles.push(manifest.tileId); continue }
    const tags = manifest.buildings?.[b.osmId] ?? {}
    const ring = outerRing(b.geometry)
    const places = ring.length ? tile.places.filter(p => inRing(p.center, ring)) : []
    const tt = tagType(b.building ?? '', places)
    const height = tags.directHeight ? 'E2' : tags.levels ? 'E1' : 'E0'
    const storeys = tags.levels ? 'E2' : tags.directHeight ? 'E1' : 'E0'
    const type = tt ? 'E1' : 'E0'                     // fallback type depends on the noise-derived height
    const kind = tt ?? 'townhouse-or-bungalow'
    const feature = {
      footprint: 'E2',
      type,
      height,
      storeys,
      roofForm: tags.roof ? 'E2' : 'E0',
      roofMaterial: tags.roofMaterial ? 'E2' : 'E1',  // template default from roof form
      frontEdge: 'E1',
      doorPosition: 'E1',
      frontWindows: weakest('E1', storeys),           // bay rule, one row per storey
      sideWindows: 'E0',                              // stableNoise decides presence
      awning: tt ? (awningTypes.has(tt) ? type : 'n/a') : 'n/a',
      balcony: tt && !balconyTypes.has(tt) ? 'n/a' : 'E0',
      arcade: tt === 'shop' ? 'E0' : 'n/a',
      airConditioner: tt === 'temple' ? 'n/a' : 'E0',
      waterTank: 'E0',
      pipe: tt === 'temple' ? 'n/a' : 'E1',
      sign: tt === 'shop' ? 'E1' : 'n/a',
      wallMaterial: tags.material ? 'E2' : tt ? 'E1' : 'E0',
      wallFinishDetail: 'E0',                         // weathering decals and finishes by stableNoise (buildingFacades.ts)
      fenceOrWall: 'none',                            // no data (OSM barrier 0) and no generator
      imageryEvidence: 'none',
    }
    const ov = overrides[`osm:way:${b.osmId}`]
    if (ov?.appearancePath) feature.appearanceOverride = 'present (levels per field in the file)'
    buildings.set(b.osmId, { osmId: b.osmId, tiles: [manifest.tileId], kind, osmBuildingValue: b.building ?? null, features: feature })
  }
}

// ---------- imagery evidence on disk
const countRecords = dir => exists(dir) ? fs.readdirSync(path.join(root, dir)).filter(f => /\.json$/.test(f)).length : 0
const imagery = Object.fromEntries(['observations', 'camera-poses', 'scene-objects', 'street-segments']
  .map(d => [d, countRecords(`data-src/phase04/${d}`)]))
const appearanceFiles = exists('public/assets/environment/appearances')
  ? fs.readdirSync(path.join(root, 'public/assets/environment/appearances')) : []

// ---------- 04B pilot recipe labels (raw, for comparison)
const recipeLabels = {}
for (const f of fs.readdirSync(path.join(root, 'data-src/phase04/building-appearances'))) {
  const set = read(`data-src/phase04/building-appearances/${f}`)
  for (const r of Object.values(set.recipes)) for (const [k, v] of Object.entries(r)) {
    if (v && typeof v === 'object' && v.evidence?.kind) { (recipeLabels[k] ??= {})[v.evidence.kind] = (recipeLabels[k]?.[v.evidence.kind] ?? 0) + 1 }
  }
}

// ---------- summary
const list = [...buildings.values()]
const featureNames = Object.keys(list[0]?.features ?? {}).filter(k => k !== 'appearanceOverride')
const byFeature = Object.fromEntries(featureNames.map(name => {
  const counts = {}
  for (const b of list) counts[b.features[name]] = (counts[b.features[name]] ?? 0) + 1
  return [name, counts]
}))
const applicable = b => featureNames.map(n => b.features[n]).filter(v => v !== 'n/a')
const share = lvl => list.reduce((s, b) => s + applicable(b).filter(v => v === lvl).length, 0) /
  list.reduce((s, b) => s + applicable(b).length, 0)
const kinds = {}
for (const b of list) kinds[b.kind] = (kinds[b.kind] ?? 0) + 1

const report = {
  $type: 'FeatureSourceReport', schemaVersion: 1, generatedAt: new Date().toISOString(),
  basis: 'develop c86d3ee default runtime path (no ?phase04b / ?phase04d flags)',
  evidenceLevels: 'data-src/phase04e/evidence-levels.v1.json',
  island: { osmSnapshot: 'src/data/geography/liuqiu-osm.json', buildings: osmBuildings.length, tagAvailability, other: islandOther },
  runtime: {
    tiles: catalog.manifests.length, buildings: list.length, kinds,
    buildingOverrides: Object.keys(overrides).length, appearanceFiles,
    imageryRecords: imagery,
    byFeature,
    shareOfApplicableFeatures: Object.fromEntries(['none', 'E0', 'E1', 'E2', 'E3', 'E4', 'E5'].map(l => [l, +share(l).toFixed(4)])),
    buildingsWithAnyE2BeyondFootprint: list.filter(b => featureNames.some(n => n !== 'footprint' && b.features[n] === 'E2')).length,
    buildingsWithImageryEvidence: 0,
  },
  candidateRows: { frontageBuildings: candidates.frontageBuildings, rows3to5: candidates.rows.filter(r => r.size <= 5).length, rows6plus: candidates.rows.filter(r => r.size > 5).length, file: 'artifacts/phase04e/candidate-rows.json' },
  phase04bPilotRawLabels: recipeLabels,
  limitations: [
    'Street-slice refinements (streetSlice.ts refineStreetFacade, residentialDetail.ts) add further rule/noise details in some frontages; they do not raise any level and are not itemised.',
    'Vegetation and ground surfaces are not per-building; see the plan document §2.',
    'Classification follows the code paths, not a pixel audit of the rendered scene.',
  ],
  buildingsDetail: list,
}
const out = path.join(root, 'artifacts/phase04e')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'candidate-rows.json'), JSON.stringify({ $type: 'CandidateRowSet', schemaVersion: 1, criteria: '3+ contiguous buildings, centroid < 15 m from a drivable OSM way, shared wall < 0.9 m; imagery coverage not yet checked', ...candidates }, null, 1) + '\n')
const { buildingsDetail, ...summary } = report
summary.detail = 'artifacts/phase04e/feature-source-by-building.csv'
fs.writeFileSync(path.join(out, 'feature-source-report.json'), JSON.stringify(summary, null, 1) + '\n')
const header = ['osmId', 'tiles', 'kind', 'osmBuildingValue', ...featureNames]
const rows = buildingsDetail.map(b => [b.osmId, b.tiles.join(' '), b.kind, b.osmBuildingValue ?? '', ...featureNames.map(n => b.features[n])])
fs.writeFileSync(path.join(out, 'feature-source-by-building.csv'), [header, ...rows].map(r => r.join(',')).join('\n') + '\n')
console.log(JSON.stringify(summary.runtime.shareOfApplicableFeatures), summary.runtime.buildings, 'buildings')
