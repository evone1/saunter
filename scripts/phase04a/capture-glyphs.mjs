// Controls-guide glyph redesign + transparent last-visit tag: real-browser captures and checks.
// Usage: node scripts/phase04a/capture-glyphs.mjs
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const dir='artifacts/phase04a/glyphs'
const CAPE='3826-E183000-N2469000',HARBOR='3826-E186000-N2472000'
const checks=[]
const check=async(name,fn)=>{try{const d=await fn();checks.push({name,pass:d?.pass!==false,detail:d});console.log(d?.pass!==false?'PASS':'FAIL',name,d?.pass===false?JSON.stringify(d).slice(0,600):'')}catch(e){checks.push({name,pass:false,error:String(e.message||e)});console.error('FAIL',name,e.message)}}
const seed=`(()=>{const s=JSON.parse(localStorage.getItem('saunter.v1')||'{}');s.lastDestinationId='xiaoliuqiu';s.completedGridIds=['${CAPE}'];s.gridCompletedAt={'${CAPE}':'2026-12-10T08:00:00.000Z'};localStorage.setItem('saunter.v1',JSON.stringify(s));return true})()`

const t=await openTab({width:1440,height:900})
await t.navigate(BASE);await t.run(seed)

// --- Last visit ----------------------------------------------------------------
for(const [w,h] of [[1920,1080],[1440,900],[1280,720],[1024,700]]){
  await check(`last-visit-${w}x${h}`,async()=>{
    await t.size(w,h);await t.navigate(BASE);await wait(1800)
    const q=`(()=>{const c=document.querySelector('.last-visit-card'),s=getComputedStyle(c),r=c.getBoundingClientRect(),sr=document.querySelector('.search-wrap').getBoundingClientRect(),p=c.querySelector('.last-visit-place'),a=p.querySelector('i');return{bg:s.backgroundColor,border:s.borderTopWidth+' '+s.borderTopStyle+' '+s.borderTopColor,radius:s.borderRadius,shadow:s.boxShadow,blur:s.backdropFilter,transform:s.transform,lines:[...c.children].map(e=>e.innerText.replace(/\\s+/g,' ')),coords:c.querySelector('.last-visit-coords')?.textContent,placeColor:getComputedStyle(p).color,arrow:getComputedStyle(a).transform,width:Math.round(r.width),searchWidth:Math.round(sr.width),bottom:Math.round(r.bottom),inView:r.bottom<=innerHeight&&r.right<=innerWidth,docScroll:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth,fill:getComputedStyle(c.querySelector('.ui-charge')).width}})()`
    const normal=await t.run(q)
    const r=await t.rect('.last-visit-card'),clip={x:Math.max(0,r.x-40),y:r.y-40,width:r.width+80,height:r.height+80}
    await t.capture(`${dir}/last-visit-${w}x${h}.png`,clip)
    if(w===1440)await t.capture(`${dir}/home-${w}x${h}.png`)
    await t.hover('.last-visit-card .last-visit-progress');await wait(350)
    const hover=await t.run(q);await t.capture(`${dir}/last-visit-hover-${w}x${h}.png`,clip)
    await t.mouse('mouseMoved',w-30,h-30,{button:'none'});await wait(300)
    const expected=await t.run(`(()=>{const d=app.lastDestination;return{name:d.name,count:app.completedCount+' / '+app.gridCells.length+' 片'}})()`)
    await t.clickAt(r.x+r.width-24,r.y+12);await wait(1500)
    const mode=await t.run('app.mode')
    return {normal,hover,expected,mode,pass:/rgba\(0, 0, 0, 0\)|transparent/.test(normal.bg)&&/^2px solid rgb\(255, 255, 255\)$/.test(normal.border)&&normal.radius==='0px'&&normal.shadow==='none'&&normal.blur==='none'&&hover.bg===normal.bg&&hover.shadow==='none'&&hover.transform==='none'&&hover.placeColor!==normal.placeColor&&hover.arrow!=='none'&&normal.coords==='22.34° N, 120.37° E'&&normal.lines[1].startsWith(expected.name)&&normal.lines.at(-1).includes(expected.count)&&normal.inView&&!normal.docScroll&&Math.abs(normal.width-normal.searchWidth)<=2&&mode==='island'}
  })
}

