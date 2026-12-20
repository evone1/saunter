// Phase 04A UI / interaction QA in the real browser. Usage: node scripts/phase04a/qa-ui.mjs
// Writes artifacts/phase04a/qa/*.png and artifacts/saunter-phase04a-browser-qa.json.
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const dir='artifacts/phase04a/qa'
const HARBOR='3826-E186000-N2472000',CAPE='3826-E183000-N2469000',REEF='3826-E184000-N2469000'
const results=[]
const check=async(name,fn)=>{const started=Date.now();try{const detail=await fn();results.push({name,pass:detail?.pass!==false,detail,ms:Date.now()-started})}catch(e){results.push({name,pass:false,error:String(e.message||e)});console.error('FAIL',name,e.message)}}
const stateSeed=`(()=>{const s=JSON.parse(localStorage.getItem('saunter.v1')||'{}');s.lastDestinationId='xiaoliuqiu';s.completedGridIds=['${CAPE}'];s.gridCompletedAt={'${CAPE}':'2026-12-10T08:00:00.000Z'};localStorage.setItem('saunter.v1',JSON.stringify(s));return true})()`
const sceneState=`(()=>{const v=app.sceneCanvas?.loadView;return v&&{status:v.status,stage:v.stage,label:v.label,progress:+v.progress.toFixed(3),background:v.background,tileId:v.tileId}})()`

const t=await openTab({width:1440,height:900})
await t.navigate(BASE);await t.run(stateSeed);await t.navigate(BASE);await wait(2000)
const popups=[];t.on('Target.targetCreated',p=>{if(p.targetInfo?.type==='page'&&p.targetInfo.targetId!==t.tab.id)popups.push({id:p.targetInfo.targetId,url:p.targetInfo.url})});await t.send('Target.setDiscoverTargets',{discover:true})
const closePopups=async()=>{for(const p of popups){try{await t.send('Target.closeTarget',{targetId:p.id})}catch{}}await t.send('Page.bringToFront')}

