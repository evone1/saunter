// Phase 04A UI tune (list, postcard, search close, 旅行冊): real-browser captures + checks.
// Usage: node scripts/phase04a/capture-tune.mjs
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const dir='artifacts/phase04a/tune'
const CAPE='3826-E183000-N2469000',HARBOR='3826-E186000-N2472000',REEF='3826-E184000-N2469000'
const checks=[]
const check=async(name,fn)=>{try{const d=await fn();checks.push({name,pass:d?.pass!==false,detail:d})}catch(e){checks.push({name,pass:false,error:String(e.message||e)});console.error('FAIL',name,e.message)}}
const seed=`(()=>{const s=JSON.parse(localStorage.getItem('saunter.v1')||'{}');s.lastDestinationId='xiaoliuqiu';s.completedGridIds=['${CAPE}'];s.gridCompletedAt={'${CAPE}':'2026-12-10T08:00:00.000Z'};localStorage.setItem('saunter.v1',JSON.stringify(s));return true})()`
const t=await openTab({width:1440,height:900})
await t.navigate(BASE);await t.run(seed);await t.navigate(BASE);await wait(2000)

// --- 旅行冊 ---------------------------------------------------------------
await check('journal-hover',async()=>{
  const q=`(()=>{const b=document.querySelector('.quiet-button'),l=b.querySelector('.action-label'),i=b.querySelector('.journal-icon');return{transform:getComputedStyle(b).transform,label:getComputedStyle(l).color,icon:getComputedStyle(i).color,underline:getComputedStyle(l,'::after').content,deco:getComputedStyle(l).textDecorationLine,top:Math.round(b.getBoundingClientRect().top*10)/10,height:document.querySelector('.topbar').getBoundingClientRect().height}})()`
  const r=await t.rect('.quiet-button')
  const clip={x:r.x-24,y:r.y-14,width:r.width+48,height:r.height+28}
  const normal=await t.run(q);await t.capture(`${dir}/journal-normal.png`,clip)
  await t.hover('.quiet-button');await wait(350)
  const hover=await t.run(q);await t.capture(`${dir}/journal-hover.png`,clip)
  await t.mouse('mouseMoved',700,600,{button:'none'});await wait(350)
  const back=await t.run(q)
  await t.click('.quiet-button .action-label');await wait(400)
  const opened=await t.run(`!!document.querySelector('.journal-drawer')`)
  await t.run(`app.journal=false;true`);await wait(400)
  await t.click('.quiet-button .journal-icon');await wait(400)
  const opened2=await t.run(`!!document.querySelector('.journal-drawer')`)
  await t.run(`app.journal=false;true`);await wait(400)
  return {normal,hover,back,openedByLabel:opened,openedByIcon:opened2,pass:hover.label===hover.icon&&hover.label!==normal.label&&/matrix\(1, 0, 0, 1, 0, -2\)/.test(hover.transform)&&hover.underline==='none'&&hover.deco==='none'&&back.transform==='none'&&opened&&opened2&&hover.height===normal.height}
})

