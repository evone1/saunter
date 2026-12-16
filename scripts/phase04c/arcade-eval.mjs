// Phase 04C-C1: arcade (騎樓) rule v1 vs the experimental frontage-depth fit, on all 11 production tiles.
// Recipes come from the real recipe.ts; geometry from the real Kit builders (painted 04C-E mode, read-only).
// Nothing is published: the production profile is untouched, v2 is the RegionProfileVariant in data-src/phase04/region-variants.
// Writes artifacts/phase04c/04c-c1/{arcade-eval.json, preview-scene.json}. Exit 1 if a safety check fails.
// Usage: node scripts/phase04c/arcade-eval.mjs
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadRecipe, loadRegion, loadStyle, tileInputs, generate } from './region-harness.mjs'
import { loadKit, instrument, measure, paint, windowCells } from './kit-harness.mjs'
import { applyVariant } from '../phase04/validate.mjs'

const OUT = path.join(ROOT, 'artifacts/phase04c/04c-c1')
const VARIANT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04/region-variants/taiwan-subtropical-island-v1-arcade-v2.json'), 'utf8'))
const rec = await loadRecipe(), kitMod = await loadKit(); instrument(kitMod)
const style = loadStyle('painted-coast-v1'); paint(kitMod, style, windowCells())
const v1 = loadRegion(VARIANT.baseProfileId), { profile: v2 } = applyVariant(v1, VARIANT)
const tiles = fs.readdirSync(path.join(ROOT, 'public/assets/scenes/liu-qiu')).filter(n => /^3826-E\d+-N\d+\.json$/.test(n)).map(n => n.slice(0, -5)).sort()

