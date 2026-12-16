// Phase 04B fixed-camera captures of the City God temple pilot block.
// Usage: node scripts/phase04b/capture.mjs <label> [query] [poseNames]
//   label  : output folder under artifacts/phase04b/captures/<label>/
//   query  : URL query, e.g. "phase04b=pilot" (empty = production behaviour)
// Requires the dev server (SAUNTER_DEV_URL, default 127.0.0.1:5190) and Chrome CDP (SAUNTER_CDP_PORT, default 9310).
import fs from 'node:fs'
import { openTab, BASE, wait } from '../phase04a/cdp.mjs'
import { POSES } from './poses.mjs'

const [label = 'before', query = '', only = ''] = process.argv.slice(2)
const TILE = '3826-E186000-N2472000'
const T = [632.2, 600.7] // temple, tile-local east/north (OSM way 727901180)

const out = `artifacts/phase04b/captures/${label}`
fs.mkdirSync(out, { recursive: true })
const url = BASE + (query ? `?${query}` : '')
const tab = await openTab({ width: 1440, height: 900 })
await tab.navigate(url)
await tab.until('!!document.querySelector("#app")?.__vue_app__', 60000)
await tab.run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true')
const t0 = Date.now()
await tab.run(`app.enterGridById(${JSON.stringify(TILE)});true`)
await tab.until(`sc.islandGeneration?.manifest.tileId===${JSON.stringify(TILE)}&&!!sc.activeTraveler`, 180000)
await tab.until('!!document.querySelector(".grid-view-switch")', 120000)
const explorable = Date.now() - t0
await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
await wait(4000)
// let deferred background details finish
await tab.until('window.__saunterLoad?.status==="ready"||window.__saunterLoad?.status==="complete"||true', 5000)
await wait(8000)
// a partial run (poseNames given) merges into the existing meta instead of replacing it
const previous = only && fs.existsSync(`${out}/meta.json`) ? JSON.parse(fs.readFileSync(`${out}/meta.json`, "utf8")) : null
const meta = { label, query, url, explorableMs: explorable, poses: { ...(previous?.poses ?? {}) } }
for (const [name, pose] of Object.entries(POSES)) {
  if (only && !only.split(',').includes(name)) continue
  const info = await tab.run(`(${((pose) => {
    const g = sc.islandGeneration, c = sc.camera, r = sc.renderer
    cancelAnimationFrame(sc.frame)
    const h = (e, n) => g.height(e, n)
    c.fov = pose.fov; c.updateProjectionMatrix()
    c.position.set(pose.cam[0], h(pose.cam[0], pose.cam[1]) + pose.cam[2], -pose.cam[1])
    c.lookAt(pose.tgt[0], h(pose.tgt[0], pose.tgt[1]) + pose.tgt[2], -pose.tgt[1])
    c.updateMatrixWorld()
    for (let i = 0; i < 3; i++) { g.update(1 / 60, c, false); r.render(sc.scene, c) }
    return { calls: r.info.render.calls, triangles: r.info.render.triangles, geometries: r.info.memory.geometries, textures: r.info.memory.textures }
  }).toString()})(${JSON.stringify(pose)})`)
  await wait(300)
  await tab.capture(`${out}/${name}.png`)
  meta.poses[name] = info
  console.log(name, JSON.stringify(info))
}
await tab.run('sc.animate();true')
meta.errors = tab.errors
fs.writeFileSync(`${out}/meta.json`, JSON.stringify(meta, null, 1))
await tab.close?.()
process.exit(0)
