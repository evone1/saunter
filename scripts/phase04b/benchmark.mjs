// Phase 04B performance benchmark: baseline vs pilot on fixed cameras and a walking route.
// Usage: node scripts/phase04b/benchmark.mjs [rounds=2]
// Output: artifacts/phase04b/perf/benchmark-<date>.json (+ console table)
// Measures, per configuration and view: FPS, 1% low, avg/P95/P99 frame time (rAF deltas, uncapped by our loop),
// draw calls, triangles, geometries, textures; plus time-to-explorable and Phase 04B build stats.
import fs from 'node:fs'
import { openTab, BASE, wait } from '../phase04a/cdp.mjs'
import { POSES } from './poses.mjs'

const rounds = Number(process.argv[2] ?? 2)
const TILE = '3826-E186000-N2472000'
const VIEWS = ['temple-front', 'street-third', 'temple-block', 'roofline']
// walking route along road 232294160 past the temple forecourt (tile-local east/north), eye 1.7 m, ~1.4 m/s
const ROUTE = [[689, 582], [655, 606], [639, 615], [622, 626], [605, 637], [591, 655]]
const CONFIGS = [{ name: 'baseline', query: '' }, { name: 'pilot', query: 'phase04b=pilot' }]

async function measure(config) {
  const tab = await openTab({ width: 1440, height: 900 })
  await tab.navigate(BASE + (config.query ? `?${config.query}` : ''))
  await tab.until('!!document.querySelector("#app")?.__vue_app__', 60000)
  await tab.run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true')
  const t0 = Date.now()
  await tab.run(`app.enterGridById(${JSON.stringify(TILE)});true`)
  await tab.until(`sc.islandGeneration?.manifest.tileId===${JSON.stringify(TILE)}&&!!sc.activeTraveler`, 180000)
  await tab.until('!!document.querySelector(".grid-view-switch")', 120000)
  const explorableMs = Date.now() - t0
  await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await wait(12000)
  const env = await tab.run(`(()=>{const gl=sc.renderer.getContext(),i=gl.getExtension('WEBGL_debug_renderer_info');
    return {renderer:i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):'n/a',pixelRatio:sc.renderer.getPixelRatio(),size:[innerWidth,innerHeight],
      phase04b:sc.islandGeneration.phase04b?.stats??null,heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null}})()`)
  const views = {}
  const runView = async (name, setup) => tab.run(`(async()=>{
    const g=sc.islandGeneration,c=sc.camera,r=sc.renderer,h=(e,n)=>g.height(e,n);cancelAnimationFrame(sc.frame)
    const place=${setup}
    const raf=()=>new Promise(requestAnimationFrame),d=[]
    let t=await raf(),w=t;while(t-w<1500){place((t-w)/1000);g.update(1/60,c,false);r.render(sc.scene,c);t=await raf()}
    const start=t;let prev=t,calls=0,tris=0,n=0
    while(prev-start<6000){place((prev-w)/1000);g.update(1/60,c,false);r.render(sc.scene,c);calls+=r.info.render.calls;tris+=r.info.render.triangles;n++;const now=await raf();d.push(now-prev);prev=now}
    const s=[...d].sort((a,b)=>a-b),q=p=>s[Math.min(s.length-1,Math.floor(s.length*p))],avg=d.reduce((a,b)=>a+b,0)/d.length
    const worst=s.slice(Math.floor(s.length*.99)),low=1000/(worst.reduce((a,b)=>a+b,0)/worst.length)
    return {frames:d.length,fps:+(1000/avg).toFixed(1),low1:+low.toFixed(1),avgMs:+avg.toFixed(2),p95Ms:+q(.95).toFixed(2),p99Ms:+q(.99).toFixed(2),
      calls:Math.round(calls/n),triangles:Math.round(tris/n),geometries:r.info.memory.geometries,textures:r.info.memory.textures}
  })()`)
  for (const name of VIEWS) {
    const p = POSES[name]
    views[name] = await runView(name, `(()=>{c.fov=${p.fov};c.updateProjectionMatrix();c.position.set(${p.cam[0]},h(${p.cam[0]},${p.cam[1]})+${p.cam[2]},-${p.cam[1]});c.lookAt(${p.tgt[0]},h(${p.tgt[0]},${p.tgt[1]})+${p.tgt[2]},-${p.tgt[1]});return()=>{}})()`)
  }
  views['walk-route'] = await runView('walk', `(()=>{const R=${JSON.stringify(ROUTE)},L=[0];for(let i=1;i<R.length;i++)L.push(L[i-1]+Math.hypot(R[i][0]-R[i-1][0],R[i][1]-R[i-1][1]))
    c.fov=55;c.updateProjectionMatrix()
    const at=s=>{s=s%L[L.length-1];let i=1;while(L[i]<s)i++;const k=(s-L[i-1])/(L[i]-L[i-1]);return [R[i-1][0]+(R[i][0]-R[i-1][0])*k,R[i-1][1]+(R[i][1]-R[i-1][1])*k]}
    return sec=>{const s=sec*12,a=at(s),b=at(s+6);c.position.set(a[0],h(a[0],a[1])+2.4,-a[1]);c.lookAt(b[0],h(b[0],b[1])+1.6,-b[1])}})()`)
  // unload check: leave the tile and verify Phase 04B geometry is released
  const before = await tab.run('sc.renderer.info.memory.geometries')
  await tab.run('document.querySelector(".grid-scene-back")?.click();true')
  await wait(4000)
  const unload = await tab.run(`({geometriesBefore:${before},geometriesAfter:sc.renderer.info.memory.geometries,phase04bAttached:!!sc.scene.getObjectByName('Phase 04B modular architecture')})`)
  await tab.close()
  return { config: config.name, explorableMs, env, views, unload }
}

const results = []
for (let r = 0; r < rounds; r++) for (const config of (r % 2 ? [...CONFIGS].reverse() : CONFIGS)) {
  const m = await measure(config); m.round = r; results.push(m)
  console.log(`round ${r} ${config.name} explorable ${m.explorableMs} ms`)
  for (const [v, s] of Object.entries(m.views)) console.log(`  ${v.padEnd(14)} fps ${s.fps} 1%low ${s.low1} avg ${s.avgMs} p95 ${s.p95Ms} p99 ${s.p99Ms} calls ${s.calls} tris ${s.triangles}`)
}
fs.mkdirSync('artifacts/phase04b/perf', { recursive: true })
const out = `artifacts/phase04b/perf/benchmark-${new Date().toISOString().slice(0, 10)}.json`
fs.writeFileSync(out, JSON.stringify({ tile: TILE, viewport: [1440, 900], rounds, results }, null, 2))
console.log('wrote', out)
process.exit(0)