// --- Controls guide in every mode --------------------------------------------
const helpQ=`(()=>{const p=document.querySelector('#scene-help-panel');if(!p)return null;const rows=[...p.querySelectorAll('.assistance-controls>div')];return{panel:(()=>{const r=p.getBoundingClientRect();return{w:Math.round(r.width),h:Math.round(r.height),inView:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,scroll:p.scrollHeight>p.clientHeight+1}})(),rows:rows.map(d=>{const g=d.querySelector('.control-glyph'),gr=g.getBoundingClientRect(),n=d.querySelector('.control-name').getBoundingClientRect(),dd=d.querySelector('dd').getBoundingClientRect(),body=g.querySelector('rect.g-body'),key=g.querySelector('.g-key-base');return{kind:[...g.classList].find(c=>c.startsWith('glyph-')),name:d.querySelector('.control-name').textContent,action:d.querySelector('dd').textContent,glyph:[Math.round(gr.width),Math.round(gr.height)],mouse:body?[+body.getBoundingClientRect().width.toFixed(1),+body.getBoundingClientRect().height.toFixed(1)]:null,key:key?[+key.getBoundingClientRect().width.toFixed(1),+key.getBoundingClientRect().height.toFixed(1)]:null,centres:[gr.top+gr.height/2,n.top+n.height/2,dd.top+dd.height/2].map(v=>Math.round(v)),columns:[Math.round(gr.left),Math.round(n.left),Math.round(dd.left)],bg:getComputedStyle(d).backgroundColor}})}})()`
async function guide(label,w,h){
  await t.click('[aria-controls=scene-help-panel]');await wait(500)
  const a=await t.run(helpQ)
  const r=await t.rect('#scene-help-panel'),clip={x:Math.max(0,r.x-16),y:Math.max(0,r.y-16),width:Math.min(r.width+32,w-r.x+16),height:Math.min(r.height+32,h-r.y+16)}
  await t.capture(`${dir}/guide-${label}.png`,clip)
  // Hover a mouse row and a key row: transforms change, row background does not.
  const probe=async i=>{const c=await t.run(`(()=>{const d=document.querySelectorAll('#scene-help-panel .assistance-controls>div')[${i}].getBoundingClientRect();return{x:d.x+d.width/2,y:d.y+d.height/2}})()`);await t.mouse('mouseMoved',c.x,c.y,{button:'none'})
    const samples=[];for(let k=0;k<6;k++){samples.push(await t.run(`(()=>{const d=document.querySelectorAll('#scene-help-panel .assistance-controls>div')[${i}],m=d.querySelector('.g-arrow,.g-spark,.g-key-top,.g-wheel.g-hot');return{bg:getComputedStyle(d).backgroundColor,opacity:getComputedStyle(d).opacity,hot:d.querySelector('.g-hot')?getComputedStyle(d.querySelector('.g-hot')).opacity:null,moved:m?getComputedStyle(m).transform:null,rect:Math.round(d.getBoundingClientRect().top)}})()`));await wait(60)}
    return samples}
  const hovers=[]
  for(let i=0;i<a.rows.length;i++){hovers.push(await probe(i));if(i===0)await t.capture(`${dir}/guide-${label}-hover.png`,clip)}
  await t.mouse('mouseMoved',w/2,h/2,{button:'none'});await wait(200)
  await t.key('Escape','Escape');await wait(300)
  const mice=a.rows.filter(r=>r.mouse).map(r=>r.mouse.join('x')),stable=hovers.every(s=>new Set(s.map(x=>x.bg+x.opacity+x.hot+x.rect)).size===1),moved=hovers.filter(s=>s.at(-1).moved&&s.at(-1).moved!=='none').length
  return {a,hovers:hovers.map(s=>s.at(-1)),pass:a.panel.inView&&!a.panel.scroll&&new Set(a.rows.map(r=>r.glyph.join('x'))).size===1&&new Set(mice).size<=1&&a.rows.every(r=>Math.max(...r.centres)-Math.min(...r.centres)<=3&&r.columns[0]<r.columns[1]&&r.columns[1]<r.columns[2])&&stable&&moved>=1}
}
await t.size(1440,900)
await check('guide-world',async()=>{await t.navigate(BASE);await wait(1800);return guide('world',1440,900)})
await check('guide-island',async()=>{await t.run(`app.enterIsland();true`);await wait(4500);return guide('island',1440,900)})
await check('guide-overview',async()=>{
  await t.run(`app.chooseGrid('${HARBOR}');app.enterGridById('${HARBOR}');true`)
  await t.until(`(()=>{const s=document.querySelector('#app').__vue_app__._instance.setupState.sceneCanvas;return !!s?.gridDiagnostics&&!document.querySelector('.scene-loading')})()`,120000,250)
  await wait(1200);await t.run(`app.gridViewMode='overview';true`);await wait(900)
  return guide('overview',1440,900)
})
await check('guide-walk',async()=>{
  await t.run(`app.gridViewMode='walk';true`);await wait(1800)
  const r=await guide('walk',1440,900)
  // Keyboard/space keep their proportions; WASD and arrows share one layout.
  const k=Object.fromEntries(r.a.rows.map(x=>[x.kind,x.key]))
  r.keys=k;r.pass=r.pass&&k['glyph-key-space'][0]>k['glyph-key-space'][1]*2.5&&k['glyph-keys-wasd'].join()===k['glyph-keys-arrows'].join()
  return r
})
// Smaller window: the walk guide (tallest) still fits.
await check('guide-walk-1280x720',async()=>{await t.size(1280,720);await wait(800);return guide('walk-1280x720',1280,720)})
// Gameplay regression after the guide: character still walks.
await check('walk-still-works',async()=>{
  await t.size(1440,900);await wait(500)
  await t.run(`document.activeElement?.blur();true`);await wait(200)
  const before=await t.run(`app.sceneCanvas.gridMovementSnapshot?.()??null`)
  await t.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});await wait(2500)
  await t.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});await wait(300)
  const after=await t.run(`app.sceneCanvas.gridMovementSnapshot?.()??null`)
  return {before,after,pass:JSON.stringify(before)!==JSON.stringify(after)}
})

const errors=t.errors??[]
await t.close()
writeJSON(`${dir}/glyphs-qa.json`,{date:new Date().toISOString(),base:BASE,checks,errors})
console.log(checks.filter(c=>c.pass).length+'/'+checks.length,'pass; errors',errors.length)
