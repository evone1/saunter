// Phase 04C-G3: drives the dev-only mask-atlas bench with Chrome CDP. Static frames only (no FPS loop, no timing).
// Needs the Claude dev server (SAUNTER_DEV_URL, default 5190) and Chrome CDP (SAUNTER_CDP_PORT, default 9310); run it
// only when no other performance measurement is running on the machine.
// Crops go to SAUNTER_G3_SHOTS (default OS temp, not committed); bench_sheet.py builds the committed sheets.
// Writes artifacts/phase04c/04c-g3/bench/g3-render.json.  Usage: node experiments/phase04c-g3/bench-capture.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openTab, BASE } from '../../scripts/phase04a/cdp.mjs'

const SHOTS = process.env.SAUNTER_G3_SHOTS ?? path.join(os.tmpdir(), 'saunter-04c-g3-shots')
const OUT = 'artifacts/phase04c/04c-g3/bench'
fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(OUT, { recursive: true })
const tab = await openTab({ width: 1440, height: 900 })
await tab.send('Page.navigate', { url: `${BASE}experiments/phase04c-g3/bench/index.html` })
await tab.until('window.__ready===true', 180000)
const gpu = await tab.run(`(()=>{const g=document.querySelector('canvas').getContext('webgl2');const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown'})()`)
const save = (name, url) => { if (url) fs.writeFileSync(path.join(SHOTS, name), Buffer.from(url.split(',')[1], 'base64')) }
const strip = r => { const { crop, zoom, ...rest } = r; return rest }
const R = (set, v, d, o) => tab.run(`window.__bench.render(${JSON.stringify(set)},${JSON.stringify(v)},${JSON.stringify(d)},${JSON.stringify(o)})`)
const DIST = [5, 10, 15, 25, 40, 60, 80, 120], SHOT = [10, 25, 60]

// A. temple: painted ridge + beam (near geometry) and the LOD1 variant, v1 textures vs v2 mask atlas
const atlas = []
for (const v of ['full', 'g2atlas']) for (const d of (v === 'full' ? DIST : [40, 60, 80, 120])) {
  const crops = SHOT.includes(d) || d === 40
  const a = await R('temple', v, d, { mode: 'v1', save: 'ref', crops })
  const anchors = await tab.run('window.__bench.anchors()')
  const ridge = Object.entries(anchors).find(([k]) => k.endsWith(':ridge'))?.[1], beam = Object.entries(anchors).find(([k]) => k.endsWith(':beam'))?.[1]
  const zr = ridge && [ridge[0], ridge[1], ridge[2]], zb = beam && [beam[0], beam[1], beam[2]]
  const b = await R('temple', v, d, { mode: 'v2', ref: 'ref', crops, focus: zr })
  if (crops) { save(`temple-${v}-${d}-v1.jpg`, a.crop); save(`temple-${v}-${d}-v2.jpg`, b.crop) }
  if (crops && zr) { save(`temple-${v}-${d}-v2-ridge.jpg`, b.zoom); save(`temple-${v}-${d}-v1-ridge.jpg`, (await R('temple', v, d, { mode: 'v1', crops: true, focus: zr })).zoom) }
  if (crops && zb) { save(`temple-${v}-${d}-v1-beam.jpg`, (await R('temple', v, d, { mode: 'v1', crops: true, focus: zb })).zoom); save(`temple-${v}-${d}-v2-beam.jpg`, (await R('temple', v, d, { mode: 'v2', crops: true, focus: zb })).zoom) }
  atlas.push({ v1: strip(a), v2: strip(b) })
}
// B. ironwork cards: v1 trim vs v2 atlas cells (detached, railing styles) + the heaviest chunk street side (LOD1, aerial)
for (const railing of ['rail-vbar', 'rail-castiron', 'rail-breezeblock']) for (const d of [10, 25, 40, 60, 80, 120]) {
  const crops = [10, 40, 120].includes(d)
  const a = await R('detached', 'g2card', d, { mode: 'v1', railing, save: 'ref', crops }), b = await R('detached', 'g2card', d, { mode: 'v2', railing, ref: 'ref', crops })
  if (crops) { save(`iron-${railing}-${d}-v1.jpg`, a.zoom); save(`iron-${railing}-${d}-v2.jpg`, b.zoom) }
  atlas.push({ v1: { ...strip(a), railing }, v2: { ...strip(b), railing } })
}
for (const v of ['g2atlas', 'full']) {
  const a = await R('chunk', v, 'aerial', { mode: 'v1', all: true, save: 'ref', crops: true }), b = await R('chunk', v, 'aerial', { mode: 'v2', all: true, ref: 'ref', crops: true })
  save(`chunk-${v}-aerial-v1.jpg`, a.crop); save(`chunk-${v}-aerial-v2.jpg`, b.crop); atlas.push({ v1: strip(a), v2: strip(b) })
}
console.log('atlas', atlas.length)

