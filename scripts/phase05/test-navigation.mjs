// Phase 05B: automated tests for the navigation module.   node scripts/phase05/test-navigation.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadNavigation, random } from './load.mjs'
const N = await loadNavigation(), graph = JSON.parse(fs.readFileSync('src/data/navigation/liuqiu-nav-graph.v1.json', 'utf8'))
const nav = N.createNavigator(graph), net = nav.network, places = N.destinationsFromPois(N.pois), place = id => places.find(d => d.id === id)
const tests = [], test = (name, run) => tests.push([name, run]), near = (a, b, e = .01) => assert.ok(Math.abs(a - b) <= e, `${a} is not close to ${b}`)
const plan = (from, to, mode, more) => { const r = nav.plan({ from, to, mode, ...more }); assert.ok(r.ok, r.reason); return r.route }

/** Small made-up network: nodes {name: [x, y]}, roads [from, to, {class, name, walk, scooter, flags}]. */
function toy(nodes, roads) {
  const keys = Object.keys(nodes), names = ['', ...new Set(roads.map(r => r[2]?.name).filter(Boolean))]
  return N.createNavigator({ $type: 'NavGraph', schemaVersion: 1, origin: [0, 0], tiles: ['t'], names, ways: roads.map((r, i) => ({ id: i + 1, class: 'residential', walk: 3, scooter: 3, ...r[2], name: names.indexOf(r[2]?.name ?? '') })), nodes: keys.map((k, i) => [i + 1, ...nodes[k], 0]), edges: roads.map(([a, b], i) => [keys.indexOf(a), keys.indexOf(b), i, 0]) })
}
const square = { A: [0, 0], B: [100, 0], C: [100, 100], D: [0, 100] }, ring = extra => [['A', 'B', extra], ['B', 'C'], ['C', 'D'], ['D', 'A']]
const path = r => r.segments.map(s => s.wayId)

// --- access rules in the real data ------------------------------------------------------------------------------------
const way = id => graph.ways.find(w => w.id === id)
test('stairs are closed to scooters and open on foot', () => { const s = graph.ways.filter(w => w.class === 'steps'); assert.equal(s.length, 39); assert.ok(s.every(w => !w.scooter && w.walk === 3)) })
test('motorcycle=yes wins over motorcar=no', () => assert.equal(way(232292160).scooter, 3))
test('motorcycle=yes opens a footway', () => assert.equal(way(547242144).scooter, 3))
test('motor_vehicle=no closes a residential road to scooters only', () => { assert.equal(way(232294160).scooter, 0); assert.equal(way(232294160).walk, 3) })
test('private roads are closed to everyone', () => { for (const id of [232300689, 690060950, 1566703939]) assert.deepEqual([way(id).walk, way(id).scooter], [0, 0]) })
test('one-way roads bind scooters, not walkers', () => { const one = graph.ways.filter(w => w.scooter === 1 || w.scooter === 2).map(w => w.id); assert.deepEqual(one, [232300631, 774657881, 1071238900]); assert.ok(one.every(id => way(id).walk === 3)) })

test('inferred links are for walking only and reported', () => { const l = graph.ways.filter(w => w.id < 0); assert.equal(l.length, 2); assert.ok(l.every(w => w.walk === 3 && !w.scooter && w.flags.includes('inferred'))); const e = net.edges.find(x => x.wayId === -1), r = plan(e.points[0], e.points.at(-1), 'walk'); near(r.distanceM, 4.7, .2); assert.ok(r.notices.includes('inferred-link')) })

