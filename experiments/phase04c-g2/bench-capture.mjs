// Phase 04C-G2: drives the dev-only art comparison bench with Chrome CDP. Static single frames only (no FPS loop).
// Needs the Claude dev server (SAUNTER_DEV_URL, default 5190) and Chrome CDP (SAUNTER_CDP_PORT, default 9310); run it
// only when no other performance measurement is running on the machine.
// Crops go to SAUNTER_G2_SHOTS (default OS temp) and are NOT committed; bench_sheet.py builds the committed sheets.
// Writes artifacts/phase04c/04c-g2/bench/g2-render.json.  Usage: node experiments/phase04c-g2/bench-capture.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openTab, BASE } from '../../scripts/phase04a/cdp.mjs'

const SHOTS = process.env.SAUNTER_G2_SHOTS ?? path.join(os.tmpdir(), 'saunter-04c-g2-shots')
const OUT = 'artifacts/phase04c/04c-g2/bench'
fs.mkdirSync(SHOTS, { recursive: true })
const tab = await openTab({ width: 1440, height: 900 })
await tab.send('Page.navigate', { url: `${BASE}experiments/phase04c-g2/bench/index.html` })
await tab.until('window.__ready===true', 180000)
const gpu = await tab.run(`(()=>{const g=document.querySelector('canvas').getContext('webgl2');const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown'})()`)
const meta = await tab.run('({sets:window.__bench.sets,labels:window.__bench.labels})')
const save = (name, url) => { if (url) fs.writeFileSync(path.join(SHOTS, name), Buffer.from(url.split(',')[1], 'base64')) }
const strip = r => { const { crop, zoom, ...rest } = r; return rest }
const SETS = ['chunk', 'temple', 'detached', 'large']
const VARIANTS = ['full', 'trim', 'g2card', 'g2atlas', 'g2shared', 'lod2']
const DIST = [5, 10, 15, 25, 30, 40, 60, 80, 120]
const SHOT_DIST = [10, 25, 40, 60, 120]

// A + C: every set x variant x distance (diff to V0, calls, triangles); crops at the sheet distances
const renders = []
for (const set of SETS) for (const v of VARIANTS) for (const d of DIST) {
  const crops = SHOT_DIST.includes(d)
  const r = await tab.run(`window.__bench.render(${JSON.stringify(set)},${JSON.stringify(v)},${d},{crops:${crops}})`)
  if (crops) { save(`${set}-${v}-${d}.jpg`, r.crop); save(`${set}-${v}-${d}-zoom.jpg`, r.zoom) }
  renders.push(strip(r))
}
// chunk overview (all 30 buildings of the street side shown, aerial)
for (const v of VARIANTS) { const r = await tab.run(`window.__bench.render('chunk',${JSON.stringify(v)},'aerial',{all:true,crops:true})`); save(`chunk-${v}-aerial.jpg`, r.crop); renders.push(strip(r)) }
console.log('renders', renders.length)

// B: far ironwork methods (railing / grille cards on the real trim): coverage vs geometry, crops
const METHODS = ['gl', 'gl03', 'box6', 'coverage', 'cov03', 'thick', 'a2c']
const coverage = {}
for (const set of ['detached', 'chunk']) {
  coverage[set] = {}
  for (const d of DIST) coverage[set][d] = await tab.run(`window.__bench.maskCoverage(${JSON.stringify(set)},${d},${JSON.stringify(METHODS)})`)
}
const methods = []
for (const m of METHODS) for (const d of DIST) {
  const r = await tab.run(`window.__bench.render('detached','g2card',${d},{crops:${[15, 30, 60, 120].includes(d)},method:${JSON.stringify(m)}})`)
  if (r.crop) { save(`method-${m}-${d}.jpg`, r.crop); save(`method-${m}-${d}-zoom.jpg`, r.zoom) }
  methods.push(strip(r))
}
// railing styles on the detached house (decorative cells), 10 m and 40 m
for (const railing of ['rail-castiron', 'rail-breezeblock']) for (const d of [10, 40]) {
  const r = await tab.run(`window.__bench.render('detached','g2card',${d},{crops:true,railing:${JSON.stringify(railing)}})`)
  save(`railing-${railing}-${d}.jpg`, r.crop); save(`railing-${railing}-${d}-zoom.jpg`, r.zoom); methods.push({ ...strip(r), railing })
}
const errors = { page: tab.errors, gl: await tab.run('window.__bench.glErrors()') }
fs.writeFileSync(path.join(OUT, 'g2-render.json'), JSON.stringify({ generatedBy: 'experiments/phase04c-g2/bench-capture.mjs', gpu, viewport: [1440, 900], fov: 36,
  ...meta, distances: DIST, renders, coverage, methods, errors }, null, 1))
console.log('coverage', JSON.stringify(coverage.detached))
console.log('shots in', SHOTS, 'errors', JSON.stringify(errors))
await tab.close()