// C. M1: metal-roof -> metal-wall merged into one batch; same material (clone of one cached material) -> expect identical pixels
const m1 = []
for (const [set, v, d, all] of [['chunk', 'full', 25, false], ['chunk', 'full', 60, false], ['chunk', 'full', 'aerial', true], ['chunk', 'g2atlas', 'aerial', true], ['large', 'full', 25, false], ['detached', 'full', 15, false], ['temple', 'full', 25, false]]) {
  const a = await R(set, v, d, { mode: 'v2', all, save: 'ref' }), b = await R(set, v, d, { mode: 'v2', all, m1: true, ref: 'ref', crops: d === 'aerial' && v === 'full' })
  if (b.crop) save(`m1-${set}-${v}-${d}.jpg`, b.crop)
  m1.push({ a: strip(a), b: strip(b) })
}
console.log('m1', JSON.stringify(m1.map(x => [x.a.set, x.a.variant, x.a.distance, x.a.calls, x.b.calls, x.b.full])))

// D. far shimmer (coverage CV over 16 quarter-pixel camera offsets)
const shimmer = []
for (const d of [40, 60, 80, 120]) {
  shimmer.push(await tab.run(`window.__bench.shimmer('detached','full',${d},{mask:true})`))
  for (const mode of ['v1gl', 'v1', 'v2']) shimmer.push(await tab.run(`window.__bench.shimmer('detached','g2card',${d},{mode:${JSON.stringify(mode)}})`))
  for (const mode of ['v1', 'v2']) shimmer.push(await tab.run(`window.__bench.shimmer('temple','full',${d},{mode:${JSON.stringify(mode)}})`))
}
// E. LOD switch at the hysteresis band (LOD0 = V2 trim, LOD1 = framed-window trim + v2 mask) and the G2 window-diff metric (V0 vs LOD1)
const pop = []
for (const set of ['detached', 'chunk', 'large']) for (const d of [40, 48, 60]) {
  const v0 = await R(set, 'full', d, { mode: 'v2', save: 'v0' })
  const lod0 = await R(set, 'trim', d, { mode: 'v2', save: 'lod0', ref: 'v0' })
  const lod1 = await R(set, 'g2atlas', d, { mode: 'v2', ref: 'lod0', crops: d === 48 })
  const vsV0 = await R(set, 'g2atlas', d, { mode: 'v2', ref: 'v0' })
  if (lod1.crop) { save(`pop-${set}-${d}-lod1.jpg`, lod1.crop); save(`pop-${set}-${d}-lod0.jpg`, (await R(set, 'trim', d, { mode: 'v2', crops: true })).crop) }
  pop.push({ set, distance: d, lod0VsV0: lod0.cmp, lod0VsV0Full: lod0.full, lod1VsLod0: lod1.cmp, lod1VsLod0Full: lod1.full, lod1VsV0: vsV0.cmp, lod1VsV0Full: vsV0.full, calls: [v0.calls, lod0.calls, lod1.calls] })
}
const errors = { page: tab.errors, gl: await tab.run('window.__bench.glErrors()') }
fs.writeFileSync(path.join(OUT, 'g3-render.json'), JSON.stringify({ generatedBy: 'experiments/phase04c-g3/bench-capture.mjs', gpu, viewport: [1440, 900], fov: 36, atlas, m1, shimmer, pop, errors }, null, 1))
console.log('errors', JSON.stringify(errors), 'shots', SHOTS)
await tab.close()