let pass = 0, fail = 0
const ok = (cond, name, detail = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`) }
const inRing = ([x, y], r) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) s = !s } return s }
const edgeDist = (p, r) => Math.min(...r.map((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }))
const bin = (x, edges) => { for (const e of edges) if (x < e) return `<${e}`; return `>=${edges.at(-1)}` }
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n }

const stats = { v1: { arcades: 0, byTypology: {}, byFront: {} }, v2: { arcades: 0, byTypology: {}, byFront: {} }, buildings: 0, eligible: 0, eligibleByTypology: {}, v2Rejected: {}, dropped: {} }
const fieldDiffs = [], doublePiers = [], rows = { total: 0, mixed: 0, mixedReasons: {} }
const geo = { v1: { buildings: 0, outside: 0, maxOverhangM: 0, intrusions: [], maxIntrusionM: 0, worst: [] }, v2: { buildings: 0, outside: 0, maxOverhangM: 0, intrusions: [], maxIntrusionM: 0, worst: [] } }
const triDelta = { v1: 0, v2: 0, arcadeBuildings: 0 }
let preview = null

for (const tile of tiles) {
  const inp = tileInputs(tile)
  const r1 = generate(rec, inp, v1, style), r2 = generate(rec, inp, v2, style, { runs: true })
  const r1runs = generate(rec, inp, v1, style, { runs: true })
  if (JSON.stringify(r1runs) !== JSON.stringify(r1)) fieldDiffs.push(`${tile}: rowKey changed a v1 recipe`)
  stats.buildings += r1.length
  const rings = inp.buildings.map(b => b.input.ring)
  for (let i = 0; i < r1.length; i++) {
    const a = r1[i], b = r2[i], { input, neighbours } = inp.buildings[i]
    // only the arcade claim (and regionProfileId) may differ
    for (const k of Object.keys(a)) if (!['arcade', 'regionProfileId'].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])) fieldDiffs.push(`${a.geographicFeatureId}.${k}`)
    const frontLen = input.front ? Math.hypot(...[0, 1].map(k => input.ring[(input.front.index + 1) % input.ring.length][k] - input.ring[input.front.index][k])) : 0
    if (a.arcade.value && !b.arcade.value) inc(stats.dropped, rec.arcadeFits(input.ring, input.front.index, a.arcade.value.depthM) ? 'row-decision (run key)' : 'oblique-or-shallow (v1 geometry overhang)')
    for (const [v, r] of [['v1', a], ['v2', b]]) if (r.arcade.value) { stats[v].arcades++; inc(stats[v].byTypology, r.typology.value); inc(stats[v].byFront, bin(frontLen, [4, 6, 9, 15])) }
    const spec = v1.typologies[a.typology.value]
    if (spec.arcade.probability > 0 && input.front) {
      stats.eligible++; inc(stats.eligibleByTypology, a.typology.value)
      if (!b.arcade.value) {
        const reason = a.storeys.value < 2 ? 'storeys<2' : input.ring.length > 6 ? 'complex-footprint' : frontLen < spec.arcade.minFrontM ? 'front<minFront' :
          input.front.distance >= 9 ? 'setback>=9m' : rec.arcadeFits(input.ring, input.front.index, spec.arcade.depthM[1]) || rec.arcadeFits(input.ring, input.front.index, spec.arcade.depthM[0]) ? 'row-not-selected-or-party-front' : 'no-room-or-oblique'
        inc(stats.v2Rejected, reason)
      }
    }
    // geometry: real builder; how far do arcade parts leave the own footprint, and do they enter a neighbour?
    for (const [v, r] of [['v1', a], ['v2', b]]) {
      if (!r.arcade.value) continue
      const m = measure(kitMod, style, input.ring, r, neighbours, ['arcade']), g = geo[v]
      g.buildings++
      let over = 0, intr = 0
      for (const [, e, n] of m.points) {
        const p = [e, n]
        if (!inRing(p, input.ring)) over = Math.max(over, edgeDist(p, input.ring))
        for (const q of neighbours) if (inRing(p, q)) intr = Math.max(intr, edgeDist(p, q))
      }
      if (over > 0.06) { g.outside++; g.worst.push([r.geographicFeatureId, +over.toFixed(2)]) }
      g.maxOverhangM = Math.max(g.maxOverhangM, +over.toFixed(3))
      g.maxIntrusionM = Math.max(g.maxIntrusionM, +intr.toFixed(3))
      if (intr > 0.15) g.intrusions.push([r.geographicFeatureId, +intr.toFixed(2)])
      else if (intr > 0.01) g.plinthOverlaps = (g.plinthOverlaps ?? 0) + 1
    }
    if (!b.arcade.value) continue
    const m1 = measure(kitMod, style, input.ring, a, neighbours), m2 = measure(kitMod, style, input.ring, b, neighbours)
    triDelta.v1 += m1.triangles; triDelta.v2 += m2.triangles; triDelta.arcadeBuildings++
    // neighbours sharing a side wall that also carry an arcade on the same street line -> two half piers meet at the party line
    const ring = input.ring, f = input.front.index
    for (const corner of [ring[f], ring[(f + 1) % ring.length]]) {
      const j = rings.findIndex((r, k) => k !== i && r2[k].arcade.value && r.some(q => Math.hypot(q[0] - corner[0], q[1] - corner[1]) < 0.6))
      if (j >= 0 && i < j) doublePiers.push([b.geographicFeatureId, r2[j].geographicFeatureId])
    }
  }
  // rows: party-connected buildings facing the same way, with the same v2 arcade eligibility test
  const party = inp.buildings.map(x => kitMod.partyEdges(x.input.ring, x.neighbours))
  const seen = new Set()
  for (let i = 0; i < r2.length; i++) {
    if (seen.has(i) || !inp.buildings[i].input.front || !(v1.typologies[r2[i].typology.value].arcade.probability > 0)) continue
    const row = [], stack = [i]; seen.add(i)
    while (stack.length) {
      const k = stack.pop(); row.push(k)
      const rk = inp.buildings[k].input.ring
      inp.buildings.forEach((o, j) => {
        if (seen.has(j) || !o.input.front || !(v1.typologies[r2[j].typology.value].arcade.probability > 0)) return
        const shares = party[k].some((p, e) => p && o.input.ring.some(q => edgeDist(q, [rk[e], rk[(e + 1) % rk.length]]) < 0.9))
        if (shares) { seen.add(j); stack.push(j) }
      })
    }
    if (row.length < 3) continue
    rows.total++
    const yes = row.filter(k => r2[k].arcade.value)
    if (yes.length && yes.length < row.length) {
      rows.mixed++
      for (const k of row.filter(k => !r2[k].arcade.value)) {
        const bi = inp.buildings[k].input, sp = v2.typologies[r2[k].typology.value].arcade
        const flen = Math.hypot(...[0, 1].map(c => bi.ring[(bi.front.index + 1) % bi.ring.length][c] - bi.ring[bi.front.index][c]))
        inc(rows.mixedReasons, r2[k].storeys.value < 2 ? 'storeys<2' : bi.front.distance >= 9 ? 'setback>=9m' : bi.ring.length > 6 ? 'complex-footprint' :
          flen < sp.minFrontM ? 'front<minFront' : party[k][bi.front.index] ? 'front-is-party-wall' :
          !rec.arcadeFits(bi.ring, bi.front.index, sp.depthM[0]) ? 'no-room-or-oblique' : 'other-street-line-or-row-roll')
      }
    }
  }
  // preview: the densest v2-arcade street on the harbour tile
  if (tile === '3826-E186000-N2472000') {
    const centres = r2.map((r, i) => r.arcade.value ? inp.buildings[i].input.ring.reduce((s, p) => [s[0] + p[0] / inp.buildings[i].input.ring.length, s[1] + p[1] / inp.buildings[i].input.ring.length], [0, 0]) : null)
    let best = null
    centres.forEach(c => { if (!c) return; const n = centres.filter(d => d && Math.hypot(d[0] - c[0], d[1] - c[1]) < 45).length; if (!best || n > best.n) best = { c, n } })
    const pick = inp.buildings.map((b, i) => i).filter(i => { const r = inp.buildings[i].input.ring; return r.some(p => Math.hypot(p[0] - best.c[0], p[1] - best.c[1]) < 60) })
    const roads = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/scenes/liu-qiu/${tile}.json`), 'utf8')).roads
      .flatMap(r => r.geometry).filter(l => l.some(p => Math.hypot(p[0] - best.c[0], p[1] - best.c[1]) < 90))
    preview = {
      note: 'Real GIS footprints (OSM, ODbL) with generated recipes; v2 is an experiment, not a published scene.', tile, center: best.c, roads,
      buildings: pick.map(i => ({ id: r1[i].geographicFeatureId, ring: inp.buildings[i].input.ring, party: party[i], v1: r1[i], v2: r2[i] })),
    }
  }
}