// --- Search flow -----------------------------------------------------------
const resetSearch=async()=>{await t.run(`app.mode='world';app.selectedDestination=null;app.search='';app.suggestions=false;app.searchChoices=[];app.searchMessage='';true`);await wait(250)}
await check('search-enter-exact-opens-card',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('小琉球');await wait(300)
  await t.key('Enter','Enter','\r');await wait(500)
  const r=await t.run(`({card:!!document.querySelector('.destination-result'),name:document.querySelector('.destination-result .destination-name')?.textContent,list:!!document.querySelector('.suggestions'),mode:app.mode})`)
  return {...r,pass:r.card&&r.name==='小琉球'&&!r.list&&r.mode==='world'}
})
await check('search-card-hover-feedback',async()=>{
  const c=await t.rect('.destination-result');await t.mouse('mouseMoved',c.x+c.width*.3,c.y+c.height*.6,{button:'none'});await wait(350)
  const r=await t.run(`(()=>{const e=document.querySelector('.destination-result'),s=getComputedStyle(e);return{transform:s.transform,shadow:s.boxShadow,cursor:getComputedStyle(document.elementFromPoint(${c.x+c.width*.3},${c.y+c.height*.6})).cursor}})()`)
  await t.capture(`${dir}/search-card-hover.png`,{x:0,y:300,width:760,height:360})
  return {...r,pass:r.transform!=='none'&&r.cursor==='pointer'}
})
await check('search-maps-link-does-not-navigate',async()=>{
  popups.length=0
  await t.click('.destination-map');await wait(900)
  const r=await t.run(`({mode:app.mode,card:!!document.querySelector('.destination-result'),href:document.querySelector('.destination-map').href,target:document.querySelector('.destination-map').target})`)
  const opened=popups.map(p=>p.url);await closePopups();await wait(300)
  return {...r,popups:opened,pass:r.mode==='world'&&r.card&&r.target==='_blank'&&r.href.startsWith('https://www.google.com/maps/')}
})
await check('search-close-does-not-navigate',async()=>{
  await t.click('.destination-close');await wait(450)
  const r=await t.run(`({mode:app.mode,card:!!document.querySelector('.destination-result')})`)
  return {...r,pass:r.mode==='world'&&!r.card}
})
await check('search-paper-plane-same-as-enter',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('Liuqiu');await wait(200)
  await t.click('.search-submit');await wait(500)
  const r=await t.run(`({card:!!document.querySelector('.destination-result'),name:document.querySelector('.destination-result .destination-name')?.textContent,list:!!document.querySelector('.suggestions')})`)
  return {...r,pass:r.card&&r.name==='小琉球'&&!r.list}
})
await check('search-card-click-enters-puzzle',async()=>{
  await t.click('.destination-result .destination-hit');await t.until(`app.mode==='island'`,5000)
  return {mode:'island'}
})
await check('search-multiple-results-list',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('島');await wait(200)
  await t.key('Enter','Enter','\r');await wait(400)
  const r=await t.run(`({heading:document.querySelector('.suggestions-heading')?.textContent,items:[...document.querySelectorAll('.suggestions button')].map(b=>b.textContent.trim()),card:!!document.querySelector('.destination-result')})`)
  await t.capture(`${dir}/search-multiple.png`,{x:0,y:300,width:760,height:420})
  const ok=!!r.heading&&r.items.length>1&&!r.card
  if(ok){await t.run(`document.querySelectorAll('.suggestions button')[0].click()`);await wait(400)}
  const after=await t.run(`({card:!!document.querySelector('.destination-result'),name:document.querySelector('.destination-result .destination-name')?.textContent})`)
  return {...r,after,pass:ok&&after.card}
})
await check('search-unavailable-destination',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('京都');await t.key('Enter','Enter','\r');await wait(500)
  const r=await t.run(`({chip:document.querySelector('.destination-status-chip')?.textContent,hit:!!document.querySelector('.destination-hit'),enterable:document.querySelector('.destination-result')?.classList.contains('is-enterable')})`)
  await t.capture(`${dir}/search-unavailable.png`,{x:0,y:300,width:760,height:360})
  const c=await t.rect('.destination-result');await t.clickAt(c.x+c.width*.3,c.y+c.height*.75);await wait(400)
  const mode=await t.run('app.mode')
  return {...r,modeAfterClick:mode,pass:r.chip==='尚未開放探索'&&!r.hit&&mode==='world'}
})
await check('search-empty-state',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('Zzyzx Atlantis');await t.key('Enter','Enter','\r');await wait(400)
  const r=await t.run(`({empty:document.querySelector('.search-empty strong')?.textContent,fallback:!!document.querySelector('.maps-search-fallback'),card:!!document.querySelector('.destination-result')})`)
  await t.capture(`${dir}/search-empty.png`,{x:0,y:300,width:760,height:360})
  return {...r,pass:!!r.empty&&!r.card}
})
await check('search-keyboard-card-focus',async()=>{
  await resetSearch();await t.click('.search-wrap input');await t.type('小琉球');await t.key('Enter','Enter','\r');await wait(400)
  await t.run(`document.querySelector('.destination-hit').focus();true`)
  const r=await t.run(`({focused:document.activeElement?.className,label:document.activeElement?.getAttribute('aria-label'),outline:getComputedStyle(document.activeElement).outlineStyle})`)
  await t.key('Enter','Enter','\r');await t.until(`app.mode==='island'`,5000)
  return {...r,pass:r.focused==='destination-hit'}
})
await check('home-last-visit-layout',async()=>{
  await t.run(`app.mode='world';app.selectedDestination=null;app.search='';true`);await wait(800)
  const r=await t.run(`(()=>{const c=document.querySelector('.last-visit-card'),s=document.querySelector('.search-wrap');if(!c)return null;const a=c.getBoundingClientRect(),b=s.getBoundingClientRect();return{inHero:!!c.closest('.hero-copy'),top:a.top,bottom:a.bottom,searchBottom:b.bottom,viewport:innerHeight,placeSize:getComputedStyle(c.querySelector('.last-visit-place')).fontSize}})()`)
  return {...r,pass:!!r&&r.inHero&&r.top>r.searchBottom&&r.bottom<r.viewport-40}
})