// --- search on small networks -----------------------------------------------------------------------------------------
test('one-way street is respected', () => { const t = toy(square, ring({ scooter: 1 })), go = (from, to, mode) => t.plan({ from, to, mode }).route; near(go([10, 0], [90, 0], 'scooter').distanceM, 80); near(go([90, 0], [10, 0], 'scooter').distanceM, 320); near(go([90, 0], [10, 0], 'walk').distanceM, 80) })
test('one-way against the drawing direction', () => { const t = toy(square, ring({ scooter: 2 })); near(t.plan({ from: [90, 0], to: [10, 0], mode: 'scooter' }).route.distanceM, 80); near(t.plan({ from: [10, 0], to: [90, 0], mode: 'scooter' }).route.distanceM, 320) })
test('closed road is avoided', () => { const t = toy(square, ring({ scooter: 0 })); assert.deepEqual(path(t.plan({ from: [0, 50], to: [100, 50], mode: 'scooter' }).route), [4, 3, 2]) })
test('road reached only through a one-way trap is not offered', () => { const t = toy({ ...square, X: [50, -50] }, [...ring(), ['A', 'X', { scooter: 1 }]]); assert.equal(t.network.snap([50, -50], 'scooter').wayId, 1) })
test('fastest takes the quick road, shortest the short one', () => { const t = toy({ A: [0, 0], B: [300, 0], C: [150, 60] }, [['A', 'B', { class: 'track' }], ['A', 'C', { class: 'tertiary' }], ['C', 'B', { class: 'tertiary' }], ]), q = { from: [0, 0], to: [300, 0], mode: 'scooter' }; assert.deepEqual(path(t.plan(q).route), [2, 3]); assert.deepEqual(path(t.plan({ ...q, preference: 'shortest' }).route), [1]) })
test('no turning back in the middle of a road', () => { const t = toy(square, ring()), r = t.plan({ from: [50, 0], to: [40, 0], mode: 'scooter', headingDeg: 90 }).route; near(r.distanceM, 10); for (let i = 1; i < r.segments.length; i++) assert.notEqual(r.segments[i].edgeId, r.segments[i - 1].edgeId) })
test('avoidSteps takes the way round', () => { const t = toy(square, [['A', 'B', { class: 'steps', scooter: 0 }], ['B', 'C'], ['C', 'D'], ['D', 'A']]), q = { from: [0, 1], to: [100, 1], mode: 'walk' }; assert.ok(path(t.plan(q).route).includes(1)); assert.ok(!path(t.plan({ ...q, avoidSteps: true }).route).includes(1)) })
test('scooter stops where the path begins and the walk follows', () => { const t = toy({ ...square, P: [100, -80] }, [...ring(), ['B', 'P', { class: 'path', scooter: 0 }]]), r = t.plan({ from: [0, 50], to: [100, -80], mode: 'scooter' }).route; assert.deepEqual(r.end.point, [100, 0]); near(r.walkLeg.distanceM, 80); assert.equal(r.walkLeg.mode, 'walk') })
test('bad input is refused', () => { assert.equal(nav.plan({ from: [NaN, 0], to: [0, 0], mode: 'walk' }).reason, 'invalid-position'); assert.equal(nav.plan({ from: [0, 0], to: place('port').projected, mode: 'walk' }).reason, 'start-too-far'); assert.equal(nav.plan({ from: place('port').projected, to: [0, 0], mode: 'walk' }).reason, 'end-too-far') })
test('start and destination at the same place', () => { const p = place('port').projected, r = plan(p, p, 'walk'); near(r.distanceM, 0); assert.equal(r.points.length, 2); assert.deepEqual(r.steps.map(s => s.type), ['depart', 'arrive']) })

// --- instructions -----------------------------------------------------------------------------------------------------
const cross = { W: [-100, 0], O: [0, 0], E: [100, 0], N: [0, 100], S: [0, -100] }, four = [['W', 'O', { name: '甲路' }], ['O', 'E', { name: '甲路' }], ['O', 'N', { name: '乙路' }], ['O', 'S', { name: '乙路' }]]
test('left, right and straight on at a crossroads', () => {
  const t = toy(cross, four), say = to => t.plan({ from: [-100, 0], to, mode: 'scooter' }).route.steps.map(s => s.instruction)
  assert.deepEqual(say([0, 100]), ['沿甲路向東出發', '左轉進入乙路', '抵達目的地']); assert.deepEqual(say([0, -100]), ['沿甲路向東出發', '右轉進入乙路', '抵達目的地']); assert.deepEqual(say([100, 0]), ['沿甲路向東出發', '抵達目的地'])
})
test('a bend without a junction gives no instruction', () => { const t = toy({ A: [0, 0], B: [100, 0], C: [100, 100] }, [['A', 'B'], ['B', 'C']]); assert.equal(t.plan({ from: [0, 0], to: [100, 100], mode: 'walk' }).route.steps.length, 2) })
test('two junctions a few metres apart are one turn', () => {
  const t = toy({ A: [-100, 0], B: [0, 0], C: [0, 6], D: [-100, 6], E: [100, 0], F: [0, 100], G: [100, 6] }, [['A', 'B'], ['B', 'C'], ['C', 'D'], ['B', 'E'], ['C', 'F'], ['C', 'G']]), say = to => t.plan({ from: [-100, 0], to, mode: 'walk' }).route.steps.slice(1, -1).map(s => s.modifier)
  assert.deepEqual(say([0, 100]), ['left']); assert.deepEqual(say([100, 6]), []); assert.deepEqual(say([-100, 6]), ['sharp-left'])
})
test('destination side', () => { const t = toy(cross, four), say = y => t.plan({ from: [-100, 0], to: [50, y], mode: 'walk', destinationName: '店' }).route.steps.at(-1).instruction; assert.equal(say(10), '抵達店，在左側'); assert.equal(say(-10), '抵達店，在右側') })
test('turn angle sign', () => { near(N.turnAngle(350, 10), 20); near(N.turnAngle(10, 350), -20) })

