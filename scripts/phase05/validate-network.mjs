// Phase 05B: checks the navigation graph against the OSM snapshot and the scene tiles, and writes a connectivity report.
//   node scripts/phase05/validate-network.mjs
// Exits with 1 when the graph is wrong. Gaps in the source map are listed for review, never repaired silently.
import fs from 'node:fs'
import { projectTwd97 } from '../project-twd97.mjs'
import { loadNavigation } from './load.mjs'
const read = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))
const N = await loadNavigation(), graph = read('src/data/navigation/liuqiu-nav-graph.v1.json'), net = new N.NavNetwork(graph)
const osm = read('src/data/geography/liuqiu-osm.json'), cells = read('src/data/geography/liuqiu-grid-scenes.json').cells
const ways = osm.elements.filter(e => e.type === 'way' && e.tags?.highway), bad = [], need = (ok, m) => { if (!ok) bad.push(m) }
const r1 = v => +v.toFixed(1), sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0), len = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0)

// 1. Every road is in the graph with its full length, and roads that share an OSM node share a graph node.
const byWay = Map.groupBy(net.edges, e => e.wayId)
for (const w of ways) { const raw = len(w.geometry.map(g => projectTwd97([g.lon, g.lat]))), got = sum(byWay.get(w.id) ?? [], e => e.lengthM); need(Math.abs(raw - got) < .2, `way ${w.id}: ${raw.toFixed(2)} m in OSM, ${got.toFixed(2)} m in the graph`) }
const usedBy = new Map(); for (const w of ways) for (const n of w.nodes) { if (!usedBy.has(n)) usedBy.set(n, new Set()); usedBy.get(n).add(w.id) }
const atNode = net.nodes.map(() => []); for (const e of net.edges) { atNode[e.a].push(e); atNode[e.b].push(e) }
const osmIndex = new Map(graph.nodes.map((n, i) => [n[0], i]).filter(x => x[0] > 0))
for (const [n, set] of usedBy) if (set.size > 1) need(osmIndex.has(n) && [...set].every(id => atNode[osmIndex.get(n)].some(e => e.wayId === id)), `junction ${n} is not shared by ways ${[...set]}`)

// 2. Tiles: each edge inside one tile, same road length per tile as the scenes, and unbroken across every border.
let worst = 0
for (const c of cells) for (const r of c.roads) { const got = sum((byWay.get(r.osmId) ?? []).filter(e => e.tileId === c.id), e => e.lengthM), want = sum(r.geometry, len); worst = Math.max(worst, Math.abs(got - want)); need(Math.abs(got - want) < .2, `${c.id} way ${r.osmId}: scene ${want.toFixed(2)} m, graph ${got.toFixed(2)} m`) }
const borders = graph.nodes.map((n, i) => i).filter(i => graph.nodes[i][0] === 0), pairs = {}
for (const i of borders) { const e = atNode[i], t = new Set(e.map(x => x.tileId)); need(e.length === 2 && t.size === 2 && e[0].wayId === e[1].wayId, `border node ${i} does not join two tiles`); const k = [...t].sort().join(' | '); pairs[k] = (pairs[k] ?? 0) + 1 }

const links = graph.ways.filter(w => w.id < 0); for (const w of links) need(w.flags.includes('inferred') && !w.scooter && sum(byWay.get(w.id), e => e.lengthM) < 10, `link ${w.id} must be short, flagged and for walking only`)

// 3. Connectivity per travel mode.
const modes = {}
for (const mode of ['walk', 'scooter']) {
  const open = net.edges.filter(e => e[mode]), core = open.filter(e => net.edgeInCore(e, mode)), cut = open.filter(e => !net.edgeInCore(e, mode))
  modes[mode] = { allowedKm: +(sum(open, e => e.lengthM) / 1000).toFixed(2), connectedKm: +(sum(core, e => e.lengthM) / 1000).toFixed(2), disconnectedWays: [...new Set(cut.map(e => e.wayId))], oneWayWays: [...new Set(open.filter(e => e[mode] !== 3).map(e => e.wayId))], closedWays: mode === 'walk' ? [...new Set(net.edges.filter(e => !e[mode]).map(e => e.wayId))] : undefined }
  need(sum(core, e => e.lengthM) > .97 * sum(open, e => e.lengthM), `${mode}: more than 3 % of the network is cut off`)
}