// --- Island page --------------------------------------------------------------
await check('island-sources-closed-by-default',async()=>{
  await t.navigate(BASE);await t.run(`app.enterIsland();true`);await wait(3500)
  const r=await t.run(`({panel:!!document.querySelector('#scene-sources-panel'),compact:[...document.querySelectorAll('.assistance-credit-compact a')].map(a=>a.textContent)})`)
  await wait(5600)
  const later=await t.run(`!!document.querySelector('#scene-sources-panel')`)
  return {...r,openAfter9s:later,pass:!r.panel&&!later&&r.compact.length>=2}
})
const mapRect=`(()=>{const r=document.querySelector('.geographic-map').getBoundingClientRect();return [r.width,r.height].join('x')})()`
await check('sources-toggle-outside-escape',async()=>{
  const before=await t.run(mapRect)
  await t.click('[aria-controls=scene-sources-panel]');await wait(400)
  const opened=await t.run(`!!document.querySelector('#scene-sources-panel')`)
  const links=await t.run(`document.querySelectorAll('#scene-sources-panel a').length`)
  const during=await t.run(mapRect)
  await t.click('[aria-controls=scene-sources-panel]');await wait(400)
  const toggledClosed=!await t.run(`!!document.querySelector('#scene-sources-panel')`)
  await t.click('[aria-controls=scene-sources-panel]');await wait(400)
  await t.clickAt(720,140);await wait(400)
  const outsideClosed=!await t.run(`!!document.querySelector('#scene-sources-panel')`)
  await t.click('[aria-controls=scene-sources-panel]');await wait(400)
  await t.key('Escape','Escape');await wait(400)
  const escClosed=!await t.run(`!!document.querySelector('#scene-sources-panel')`)
  await t.click('[aria-controls=scene-sources-panel]');await wait(300)
  await t.click('[aria-controls=scene-help-panel]');await wait(400)
  const single=await t.run(`({help:!!document.querySelector('#scene-help-panel'),sources:!!document.querySelector('#scene-sources-panel')})`)
  await t.key('Escape','Escape');await wait(300)
  return {opened,links,mapBefore:before,mapDuring:during,toggledClosed,outsideClosed,escClosed,single,pass:opened&&links>=5&&before===during&&toggledClosed&&outsideClosed&&escClosed&&single.help&&!single.sources}
})
await check('grid-list-badge-and-status-alignment',async()=>{
  const r=await t.run(`(()=>{const cards=[...document.querySelectorAll('.grid-card')];const list=document.querySelector('.grid-index').getBoundingClientRect();return cards.map(c=>{const b=c.getBoundingClientRect(),s=c.querySelector('.grid-status').getBoundingClientRect(),stamp=c.querySelector('.chapter-stamp')?.getBoundingClientRect(),badge=c.querySelector('.grid-badge').getBoundingClientRect();return{rightGap:+(b.right-s.right).toFixed(1),statusTop:+(s.top-b.top).toFixed(1),statusInside:s.left>=b.left&&s.right<=b.right,stampInside:!stamp||(stamp.left>=b.left-1&&stamp.top>=b.top-1&&stamp.right<=b.right+1&&stamp.bottom<=b.bottom+1),stampOnBadge:!stamp||Math.hypot(stamp.x+stamp.width/2-badge.x-badge.width/2,stamp.y+stamp.height/2-badge.y-badge.height/2)<4,listWithinViewport:list.right<=innerWidth}})})()`)
  const gaps=new Set(r.map(c=>c.rightGap)),tops=new Set(r.map(c=>c.statusTop))
  return {cards:r.length,rightGaps:[...gaps],statusTops:[...tops],pass:r.length===11&&gaps.size===1&&tops.size===1&&r.every(c=>c.statusInside&&c.stampInside&&c.stampOnBadge)}
})
await check('grid-list-hover-keeps-selection',async()=>{
  const before=await t.run('app.selectedGridId')
  const r=await t.run(`(()=>{const b=document.querySelectorAll('.grid-card')[3].getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`)
  await t.mouse('mouseMoved',r.x,r.y,{button:'none'});await wait(300);await t.mouse('mouseMoved',720,600,{button:'none'});await wait(300)
  const after=await t.run('app.selectedGridId')
  await t.clickAt(r.x,r.y);await wait(400)
  const picked=await t.run('app.selectedGridId'),pressed=await t.run(`document.querySelectorAll('.grid-card')[3].getAttribute('aria-pressed')`)
  return {before,after,picked,pressed,pass:before===after&&picked!==before&&pressed==='true'}
})
await check('postcard-accordion',async()=>{
  await t.run(`app.chooseGrid('${HARBOR}');true`);await wait(400)
  const q=`(()=>{const b=document.querySelector('.postcard-geo .geo-accordion-toggle'),p=document.getElementById(b.getAttribute('aria-controls'));return{expanded:b.getAttribute('aria-expanded'),panelInCard:!!p.closest('.postcard-shell'),open:p.classList.contains('is-open'),text:p.innerText.replace(/\\s+/g,' ').trim(),card:Math.round(document.querySelector('.postcard-shell').getBoundingClientRect().height),bottom:Math.round(document.querySelector('.postcard-shell').getBoundingClientRect().bottom),duplicate:document.querySelector('.postcard-facts').innerText}})()`
  const closed=await t.run(q)
  await t.click('.postcard-geo .geo-accordion-toggle');await wait(450)
  const opened=await t.run(q)
  await t.capture(`${dir}/postcard-accordion-open.png`)
  await t.run(`app.chooseGrid('${REEF}');true`);await wait(450)
  const switched=await t.run(q)
  await t.click('.postcard-geo .geo-accordion-toggle');await wait(450)
  const reefOpen=await t.run(q)
  await t.click('.postcard-geo .geo-accordion-toggle');await wait(450)
  return {closed,opened,switched,reefOpen,pass:closed.expanded==='false'&&opened.expanded==='true'&&opened.panelInCard&&opened.card>closed.card&&opened.text.includes(HARBOR)&&switched.expanded==='false'&&reefOpen.text.includes(REEF)&&!closed.duplicate.includes('%')&&opened.bottom<=900}
})