// --- the island -------------------------------------------------------------------------------------------------------
/** Plain node-based Dijkstra, written separately as a reference for the edge-based A*. */
function reference(a, b) {
  const A = net.edges[a.edgeId], B = net.edges[b.edgeId], dist = new Map([[A.a, a.alongM]]), open = new Set([A.a, A.b]); dist.set(A.b, Math.min(dist.get(A.b) ?? Infinity, A.lengthM - a.alongM))
  while (open.size) { let n = null; for (const x of open) if (n === null || dist.get(x) < dist.get(n)) n = x; open.delete(n); for (const e of net.edges) if (e.walk && (e.a === n || e.b === n)) { const m = e.a === n ? e.b : e.a, c = dist.get(n) + e.lengthM; if (c < (dist.get(m) ?? Infinity) - 1e-9) { dist.set(m, c); open.add(m) } } }
  return Math.min((dist.get(B.a) ?? Infinity) + b.alongM, (dist.get(B.b) ?? Infinity) + B.lengthM - b.alongM, a.edgeId === b.edgeId ? Math.abs(a.alongM - b.alongM) : Infinity)
}
const rnd = random(5), pick = () => places[Math.floor(rnd() * places.length)].projected
test('A* finds the shortest way: 40 random trips against a separate Dijkstra', () => { for (let i = 0; i < 40; i++) { const a = net.snap(pick(), 'walk'), b = net.snap(pick(), 'walk'); near(N.findPath(net, a, b, { mode: 'walk', preference: 'shortest', avoidSteps: false }).cost, reference(a, b), .001) } })
test('the estimate never changes the result: 400 random trips', () => { for (let i = 0; i < 400; i++) { const mode = i % 2 ? 'walk' : 'scooter', o = { mode, preference: i % 4 < 2 ? 'fastest' : 'shortest', avoidSteps: i % 8 === 1 }, a = net.snap(pick(), mode), b = net.snap(pick(), mode), x = N.findPath(net, a, b, o), y = N.findPath(net, a, b, o, undefined, false); near(x.cost, y.cost, 1e-6); assert.ok(x.settled <= y.settled) } })
test('routes are consistent: 400 random trips', () => {
  for (let i = 0; i < 400; i++) {
    const mode = i % 2 ? 'walk' : 'scooter', r = plan(pick(), pick(), mode)
    near(r.cumulativeM.at(-1), r.distanceM, .05); near(r.segments.reduce((s, g) => s + g.toM - g.fromM, 0), r.distanceM, .001); near(r.steps.reduce((s, x) => s + x.lengthM, 0), r.distanceM, .001); near(r.steps.reduce((s, x) => s + x.durationS, 0), r.durationS, .001)
    assert.equal(r.steps[0].type, 'depart'); assert.equal(r.steps.at(-1).type, 'arrive'); near(r.tiles.at(-1).toM, r.distanceM, .001); assert.ok(r.durationS >= 0 && Number.isFinite(r.durationS))
    r.segments.forEach((g, k) => { const w = way(g.wayId); assert.ok(w[mode] & (g.forward ? 1 : 2), `way ${g.wayId} is closed this way`); if (k) near(g.fromM, r.segments[k - 1].toM, 1e-6) })
    r.steps.forEach((s, k) => { if (k) assert.ok(s.atM >= r.steps[k - 1].atM) })
  }
})
test('same request, same answer', () => { const q = { from: place('port').projected, to: place('cave').projected, mode: 'scooter' }; assert.deepEqual(nav.plan(q), N.createNavigator(graph).plan(q)) })
test('a trip across tiles is unbroken', () => { const r = plan(place('port').projected, place('reef').projected, 'scooter'); assert.ok(r.tiles.length >= 3); r.tiles.forEach((t, i) => { if (i) near(t.fromM, r.tiles[i - 1].toM, 1e-6) }) })