// 4. Possible gaps in the map: dead ends that almost touch another road, and roads that cross without a junction.
const deadEnds = net.nodes.map((p, i) => i).filter(i => atNode[i].length === 1), gaps = []
for (const i of deadEnds) {
  const p = net.nodes[i], own = atNode[i][0]; let best = { d: 6 }
  for (const e of net.edges) { if (e.wayId === own.wayId) continue; for (let k = 1; k < e.points.length; k++) { const h = N.nearestOnSegment(p, e.points[k - 1], e.points[k]); if (h.distanceM < best.d) best = { d: h.distanceM, e, point: h.point } } }
  if (!best.e) continue
  const path = N.findPath(net, { point: p, edgeId: own.id, alongM: own.a === i ? 0 : own.lengthM }, { point: best.point, edgeId: best.e.id, alongM: best.e.a === i ? 0 : best.e.lengthM / 2 }, { mode: 'walk', preference: 'shortest', avoidSteps: false })
  if (path && path.cost < 30) continue                                                                    // already close by road
  gaps.push({ osmNode: graph.nodes[i][0], wayId: own.wayId, roadClass: own.roadClass, otherWayId: best.e.wayId, otherClass: best.e.roadClass, gapM: r1(best.d), detourM: path ? Math.round(path.cost) : null, tileId: own.tileId })
}
const crossings = [], layer = new Map(ways.map(w => [w.id, `${w.tags.layer ?? 0}${w.tags.tunnel ?? ''}${w.tags.bridge ?? ''}`])), side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const segs = net.edges.flatMap(e => e.points.slice(1).map((q, k) => ({ e, a: e.points[k], b: q })))
for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
  const s = segs[i], t = segs[j]; if (s.e.wayId === t.e.wayId || Math.max(s.a[0], s.b[0]) < Math.min(t.a[0], t.b[0]) || Math.max(t.a[0], t.b[0]) < Math.min(s.a[0], s.b[0]) || Math.max(s.a[1], s.b[1]) < Math.min(t.a[1], t.b[1]) || Math.max(t.a[1], t.b[1]) < Math.min(s.a[1], s.b[1])) continue
  const A = side(s.a, s.b, t.a), B = side(s.a, s.b, t.b), C = side(t.a, t.b, s.a), D = side(t.a, t.b, s.b); if (A * B >= -1e-6 || C * D >= -1e-6) continue
  const k = A / (A - B), p = [t.a[0] + (t.b[0] - t.a[0]) * k, t.a[1] + (t.b[1] - t.a[1]) * k]; if ([s.a, s.b, t.a, t.b].some(q => N.distance(p, q) < .5)) continue
  crossings.push({ ways: [s.e.wayId, t.e.wayId], classes: [s.e.roadClass, t.e.roadClass], sameLevel: layer.get(s.e.wayId) === layer.get(t.e.wayId), tileId: s.e.tileId })
}

// Roads whose centre line runs through a building footprint: a vehicle that follows the line would hit the collision shape.
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const through = new Map()
for (const c of cells) {
  const o = [c.properties.gridEasting, c.properties.gridNorthing], rings = c.buildings.map(b => { const r = b.geometry[0].map(q => [q[0] + o[0], q[1] + o[1]]), x = r.map(q => q[0]), y = r.map(q => q[1]); return { id: b.osmId, r, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) } })
  for (const e of net.edges) if (e.tileId === c.id && (e.walk || e.scooter)) for (let s = 0; s <= e.lengthM; s += .5) { const p = N.pointAt(e.points, e.cum, s), hit = rings.find(b => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1 && inRing(p, b.r)); if (hit) { const k = `${e.wayId}/${hit.id}`, v = through.get(k) ?? { wayId: e.wayId, buildingId: hit.id, roadClass: e.roadClass, scooter: e.scooter > 0, tileId: c.id, lengthM: 0 }; v.lengthM += .5; through.set(k, v) } }
}
const blocked = [...through.values()].sort((a, b) => b.lengthM - a.lengthM)

