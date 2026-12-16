// Phase 04A scene-entry benchmark. Usage:
//   node scripts/phase04a/benchmark-loading.mjs <before|after> [runs=3]
// For each tile and cache state, opens a fresh tab, enters the 3D tile from the
// puzzle page and records the user-facing milestones. When the app publishes
// `window.__saunterLoad` (Phase 04A instrumentation) its performance marks are
// used; otherwise milestones are observed from outside on animation frames.
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const tag=process.argv[2]??'before'
const runs=Number(process.argv[3]??3)
const ALL=[['harbor','3826-E186000-N2472000'],['reef','3826-E184000-N2469000'],['cape','3826-E183000-N2469000']]
const tiles=process.env.SAUNTER_TILES?ALL.filter(([n])=>process.env.SAUNTER_TILES.split(',').includes(n)):ALL
const caches=(process.env.SAUNTER_CACHES??'cold,warm').split(',')
const results=[]

const probe=`(()=>{
  const out=window.__bench={enter:0,marks:{},longTasks:[],frames:[],res0:0};
  new PerformanceObserver(list=>{for(const e of list.getEntries())out.longTasks.push({start:e.startTime,duration:e.duration})}).observe({type:'longtask',buffered:false});
  return true})()`

const enter=id=>`(()=>{
  const b=window.__bench,app=document.querySelector('#app').__vue_app__._instance.setupState;
  b.res0=performance.getEntriesByType('resource').length;
  b.heap0=performance.memory?.usedJSHeapSize??null;
  b.enter=performance.now();
  app.enterGridById('${id}');
  let last=performance.now();
  const tick=now=>{
    const sc=app.sceneCanvas?.$?.setupState;
    if(sc){
      const L=window.__saunterLoad;
      if(!b.marks.firstSceneFrame&&(L?.marks?.firstSceneFrame||sc.street&&sc.activeGridScene))b.marks.firstSceneFrame=L?.marks?.firstSceneFrame??now;
      if(!b.marks.explore&&(L?.marks?.timeToExplore||(!L&&sc.gridDiagnostics)))b.marks.explore=L?.marks?.timeToExplore??now;
      if(b.marks.explore)b.frames.push(now-last);
    }
    last=now;
    if(!b.done)requestAnimationFrame(tick)
  };
  requestAnimationFrame(tick);
  return true})()`

for(let run=1;run<=runs;run++)for(const [name,id] of tiles)for(const cache of caches){
  const t=await openTab({width:1440,height:900})
  try{
    if(cache==='cold'){await t.send('Network.clearBrowserCache');await t.send('Network.setCacheDisabled',{cacheDisabled:false})}
    else{
      // Prime the HTTP cache with one complete entry, then measure on a fresh page.
      await t.navigate(BASE)
      await t.run(`(()=>{const a=document.querySelector('#app').__vue_app__._instance.setupState;a.enterGridById('${id}');return true})()`)
      await t.until(`(()=>{const L=window.__saunterLoad;const sc=document.querySelector('#app').__vue_app__._instance.setupState.sceneCanvas?.$?.setupState;return L?L.marks.backgroundComplete:!!sc?.gridDiagnostics})()`,180000,250)
    }
    await t.navigate(BASE)
    await wait(1200)
    await t.run(probe)
    await t.run(enter(id))
    const start=Date.now()
    await t.until(`!!window.__bench.marks.explore`,180000,100)
    // Allow scheduled background work (Phase 04A) to finish, then record 6 s of play-time frames.
    await t.until(`(()=>{const L=window.__saunterLoad;return !L||!!L.marks.backgroundComplete})()`,120000,200).catch(()=>{})
    await t.run(`window.__bench.frames.length=0;true`)
    // Walk forward for a few seconds so the frame sample covers real exploration.
    await t.run(`(()=>{const a=document.querySelector('#app').__vue_app__._instance.setupState;a.gridViewMode='walk';return true})()`)
    await wait(600)
    await t.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
    await wait(4000)
    await t.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
    await wait(1500)
    const data=await t.run(`(()=>{
      const b=window.__bench;b.done=true;const L=window.__saunterLoad;
      const sc=document.querySelector('#app').__vue_app__._instance.setupState.sceneCanvas.$.setupState;
      const res=performance.getEntriesByType('resource').slice(b.res0).filter(e=>e.startTime>=b.enter);
      const rel=v=>v==null?null:Math.round(v-b.enter);
      const marks=L?Object.fromEntries(Object.entries(L.marks).map(([k,v])=>[k,rel(v)])):{firstSceneFrame:rel(b.marks.firstSceneFrame),coreWorldReady:rel(b.marks.explore),playerReady:rel(b.marks.explore),timeToExplore:rel(b.marks.explore),nearbyDetailReady:rel(b.marks.explore),backgroundComplete:rel(b.marks.explore)};
      const frames=b.frames.slice(5);const sorted=[...frames].sort((x,y)=>x-y);
      const info=sc.renderer?.info;
      return {marks,
        requests:res.length,transferKB:Math.round(res.reduce((n,e)=>n+(e.transferSize||0),0)/1024),decodedKB:Math.round(res.reduce((n,e)=>n+(e.decodedBodySize||0),0)/1024),
        longTasks:{count:b.longTasks.length,totalMs:Math.round(b.longTasks.reduce((n,e)=>n+e.duration,0)),maxMs:Math.round(Math.max(0,...b.longTasks.map(e=>e.duration))),beforeExplore:b.longTasks.filter(e=>e.start<b.marks.explore).length,afterExplore:b.longTasks.filter(e=>e.start>=b.marks.explore).map(e=>Math.round(e.duration))},
        playFrames:{count:frames.length,p50:Math.round(sorted[Math.floor(sorted.length*.5)]||0),p95:Math.round(sorted[Math.floor(sorted.length*.95)]||0),max:Math.round(sorted.at(-1)||0),over50:frames.filter(f=>f>50).length},
        gpu:info?{geometries:info.memory.geometries,textures:info.memory.textures,programs:info.programs?.length??null,calls:info.render.calls,triangles:info.render.triangles}:null,
        heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,
        stages:L?.stages??null,player:sc.player?sc.player.position.toArray().map(n=>+n.toFixed(2)):null,error:sc.gridError||null}
    })()`)
    results.push({tile:name,id,cache,run,...data,wallMs:Date.now()-start})
    console.log(tag,name,cache,run,JSON.stringify(data.marks),'req',data.requests,'long',data.longTasks.count,'p95',data.playFrames.p95)
  }catch(e){results.push({tile:name,id,cache,run,error:String(e.message||e)});console.error(name,cache,run,e.message)}
  finally{await t.close()}
  writeJSON(`artifacts/phase04a/loading-benchmark-${tag}.json`,{tag,base:BASE,environment:{browser:'HeadlessChrome 158 (ANGLE d3d11, GPU)',viewport:'1440x900 @1x',server:'vite dev',ocean:'default (B Balanced, no URL flags)',note:'Codex headless Chrome tabs on :9236/:9253 were still running during all runs'},date:new Date().toISOString(),results})
}
