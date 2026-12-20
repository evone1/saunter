// Phase 05B: road graph for walking and scooters, built from the OSM snapshot that also feeds the scenes.
//   node scripts/phase05/build-nav-graph.mjs [--check]
// Topology comes from the OSM node ids of the whole island, not from the clipped tile geometry, so nothing has to be
// stitched by distance. Edges are then cut at tile borders, and every edge belongs to exactly one tile.
import fs from 'node:fs'
import { projectTwd97 } from '../project-twd97.mjs'
const read = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))
const osm = read('src/data/geography/liuqiu-osm.json'), cells = read('src/data/geography/liuqiu-grid-scenes.json').cells
const FILE = 'src/data/navigation/liuqiu-nav-graph.v1.json', origin = [183000, 2469000]
const r2 = v => +v.toFixed(2)
const boxes = cells.map(c => ({ id: c.id, x: c.properties.gridEasting, y: c.properties.gridNorthing, w: c.properties.widthMeters, h: c.properties.heightMeters, t: c.terrain }))
const tileAt = ([e, n]) => boxes.findIndex(b => e >= b.x && e < b.x + b.w && n >= b.y && n < b.y + b.h)
const heightAt = p => {
  const b = boxes[tileAt(p)]; if (!b) return 0
  const s = b.t.sampleSpacingMeters, x = (p[0] - b.x) / s, y = (p[1] - b.y) / s, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, q = (r, c) => b.t.heightsMeters[r]?.[c] ?? 0
  return (q(j, i) * (1 - u) + q(j, i + 1) * u) * (1 - v) + (q(j + 1, i) * (1 - u) + q(j + 1, i + 1) * u) * v
}

// --- access rules: the most specific OSM tag wins, then the default of the road class -------------------------------
const SCOOTER = new Set(['tertiary', 'unclassified', 'residential', 'service', 'track']), NO = new Set(['no', 'private'])
const allowed = (t, keys, base) => { for (const k of keys) if (t[k]) return !NO.has(t[k]); return base }
function access(t) {
  const steps = t.highway === 'steps', scooter = !steps && allowed(t, ['motorcycle', 'motor_vehicle', 'vehicle', 'access'], SCOOTER.has(t.highway))
  const way = t['oneway:motorcycle'] ?? t.oneway
  return { walk: allowed(t, ['foot', 'access'], true) ? 3 : 0, scooter: !scooter ? 0 : way === 'yes' ? 1 : way === '-1' ? 2 : 3 }   // bit 1 forward, bit 2 backward
}
const ways = osm.elements.filter(e => e.type === 'way' && e.tags?.highway && e.nodes.length > 1).map(w => ({ ...w, nodes: [...w.nodes], geometry: [...w.geometry] })).sort((a, b) => a.id - b.id)
const use = new Map(), place = new Map()
for (const w of ways) w.nodes.forEach((n, i) => { use.set(n, (use.get(n) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)); place.set(n, projectTwd97([w.geometry[i].lon, w.geometry[i].lat])) })

// --- reviewed links that OSM does not draw: way id and node id are negative, flag "inferred" ----------------------
const links = read('data-src/phase05/connectors.v1.json').connectors.map((c, k) => {
  const w = ways.find(x => x.id === c.wayId), p = place.get(c.osmNode); let best = { d: 10 }
  if (!w || !p || w.nodes.includes(c.osmNode)) throw Error(`connector ${c.osmNode}: unknown road or already joined`)
  for (let i = 1; i < w.nodes.length; i++) { const a = place.get(w.nodes[i - 1]), b = place.get(w.nodes[i]), dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))), q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best.d) best = { d, i, q } }
  if (!best.q) throw Error(`connector ${c.osmNode}: more than 10 m from way ${c.wayId}`)
  const id = -1 - k; w.nodes.splice(best.i, 0, id); w.geometry.splice(best.i, 0, null); place.set(id, best.q); use.set(id, 4)
  return { id, nodes: [c.osmNode, id], tags: { highway: 'connector' }, access: { walk: c.walk, scooter: c.scooter } }
})
ways.push(...links)

