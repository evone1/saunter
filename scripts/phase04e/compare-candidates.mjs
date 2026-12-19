// Phase 04E (U-18): rows of 3-5 neighbouring street facades in the validation areas, ranked from metadata only. Makes no request; needs a cached coverage download.
//   node scripts/phase04e/compare-candidates.mjs
// Public: artifacts/phase04e/candidate-comparison.json (counts, building ids). Private: review/candidates.json (image ids for the human review page).
import fs from 'node:fs'
import path from 'node:path'
import { buildingIndex } from './lib/coverage.mjs'
import { facadePoint, facadeFrame, project, wgs84ToTwd97 } from './lib/geometry.mjs'
import { osmFootprints } from './lib/osm.mjs'
import { ROOT } from './lib/registry.mjs'
import { ASSUME, facadeRows, frameFacade, poseOf, union } from './lib/rows.mjs'
import { privateDir, writeJson } from './lib/store.mjs'

export const STRICT = { since: '2022-01-01', positions: 3, positionGapM: 1.5, frontalDeg: 30, pxPerM: 80, coverage: .6, sequences: 2 }
export const LOOSE = { ...STRICT, frontalDeg: 45, pxPerM: 50, coverage: .4 }
const areas = [['dadaocheng', 'primary'], ['tainan-west-central', 'backup']], read = f => JSON.parse(fs.readFileSync(path.join(privateDir(), 'raw', f), 'utf8'))
const spots = views => { const s = []; for (const v of views) if (s.every(p => Math.hypot(p.en[0] - v.en[0], p.en[1] - v.en[1]) >= STRICT.positionGapM)) s.push(v); return s }
const usable = (views, c) => views.filter(v => v.pxPerM >= c.pxPerM && v.share > .1)
const passes = (views, c) => { const g = usable(views, c); return spots(g).length >= c.positions && g.some(v => v.angleDeg <= c.frontalDeg) && union(g) >= c.coverage && new Set(g.map(v => v.sequence)).size >= c.sequences }
const streets = read('osm-streets.json').elements.map(s => ({ name: s.tags.name, pts: s.geometry }))

for (const s of streets) s.pts = s.pts.map(p => wgs84ToTwd97(p.lon, p.lat))
const toSegment = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l)); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y) }
/** Street in front: nearest named way to a point 6 m outside the wall. */
const streetAt = f => { const fr = facadeFrame(f.a, f.b), p = facadePoint(fr, fr.lengthM / 2, 0, 6); let best = [null, 25]; for (const s of streets) for (let i = 1; i < s.pts.length; i++) { const d = toSegment(p, s.pts[i - 1], s.pts[i]); if (d < best[1]) best = [s.name, d] } return best[0] }