// --- Search close ---------------------------------------------------------
await check('search-close-hover',async()=>{
  await t.click('.search-wrap input');await t.type('小琉球');await t.key('Enter','Enter','\r');await wait(600)
  const q=`(()=>{const b=document.querySelector('.destination-close'),i=b.querySelector('.destination-close-icon'),r=b.getBoundingClientRect(),ir=i.getBoundingClientRect(),cs=getComputedStyle(b);return{btn:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],icon:[Math.round(ir.x+ir.width/2),Math.round(ir.y+ir.height/2)],btnTransform:cs.transform,bg:cs.backgroundColor,shadow:cs.boxShadow,cursor:cs.cursor,iconTransform:getComputedStyle(i).transform,card:Math.round(document.querySelector('.destination-result').getBoundingClientRect().height)}})()`
  const c=await t.rect('.destination-result'),clip={x:c.x-10,y:c.y-10,width:c.width+20,height:c.height+20}
  const normal=await t.run(q);await t.capture(`${dir}/search-close-normal.png`,clip)
  await t.hover('.destination-close');await wait(400)
  const hover=await t.run(q);await t.capture(`${dir}/search-close-hover.png`,clip)
  await t.click('.destination-close');await wait(500)
  const after=await t.run(`({mode:app.mode,card:!!document.querySelector('.destination-result')})`)
  return {normal,hover,after,pass:hover.btnTransform==='none'&&/0, 0, 0, 0\)|transparent/.test(hover.bg)&&hover.shadow==='none'&&hover.cursor==='pointer'&&/matrix\(6\.1|matrix\(0, 1, -1, 0|e-17, 1, -1/.test(hover.iconTransform)&&JSON.stringify(normal.btn)===JSON.stringify(hover.btn)&&normal.card===hover.card&&normal.btn[2]>=32&&after.mode==='world'&&!after.card}
})

// --- Island list + postcard -----------------------------------------------
await t.run(`app.enterIsland();true`);await wait(4500)
const listClip=async()=>{const r=await t.rect('.grid-index');return{x:r.x-20,y:r.y-10,width:r.width+40,height:Math.min(r.height+20,900-r.y)}}
await check('list-states',async()=>{
  await t.run(`app.chooseGrid('${REEF}');true`);await wait(500)
  await t.mouse('mouseMoved',700,600,{button:'none'});await wait(300)
  await t.capture(`${dir}/list-normal-selected.png`,await listClip())
  const cards=`[...document.querySelectorAll('.grid-card')]`
  const state=await t.run(`${cards}.slice(0,4).map(c=>{const s=getComputedStyle(c);return{cls:c.className,bg:s.backgroundColor,radius:s.borderRadius,border:s.borderTopWidth+' '+s.borderLeftWidth,shadow:s.boxShadow,numFont:getComputedStyle(c.querySelector('.arabic-numeral')).fontFamily,numStyle:getComputedStyle(c.querySelector('.arabic-numeral')).fontStyle,numWeight:getComputedStyle(c.querySelector('.arabic-numeral')).fontWeight,titleFont:getComputedStyle(c.querySelector('strong')).fontFamily,num:c.querySelector('.arabic-numeral').textContent}})`)
  const r=await t.run(`(()=>{const b=document.querySelectorAll('.grid-card')[3].getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2,left:b.left}})()`)
  await t.mouse('mouseMoved',r.x,r.y,{button:'none'});await wait(350)
  const hover=await t.run(`(()=>{const c=document.querySelectorAll('.grid-card')[3],s=getComputedStyle(c);return{bg:s.backgroundColor,transform:s.transform,left:c.getBoundingClientRect().left}})()`)
  await t.capture(`${dir}/list-hover.png`,await listClip())
  await t.mouse('mouseMoved',700,600,{button:'none'});await wait(300)
  const selected=await t.run('app.selectedGridId')
  const crop=await t.rect('.grid-card')
  await t.capture(`${dir}/list-stamp-numeral.png`,{x:crop.x-6,y:crop.y-6,width:crop.width+12,height:crop.height*3+30})
  const done=state[0],normal=state[1],sel=state[2]
  return {state,hover,selected,pass:state.every(s=>s.radius==='0px'&&s.border==='0px 0px'&&s.shadow==='none'&&s.numStyle==='italic'&&s.numWeight==='400'&&s.numFont===s.titleFont)&&sel.cls.includes('active')&&sel.bg!==normal.bg&&done.bg!==normal.bg&&hover.transform==='none'&&Math.abs(hover.left-r.left)<.5&&hover.bg!==normal.bg&&selected===REEF&&/0\.[0-9]+\)$/.test(normal.bg)}
})
await t.close()

