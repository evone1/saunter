// Phase 05B: draws the network and sample trips on tile 11 for review, and prints the instructions.
//   node scripts/phase05/draw-routes.mjs
import fs from 'node:fs'
import sharp from 'sharp'
import { loadNavigation } from './load.mjs'
const N = await loadNavigation(), nav = N.createNavigator(JSON.parse(fs.readFileSync('src/data/navigation/liuqiu-nav-graph.v1.json', 'utf8'))), net = nav.network, places = N.destinationsFromPois(N.pois), T = '3826-E186000-N2472000'
const find = name => { const d = places.find(p => p.id === name) ?? N.searchDestinations(places, name)[0]; if (!d) throw Error(name); return d }
const COLOUR = { tertiary: '#c98b3c', unclassified: '#c98b3c', residential: '#8d8d86', service: '#b3b3a8', track: '#a68f5d', steps: '#b0413e', connector: '#d0f' }
function draw(file, box, trips, width) {
  const k = width / (box[2] - box[0]), H = Math.round((box[3] - box[1]) * k), P = p => `${((p[0] - box[0]) * k).toFixed(1)},${((box[3] - p[1]) * k).toFixed(1)}`, dot = (p, c, r) => { const [x, y] = P(p).split(','); return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#fff" stroke-width="1.5"/>` }
  const line = (pts, c, w, extra = '') => `<polyline points="${pts.map(P).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`
  const roads = net.edges.map(e => line(e.points, e.scooter ? COLOUR[e.roadClass] ?? '#8d8d86' : COLOUR[e.roadClass] ?? '#5d9e6a', e.roadClass === 'tertiary' ? 4 : 2, e.walk ? '' : 'stroke-dasharray="3 5" opacity=".5"')).join('')
  const borders = net.graph.nodes.map((n, i) => n[0] === 0 ? dot(net.nodes[i], '#555', 3) : '').join('')
  const routes = trips.map(t => line(t.route.points, t.colour, 6, 'opacity=".75"') + (t.route.walkLeg ? line(t.route.walkLeg.points, t.colour, 4, 'stroke-dasharray="2 8"') : '') + t.route.steps.slice(1, -1).map(s => dot(s.point, t.colour, 5)).join('') + dot(t.to, t.colour, 9)).join('')
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}"><rect width="100%" height="100%" fill="#f4f1e8"/>${roads}${borders}${routes}</svg>`)).jpeg({ quality: 86 }).toFile(file)
}
const port = places.find(d => d.id === 'port').projected, trip = (from, to, mode, colour) => { const d = find(to), r = nav.plan({ from, to: d.projected, mode, destinationName: d.name }); if (!r.ok) throw Error(to + r.reason); return { to: d.projected, name: d.name, route: r.route, colour } }
const local = [trip(port, '池隆宮', 'walk', '#1f6fb5'), trip(port, '龍蝦洞海景民宿', 'scooter', '#c2387a'), trip(port, '靈山寺', 'walk', '#2c8a4b')], island = [trip(port, 'cave', 'scooter', '#1f6fb5'), trip(port, 'reef', 'scooter', '#c2387a'), trip(port, 'forest', 'scooter', '#2c8a4b')]
await draw('artifacts/phase05b/tile11-routes.jpg', [186000, 2472000, 187250, 2473000], local, 1250)
await draw('artifacts/phase05b/island-routes.jpg', [183000, 2469000, 187500, 2473200], island, 1400)
for (const t of [...local, ...island]) { const r = t.route; console.log(`\n${t.name} ${r.mode} ${Math.round(r.distanceM)} m ${(r.durationS / 60).toFixed(1)} min tiles ${r.tiles.length} notices ${r.notices}${r.walkLeg ? ` + walk ${Math.round(r.walkLeg.distanceM)} m` : ''}`); for (const s of r.steps) console.log(`  ${String(Math.round(s.atM)).padStart(5)} m  ${s.instruction}`) }