// 5. Every point of interest can be reached and left again.
const places = N.destinationsFromPois(N.pois), port = places.find(d => d.id === 'port').projected, reach = []
for (const d of places) {
  const row = { id: d.id, tileId: d.tileId }
  for (const mode of ['walk', 'scooter']) { const go = nav().plan({ from: port, to: d.projected, mode }), back = nav().plan({ from: d.projected, to: port, mode }); need(go.ok && back.ok, `${d.id} ${d.name}: no ${mode} route (${go.reason ?? back.reason})`); if (go.ok) row[mode] = { routeM: Math.round(go.route.distanceM), offRoadM: r1((go.route.walkLeg ?? go.route).end.distanceM), ...(go.route.walkLeg ? { walkLegM: Math.round(go.route.walkLeg.distanceM) } : {}) } }
  reach.push(row)
}
function nav() { return nav.it ??= N.createNavigator(graph) }
const far = reach.filter(r => r.walk?.offRoadM > 50), legs = reach.filter(r => r.scooter?.walkLegM !== undefined), T11 = '3826-E186000-N2472000'
const report = {
  $type: 'NavNetworkReport', schemaVersion: 1, graph: 'src/data/navigation/liuqiu-nav-graph.v1.json', snapshot: graph.source,
  network: { ways: ways.length, nodes: net.nodes.length, edges: net.edges.length, km: +(sum(net.edges, e => e.lengthM) / 1000).toFixed(2), unnamedKm: +(sum(net.edges.filter(e => !e.roadName), e => e.lengthM) / 1000).toFixed(2), waysWithSpeedLimit: ways.filter(w => w.tags.maxspeed).length, waysWithSurface: ways.filter(w => w.tags.surface).length },
  tiles: cells.map(c => { const e = net.edges.filter(x => x.tileId === c.id); return { tileId: c.id, gridNo: c.properties.gridNo, edges: e.length, walkKm: +(sum(e.filter(x => x.walk), x => x.lengthM) / 1000).toFixed(2), scooterKm: +(sum(e.filter(x => x.scooter), x => x.lengthM) / 1000).toFixed(2), destinations: places.filter(d => d.tileId === c.id).length } }),
  borders: { nodes: borders.length, pairs, largestLengthDifferenceM: +worst.toFixed(3) }, modes,
  inferredLinks: links.map(w => ({ id: w.id, lengthM: r1(sum(byWay.get(w.id), e => e.lengthM)), tileId: byWay.get(w.id)[0].tileId })),
  review: { gaps, crossings, roadsThroughBuildings: blocked }, destinations: { total: places.length, fartherThan50mFromRoad: far, scooterNeedsWalk: legs, tile11: { total: reach.filter(r => r.tileId === T11).length, farthestFromRoadM: Math.max(...reach.filter(r => r.tileId === T11).map(r => r.walk.offRoadM)) } }, problems: bad,
}
const text = JSON.stringify(report, null, 1) + '\n', FILE = 'artifacts/phase05b/network-report.json'
fs.mkdirSync('artifacts/phase05b', { recursive: true }); fs.writeFileSync(FILE, text)
for (const m of bad) console.log('FAIL', m)
console.log(JSON.stringify({ ...report.network, borders: borders.length, walk: modes.walk.connectedKm, scooter: modes.scooter.connectedKm, gaps: gaps.length, crossings: crossings.length, throughBuildings: blocked.length, destinations: places.length, scooterNeedsWalk: legs.length, farFromRoad: far.length, problems: bad.length }))
process.exitCode = bad.length ? 1 : 0