console.log(`buildings ${stats.buildings}, eligible (arcade typology + frontage) ${stats.eligible}`)
console.log(`v1 arcades ${stats.v1.arcades} (${(100 * stats.v1.arcades / stats.buildings).toFixed(1)}%) -> v2 ${stats.v2.arcades} (${(100 * stats.v2.arcades / stats.buildings).toFixed(1)}%)`)
ok(!fieldDiffs.length, 'v2 changes only the arcade claim', fieldDiffs.slice(0, 5).join(' '))
console.log('v1 arcades dropped by v2:', JSON.stringify(stats.dropped))
ok(stats.v2.arcades < stats.eligible, 'not every eligible row house gets an arcade', `${stats.v2.arcades}/${stats.eligible}`)
for (const g of Object.values(geo)) g.worst = g.worst.sort((p, q) => q[1] - p[1]).slice(0, 8)
console.log('geometry', JSON.stringify(geo))
ok(geo.v2.maxOverhangM <= 0.15, 'v2 arcade parts stay within 0.15 m of the own footprint (column plinths only)', `max ${geo.v2.maxOverhangM} m; v1 max ${geo.v1.maxOverhangM} m`)
ok(!geo.v2.intrusions.length, 'v2 arcade geometry never enters a neighbouring footprint by more than a column plinth (0.15 m)', `v2 max ${geo.v2.maxIntrusionM} m; v1: ${geo.v1.intrusions.length} buildings, max ${geo.v1.maxIntrusionM} m`)
ok(geo.v2.outside / geo.v2.buildings <= geo.v1.outside / geo.v1.buildings, 'v2 overhang rate not above v1', `${geo.v2.outside}/${geo.v2.buildings} vs ${geo.v1.outside}/${geo.v1.buildings}`)
const synth = loadRegion('taiwan-west-coast-fishing-village-v1')
ok(applyVariant(synth, { ...VARIANT, id: 'x' }).missing.length === 0, 'variant also applies to the second region profile')

const summary = {
  generatedBy: 'scripts/phase04c/arcade-eval.mjs', variant: VARIANT.id, tiles: tiles.length, ...stats,
  rows, doublePiers: { count: doublePiers.length, sample: doublePiers.slice(0, 5) },
  triangles: { arcadeBuildings: triDelta.arcadeBuildings, v1: triDelta.v1, v2: triDelta.v2, deltaPerBuilding: triDelta.arcadeBuildings ? Math.round((triDelta.v2 - triDelta.v1) / triDelta.arcadeBuildings) : 0 },
  geometry: geo, checks: { fieldDiffs: fieldDiffs.length },
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'arcade-eval.json'), JSON.stringify(summary, null, 1) + '\n')
fs.writeFileSync(path.join(OUT, 'preview-scene.json'), JSON.stringify(preview) + '\n')
console.log(JSON.stringify({ byTypology: [stats.v1.byTypology, stats.v2.byTypology], byFront: [stats.v1.byFront, stats.v2.byFront], rejected: stats.v2Rejected, rows, doublePiers: doublePiers.length, triangles: summary.triangles }))
console.log(`\n${pass}/${pass + fail} arcade checks passed`)
process.exitCode = fail ? 1 : 0