// --- 3D entry: loading layer, back during load, switching, error + retry -----
const loadingSeries=[]
await check('loading-layer-stages-and-reveal',async()=>{
  await t.run(`app.chooseGrid('${HARBOR}');app.enterGridById('${HARBOR}');true`)
  const seen=new Map(),t0=Date.now();let shot=0
  while(Date.now()-t0<90000){
    const s=await t.run(sceneState)
    const layer=await t.run(`(()=>{const l=document.querySelector('.scene-loading');if(!l)return null;return{title:l.querySelector('h2,h1,.scene-loading-title')?.textContent,next:l.querySelector('.scene-loading-next,.pass-headline p')?.textContent,label:l.querySelector('.scene-loading-stage')?.textContent,controlsHidden:getComputedStyle(document.querySelector('.view-controls')).opacity==='0',cardHidden:!document.querySelector('.grid-scene-card')}})()`)
    if(s&&layer&&!seen.has(s.stage)){seen.set(s.stage,{...s,...layer,at:Date.now()-t0});await t.capture(`${dir}/loading-stage-${s.stage}.png`);loadingSeries.push(`${dir}/loading-stage-${s.stage}.png`)}
    if(layer&&shot<8&&Date.now()-t0>shot*700){await t.capture(`${dir}/loading-anim-${String(shot).padStart(2,'0')}.jpg`);shot++}
    if(s?.status==='ready'&&!layer)break
    await wait(120)
  }
  await wait(400)
  const after=await t.run(`({card:!!document.querySelector('.grid-scene-card'),pill:document.querySelector('.scene-detail-pill')?.textContent,controls:getComputedStyle(document.querySelector('.view-controls')).opacity,status:app.sceneCanvas.loadView.status})`)
  await t.capture(`${dir}/loading-revealed.png`)
  await t.until(`!app.sceneCanvas.loadView.background`,90000,250)
  await wait(700)
  const pillGone=await t.run(`!document.querySelector('.scene-detail-pill')`)
  const stages=[...seen.values()]
  return {stages,after,pillGone,pass:stages.length>=4&&stages.every(s=>s.title?.includes('白沙港埠')&&!!s.next&&(s.stage<2||s.stage>=6||s.controlsHidden)&&(s.stage>=6||s.cardHidden))&&after.card&&after.status==='ready'&&pillGone}
})
await check('crumb-hover-in-grid',async()=>{
  const r=await t.hover('.crumbs .crumb-link:nth-of-type(2)');await wait(320)
  const s=await t.run(`(()=>{const e=document.querySelectorAll('.crumbs .crumb-link')[1];return{text:e.textContent,after:getComputedStyle(e,'::after').transform,cursor:getComputedStyle(e).cursor,height:document.querySelector('.topbar').getBoundingClientRect().height,current:document.querySelector('.crumbs .crumb-current')?.textContent,currentCursor:getComputedStyle(document.querySelector('.crumbs .crumb-current')).cursor}})()`)
  await t.capture(`${dir}/crumb-hover-island.png`,{x:0,y:0,width:900,height:100})
  await t.mouse('mouseMoved',720,600,{button:'none'});await wait(300)
  return {...s,pass:s.cursor==='pointer'&&s.after!=='none'&&s.currentCursor!=='pointer'}
})
await check('accordion-in-3d-card',async()=>{
  await t.click('.grid-scene-card .geo-accordion-toggle');await wait(450)
  const r=await t.run(`({expanded:document.querySelector('.grid-scene-card .geo-accordion-toggle').getAttribute('aria-expanded'),text:document.querySelector('.grid-scene-card .geo-accordion-panel').innerText.replace(/\\s+/g,' ')})`)
  await t.capture(`${dir}/scene-card-accordion.png`,{x:0,y:60,width:520,height:460})
  await t.click('.grid-scene-card .geo-accordion-toggle');await wait(300)
  return {...r,pass:r.expanded==='true'&&r.text.includes(HARBOR)}
})
await check('back-during-loading',async()=>{
  await t.run(`app.goBack();true`);await wait(600)
  await t.run(`app.enterGridById('${REEF}');true`);await wait(1200)
  const mid=await t.run(sceneState)
  await t.click('.grid-scene-back');await wait(800)
  const r=await t.run(`({mode:app.mode,layer:!!document.querySelector('.scene-loading'),returnTicket:!!document.querySelector('.scene-loading.is-return'),status:app.sceneCanvas.loadView.status})`)
  await wait(2500)
  const later=await t.run(`({mode:app.mode,status:app.sceneCanvas.loadView.status,canvasVisible:getComputedStyle(document.querySelector('.geographic-map')).display})`)
  return {mid,r,later,pass:mid.status==='loading'&&r.mode==='island'&&(!r.layer||r.returnTicket)&&later.mode==='island'&&later.status==='idle'}
})
await check('switch-tile-during-loading',async()=>{
  await t.run(`app.enterGridById('${REEF}');true`);await wait(1500)
  await t.run(`app.goBack();true`);await wait(200)
  await t.run(`app.chooseGrid('${CAPE}');app.enterGridById('${CAPE}');true`)
  await t.until(`app.sceneCanvas.loadView.status==='ready'`,90000,250)
  await wait(300)
  const r=await t.run(`({tile:app.sceneCanvas.loadView.tileId,selected:app.selectedGridId,title:document.querySelector('.grid-scene-card h2')?.textContent,diag:app.sceneCanvas.gridDiagnostics?.gridId??null})`)
  await t.until(`!app.sceneCanvas.loadView.background`,90000,250)
  const diag=await t.run(`app.sceneCanvas.gridDiagnostics?.gridId`)
  return {...r,diag,pass:r.tile===CAPE&&r.selected===CAPE&&r.title==='落日海岬'&&diag===CAPE}
})
await check('load-error-and-retry',async()=>{
  await t.run(`app.goBack();true`);await wait(500)
  await t.send('Fetch.enable',{patterns:[{urlPattern:'*liu-qiu.catalog.json*'},{urlPattern:'*/assets/scenes/*'}]})
  let failing=true;const failed=[]
  t.on('Fetch.requestPaused',p=>{if(failing){failed.push(p.request.url);t.send('Fetch.failRequest',{requestId:p.requestId,errorReason:'ConnectionFailed'})}else t.send('Fetch.continueRequest',{requestId:p.requestId})})
  // a tile whose geography has not been fetched yet in this tab
  const tile=await t.run(`(()=>{const ids=app.gridCells?app.gridCells.map(g=>g.id):[];return '3826-E184000-N2471000'})()`)
  await t.run(`app.chooseGrid('${'3826-E184000-N2471000'}');app.enterGridById('${'3826-E184000-N2471000'}');true`)
  await t.until(`app.sceneCanvas.loadView.status==='error'`,60000,200)
  await wait(500)
  const err=await t.run(`({text:document.querySelector('.scene-loading')?.innerText.replace(/\\s+/g,' '),buttons:[...document.querySelectorAll('.scene-loading button')].map(b=>b.textContent.trim())})`)
  await t.capture(`${dir}/loading-error.png`)
  failing=false
  await t.click('.scene-loading .ui-button--primary')
  await t.until(`app.sceneCanvas.loadView.status==='ready'`,90000,250)
  await t.send('Fetch.disable')
  await t.until(`!app.sceneCanvas.loadView.background`,90000,250)
  const ok=await t.run(`({status:app.sceneCanvas.loadView.status,diag:app.sceneCanvas.gridDiagnostics?.gridId})`)
  return {tile,failedRequests:failed.length,err,ok,pass:failed.length>0&&err.buttons.includes('重新載入')&&err.buttons.includes('返回地理拼圖')&&ok.status==='ready'}
})
await check('repeated-entry-exit',async()=>{
  const out=[]
  for(let i=0;i<4;i++){
    const id=[HARBOR,REEF,CAPE,HARBOR][i]
    await t.run(`app.goBack();true`);await wait(400)
    await t.run(`app.chooseGrid('${id}');app.enterGridById('${id}');true`)
    await t.until(`app.sceneCanvas.loadView.status==='ready'`,90000,250)
    const info=await t.run(`(()=>{const r=app.sceneCanvas.$.setupState.renderer;return{tile:app.sceneCanvas.loadView.tileId,geometries:r?.info.memory.geometries,textures:r?.info.memory.textures,programs:r?.info.programs?.length,heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null}})()`)
    out.push(info)
  }
  await t.until(`!app.sceneCanvas.loadView.background`,90000,250)
  return {entries:out,pass:out.every((o,i)=>o.tile===[HARBOR,REEF,CAPE,HARBOR][i])}
})
await check('walk-mode-and-keyboard-help',async()=>{
  await t.run(`app.gridViewMode='walk';true`);await wait(1800)
  await t.run(`document.querySelector('[aria-controls=scene-help-panel]').focus();true`)
  await t.key('Enter','Enter','\r');await wait(450)
  const rows=await t.run(`[...document.querySelectorAll('#scene-help-panel .assistance-controls>div')].map(d=>d.innerText.replace(/\\s+/g,' ').trim())`)
  const glyphs=await t.run(`document.querySelectorAll('#scene-help-panel .control-glyph').length`)
  await t.key('Escape','Escape');await wait(300)
  const restored=await t.run(`document.activeElement?.getAttribute('aria-controls')`)
  return {rows,glyphs,restored,pass:rows.length===7&&glyphs===7&&restored==='scene-help-panel'}
})
await check('no-horizontal-scroll',async()=>{
  const out={}
  for(const [w,h] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768]]){await t.size(w,h);await wait(600);out[`${w}x${h}`]=await t.run(`document.documentElement.scrollWidth<=document.documentElement.clientWidth`)}
  await t.size(1440,900)
  return {out,pass:Object.values(out).every(Boolean)}
})
await t.close()