// --- destination search -----------------------------------------------------------------------------------------------
test('search by name, category and width', () => {
  assert.equal(N.searchDestinations(places, '美人洞')[0].name, '美人洞'); assert.equal(N.searchDestinations(places, '7-11').length, 0); assert.equal(N.searchDestinations(places, '７－eleven')[0].name, '7-Eleven')
  const port = place('port').projected, hits = N.searchDestinations(places, '咖啡', { near: port }); assert.ok(hits.length > 3); assert.ok(N.searchDestinations(places, '', { near: port, limit: 5 }).every((d, i, a) => !i || d.distanceM >= a[i - 1].distanceM))
})
test('demo places are never offered', () => { assert.equal(N.searchDestinations(places, '海風茶屋').length, 0); assert.ok(places.length >= 221) })

// --- following a route ------------------------------------------------------------------------------------------------
const drive = (s, r, speed, from = 0, t = 0, until = r.distanceM) => { const log = []; for (let d = from; d < until; d += speed * .25) { t += 250; log.push(s.update({ position: N.pointAt(r.points, r.cumulativeM, d), timeMs: t })) } return { log, t } }
for (const mode of ['walk', 'scooter']) test(`following the route reaches the destination without a new route (${mode})`, () => {
  for (const id of ['cave', 'rock', 'shanfu', 'forest']) { const s = nav.createSession({ to: place(id).projected, mode }), a = s.start({ position: place('port').projected, timeMs: 0 }); assert.deepEqual(a.events, ['started']); const { log } = drive(s, a.route, mode === 'walk' ? 1.4 : 8), end = log.findIndex(x => x.status === 'arrived'); assert.ok(end > 0, id); assert.equal(s.state.routeVersion, 1); log.slice(1, end).forEach((x, i) => assert.ok(x.remainingM <= log[i].remainingM + .01 && x.remainingS <= log[i].remainingS + .01)); const seen = new Set([a, ...log].map(x => x.nextStep.index)); a.route.steps.slice(1).forEach(x => { const gap = x.atM - a.route.steps[x.index - 1].atM; if (gap > 4) assert.ok(seen.has(x.index), `step ${x.index} was never announced`) }) }
})
test('leaving the route plans a new one, once', () => {
  const s = nav.createSession({ to: place('cave').projected, mode: 'scooter' }), r = s.start({ position: place('port').projected, timeMs: 0 }).route, { t } = drive(s, r, 8, 0, 0, 400), other = net.edges.filter(e => net.edgeInCore(e, 'scooter')).map(e => e.points[0]).filter(p => Math.min(...r.points.map(q => N.distance(p, q))) > 80).sort((p, q) => N.distance(p, s.state.position) - N.distance(q, s.state.position))[0]
  let now = t; const seen = []; for (let i = 0; i < 24; i++) { now += 250; seen.push(...s.update({ position: other, timeMs: now }).events) }
  assert.deepEqual(seen.filter(e => e !== 'step'), ['off-route', 'rerouted']); assert.equal(s.state.routeVersion, 2); assert.equal(s.state.status, 'navigating'); near(N.distance(s.state.route.start.point, other), 0, .1)
})
test('a short wobble does not plan a new route', () => { const s = nav.createSession({ to: place('cave').projected, mode: 'walk' }), r = s.start({ position: place('port').projected, timeMs: 0 }).route; drive(s, r, 1.4, 0, 0, 100); const p = s.state.position; s.update({ position: [p[0] + 40, p[1] + 40], timeMs: 1e6 }); const b = s.update({ position: p, timeMs: 1e6 + 1000 }); assert.equal(b.status, 'navigating'); assert.equal(b.routeVersion, 1) })
test('driving the wrong way plans a new route', () => { const s = nav.createSession({ to: place('cave').projected, mode: 'scooter' }), r = s.start({ position: place('port').projected, timeMs: 0 }).route; let { t } = drive(s, r, 8, 0, 0, 600); const seen = []; for (let d = 600; d > 400; d -= 2) { t += 250; seen.push(...s.update({ position: N.pointAt(r.points, r.cumulativeM, d), headingDeg: 0, timeMs: t }).events) } assert.ok(seen.includes('rerouted')) })
test('no new route while the clock stands still or a position is missing', () => { const s = nav.createSession({ to: place('cave').projected, mode: 'walk' }); s.start({ position: place('port').projected, timeMs: 0 }); const p = place('port').projected; for (let i = 0; i < 50; i++) s.update({ position: [p[0] + 90, p[1] + 90], timeMs: 10000 }); assert.equal(s.state.status, 'off-route'); s.update({ position: [NaN, 0], timeMs: 99999 }); assert.equal(s.state.routeVersion, 1) })
test('far from every road the old line stays and the state says why', () => { const s = nav.createSession({ to: place('cave').projected, mode: 'walk' }); s.start({ position: place('port').projected, timeMs: 0 }); s.update({ position: [0, 0], timeMs: 5000 }); const x = s.update({ position: [0, 0], timeMs: 9000 }); assert.equal(x.status, 'off-route'); assert.equal(x.failure, 'start-too-far'); assert.ok(x.route) })
test('getting off the scooter switches to footpaths', () => { const d = places.find(p => nav.plan({ from: place('port').projected, to: p.projected, mode: 'scooter' }).route?.walkLeg), s = nav.createSession({ to: d.projected, mode: 'scooter' }), r = s.start({ position: place('port').projected, timeMs: 0 }).route, x = s.setMode('walk', { position: r.end.point, timeMs: 1000 }); assert.equal(x.route.mode, 'walk'); near(x.route.distanceM, r.walkLeg.distanceM, .1) })

