// UI refinement browser QA: POI panel, trip picker, notes, POI switching,
// geography ledger, view-mode buttons, two-way travel ticket, profile,
// destination card. Real Chrome (headless, GPU) against the dev server.
// Usage: node scripts/ui-refinement/qa.mjs
import path from 'node:path'
import { openTab, wait, writeJSON, PORT } from '../phase04a/cdp.mjs'

const OUT=process.env.QA_OUT||'artifacts/ui-refinement'
const SHOT=f=>`${OUT}/shots/${f}`
import sharp from 'sharp'
import {writeFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
const fixtures=mkdtempSync(path.join(tmpdir(),'saunter-quality-'))
const FIX=f=>path.join(fixtures,f)
writeFileSync(FIX('not-image.gif'),'not an image')
writeFileSync(FIX('too-large.png'),Buffer.alloc(8*1024*1024+1))
for(const [file,background] of [['avatar-a.png','#83aaaa'],['avatar-b.jpg','#ca9664']])
  await sharp({create:{width:512,height:400,channels:3,background}}).toFile(FIX(file))
const results=[],errorsSeen=[],expectedErrors=[]
async function check(name,fn){
  const started=Date.now()
  try{const r=await fn();results.push({name,ms:Date.now()-started,...r});console.log(r.pass?'PASS':'FAIL',name,r.pass?'':JSON.stringify(r).slice(0,600))}
  catch(error){results.push({name,pass:false,error:String(error?.stack||error)});console.log('FAIL',name,String(error).slice(0,300))}
}
const HARBOR='3826-E186000-N2472000',ZHONGZHENG='3826-E185000-N2471000',CAPE='3826-E183000-N2469000'

let t=await openTab({width:1440,height:900})
await t.navigate()
await t.run(`localStorage.clear();indexedDB.deleteDatabase('saunter-profile');true`)
await t.navigate()
const ready=(what,timeout=120000)=>t.until(what==='island'?'sc.islandLoad.status==="ready"':'sc.loadView.status==="ready"',timeout)
const styleOf=(sel,props)=>t.run(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const s=getComputedStyle(e);return Object.fromEntries(${JSON.stringify(props)}.map(p=>[p,s[p]]))})()`)
const text=sel=>t.run(`document.querySelector(${JSON.stringify(sel)})?.textContent?.trim()??null`)
const count=sel=>t.run(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
async function markerAt(name){
  return t.run(`(()=>{const b=[...document.querySelectorAll('.poi-marker')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(name)});if(!b)return null;const e=b.querySelector('.poi-emblem')||b;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
}
async function clickMarker(name){const p=await markerAt(name);if(!p)throw Error('marker missing '+name);await t.clickAt(p.x,p.y);await wait(420)}
// Only markers whose emblem is actually hit at its centre (not under a panel).
const markerNames=()=>t.run(`[...document.querySelectorAll('.poi-marker')].filter(b=>{const e=b.querySelector('.poi-emblem')||b;const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.poi-marker')===b}).map(b=>b.getAttribute('aria-label'))`)
// Sample the ticket while it loads: the bar must sit inside the segment of the stage it names.
async function sampleTicket(stopExpr,timeout=120000,onFirst){
  const samples=[],end=Date.now()+timeout
  while(Date.now()<end){
    if(onFirst&&samples.length===3){await onFirst();onFirst=undefined}
    const s=await t.run(`(()=>{const el=document.querySelector('.scene-loading');if(!el)return null;const b=el.querySelector('.scene-loading-progress>i>b');const m=/scaleX\\(([\\d.]+)\\)/.exec(b?.style.transform||'');const txt=el.querySelector('.scene-loading-progress>span')?.textContent||'';const [n,c]=txt.split('/').map(x=>parseInt(x));return{cls:el.className,stage:n,count:c,bar:m?+m[1]:null,label:el.querySelector('.scene-loading-stage')?.textContent}})()`).catch(()=>null)
    if(s)samples.push(s)
    if(await t.run(stopExpr).catch(()=>false))break
    await wait(60)
  }
  const loading=samples.filter(s=>s.cls.includes('is-loading')&&s.bar!=null)
  const bad=loading.filter(s=>s.bar>s.stage/s.count+.002)
  const stages=[...new Set(loading.map(s=>s.label))]
  return {samples:samples.length,stages,inconsistent:bad.slice(0,3),consistent:bad.length===0,arrived:samples.some(s=>s.cls.includes('is-arrived'))}
}

