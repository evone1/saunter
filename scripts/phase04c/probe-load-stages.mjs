// Phase 04C-B: record where tile-entry time goes (read-only probe, no app changes).
// Usage: node scripts/phase04c/probe-load-stages.mjs [runs=2]
//   env SAUNTER_DEV_URL (default http://127.0.0.1:5190/), SAUNTER_CDP_PORT (default 9310)
// For each variant (production, ?phase04b=pilot, ?phase04b=tile) enters the harbor tile on a warm
// cache and collects the app's own performance.measure('saunter:*') entries, load marks and
// renderer.info. Writes artifacts/phase04c/04c-b/load-stages.json.
import { openTab, BASE, wait, writeJSON } from '../phase04a/cdp.mjs'

const runs = Number(process.argv[2] ?? 2)
const TILE = '3826-E186000-N2472000'
const VARIANTS = [['production', ''], ['phase04b-pilot', '?phase04b=pilot'], ['phase04b-tile', '?phase04b=tile']]
const app = `document.querySelector('#app').__vue_app__._instance.setupState`
const results = []
for (let run = 1; run <= runs; run++) for (const [name, query] of VARIANTS) {
  const t = await openTab({ width: 1440, height: 900 })
  try {
    const url = BASE.replace(/\/?$/, '/') + query
    // warm the HTTP cache once, then measure on a fresh navigation
    await t.navigate(url); await wait(1500)
    await t.run(`(()=>{${app}.enterGridById('${TILE}');return true})()`)
    await t.until(`!!window.__saunterLoad?.marks?.backgroundComplete`, 240000, 300)
    await t.navigate(url); await wait(1500)
    await t.run(`(()=>{performance.clearMeasures();window.__enter=performance.now();${app}.enterGridById('${TILE}');return true})()`)
    await t.until(`!!window.__saunterLoad?.marks?.timeToExplore`, 240000, 150)
    await t.until(`!!window.__saunterLoad?.marks?.backgroundComplete`, 240000, 300).catch(() => {})
    await wait(500)
    const data = await t.run(`(()=>{
      const e=window.__enter,L=window.__saunterLoad,sc=${app}.sceneCanvas.$.setupState,info=sc.renderer?.info
      const measures=performance.getEntriesByType('measure').filter(m=>m.name.startsWith('saunter:')&&m.startTime>=e-5)
        .map(m=>({name:m.name.slice(8),start:Math.round(m.startTime-e),ms:Math.round(m.duration)}))
      const g=sc.islandGeneration
      return {marks:Object.fromEntries(Object.entries(L.marks).map(([k,v])=>[k,Math.round(v-e)])),stages:L.stages,measures,
        phase04b:g?.phase04b?.stats??null,buildings:g?.structure?.buildings?.length??null,
        gpu:info?{geometries:info.memory.geometries,textures:info.memory.textures,programs:info.programs?.length??null,calls:info.render.calls,triangles:info.render.triangles}:null,
        heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null}
    })()`)
    results.push({ variant: name, run, ...data })
    const top = data.measures.filter(m => !m.name.startsWith('prepare-texture')).sort((a, b) => b.ms - a.ms).slice(0, 8).map(m => `${m.name} ${m.ms}`).join(', ')
    console.log(name, run, 'explore', data.marks.timeToExplore, 'core', data.marks.coreWorldReady, 'bg', data.marks.backgroundComplete, '|', top)
  } catch (err) { results.push({ variant: name, run, error: String(err.message || err) }); console.error(name, run, err.message) }
  finally { await t.close() }
}
writeJSON('artifacts/phase04c/04c-b/load-stages.json', { tile: TILE, base: BASE, date: new Date().toISOString(), environment: 'HeadlessChrome, ANGLE d3d11, 1440x900, vite dev, warm HTTP cache', results })
