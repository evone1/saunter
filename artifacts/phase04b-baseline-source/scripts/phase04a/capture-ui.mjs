// Phase 04A real-browser UI captures. Usage: node scripts/phase04a/capture-ui.mjs <before|after>
// Every screenshot comes from the running dev server in headless Chrome (GPU, d3d11).
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const tag=process.argv[2]??'before'
const dir=`artifacts/phase04a/${tag}`
const HARBOR='3826-E186000-N2472000',CAPE='3826-E183000-N2469000',REEF='3826-E184000-N2469000'
const log=[]
const step=async(name,fn)=>{try{await fn();log.push({name,ok:true})}catch(e){log.push({name,ok:false,error:String(e.message||e)});console.error('step failed',name,e.message)}}

// A representative traveller: Cape (01) completed, harbour (11) at ~11% road progress.
const seed=`(()=>{const s={schemaVersion:3,visited:['harbor'],visitedSegments:[],poiVisits:[],poiDiscovered:{},poiViewed:{},poiMarkers:true,completed:[],completedGridIds:['${CAPE}'],gridCompletedAt:{'${CAPE}':'2026-12-10T08:00:00.000Z'},gridRoadVisits:{'${HARBOR}':{seed:1915}},favorites:[],notes:[],itineraries:[],activeTab:'足跡',lastDestinationId:'xiaoliuqiu'};localStorage.setItem('saunter.v1',JSON.stringify(s));return true})()`

const t=await openTab({width:1440,height:900})
await t.navigate(BASE)
await t.run(seed)
await t.navigate(BASE)
await wait(2500)