const result = [], packs = []
for (const [area, role] of areas) {
  const raw = read(`mapillary-${area}.json`), all = await osmFootprints(area, raw.bbox), near = buildingIndex(all), osm = read(`osm-${area}.json`), tags = new Map(osm.elements.map(e => [`osm-way-${e.id}`, e.tags ?? {}])), coords = new Map(osm.elements.map(e => [`osm-way-${e.id}`, e.geometry]))
  const cams = raw.images.filter(i => i.captured_at >= Date.parse(STRICT.since)).map(poseOf).filter(Boolean), byCam = new Map(cams.map(c => [c.id, c]))
  for (const row of facadeRows(all, near, { maxLengthM: 20 })) {
    const info = row.map(({ feature, facade }) => { const t = tags.get(feature.id), H = (Number(t['building:levels']) || ASSUME.defaultStoreys) * ASSUME.storeyM
      const views = cams.filter(c => Math.hypot(c.en[0] - facade.a[0], c.en[1] - facade.a[1]) < 55).map(c => frameFacade(c, facade, H, near)).filter(Boolean); return { feature, facade, t, H, views, strict: passes(views, STRICT), loose: passes(views, LOOSE) } })
    const runs = []; let run = []; for (const x of [...info, null]) if (x?.loose) run.push(x); else { if (run.length > 2) runs.push(run); run = [] }
    for (let r of runs) {
      if (r.length > 5) { const w = r.slice(0, -4).map((_, i) => r.slice(i, i + 5)); r = w.sort((a, b) => b.filter(x => x.strict).length - a.filter(x => x.strict).length)[0] }
      const n = r.length, mid = coords.get(r[n >> 1].feature.id), id = `${area === 'dadaocheng' ? 'D' : 'T'}-${r[0].feature.id.slice(8)}`
      const stat = x => { const g = usable(x.views, LOOSE), flat = g.filter(v => !v.pano); return { id: `osm:way:${x.feature.id.slice(8)}`, facadeLengthM: +x.facade.lengthM.toFixed(1), osmLevels: x.t['building:levels'] ?? null, osmType: x.t.building, ...(x.t.name && { osmName: x.t.name }), strict: x.strict,
        positions: spots(g).length, frontal30: g.filter(v => v.angleDeg <= 30).length, leftAndRight: g.some(v => v.side < 0 && v.angleDeg > 20) && g.some(v => v.side > 0 && v.angleDeg > 20), sequences: new Set(g.map(v => v.sequence)).size, perspective: flat.length, panorama: g.length - flat.length, coverage: +union(g).toFixed(2), coveragePerspectiveOnly: +union(flat).toFixed(2), bestPxPerM: Math.max(...g.map(v => v.pxPerM)), newest: g.map(v => v.date).sort().at(-1) } }
      const buildings = r.map(stat)
      // Images for the human: greedy, so that every building gets 4 positions, a frontal view, both sides and two sequences, with as few images as possible.
      const need = r.map(x => ({ x, g: usable(x.views, LOOSE) })), chosen = new Set(), gain = cid => need.reduce((s, { g }) => { const v = g.find(q => q.id === cid); if (!v) return s; const have = g.filter(q => chosen.has(q.id)), far = have.every(h => Math.hypot(h.en[0] - v.en[0], h.en[1] - v.en[1]) >= STRICT.positionGapM)
        return s + (far && have.length < 4 ? v.share : 0) + (v.angleDeg <= 30 && !have.some(h => h.angleDeg <= 30) ? 1 : 0) + (have.every(h => h.side !== v.side) ? .5 : 0) + (have.every(h => h.sequence !== v.sequence) && new Set(have.map(h => h.sequence)).size < 3 ? .5 : 0) + (!v.pano && have.length < 4 ? .1 : 0) }, 0)
      const pool = [...new Set(need.flatMap(q => q.g.map(v => v.id)))].sort(); while (chosen.size < 14) { let b = null, bg = .6; for (const c of pool) if (!chosen.has(c)) { const s = gain(c); if (s > bg) { b = c; bg = s } } if (!b) break; chosen.add(b) }
      const seqs = [...new Set([...chosen].map(c => byCam.get(c).sequence))]
      const span = (cam, x) => { if (cam.pano) return null; const fr = facadeFrame(x.facade.a, x.facade.b), px = [0, x.facade.lengthM].map(u => project(cam, facadePoint(fr, u, 1.5))); return px.every(p => p.depth > 0) ? px.map(p => Math.round(100 * p.x / cam.intrinsics.width)) : null }
      packs.push({ id, area, buildings: r.map((x, i) => ({ ...buildings[i], facadeId: x.facade.facadeId.replace('osm-way-', 'osm:way:'), ring: x.feature.ring, a: x.facade.a, b: x.facade.b })), context: near(r[0].facade.a[0] - 30, r[0].facade.a[1] - 30, r.at(-1).facade.b[0] + 30, r.at(-1).facade.b[1] + 30).map(f => f.ring),
        images: [...chosen].map(c => { const cam = byCam.get(c); return { id: c, en: cam.en, heading: cam.heading, hfovDeg: cam.hfovDeg, pano: cam.pano, date: new Date(cam.capturedAt).toISOString().slice(0, 10), pass: seqs.indexOf(cam.sequence) + 1, expects: need.flatMap(({ x, g }, i) => { const v = g.find(q => q.id === c); return v ? [{ building: i, share: +v.share.toFixed(2), angleDeg: v.angleDeg, distM: v.distM, pxPerM: v.pxPerM, spanPct: span(cam, x) }] : [] }) } }) })
      result.push({ id, area, role, street: streetAt(r[n >> 1].facade), centre: mid && { lat: +(mid.reduce((s, p) => s + p.lat, 0) / mid.length).toFixed(5), lon: +(mid.reduce((s, p) => s + p.lon, 0) / mid.length).toFixed(5) }, count: n, allStrict: buildings.every(b => b.strict), minPositions: Math.min(...buildings.map(b => b.positions)), minPerspectiveCoverage: Math.min(...buildings.map(b => b.coveragePerspectiveOnly)), imagesToReview: chosen.size, buildings })
    }
  }
}
const order = (a, b) => a.role.localeCompare(b.role) * -1 || b.allStrict - a.allStrict || b.minPerspectiveCoverage - a.minPerspectiveCoverage || b.minPositions - a.minPositions
result.sort(order); packs.sort((a, b) => result.findIndex(r => r.id === a.id) - result.findIndex(r => r.id === b.id))
for (const [i, p] of packs.entries()) p.street = result[i].street
fs.writeFileSync(path.join(ROOT, 'artifacts/phase04e/candidate-comparison.json'), JSON.stringify({ $type: 'CandidateComparison', schemaVersion: 1, sources: ['Mapillary metadata (no image opened)', 'OpenStreetMap, ODbL 1.0'], strict: STRICT, loose: LOOSE, assumptions: ASSUME, note: 'Predicted from positions, lenses and footprints. Trees, vehicles, signs and arcades are unknown until a person has looked.', candidates: result }, null, 1) + '\n')
writeJson('review/candidates.json', packs)
for (const r of result) console.log(`${r.id} ${r.role} ${r.street} ${r.centre.lat},${r.centre.lon} strict=${r.allStrict} review=${r.imagesToReview}\n   ` + r.buildings.map(b => `${b.id.slice(8)} L${b.facadeLengthM} s${b.osmLevels ?? '?'} pos${b.positions} f${b.frontal30} lr${+b.leftAndRight} q${b.sequences} persp${b.perspective}/${b.coveragePerspectiveOnly} pano${b.panorama} ${b.bestPxPerM}px/m ${b.newest}`).join('\n   '))