// ---------------------------------------------------------------- 7. Home: destination card
await check('home-destination-card-hover',async()=>{
  await t.click('.search-wrap input');await t.type('小琉球');await t.key('Enter');await wait(700)
  const rest=await styleOf('.destination-result',['transform','borderTopColor','boxShadow','backgroundColor'])
  const nameRest=await styleOf('.destination-result .destination-name',['color'])
  await t.capture(SHOT('home-destination-rest.png'))
  const r=await t.rect('.destination-result')
  await t.mouse('mouseMoved',r.x+r.width*.35,r.y+r.height*.62,{button:'none'});await wait(420)
  const hover=await styleOf('.destination-result',['transform','borderTopColor','boxShadow','backgroundColor'])
  const nameHover=await styleOf('.destination-result .destination-name',['color'])
  const arrow=await styleOf('.destination-arrow',['transform'])
  await t.capture(SHOT('home-destination-hover.png'))
  const changed=['transform','borderTopColor','boxShadow','backgroundColor'].filter(k=>rest[k]!==hover[k])
  return {rest,hover,nameRest,nameHover,arrow,changed,pass:changed.length===4&&nameRest.color!==nameHover.color&&arrow.transform!=='none'}
})
await check('home-google-maps-and-close-are-separate',async()=>{
  const openedUrls=[]
  await t.send('Page.enable')
  t.on('Page.windowOpen',ev=>openedUrls.push(ev.url))
  const endpoint='http://127.0.0.1:'+PORT+'/json/'
  const before=new Set((await (await fetch(endpoint+'list')).json()).map(x=>x.id))
  await t.click('.destination-map');await wait(900)
  const tabs=(await (await fetch(endpoint+'list')).json()).filter(tab=>!before.has(tab.id)&&openedUrls.includes(tab.url)&&/google\.com\/maps/.test(tab.url))
  for(const tab of tabs)await fetch(endpoint+"close/"+tab.id)
  const modeAfterMap=await t.run('app.mode'),cardAfterMap=await count('.destination-result')
  const close=await t.rect('.destination-close')
  await t.mouse('mouseMoved',close.x+close.width/2,close.y+close.height/2,{button:'none'});await wait(300)
  const closeHover=await styleOf('.destination-close',['backgroundColor','boxShadow'])
  await t.click('.destination-close');await wait(500)
  return {opened:openedUrls.some(url=>/^https:\/\/www\.google\.com\/maps\//.test(url)),modeAfterMap,cardAfterMap,closeHover,modeAfterClose:await t.run('app.mode'),cardAfterClose:await count('.destination-result'),
    pass:openedUrls.some(url=>/^https:\/\/www\.google\.com\/maps\//.test(url))&&modeAfterMap==='world'&&cardAfterMap===1&&await t.run('app.mode')==='world'&&await count('.destination-result')===0&&closeHover.boxShadow==='none'}
})

// ---------------------------------------------------------------- 5. world → island ticket, 3. postcard
await check('ticket-world-to-island',async()=>{
  await t.run(`app.search='小琉球';true`);await wait(100)
  await t.run(`document.querySelector('.search-wrap input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));true`);await wait(600)
  const r=await t.rect('.destination-result')
  const started=Date.now()
  await t.clickAt(r.x+r.width*.35,r.y+r.height*.62)
  await t.until('document.querySelector(".scene-loading")',8000,30)
  const route=await t.run(`[...document.querySelectorAll('.scene-loading .pass-port b')].map(b=>b.textContent)`)
  const title=await text('.scene-loading h2')
  const s=await sampleTicket('sc.islandLoad.status==="ready"',120000,()=>t.capture(SHOT('ticket-outbound-island-1440x900.png')))
  await t.until('!document.querySelector(".scene-loading")',6000,50)
  return {route,title,...s,readyMs:Date.now()-started,mode:await t.run('app.mode'),pass:route[0]==='世界'&&route[1]==='小琉球'&&title==='正在前往小琉球'&&s.consistent&&s.stages.length>=2&&await t.run('app.mode')==='island'}
})
await check('postcard-progress-label-and-ledger',async()=>{
  await t.run(`app.chooseGrid('${ZHONGZHENG}');true`);await wait(600)
  const facts=await text('.postcard-facts'),pct=await t.run(`[...document.querySelectorAll('.postcard-copy *')].filter(e=>e.children.length===0&&/%/.test(e.textContent)).map(e=>e.textContent)`)
  const closedW=(await t.rect('.postcard-shell')).width
  await t.capture(SHOT('postcard-closed-1440x900.png'),await t.rect('.island-side-column'))
  await t.click('.postcard-geo .geo-accordion-toggle');await wait(500)
  const rows=await t.run(`[...document.querySelectorAll('.postcard-geo .geo-ledger>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent])`)
  const idBox=await t.run(`(()=>{const d=document.querySelector('.postcard-geo .geo-ledger-id');const dt=d.querySelector('dt').getBoundingClientRect(),dd=d.querySelector('dd').getBoundingClientRect(),p=document.querySelector('.postcard-geo').getBoundingClientRect();return{ownLine:dd.top>=dt.bottom-1,inside:dd.right<=p.right+.5}})()`)
  const leader=await t.run(`getComputedStyle(document.querySelectorAll('.postcard-geo .geo-ledger>div')[1],'::after').borderBottomStyle`)
  const openW=(await t.rect('.postcard-shell')).width
  const hoverRadius=await (async()=>{await t.hover('.postcard-geo .geo-accordion-toggle');await wait(250);return (await styleOf('.postcard-geo .geo-accordion-toggle',['borderTopLeftRadius'])).borderTopLeftRadius})()
  await t.capture(SHOT('postcard-geo-open-1440x900.png'),await t.rect('.island-side-column'))
  await t.click('.postcard-geo .geo-accordion-toggle');await wait(450)
  return {facts,pct,rows,idBox,leader,closedW,openW,hoverRadius,pass:facts==='探索進度'&&pct.length===1&&rows.length===4&&rows[3][0]==='陸地面積'&&/km²$/.test(rows[3][1])&&idBox.ownLine&&idBox.inside&&leader==='dotted'&&closedW===openW&&hoverRadius==='0px'}
})

// ---------------------------------------------------------------- 5. island → 3D ticket
await check('ticket-island-to-grid',async()=>{
  await t.run(`app.chooseGrid('${HARBOR}');true`);await wait(300)
  await t.click('.postcard-title')
  await t.until('document.querySelector(".scene-loading .pass-fields")',5000,30)
  const route=await t.run(`[...document.querySelectorAll('.scene-loading .pass-port b')].map(b=>b.textContent)`)
  const fields=await t.run(`Object.fromEntries([...document.querySelectorAll('.scene-loading .pass-fields>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent]))`)
  const no=await text('.scene-loading .pass-no'),img=await t.run(`document.querySelector('.scene-loading .pass-art img')?.getAttribute('src')`)
  let shot=false
  const s=await (async()=>{const out=[];const end=Date.now()+120000;let sampled
    while(Date.now()<end){if(!shot&&await t.run('sc.loadView.stage>=3')){await t.capture(SHOT('ticket-outbound-grid-1440x900.png'));shot=true}
      if(await t.run('sc.loadView.status==="ready"'))break;await wait(200)}
    return true})()
  await wait(600)
  const topbarVisible=await t.run(`(()=>{const r=document.querySelector('.crumbs').getBoundingClientRect();const e=document.elementFromPoint(r.x+5,r.y+r.height/2);return !!e?.closest('.topbar')})()`)
  return {route,fields,no,img,topbarVisible,pass:route[0]==='小琉球'&&route[1]==='白沙港埠'&&fields.TRAVELER==='旅人'&&fields.MODE==='微縮俯瞰'&&fields.TILE===HARBOR&&no==='11'&&/postcards/.test(img)&&shot}
})
await check('ticket-grid-stage-consistency',async()=>{
  // Second tile entry sampled in fine steps.
  await t.run('app.goBack();true');await ready('island')
  await t.run(`app.enterGridById('${CAPE}');true`)
  const s=await sampleTicket('sc.loadView.status==="ready"')
  return {...s,note:'The data/terrain/roads stages run heavy main-thread work, so page evaluation cannot sample every stage.',pass:s.consistent&&s.stages.length>=3&&s.arrived}
})

// ---------------------------------------------------------------- 3/4. 3D card ledger + mode buttons
await check('grid-card-ledger-and-mode-buttons',async()=>{
  await t.until('document.querySelector(".grid-scene-card")',8000)
  await t.click('.grid-scene-card .geo-accordion-toggle');await wait(450)
  const rows=await t.run(`[...document.querySelectorAll('.grid-scene-card .geo-ledger>div')].map(d=>d.querySelector('dt').textContent)`)
  const sub=await text('.grid-scene-card>p')
  await t.capture(SHOT('grid-card-geo-open.png'),await t.rect('.grid-scene-info-stack'))
  const sel='.grid-view-switch button:not(.active)'
  const rest=await styleOf(sel,['backgroundColor','borderTopColor','color','transform'])
  const box0=await t.rect(sel)
  await t.hover(sel);await wait(320)
  const hover=await styleOf(sel,['backgroundColor','borderTopColor','color','transform','boxShadow'])
  const box1=await t.rect(sel)
  await t.capture(SHOT('mode-buttons-hover.png'),{x:box0.x-160,y:box0.y-60,width:360,height:130})
  const activeRest=await styleOf('.grid-view-switch button.active',['backgroundColor','color'])
  await t.hover('.grid-view-switch button.active');await wait(320)
  const activeHover=await styleOf('.grid-view-switch button.active',['backgroundColor','transform'])
  const r=await t.rect(sel);await t.mouse('mouseMoved',r.x+r.width/2,r.y+r.height/2,{button:'none'});await wait(250);await t.mouse('mousePressed',r.x+r.width/2,r.y+r.height/2);await wait(160)
  const pressed=await styleOf(sel,['transform'])
  await t.mouse('mouseReleased',r.x+r.width/2,r.y+r.height/2);await wait(500)
  const nowWalk=await t.run('app.gridViewMode')
  await t.click('.grid-view-switch button:not(.active)');await wait(500)
  const layoutStable=Math.abs(box0.width-box1.width)<.5&&Math.abs(box0.height-box1.height)<.5
  await t.click('.grid-scene-card .geo-accordion-toggle');await wait(400)
  return {rows,sub,rest,hover,activeRest,activeHover,pressed,nowWalk,layoutStable,
    pass:rows.length===4&&!/km²/.test(sub)&&rest.backgroundColor!==hover.backgroundColor&&rest.borderTopColor!==hover.borderTopColor&&rest.color!==hover.color&&/matrix\(1, 0, 0, 1, 0, -2\)/.test(hover.transform)&&activeRest.backgroundColor!==activeHover.backgroundColor&&pressed.transform!==hover.transform&&nowWalk==='walk'&&layoutStable&&await t.run('app.gridViewMode')==='overview'}
})

// ---------------------------------------------------------------- 1/2. POI panel in the harbour tile
await t.run('app.goBack();true');await ready('island')
await t.run(`app.enterGridById('${HARBOR}');true`);await ready('grid');await wait(1500)
await t.until('document.querySelectorAll(".poi-marker").length>=4',20000)
const poiChain=[]
await check('poi-switch-without-closing',async()=>{
  const names=await markerNames(),picked=[]
  const loadsBefore=await t.run('window.__saunterLoad?.marks?.start')
  for(const name of names){if(picked.length>=3)break;if(!(await markerAt(name)))continue;await clickMarker(name)
    picked.push({clicked:name,panel:await text('#poi-heading'),selectedMarker:await t.run(`document.querySelector('.poi-marker--selected')?.getAttribute('aria-label')`),panels:await count('.poi-card')})}
  poiChain.push(...picked.map(p=>p.clicked))
  const overlay=await t.run(`(()=>{const c=document.querySelector('.scene-canvas canvas');const r=c.getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width*.4,r.y+r.height*.5);return{tag:e?.tagName,inVeil:!!e?.closest('.veil')}})()`)
  const sameScene=await t.run('window.__saunterLoad?.marks?.start')===loadsBefore&&await t.run('sc.loadView.status')==='ready'
  return {picked,overlay,sameScene,pass:picked.length===3&&picked.every(p=>p.panel===p.clicked&&p.selectedMarker===p.clicked&&p.panels===1)&&!overlay.inVeil&&sameScene}
})
await check('poi-panel-fits-single-page',async()=>{
  const out={}
  for(const [w,h] of [[1440,900],[1920,1080],[1366,768],[1280,720]]){
    await t.size(w,h);await wait(700)
    out[`${w}x${h}`]=await t.run(`(()=>{const c=document.querySelector('.scene-poi-veil .poi-card');const r=c.getBoundingClientRect();const rail=document.querySelector('.view-controls')?.getBoundingClientRect();const save=document.querySelector('.poi-note-preview').getBoundingClientRect();const close=document.querySelector('.poi-close').getBoundingClientRect();return{top:r.top,bottom:r.bottom,height:r.height,scroll:c.scrollHeight-c.clientHeight,overflow:getComputedStyle(c).overflowY,railGap:rail?rail.left-r.right:null,saveVisible:save.bottom<=innerHeight&&save.top>=r.top,closeVisible:close.top>=86&&close.right<=r.right}})()`)
    await t.capture(SHOT(`poi-panel-${w}x${h}.png`))
  }
  await t.size(1440,900);await wait(500)
  const ok=Object.values(out).every(o=>o.scroll<=1&&['auto','visible'].includes(o.overflow)&&o.top>=86&&o.railGap>8&&o.saveVisible&&o.closeVisible)
  return {out,pass:ok}
})
await check('poi-hashtags-coords-and-no-source',async()=>{
  const cases=[['osm:node:6317277998','茶的魔手'],['osm:node:12198922345','旺來在地食堂'],['osm:node:5283600323','粥太太養生蔬食'],['port','白沙尾渡船碼頭']]
  const out=[]
  for(const [id] of cases){
    await t.run(`app.openPoi('${id}');true`);await wait(350)
    out.push(await t.run(`(()=>{const tags=[...document.querySelectorAll('.poi-tags li')].map(l=>l.textContent);const icon=document.querySelector('.poi-kind-icon').getBoundingClientRect(),li=document.querySelector('.poi-tags li').getBoundingClientRect(),h2=document.querySelector('#poi-heading').getBoundingClientRect();return{name:document.querySelector('#poi-heading').textContent,tags,coord:document.querySelector('.poi-coord')?.textContent,address:document.querySelector('.poi-address')?.textContent||'',centerDy:Math.abs((icon.top+icon.height/2)-(li.top+li.height/2)),leftDx:Math.abs(icon.left-h2.left),source:!!document.querySelector('.scene-poi-source'),hasOSMText:document.querySelector('.poi-card').textContent.includes('資料快照')}})()`))
    await t.capture(SHOT(`poi-tags-${id.replace(/[:]/g,'-')}.png`),await t.rect('.scene-poi-veil .poi-card'))
  }
  const coordOk=out.every(o=>/^\d{1,2}\.\d{5}° [NS], \d{1,3}\.\d{5}° [EW]$/.test(o.coord))
  const attribution=await t.run(`[...document.querySelectorAll('a')].some(a=>/OpenStreetMap/.test(a.textContent)&&!a.closest('.poi-card'))`)
  return {out,coordOk,attribution,pass:out[0].tags.length===4&&out[0].tags.every(x=>x.startsWith('#'))&&out[2].tags.length>=3&&coordOk&&out.every(o=>o.centerDy<=2&&o.leftDx<=1&&!o.source&&!o.hasOSMText)&&attribution}
})
await check('poi-favorite-syncs-journal',async()=>{
  await t.run(`app.openPoi('osm:node:6317277998');true`);await wait(300)
  const b=await t.rect('.poi-fav');await t.mouse('mouseMoved',b.x+b.width/2,b.y+b.height/2,{button:'none'});await wait(260)
  const favHover=await styleOf('.poi-fav',['backgroundColor','transform'])
  const mb=await t.rect('.scene-poi-map');await t.mouse('mouseMoved',mb.x+mb.width/2,mb.y+mb.height/2,{button:'none'});await wait(260)
  const mapHover=await styleOf('.scene-poi-map',['backgroundColor','borderTopColor'])
  const mapRest=await (async()=>{await t.mouse('mouseMoved',10,500,{button:'none'});await wait(260);return styleOf('.scene-poi-map',['backgroundColor','borderTopColor'])})()
  const heights=await t.run(`[...document.querySelectorAll('.poi-actions>*')].map(e=>e.getBoundingClientRect().height)`)
  await t.click('.poi-fav');await wait(400)
  const saved=await t.run(`app.state.favorites.includes('osm:node:6317277998')`),label=await text('.poi-fav')
  await t.run(`app.openJournalTab('收藏');true`);await wait(300)
  await t.click('.place-group-toggle');await wait(300)
  const inJournal=await t.run(`[...document.querySelectorAll('.saved-item b')].some(b=>b.textContent==='茶的魔手')`)
  await t.run('app.journal=false;true');await wait(300)
  await t.run(`app.openPoi('osm:node:6317277998');true`);await wait(300)
  await t.click('.poi-fav');await wait(300)
  const removed=!(await t.run(`app.state.favorites.includes('osm:node:6317277998')`))
  return {favHover,mapHover,mapRest,heights,saved,label,inJournal,removed,pass:saved&&/已收藏/.test(label)&&inJournal&&removed&&heights[0]===heights[1]&&mapHover.backgroundColor!==mapRest.backgroundColor}
})
await check('trip-picker-create-add-dedupe',async()=>{
  const poiA='osm:node:3938771517',poiB='osm:node:4170687890'
  await t.run(`app.openPoi('${poiA}');true`);await wait(300)
  const noteBefore=await t.run('document.querySelector(".poi-note").getBoundingClientRect().top')
  await t.click('.trip-picker-trigger');await wait(300)
  const emptyMenu=await t.run(`[...document.querySelectorAll('.trip-picker-option')].map(o=>o.textContent.trim())`)
  const noteAfter=await t.run('document.querySelector(".poi-note").getBoundingClientRect().top')
  await t.click('.trip-picker-create');await wait(500)
  const journalOpen=await t.run('app.journal'),draft=await t.run('app.tripDraft.poiIds.slice()')
  await t.click('.trip-editor input');await t.type('小琉球慢慢走');await wait(100)
  await t.run(`document.querySelector('.trip-editor-actions button[type=submit]').scrollIntoView({block:'center'});true`);await wait(300)
  await t.click('.trip-editor-actions button[type=submit]');await wait(400)
  const trip=await t.run(`JSON.parse(JSON.stringify(app.state.itineraries.find(x=>x.name==='小琉球慢慢走')??null))`)
  await t.run('app.journal=false;true');await wait(300)
  await t.run(`app.state.itineraries.push({id:'qa-fast',name:'小琉球快快快',poiIds:[],mode:'walking',destinationId:'xiaoliuqiu'});true`)
  await t.run(`app.openPoi('${poiA}');true`);await wait(300)
  await t.click('.trip-picker-trigger');await wait(300)
  const optionsA=await t.run(`[...document.querySelectorAll('.trip-picker-option')].map(o=>({t:o.textContent.trim(),added:o.classList.contains('is-added')}))`)
  await t.capture(SHOT('poi-trip-dropdown-open.png'),{...(await t.rect('.scene-poi-veil .poi-card')),height:520})
  const optHover=await (async()=>{const r=await t.rect('.trip-picker-option:not(.is-added)');await t.mouse('mouseMoved',r.x+r.width/2,r.y+r.height/2,{button:'none'});await wait(220);return styleOf('.trip-picker-option.is-active',['backgroundColor'])})()
  await t.key('Escape');await wait(250)
  const afterEsc={menu:await count('.trip-picker-menu'),panel:await t.run('app.poiOpen'),focus:await t.run('document.activeElement?.className')}
  // keyboard: Arrow opens, Enter picks
  await t.run(`app.openPoi('${poiB}');true`);await wait(300)
  await t.run(`document.querySelector('.trip-picker-trigger').focus();true`)
  await t.key('ArrowDown','ArrowDown');await wait(250)
  const kbOpen=await count('.trip-picker-menu'),kbActive=await text('.trip-picker-option.is-active .trip-picker-name')
  await t.key('Enter');await wait(350)
  const addedB=await t.run(`app.state.itineraries.find(x=>x.name===${JSON.stringify(kbActive)})?.poiIds.includes('${poiB}')`)
  const feedback=await text('.trip-picker-trigger')
  await t.capture(SHOT('poi-trip-added-feedback.png'),await t.rect('.scene-poi-veil .poi-card'))
  await t.click('.trip-picker-trigger');await wait(250)
  const optionsB=await t.run(`[...document.querySelectorAll('.trip-picker-option')].map(o=>({t:o.textContent.trim(),added:o.getAttribute('aria-disabled')==='true'}))`)
  const lenBefore=await t.run(`app.state.itineraries.find(x=>x.name===${JSON.stringify(kbActive)}).poiIds.length`)
  await t.run(`[...document.querySelectorAll('.trip-picker-option.is-added')][0]?.click();true`);await wait(200)
  const lenAfter=await t.run(`app.state.itineraries.find(x=>x.name===${JSON.stringify(kbActive)}).poiIds.length`)
  await t.click('#poi-heading');await wait(250)
  const outsideClosed=await count('.trip-picker-menu')===0
  return {emptyMenu,noteShift:noteAfter-noteBefore,journalOpen,draft,trip,optionsA,optHover,afterEsc,kbOpen,kbActive,addedB,feedback,optionsB,lenBefore,lenAfter,outsideClosed,
    pass:emptyMenu.some(x=>x.includes('建立新旅程'))&&Math.abs(noteAfter-noteBefore)<.5&&journalOpen&&draft[0]===poiA&&trip?.poiIds?.[0]===poiA&&optionsA.find(o=>o.t.startsWith('小琉球慢慢走'))?.added&&afterEsc.menu===0&&afterEsc.panel&&kbOpen===1&&addedB&&/已加入/.test(feedback)&&optionsB.some(o=>o.added)&&lenBefore===lenAfter&&outsideClosed}
})
await check('poi-notes-draft-save-reload',async()=>{
  const [A,B]=['osm:node:5287612834','osm:node:6261815959']
  await t.run(`app.openPoi('${A}');true`);await wait(300)
  await t.click('.poi-note-preview');await wait(200)
  await t.click('.poi-note textarea');await t.type('想在這裡喝一杯冰咖啡。');await wait(150)
  const dirty=await text('.poi-note-dirty')
  const ta=await t.run(`(()=>{const e=document.querySelector('.poi-note textarea');return{h:e.getBoundingClientRect().height,resize:getComputedStyle(e).resize,lines:Math.round(e.clientHeight/parseFloat(getComputedStyle(e).lineHeight))}})()`)
  await t.run(`app.openPoi('${B}');true`);await wait(300)
  await t.click('.poi-note-preview');await wait(200)
  const otherValue=await t.run(`document.querySelector('.poi-note textarea').value`)
  await t.run(`app.openPoi('${A}');true`);await wait(300)
  await t.click('.poi-note-preview');await wait(200)
  const restored=await t.run(`document.querySelector('.poi-note textarea').value`)
  const sb=await t.rect('.poi-save');await t.mouse('mouseMoved',sb.x+sb.width/2,sb.y+sb.height/2,{button:'none'});await wait(260)
  const saveHover=await styleOf('.poi-save',['backgroundColor','transform'])
  await t.click('.poi-save');await wait(250)
  const savedLabel=await text('.poi-note-saved')
  await t.capture(SHOT('poi-note-saved.png'),await t.rect('.scene-poi-veil .poi-card'))
  const inState=await t.run(`app.state.notes.find(n=>n.poiId==='${A}')?.content`)
  await t.key('Escape');await wait(400)
  const closedByEsc=!(await t.run('app.poiOpen'))
  await t.navigate();await wait(300)
  const persisted=await t.run(`JSON.parse(sessionStorage.getItem('saunter.guest.state.v1')).notes.find(n=>n.poiId==='${A}')?.content`)
  await t.run(`app.openPoi('${A}');true`);await wait(400)
  await t.click('.poi-note-preview');await wait(200)
  const reloaded=await t.run(`document.querySelector('.poi-note textarea')?.value`)
  await t.run('app.poiOpen=false;true')
  return {dirty,ta,otherValue,restored,saveHover,savedLabel,inState,closedByEsc,persisted,reloaded,
    pass:dirty==='尚未保存'&&ta.resize==='none'&&ta.lines>=3&&ta.lines<=4&&otherValue===''&&restored==='想在這裡喝一杯冰咖啡。'&&/已保存/.test(savedLabel)&&inState===restored&&closedByEsc&&persisted===restored&&reloaded===restored&&saveHover.transform!=='none'}
})
await check('poi-switch-walk-mode',async()=>{
  // The default spawn faces Vase Rock. Use a dense street to exercise two
  // different visible markers without a synthetic player placement.
  await t.navigate(new URL('?visit=harbour-terminal',process.env.SAUNTER_DEV_URL||'http://127.0.0.1:5190/').href)
  await wait(500)
  await t.run('app.enterIsland();true');await ready('island')
  await t.run(`app.enterGridById('${HARBOR}');true`);await ready('grid');await wait(800)
  await t.click('.grid-view-switch button:not(.active)');await wait(3500)
  // Turn the camera until at least two markers are actually clickable (some
  // spawn behind the info card or top bar).
  let names=await markerNames()
  for(let i=0;i<16&&names.length<2;i++){
    await t.mouse('mouseMoved',900,520,{button:'none'});await t.mouse('mousePressed',900,520)
    for(let k=1;k<=8;k++){await t.mouse('mouseMoved',900-k*14,520);await wait(16)}
    await t.mouse('mouseReleased',788,520);await wait(1100);names=await markerNames()
  }
  const picked=[]
  for(const name of names){if(picked.length>=2)break;await clickMarker(name);picked.push({clicked:name,panel:await text('#poi-heading')})}
  const walking=await t.run('app.gridViewMode')
  await t.capture(SHOT('poi-walk-mode.png'))
  await t.run('app.poiOpen=false;true')
  return {picked,walking,pass:walking==='walk'&&picked.length===2&&picked.every(p=>p.panel===p.clicked)}
})

// ---------------------------------------------------------------- 5. return ticket, cancel, double entry, error
await check('ticket-grid-to-island-return',async()=>{
  await t.run('app.goBack();true')
  await t.until('document.querySelector(".scene-loading.is-return")',5000,30)
  const route=await t.run(`[...document.querySelectorAll('.scene-loading .pass-port b')].map(b=>b.textContent)`)
  const title=await text('.scene-loading h2'),sub=await text('.pass-headline p'),kicker=await text('.pass-head span')
  await wait(200);await t.capture(SHOT('ticket-return-1440x900.png'))
  const s=await sampleTicket('sc.islandLoad.status==="ready"')
  return {route,title,sub,kicker,...s,pass:route[0]==='白沙港埠'&&route[1]==='小琉球'&&title==='正在返回小琉球'&&/繼續下一段旅程/.test(sub)&&kicker==='RETURN PASS'&&s.consistent}
})
await check('ticket-cancel-and-double-entry',async()=>{
  await t.until('!document.querySelector(".scene-loading")',8000)
  await t.run(`app.chooseGrid('${ZHONGZHENG}');true`);await wait(200)
  const r=await t.rect('.postcard-title')
  await t.clickAt(r.x+r.width/2,r.y+r.height/2);await t.clickAt(r.x+r.width/2,r.y+r.height/2)
  await wait(400)
  const tickets=await count('.scene-loading')
  await t.until('sc.loadView.stage>=2',20000,50)
  await t.click('.crumbs .crumb-link:nth-of-type(2)')
  await wait(300)
  const returnTicket=await count('.scene-loading.is-return')
  await ready('island');await wait(9000)
  const after={mode:await t.run('app.mode'),grid:await t.run('sc.loadView.status'),tickets:await count('.scene-loading')}
  return {tickets,returnTicket,after,pass:tickets===1&&after.mode==='island'&&after.grid==='idle'&&after.tickets===0}
})
await check('ticket-error-retry-back',async()=>{
  await t.navigate();await wait(500)
  await t.send('Fetch.enable',{patterns:[{urlPattern:'*liu-qiu.catalog.json*'},{urlPattern:'*/assets/scenes/*'}]})
  let failing=true
  t.on('Fetch.requestPaused',p=>{if(failing){expectedErrors.push(p.request.url);t.send('Fetch.failRequest',{requestId:p.requestId,errorReason:'ConnectionFailed'})}else t.send('Fetch.continueRequest',{requestId:p.requestId})})
  await t.run(`app.enterGridById('3826-E184000-N2471000');true`)
  await t.until('document.querySelector(".scene-loading.is-error")',40000)
  const buttons=await t.run(`[...document.querySelectorAll('.scene-loading-actions button')].map(b=>b.textContent.trim())`)
  await t.capture(SHOT('ticket-error.png'))
  failing=false
  await t.run(`[...document.querySelectorAll('.scene-loading-actions button')].find(b=>b.textContent.includes('重新載入')).click();true`)
  await ready('grid');await t.send('Fetch.disable')
  return {buttons,status:await t.run('sc.loadView.status'),pass:buttons.includes('重新載入')&&buttons.includes('返回地理拼圖')}
})

// ---------------------------------------------------------------- 6. profile
async function setFile(file){
  const {root}=await t.send('DOM.getDocument',{depth:-1})
  const {nodeId}=await t.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.profile-file'})
  await t.send('DOM.setFileInputFiles',{nodeId,files:[file]})
  await wait(700)
}
await check('profile-menu-and-settings',async()=>{
  await t.run('app.enterWorld();true');await wait(1200)
  const favBefore=await t.run('JSON.stringify([app.state.favorites,app.state.notes.length,app.state.itineraries.length])')
  const ar=await t.rect('.profile-entry .avatar')
  await t.mouse('mouseMoved',ar.x+ar.width/2,ar.y+ar.height/2,{button:'none'});await wait(260)
  const avatarHover=await styleOf('.profile-entry .avatar',['borderTopColor'])
  await t.click('.profile-entry .avatar');await wait(300)
  const items=await t.run(`[...document.querySelectorAll('.profile-menu-item')].map(b=>b.textContent.trim())`)
  await t.capture(SHOT('profile-menu.png'),{x:ar.x-220,y:ar.y-10,width:290,height:240})
  await t.key('Escape');await wait(250)
  const menuClosed=await count('.profile-menu')===0
  await t.click('.profile-entry .avatar');await wait(250)
  await t.click('.profile-menu-item');await wait(400)
  const dialog=await count('.profile-dialog')
  await setFile(FIX('not-image.gif'));const errType=await text('.profile-error')
  await setFile(FIX('too-large.png'));const errSize=await text('.profile-error')
  await setFile(FIX('avatar-a.png'))
  const preview=await t.run(`(()=>{const i=document.querySelector('.profile-avatar-preview img');return i?{src:i.src.slice(0,5),w:i.naturalWidth,h:i.naturalHeight,fit:getComputedStyle(i).objectFit}:null})()`)
  await t.run(`(()=>{const i=document.querySelector('.profile-field input');i.focus();i.select();return true})()`);await t.type('阿嵐')
  await t.capture(SHOT('profile-settings-upload.png'))
  await t.click('.profile-dialog-actions .ui-button--primary');await wait(600)
  const top={img:await count('.profile-entry .avatar img'),name:await t.run('document.querySelector(".profile-entry .avatar").getAttribute("aria-label")')}
  await t.navigate();await wait(800)
  const afterReload={img:await count('.profile-entry .avatar img'),name:await t.run(`JSON.parse(sessionStorage.getItem('saunter.guest.profile.v1')).name`)}
  // cancel discards a staged change
  const srcBefore=await t.run('document.querySelector(".profile-entry .avatar img")?.src')
  await t.click('.profile-entry .avatar');await wait(250);await t.click('.profile-menu-item');await wait(350)
  await setFile(FIX('avatar-b.jpg'))
  await t.run(`(()=>{const i=document.querySelector('.profile-field input');i.focus();i.select();return true})()`);await t.type('不要保存')
  await t.run(`[...document.querySelectorAll('.profile-dialog-actions button')].find(b=>b.textContent.includes('取消')).click();true`);await wait(400)
  const cancelKept={src:await t.run('document.querySelector(".profile-entry .avatar img")?.src')===srcBefore,name:await t.run(`JSON.parse(sessionStorage.getItem('saunter.guest.profile.v1')).name`)}
  // remove, then re-add
  await t.click('.profile-entry .avatar');await wait(250);await t.click('.profile-menu-item');await wait(350)
  await t.run(`[...document.querySelectorAll('.profile-small-button')].find(b=>b.textContent.includes('移除')).click();true`);await wait(200)
  await t.click('.profile-dialog-actions .ui-button--primary');await wait(500)
  const removed={img:await count('.profile-entry .avatar img'),initial:await text('.profile-entry .avatar span')}
  await t.click('.profile-entry .avatar');await wait(250);await t.click('.profile-menu-item');await wait(350)
  await setFile(FIX('avatar-b.jpg'))
  await t.click('.profile-dialog-actions .ui-button--primary');await wait(500)
  const replaced=await count('.profile-entry .avatar img')
  await t.click('.profile-entry .avatar');await wait(300)
  await t.capture(SHOT('profile-menu-with-avatar.png'),{x:ar.x-220,y:ar.y-10,width:290,height:240})
  const menuName=await text('.profile-menu-name b')
  await t.run(`document.querySelectorAll('.profile-menu-item')[1].click();true`);await wait(400)
  const journalOwner=await text('.journal-owner'),journalOpened=await t.run('app.journal')
  await t.run('app.journal=false;true');await wait(300)
  const favAfter=await t.run('JSON.stringify([app.state.favorites,app.state.notes.length,app.state.itineraries.length])')
  return {avatarHover,items,menuClosed,dialog,errType,errSize,preview,top,afterReload,cancelKept,removed,replaced,menuName,journalOwner,journalOpened,favBefore,favAfter,
    pass:items.join()==='個人設定,我的旅行冊,登入／註冊'&&menuClosed&&dialog===1&&/PNG/.test(errType)&&/8 MB/.test(errSize)&&preview?.w===256&&preview?.h===256&&preview.fit==='cover'&&top.img===1&&/阿嵐/.test(top.name)&&afterReload.img===1&&afterReload.name==='阿嵐'&&cancelKept.src&&cancelKept.name==='阿嵐'&&removed.img===0&&removed.initial==='阿'&&replaced===1&&menuName==='阿嵐'&&journalOpened&&/阿嵐/.test(journalOwner)&&favBefore===favAfter}
})
await check('ticket-uses-profile-name',async()=>{
  await t.run('app.enterIsland();true')
  await t.until('document.querySelector(".scene-loading .pass-fields")',8000,30)
  const traveler=await t.run(`[...document.querySelectorAll('.scene-loading .pass-fields>div')].find(d=>d.querySelector('dt').textContent==='TRAVELER')?.querySelector('dd').textContent`)
  await ready('island')
  return {traveler,pass:traveler==='阿嵐'}
})

// ---------------------------------------------------------------- 7. last visit untouched, responsive tickets
await check('last-visit-style-kept',async()=>{
  await t.run('app.enterWorld();true');await wait(1200)
  const s=await styleOf('.last-visit-card',['borderTopWidth','borderTopColor','backgroundColor','boxShadow','borderTopLeftRadius'])
  await t.hover('.last-visit-card');await wait(300)
  const h=await styleOf('.last-visit-card',['backgroundColor','transform'])
  return {s,h,pass:s.borderTopWidth==='2px'&&s.borderTopColor==='rgb(255, 255, 255)'&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none'&&h.backgroundColor==='rgba(0, 0, 0, 0)'&&h.transform==='none'}
})
await check('responsive-tickets',async()=>{
  const out={}
  for(const [w,h] of [[1920,1080],[1366,768],[1280,720],[1024,700]]){
    await t.size(w,h);await wait(400)
    await t.run('app.enterWorld();true');await wait(900)
    await t.run('app.enterIsland();true')
    await t.until('document.querySelector(".scene-loading .scene-loading-stage")',8000,30);await wait(350)
    out[`${w}x${h}`]=await t.run(`(()=>{const c=document.querySelector('.scene-loading-card').getBoundingClientRect();const l=document.querySelector('.scene-loading');return{left:c.left,right:innerWidth-c.right,top:c.top,bottom:innerHeight-c.bottom,hScroll:l.scrollWidth>l.clientWidth,docScroll:document.documentElement.scrollWidth>innerWidth}})()`)
    await t.capture(SHOT(`ticket-outbound-island-${w}x${h}.png`))
    await ready('island')
  }
  await t.size(1440,900)
  const ok=Object.values(out).every(o=>Math.abs(o.left-o.right)<2&&o.top>=80&&o.bottom>=0&&!o.hScroll&&!o.docScroll)
  return {out,pass:ok}
})
await check('reduced-motion',async()=>{
  await t.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await t.navigate();await wait(300)
  await t.run('app.enterIsland();true')
  await t.until('document.querySelector(".scene-loading")',8000,30)
  const plane=await t.run(`getComputedStyle(document.querySelector('.route-plane-body')).animationName`)
  await ready('island');await wait(700)
  await t.run(`app.openPoi('port');true`);await wait(200)
  const body=await t.run(`getComputedStyle(document.querySelector('.poi-body')).animationName`)
  await t.run('app.poiOpen=false;true')
  await t.send('Emulation.setEmulatedMedia',{features:[]})
  return {plane,body,pass:plane==='none'&&body==='none'}
})

const consoleErrors=t.errors.filter(e=>!expectedErrors.some(u=>e.text?.includes?.(u.split('?')[0].split('/').pop()))&&!/ConnectionFailed|net::ERR_FAILED|ERR_CONNECTION|GIS 3D scene failed .*Failed to fetch/.test(e.text||''))
await t.close()
const summary={date:new Date().toISOString(),browser:'Chrome headless (new), --use-angle=d3d11 --enable-gpu',passed:results.filter(r=>r.pass).length,total:results.length,
  failed:results.filter(r=>!r.pass).map(r=>r.name),expectedFailures:expectedErrors.length,unexpectedConsoleErrors:consoleErrors,results}
writeJSON(`${OUT}/ui-refinement-qa.json`,summary)
console.log('passed',summary.passed,'/',summary.total,'failed',summary.failed,'unexpected errors',consoleErrors.length)

if(summary.failed.length||consoleErrors.length)process.exitCode=1