await step('home',async()=>{await t.capture(`${dir}/01-home.png`)})
await step('home-last-visit-crop',async()=>{
  const r=await t.rect('.last-visit-note, .last-visit-card')
  if(r)await t.capture(`${dir}/02-last-visit.png`,{x:Math.max(0,r.x-40),y:Math.max(0,r.y-40),width:r.width+80,height:r.height+80})
})
// Search: typing shows autocomplete, Enter shows the destination card.
await step('search-typing',async()=>{
  await t.click('.search-wrap input');await t.type('小琉球');await wait(500)
  await t.capture(`${dir}/03-search-typing.png`,{x:0,y:150,width:900,height:560})
})
await step('search-enter',async()=>{
  await t.key('Enter','Enter','\r');await wait(900)
  await t.capture(`${dir}/04-search-enter.png`,{x:0,y:150,width:900,height:560})
})
await step('search-card-hover',async()=>{
  const card=await t.rect('.destination-result')
  if(card){await t.mouse('mouseMoved',card.x+card.width*.35,card.y+card.height*.55,{button:'none'});await wait(350)}
  await t.capture(`${dir}/05-search-card-hover.png`,{x:0,y:150,width:900,height:560})
})
await step('enter-from-card',async()=>{
  const el=await t.rect('.destination-result .destination-hit')?'.destination-result .destination-hit':'.destination-name'
  await t.click(el)
  await t.until(`app.mode==='island'`,8000)
  await wait(500)
  await t.capture(`${dir}/06-island-enter.png`)
})
await step('island-ready',async()=>{
  await t.until(`!!document.querySelector('.geographic-map canvas')`,20000)
  await wait(4500)
  await t.capture(`${dir}/07-island-initial.png`)
})
await step('nav-hover',async()=>{
  await t.hover('.crumbs button');await wait(320)
  await t.capture(`${dir}/08-nav-hover-world.png`,{x:0,y:0,width:900,height:110})
  const second=await t.run(`(()=>{const b=document.querySelectorAll('.crumbs button, .crumbs a')[1];if(!b)return null;const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  if(second){await t.mouse('mouseMoved',second.x,second.y,{button:'none'});await wait(320);await t.capture(`${dir}/09-nav-hover-island.png`,{x:0,y:0,width:900,height:110})}
  await t.mouse('mouseMoved',720,500,{button:'none'})
})
await step('sources-open',async()=>{
  const open=await t.run(`document.querySelector('[aria-controls=scene-sources-panel]')?.getAttribute('aria-expanded')==='true'`)
  if(!open)await t.click('[aria-controls=scene-sources-panel]')
  await wait(450)
  await t.capture(`${dir}/10-sources-open.png`)
  await t.click('[aria-controls=scene-sources-panel]');await wait(400)
})
await step('grid-list',async()=>{
  const r=await t.rect('.grid-index')
  await t.capture(`${dir}/11-grid-list.png`,{x:r.x-20,y:r.y-10,width:r.width+40,height:Math.min(r.height+20,900-r.y)})
})
await step('grid-list-hover',async()=>{
  const r=await t.run(`(()=>{const b=document.querySelectorAll('.grid-index button')[2];b.scrollIntoView({block:'nearest'});const x=b.getBoundingClientRect();return{x:x.x,y:x.y,width:x.width,height:x.height}})()`)
  await t.mouse('mouseMoved',r.x+r.width/2,r.y+r.height/2,{button:'none'});await wait(350)
  const g=await t.rect('.grid-index')
  await t.capture(`${dir}/12-grid-list-hover.png`,{x:g.x-20,y:g.y-10,width:g.width+40,height:Math.min(g.height+20,900-g.y)})
  await t.mouse('mouseMoved',720,500,{button:'none'})
})
await step('postcard',async()=>{
  const r=await t.rect('.postcard-shell')
  await t.capture(`${dir}/13-postcard.png`,{x:Math.max(0,r.x-20),y:Math.max(0,r.y-20),width:r.width+40,height:Math.min(r.height+40,900-Math.max(0,r.y-20))})
  log.push({name:'postcard-size',rect:r})
})
await step('postcard-gis-open',async()=>{
  await t.click('.postcard-gis-details summary, .postcard-geo .geo-accordion-toggle');await wait(450)
  await t.capture(`${dir}/14-postcard-gis-open.png`)
  const r=await t.rect('.postcard-shell');log.push({name:'postcard-open-size',rect:r})
  await t.click('.postcard-gis-details summary, .postcard-geo .geo-accordion-toggle');await wait(400)
})
await step('help-island',async()=>{
  await t.click('[aria-controls=scene-help-panel]');await wait(450)
  const r=await t.rect('#scene-help-panel')
  await t.capture(`${dir}/15-help-island.png`,{x:r.x-30,y:r.y-30,width:Math.min(r.width+60,1440-r.x+30),height:Math.min(r.height+120,900-r.y+30)})
  await t.key('Escape','Escape');await wait(350)
})
// 3D scene: blank / loading state, then ready.
await step('grid-loading',async()=>{
  await t.run(`app.enterGridById('${HARBOR}');true`)
  await wait(900)
  await t.capture(`${dir}/16-grid-loading-0.9s.png`)
  await wait(1600)
  await t.capture(`${dir}/17-grid-loading-2.5s.png`)
  await t.until(`!!document.querySelector('#app').__vue_app__._instance.setupState.sceneCanvas?.gridDiagnostics`,120000,200).catch(()=>{})
  await t.until(`(()=>{const s=document.querySelector('#app').__vue_app__._instance.setupState.sceneCanvas;return !!s?.gridDiagnostics&&!document.querySelector('.scene-loading')})()`,120000,200)
  await wait(1800)
  await t.capture(`${dir}/18-grid-ready.png`)
})
await step('grid-help-walk',async()=>{
  await t.run(`app.gridViewMode='walk';true`);await wait(1500)
  await t.click('[aria-controls=scene-help-panel]');await wait(450)
  await t.capture(`${dir}/19-help-walk.png`)
  const r=await t.rect('#scene-help-panel')
  if(r)await t.capture(`${dir}/19b-help-walk-crop.png`,{x:r.x-30,y:r.y-30,width:Math.min(r.width+60,1440-r.x+30),height:Math.min(r.height+120,900-r.y+30)})
  await t.key('Escape','Escape');await wait(300)
})
await step('grid-back-hover',async()=>{
  await t.hover('.grid-scene-back');await wait(300)
  await t.capture(`${dir}/20-grid-back-hover.png`,{x:0,y:0,width:720,height:700})
})
// Responsive overview (home + island) at the five requested sizes.
for(const [w,h] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768]]){
  await step(`responsive-${w}x${h}`,async()=>{
    await t.size(w,h)
    await t.run(`app.mode='world';app.selectedDestination=null;true`);await wait(1800)
    await t.capture(`${dir}/responsive-home-${w}x${h}.jpg`)
    await t.run(`app.enterIsland();true`);await wait(4500)
    await t.capture(`${dir}/responsive-island-${w}x${h}.jpg`)
    const overflow=await t.run(`({scrollW:document.documentElement.scrollWidth,clientW:document.documentElement.clientWidth,list:(()=>{const r=document.querySelector('.grid-index')?.getBoundingClientRect();return r&&{top:r.top,bottom:r.bottom}})(),postcard:(()=>{const r=document.querySelector('.postcard-shell')?.getBoundingClientRect();return r&&{top:r.top,bottom:r.bottom,right:r.right,width:r.width}})(),lastVisit:null})`)
    log.push({name:`layout-${w}x${h}`,overflow})
  })
}
writeJSON(`${dir}/capture-log.json`,{tag,base:BASE,date:new Date().toISOString(),steps:log,errors:t.errors})
await t.close()
console.log(JSON.stringify(log.filter(s=>!s.ok),null,1),'errors',t.errors.length)