// Postcard collapsed/expanded at four sizes (+ realistic browser viewports).
const p=await openTab({width:1440,height:900})
await p.navigate(BASE);await p.run(`app.enterIsland();true`);await wait(4000)
const q=`(()=>{const c=document.querySelector('.island-side-column'),card=document.querySelector('.postcard-shell'),r=card.getBoundingClientRect();return{left:+r.left.toFixed(1),top:+r.top.toFixed(1),width:+r.width.toFixed(1),height:Math.round(r.height),bottom:Math.round(r.bottom),img:+document.querySelector('.postcard-art').getBoundingClientRect().width.toFixed(1),title:getComputedStyle(document.querySelector('.postcard-title>span')).fontSize,desc:getComputedStyle(document.querySelector('.postcard-description')).fontSize,bar:+document.querySelector('.postcard-progress>i').getBoundingClientRect().width.toFixed(1),scrollbar:c.offsetWidth-c.clientWidth,overflow:c.scrollHeight-c.clientHeight,panelVisible:(()=>{const d=document.querySelector('.postcard-geo dl').getBoundingClientRect();return d.bottom<=c.getBoundingClientRect().bottom+1})()}})()`
const rows=[]
// Longest description / tile id candidates plus the cape.
const longest=await p.run(`(()=>{const ids=[...document.querySelectorAll('.grid-card')].length;return app.gridCells?null:null})()`)
const tiles=[CAPE,HARBOR,'3826-E185000-N2471000','3826-E184000-N2470000']
for(const [w,h,label] of [[1920,1080,'window'],[1440,900,'window'],[1366,768,'window'],[1280,720,'window'],[1920,940,'browser viewport'],[1536,730,'browser viewport (125%)'],[1366,650,'browser viewport'],[1280,600,'very short fallback']]){
  await p.size(w,h);await wait(800)
  for(const id of tiles){
    await p.run(`app.chooseGrid('${id}');true`);await wait(450)
    const closed=await p.run(q)
    if(id===CAPE)await p.capture(`${dir}/postcard-closed-${w}x${h}.png`)
    await p.click('.postcard-geo .geo-accordion-toggle');await wait(500)
    const open=await p.run(q)
    if(id===CAPE)await p.capture(`${dir}/postcard-open-${w}x${h}.png`)
    await p.click('.postcard-geo .geo-accordion-toggle');await wait(450)
    const same=['left','top','width','img','title','desc','bar'].every(k=>closed[k]===open[k])
    rows.push({size:`${w}x${h}`,label,tile:id,closed,open,sameGeometry:same,noScrollbar:open.scrollbar===0&&open.overflow<=0,contentReachable:open.panelVisible||open.overflow>0})
  }
}
await p.close()
const normalSizes=rows.filter(r=>r.label!=='very short fallback')
checks.push({name:'postcard-stable-width',pass:rows.every(r=>r.sameGeometry),detail:rows.map(r=>({size:r.size,tile:r.tile,width:[r.closed.width,r.open.width],img:[r.closed.img,r.open.img],height:[r.closed.height,r.open.height]}))})
checks.push({name:'postcard-no-scrollbar-normal-desktop',pass:normalSizes.every(r=>r.noScrollbar),detail:normalSizes.map(r=>({size:r.size,tile:r.tile,scrollbar:r.open.scrollbar,overflow:r.open.overflow,bottom:r.open.bottom}))})
checks.push({name:'postcard-short-fallback-scrolls-without-width-change',pass:rows.filter(r=>r.label==='very short fallback').every(r=>r.sameGeometry),detail:rows.filter(r=>r.label==='very short fallback').map(r=>({tile:r.tile,scrollbar:[r.closed.scrollbar,r.open.scrollbar],overflow:r.open.overflow}))})
writeJSON(`${dir}/tune-qa.json`,{date:new Date().toISOString(),checks,postcard:rows,errors:[...t.errors,...p.errors]})
for(const c of checks)console.log(c.pass?'PASS':'FAIL',c.name)
console.log('errors',t.errors.length+p.errors.length)
