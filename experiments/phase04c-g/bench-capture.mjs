// Phase 04C-G: drives the dev-only bench page with Chrome CDP. Static single frames only (no FPS loop), so it does not
// load the GPU the way a performance run does; still, run it only when no other performance measurement is running.
// Needs the Claude dev server (SAUNTER_DEV_URL, default 5190) and Chrome CDP (SAUNTER_CDP_PORT, default 9310).
// Raw screenshots go to SAUNTER_G_SHOTS (default: OS temp dir) and are NOT committed; bench_sheet.py builds the sheets.
// Usage: node experiments/phase04c-g/bench-capture.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openTab, BASE } from '../../scripts/phase04a/cdp.mjs'

const SHOTS = process.env.SAUNTER_G_SHOTS ?? path.join(os.tmpdir(), 'saunter-04c-g-shots')
const OUT = 'artifacts/phase04c/04c-g/bench'
fs.mkdirSync(SHOTS, { recursive: true })
const tab = await openTab({ width: 1440, height: 900 })
await tab.send('Page.navigate', { url: `${BASE}experiments/phase04c-g/bench/index.html` })
await tab.until('window.__ready===true', 180000)
const meta = await tab.run('({views:window.__bench.views,variants:window.__bench.variants,target:window.__bench.target,chunk:window.__bench.chunk})')
const rects = {}
for (const view of Object.keys(meta.views)) rects[view] = await tab.run(`window.__bench.targetRect(${JSON.stringify(view)})`)
const renders = []
for (const variant of meta.variants) for (const view of Object.keys(meta.views)) {
  const r = await tab.run(`window.__bench.render(${JSON.stringify(variant)},${JSON.stringify(view)},{stats:true})`)
  renders.push(r)
  await tab.capture(path.join(SHOTS, `${view}-${variant}.png`))
  console.log(variant, view, JSON.stringify(r))
}
// alpha-tested card mip chains at the distances where bars become sub-pixel
for (const view of ['mid', 'grazing', 'far', 'veryfar', 'aerial']) {
  const r = await tab.run(`window.__bench.render('card',${JSON.stringify(view)},{stats:true,mips:'coverage'})`)
  renders.push(r); await tab.capture(path.join(SHOTS, `${view}-card-coverage.png`))
}
const coverage = {}
for (const view of Object.keys(meta.views)) coverage[view] = await tab.run(`window.__bench.maskCoverage(${JSON.stringify(view)})`)
console.log('coverage', JSON.stringify(coverage))
fs.writeFileSync(path.join(OUT, 'bench-render.json'), JSON.stringify({ generatedBy: 'experiments/phase04c-g/bench-capture.mjs', ...meta, rects, renders, coverage, errors: tab.errors }, null, 1))
console.log('shots in', SHOTS, 'errors', JSON.stringify(tab.errors))
await tab.close()