// --- Reduced motion + touch ------------------------------------------------
const rm=await openTab({width:1440,height:900})
await check('reduced-motion',async()=>{
  await rm.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await rm.navigate(BASE);await rm.run(`app.enterIsland();true`);await wait(2500)
  await rm.run(`app.enterGridById('${REEF}');true`);await wait(1500)
  const r=await rm.run(`(()=>{const l=document.querySelector('.scene-loading');const cloud=l?.querySelector('.scene-loading-cloud, .cloud');return{layer:!!l,label:l?.querySelector('.scene-loading-stage')?.textContent,cloudAnim:cloud?getComputedStyle(cloud).animationName:null,dur:getComputedStyle(document.documentElement).getPropertyValue('--ui-dur').trim()}})()`)
  await rm.capture(`${dir}/reduced-motion-loading.png`)
  await rm.until(`app.sceneCanvas.loadView.status==='ready'`,90000,250)
  return {...r,pass:r.layer&&!!r.label&&(r.cloudAnim==='none'||r.cloudAnim===null)}
})
await check('touch-tablet',async()=>{
  await rm.send('Emulation.setEmulatedMedia',{features:[]})
  await rm.size(1024,768,false,true)
  await rm.navigate(BASE);await wait(1500)
  await rm.run(`app.enterIsland();true`)
  // The travel pass can still intercept a touch after the island UI mounts.
  await rm.until(`(()=>{
    const card=document.querySelector('.grid-card:nth-child(3)')
    if(!card)return false
    const {x,y,width,height}=card.getBoundingClientRect()
    return card.contains(document.elementFromPoint(x+width/2,y+height/2))
  })()`,90000,150)
  const tap=async sel=>{const r=await rm.rect(sel);await rm.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});await rm.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(400)}
  await tap('.grid-card:nth-child(3)')
  const sel=await rm.run('app.selectedGridId')
  await tap('[aria-controls=scene-sources-panel]')
  const open=await rm.run(`!!document.querySelector('#scene-sources-panel')`)
  await rm.capture(`${dir}/touch-tablet-island.png`)
  return {selected:sel,sourcesOpen:open,pass:sel===REEF&&open}
})
const errors=[...t.errors,...rm.errors]
await rm.close()
const summary={date:new Date().toISOString(),base:BASE,browser:'Chrome headless (new), --use-angle=d3d11 --enable-gpu',passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).map(r=>r.name),results,loadingSeries,consoleErrors:errors}
writeJSON('artifacts/saunter-phase04a-browser-qa.json',summary)
console.log('passed',summary.passed,'/',results.length,'failed',summary.failed,'errors',errors.length)