// --- the Codex scooter (phase 05A, 9800a47): 10 m/s, 5 updates per second, keeps right ---------------------------------
const CODEX = JSON.parse(fs.readFileSync('artifacts/phase05b/fixtures/codex-05a-samples.json', 'utf8')).samples
const onRight = (r, s, by) => { const a = N.pointAt(r.points, r.cumulativeM, Math.max(0, s - .5)), b = N.pointAt(r.points, r.cumulativeM, Math.min(r.distanceM, s + .5)), l = N.distance(a, b) || 1, p = N.pointAt(r.points, r.cumulativeM, s); return [p[0] + (b[1] - a[1]) / l * by, p[1] - (b[0] - a[0]) / l * by] }
const ride = (s, r, t = 0, onTile = () => 0) => { const log = []; let tile = r.tiles[0].tileId; for (let d = 0; d < r.distanceM + 2 && s.state.status !== 'arrived'; d += 2) { t += 200; const now = r.tiles.find(x => d <= x.toM)?.tileId ?? tile; if (now !== tile) { tile = now; onTile(log, t) } log.push(s.update({ position: onRight(r, d, 1.8), headingDeg: 0, timeMs: t })) } return { log, t } }
test('recorded 05A positions are accepted: riding, reversing, getting on and off', () => {
  let mode = CODEX[0].mode; const s = nav.createSession({ to: place('cave').projected, mode }); s.start(CODEX[0].update)
  for (const x of CODEX.slice(1)) { const st = x.mode === mode ? s.update(x.update) : s.setMode(mode = x.mode, x.update); assert.equal(st.status, 'navigating'); assert.equal(st.route.mode, mode); assert.ok(st.offsetM < 45) }
})
test('starting on the terminal forecourt, 37 m from any mapped road, is not a deviation', () => {
  const u = CODEX[1].update, s = nav.createSession({ to: place('cave').projected, mode: 'scooter' }), a = s.start({ ...u, timeMs: 0 }), from = u.position, to = a.route.points[0], far = N.distance(from, to); assert.ok(far > 30 && a.route.notices.includes('off-road-start'))
  let t = 0; for (let d = 0; d < far; d += 1) { t += 200; assert.equal(s.update({ position: [from[0] + (to[0] - from[0]) * d / far, from[1] + (to[1] - from[1]) * d / far], timeMs: t }).status, 'navigating') }
  ride(s, a.route, t); assert.equal(s.state.status, 'arrived'); assert.equal(s.state.routeVersion, 1)
})
test('riding at 10 m/s on the right of the road never leaves the route: 25 trips', () => { for (let i = 0; i < 25; i++) { const s = nav.createSession({ to: pick(), mode: 'scooter' }), a = s.start({ position: place('port').projected, timeMs: 0 }); ride(s, a.route); assert.equal(s.state.status, 'arrived'); assert.equal(s.state.routeVersion, 1) } })
test('the session outlives a tile change while the clock is paused', () => {
  let changes = 0; const s = nav.createSession({ to: place('reef').projected, mode: 'scooter' }), a = s.start({ position: place('port').projected, timeMs: 0 })
  ride(s, a.route, 0, (log, t) => { changes++; const before = s.state; for (let i = 0; i < 20; i++) s.update({ position: before.position, timeMs: t }); assert.equal(s.state.routeVersion, 1); assert.equal(s.state.status, before.status) })
  assert.ok(changes >= 3); assert.equal(s.state.status, 'arrived')
})
test('park, get off and walk to the destination; refusing to get off keeps the scooter route', () => {
  const s = nav.createSession({ to: place('forest').projected, mode: 'scooter' }), a = s.start({ position: place('port').projected, timeMs: 0 }); const { t } = ride(s, a.route); assert.equal(s.state.status, 'arrived'); assert.ok(s.state.route.walkLeg)
  const parked = s.state.position, still = s.update({ position: parked, timeMs: t + 200 }); assert.equal(still.status, 'arrived'); assert.equal(still.route.mode, 'scooter'); assert.deepEqual(still.events, [])
  const w = s.setMode('walk', { position: parked, timeMs: t + 400 }); assert.equal(w.route.mode, 'walk'); drive(s, w.route, 1.4, 0, t + 400); assert.equal(s.state.status, 'arrived'); near(s.state.route.end.point[0], a.route.walkLeg.end.point[0])
})
test('riding somewhere else does not flood the runtime with new routes', () => { const s = nav.createSession({ to: place('cave').projected, mode: 'scooter' }), other = plan(place('port').projected, place('reef').projected, 'scooter'); s.start({ position: place('port').projected, timeMs: 0 }); let n = 0, t = 0; for (let d = 0; d < other.distanceM; d += 2) { t += 200; n += s.update({ position: N.pointAt(other.points, other.cumulativeM, d), timeMs: t }).events.filter(e => e === 'rerouted').length } assert.ok(n > 0); assert.ok(n <= t / 4000) })
test('roadAt tells allowed, closed and wrong-way roads apart', () => {
  const mid = id => { const e = net.edges.find(x => x.wayId === id && x.lengthM > 12) ?? net.edges.find(x => x.wayId === id), s = e.lengthM / 2; return { p: N.pointAt(e.points, e.cum, s), h: N.bearing(N.pointAt(e.points, e.cum, s - .5), N.pointAt(e.points, e.cum, s + .5)) } }
  const one = mid(1071238900); assert.equal(nav.roadAt(one.p, 'scooter', one.h).status, 'allowed'); assert.equal(nav.roadAt(one.p, 'scooter', one.h + 180).status, 'wrong-way'); assert.equal(nav.roadAt(one.p, 'walk', one.h + 180).status, 'allowed')
  const shut = mid(232300689); assert.equal(nav.roadAt(shut.p, 'scooter').status, 'closed'); assert.equal(nav.roadAt([0, 0], 'scooter'), null); assert.equal(nav.roadAt([NaN, 0], 'scooter'), null)
})

// --- speed ------------------------------------------------------------------------------------------------------------
test('planning is quick enough to run during play', () => { const times = []; for (let i = 0; i < 300; i++) { const a = pick(), b = pick(), t = performance.now(); nav.plan({ from: a, to: b, mode: i % 2 ? 'walk' : 'scooter' }); times.push(performance.now() - t) } times.sort((a, b) => a - b); console.log(`     plan(): median ${times[150].toFixed(2)} ms, P95 ${times[285].toFixed(2)} ms, max ${times[299].toFixed(2)} ms`); assert.ok(times[285] < 30) })

let failed = 0
for (const [name, run] of tests) try { await run(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     ')) }
console.log(`${tests.length - failed}/${tests.length} navigation tests passed`); process.exitCode = failed ? 1 : 0