const nodes = [], index = new Map(), names = [''], outWays = [], edges = []
const nodeOf = (key, p) => { if (!index.has(key)) { index.set(key, nodes.length); nodes.push([typeof key === 'number' ? key : 0, r2(p[0] - origin[0]), r2(p[1] - origin[1]), +heightAt(p).toFixed(1)]) } return index.get(key) }
let cuts = 0
for (const w of ways) {
  const t = w.tags, a = w.access ?? access(t), name = t.name ?? ''; if (!names.includes(name)) names.push(name)
  const flags = [w.access && 'inferred', t.area === 'yes' && 'area', t.service === 'driveway' && 'driveway', ['bad', 'horrible', 'no'].includes(t.trail_visibility) && 'poor-trail', t.tunnel === 'yes' && 'tunnel', t.bridge === 'yes' && 'bridge', t.informal === 'yes' && 'informal'].filter(Boolean)
  const wi = outWays.push({ id: w.id, class: t.highway, name: names.indexOf(name), walk: a.walk, scooter: a.scooter, ...(t.maxspeed ? { maxspeed: +t.maxspeed } : {}), ...(flags.length ? { flags } : {}) }) - 1
  let from = null, shape = []
  const close = (key, p, tile) => { const to = nodeOf(key, p); edges.push([from, to, wi, tile, ...shape.flatMap(q => [r2(q[0] - origin[0]), r2(q[1] - origin[1])])]); from = to; shape = [] }
  w.nodes.forEach((n, i) => {
    const p = place.get(n); if (!i) { from = nodeOf(n, p); return }
    const a0 = place.get(w.nodes[i - 1]), ts = []
    for (const b of boxes) for (const [axis, v] of [[0, b.x], [0, b.x + b.w], [1, b.y], [1, b.y + b.h]]) { const d = p[axis] - a0[axis], k = d ? (v - a0[axis]) / d : -1; if (k > 1e-9 && k < 1 - 1e-9 && !ts.some(x => Math.abs(x - k) < 1e-9)) ts.push(k) }
    const at = k => [a0[0] + (p[0] - a0[0]) * k, a0[1] + (p[1] - a0[1]) * k], real = ts.sort((x, y) => x - y).filter(k => tileAt(at(k - 1e-7)) !== tileAt(at(k + 1e-7)))
    let last = 0
    for (const k of real) { cuts++; close(`cut:${w.id}:${i}:${k.toFixed(6)}`, at(k), tileAt(at((last + k) / 2))); last = k }
    const tile = tileAt(at((last + 1) / 2))
    if (use.get(n) > 1 || i === w.nodes.length - 1) close(n, p, tile); else shape.push(p)
  })
}
const outside = edges.filter(e => e[3] < 0).length
if (outside) throw Error(`${outside} edges lie outside every tile`)
const graph = { $type: 'NavGraph', schemaVersion: 1, regionId: 'liu-qiu', crs: 'EPSG:3826', origin, source: 'OpenStreetMap via Overpass API, snapshot 2026-12-09', license: 'ODbL-1.0', attribution: '© OpenStreetMap contributors', elevation: 'AWS Terrain Tiles / Mapzen Terrarium z14 (scene DEM)', tiles: boxes.map(b => b.id), names, ways: outWays, nodes, edges }
const part = (k, rows) => `"${k}":[\n${rows.map(r => JSON.stringify(r)).join(',\n')}\n]`, { ways: W, nodes: N, edges: X, ...head } = graph
const text = JSON.stringify(head).slice(0, -1) + ',\n' + [part('ways', W), part('nodes', N), part('edges', X)].join(',\n') + '}\n'
if (process.argv.includes('--check')) { if (fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n') !== text) throw Error(FILE + ' is stale') } else fs.writeFileSync(FILE, text)
console.log(JSON.stringify({ ways: W.length, nodes: N.length, edges: X.length, tileBorderNodes: cuts, inferredLinks: links.length, bytes: text.length }))
