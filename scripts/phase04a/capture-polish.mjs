// Phase 04A UI polish (grid tooltip, charge progress, boarding-pass loading, last-visit card,
// 3D geography-info hover): real-browser captures + checks at three desktop sizes.
// Usage: node scripts/phase04a/capture-polish.mjs
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const dir='artifacts/phase04a/polish'
const CAPE='3826-E183000-N2469000',HARBOR='3826-E186000-N2472000',REEF='3826-E184000-N2469000'
const SIZES=[[1920,1080],[1440,900],[1366,768]]
const checks=[]
const check=async(name,fn)=>{try{const d=await fn();checks.push({name,pass:d?.pass!==false,detail:d});console.log(d?.pass!==false?'PASS':'FAIL',name)}catch(e){checks.push({name,pass:false,error:String(e.message||e)});console.error('FAIL',name,e.message)}}
const seed=`(()=>{const s=JSON.parse(localStorage.getItem('saunter.v1')||'{}');s.lastDestinationId='xiaoliuqiu';s.completedGridIds=['${CAPE}'];s.gridCompletedAt={'${CAPE}':'2026-12-10T08:00:00.000Z'};localStorage.setItem('saunter.v1',JSON.stringify(s));return true})()`
// Width of the visible part of a clipped charge fill (clip-path inset right %).
const clipQ=sel=>`(()=>{const b=document.querySelector('${sel}');if(!b)return null;const s=getComputedStyle(b);return{clip:s.clipPath,anim:s.animationName,width:+b.getBoundingClientRect().width.toFixed(1)}})()`

const t=await openTab({width:1440,height:900})
await t.navigate(BASE);await t.run(seed)

// --- 4. Last-visit card + 2. charge on home -------------------------------
for(const [w,h] of SIZES){
  await check(`last-visit-${w}x${h}`,async()=>{
    await t.size(w,h);await t.navigate(BASE);await wait(250)
    const early=await t.run(clipQ('.last-visit-card .ui-charge'))
    await wait(250)
    const mid=await t.run(clipQ('.last-visit-card .ui-charge'))
    const r0=await t.rect('.last-visit-card'),clip={x:Math.max(0,r0.x-24),y:r0.y-24,width:r0.width+48,height:r0.height+48}
    if(w===1440)await t.capture(`${dir}/charge-last-visit-mid.png`,clip)
    await wait(1600)
    const q=`(()=>{const c=document.querySelector('.last-visit-card'),p=c.querySelector('.last-visit-place'),s=getComputedStyle(c),r=c.getBoundingClientRect(),sr=document.querySelector('.search-wrap').getBoundingClientRect();return{bg:s.backgroundColor,border:s.borderTopWidth+' '+s.borderTopColor,radius:s.borderRadius,shadow:s.boxShadow,transform:s.transform,place:getComputedStyle(p).fontSize,label:c.innerText.replace(/\\s+/g,' '),top:r.top,bottom:r.bottom,belowSearch:r.top>sr.bottom,inView:r.bottom<=innerHeight,arrow:getComputedStyle(c.querySelector('.last-visit-place svg, .last-visit-arrow, .last-visit-place i')||p).transform}})()`
    const normal=await t.run(q),end=await t.run(clipQ('.last-visit-card .ui-charge'))
    await t.capture(`${dir}/last-visit-${w}x${h}.png`,clip)
    await t.hover('.last-visit-card');await wait(350)
    const hover=await t.run(q)
    await t.capture(`${dir}/last-visit-hover-${w}x${h}.png`,clip)
    await t.mouse('mouseMoved',w-40,h-40,{button:'none'});await wait(300)
    // Click anywhere on the card (not just the name) keeps the original action.
    await t.clickAt(r0.x+r0.width-30,r0.y+r0.height-12);await wait(1500)
    const mode=await t.run('app.mode')
    return {early,mid,end,normal,hover,mode,pass:normal.belowSearch&&normal.inView&&parseFloat(normal.place)>=28&&/0\.\d+\)/.test(normal.bg)&&hover.transform!=='none'&&hover.transform!==normal.transform&&early?.anim==='ui-charge'&&end.clip!==early.clip&&mode==='island'}
  })
}

// --- 1. Grid tooltip (+ charge inside) ------------------------------------
async function findTile(tab,w,h){
  for(let y=Math.round(h*.3);y<h*.85;y+=36)for(let x=Math.round(w*.35);x<w*.68;x+=40){
    await tab.mouse('mouseMoved',x,y,{button:'none'});await wait(60)
    if(await tab.run(`!!document.querySelector('.saunter-grid-popup')`))return{x,y}
  }
  return null
}
const tipQ=`(()=>{const p=document.querySelector('.saunter-grid-popup');if(!p)return null;const c=p.querySelector('.maplibregl-popup-content'),tip=p.querySelector('.grid-tip'),head=p.querySelector('.grid-tip-head'),meter=p.querySelector('.grid-tip-meter'),cs=getComputedStyle(c),title=p.querySelector('.grid-tip-title'),sub=p.querySelector('.grid-tip-sub');return{node:tip,width:+c.getBoundingClientRect().width.toFixed(1),height:Math.round(c.getBoundingClientRect().height),bg:cs.backgroundColor,radius:cs.borderRadius,shadow:cs.boxShadow,head:head.innerText.replace(/\\s+/g,' '),meter:meter.innerText.replace(/\\s+/g,' '),headTop:Math.round(head.getBoundingClientRect().top),meterTop:Math.round(meter.getBoundingClientRect().top),headLines:Math.round(head.getBoundingClientRect().height),titleFull:title.scrollWidth<=title.clientWidth+1,subEllipsis:getComputedStyle(sub).textOverflow,titleSize:parseFloat(getComputedStyle(title).fontSize),subSize:parseFloat(getComputedStyle(sub).fontSize),meterSize:parseFloat(getComputedStyle(p.querySelector('.grid-tip-pct')).fontSize)}})()`
for(const [w,h] of SIZES){
  await check(`grid-tooltip-${w}x${h}`,async()=>{
    await t.size(w,h);await t.navigate(BASE);await t.run(`app.enterIsland();true`);await wait(5500)
    const at=await findTile(t,w,h)
    if(!at)return{pass:false,error:'no tile under scanned points'}
    await wait(220)
    const mid=await t.run(clipQ('.saunter-grid-popup .ui-charge'))
    await t.run(`window.__tipNode=document.querySelector('.saunter-grid-popup .grid-tip');true`)
    await wait(1300)
    const a=await t.run(tipQ.replace('node:tip,',''))
    const r=await t.rect('.saunter-grid-popup .maplibregl-popup-content')
    await t.capture(`${dir}/tooltip-${w}x${h}.png`,{x:Math.max(0,r.x-60),y:Math.max(0,r.y-40),width:r.width+120,height:r.height+80})
    // Move a little within the same tile: same DOM node, no replay.
    await t.mouse('mouseMoved',at.x+6,at.y+4,{button:'none'});await wait(120)
    const same=await t.run(`document.querySelector('.saunter-grid-popup .grid-tip')===window.__tipNode`)
    // Collect widths over several tiles to confirm the fixed width.
    const widths=new Set([a.width]),heads=[a.head]
    for(const [dx,dy] of [[-260,0],[260,0],[0,-170],[0,170],[-200,140]]){
      await t.mouse('mouseMoved',at.x+dx,at.y+dy,{button:'none'});await wait(160)
      const b=await t.run(tipQ.replace('node:tip,',''));if(b){widths.add(b.width);heads.push(b.head)}
    }
    return {mid,a,same,widths:[...widths],heads,pass:a.meterTop>a.headTop&&!/km²|%/.test(a.head)&&/km²/.test(a.meter)&&/%/.test(a.meter)&&a.titleFull&&a.subEllipsis==='ellipsis'&&a.titleSize>a.subSize&&a.subSize>=a.meterSize&&parseFloat(a.radius)<=6&&same&&widths.size===1&&mid?.anim==='ui-charge'}
  })
}

// --- 2. Postcard + island-title charge, replay only on tile change ---------
await check('charge-postcard',async()=>{
  await t.size(1440,900);await t.navigate(BASE);await t.run(`app.enterIsland();true`);await wait(4800)
  await t.run(`app.chooseGrid('${REEF}');true`);await wait(200)
  const mid=await t.run(clipQ('.postcard-progress .ui-charge'))
  const r=await t.rect('.postcard-shell');await t.capture(`${dir}/charge-postcard-mid.png`,{x:r.x,y:r.y+r.height-120,width:r.width,height:120})
  await wait(1300)
  const end=await t.run(clipQ('.postcard-progress .ui-charge'))
  await t.capture(`${dir}/charge-postcard-end.png`,{x:r.x,y:r.y+r.height-120,width:r.width,height:120})
  const node=await t.run(`window.__pc=document.querySelector('.postcard-progress .ui-charge');true`)
  // Hovering list cards must not replay it.
  const c=await t.run(`(()=>{const b=document.querySelectorAll('.grid-card')[5].getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`)
  await t.mouse('mouseMoved',c.x,c.y,{button:'none'});await wait(200);await t.mouse('mouseMoved',700,500,{button:'none'});await wait(200)
  const kept=await t.run(`document.querySelector('.postcard-progress .ui-charge')===window.__pc`)
  await t.run(`app.chooseGrid('${HARBOR}');true`);await wait(150)
  const replay=await t.run(`({fresh:document.querySelector('.postcard-progress .ui-charge')!==window.__pc,clip:getComputedStyle(document.querySelector('.postcard-progress .ui-charge')).clipPath})`)
  const title=await t.run(clipQ('.progress-line .ui-charge'))
  return {mid,end,kept,replay,title,pass:mid.anim==='ui-charge'&&end.clip!==mid.clip&&kept&&replay.fresh&&!!title}
})

// --- 3. Boarding-pass loading + 5. geography hover in 3D -------------------
for(const [w,h] of SIZES){
  await check(`loading-pass-${w}x${h}`,async()=>{
    await t.size(w,h);await t.navigate(BASE);await t.run(`app.enterIsland();true`);await wait(4500)
    await t.run(`app.chooseGrid('${HARBOR}');app.enterGridById('${HARBOR}');true`)
    const seen=[];let shot=0
    for(let i=0;i<140;i++){
      await wait(150)
      const l=await t.run(`(()=>{const l=document.querySelector('.scene-loading');if(!l)return null;const c=l.querySelector('.scene-loading-card').getBoundingClientRect();return{stage:l.querySelector('.scene-loading-progress span')?.textContent,label:l.querySelector('.scene-loading-stage')?.textContent,kicker:l.querySelector('.scene-loading-kicker')?.innerText,from:l.querySelector('.pass-port b')?.textContent,to:l.querySelector('.pass-port.is-dest b')?.textContent,no:l.querySelector('.pass-no')?.textContent,h2:l.querySelector('h2')?.textContent,next:l.querySelector('.scene-loading-next')?.textContent,cx:Math.round(c.x+c.width/2),cy:Math.round(c.y+c.height/2),width:Math.round(c.width),fits:c.left>=0&&c.right<=innerWidth&&c.bottom<=innerHeight,stubBorder:getComputedStyle(l.querySelector('.pass-stub')).borderLeftStyle}})()`)
      if(!l)break
      if(!seen.find(s=>s.stage===l.stage))seen.push(l)
      if(shot<3&&(i===3||l.stage==='3 / 6'&&shot<2||l.stage==='5 / 6'&&shot<3)){shot++;await t.capture(`${dir}/loading-${w}x${h}-${shot}.png`)}
    }
    const ready=await t.run(`app.sceneCanvas.loadView.status`)
    const f=seen[0]||{}
    return {seen,ready,pass:seen.length>=2&&f.kicker?.includes('BOARDING PASS')&&f.from==='小琉球'&&f.to==='白沙港埠'&&/^\d+$/.test(f.no||'')&&f.h2==='正在前往小琉球'&&seen.every(s=>s.fits&&Math.abs(s.cx-w/2)<=2)&&f.stubBorder==='dashed'}
  })
  await check(`geo-hover-3d-${w}x${h}`,async()=>{
    for(let i=0;i<60&&!(await t.run(`!!document.querySelector('.grid-scene-card .geo-accordion-toggle')`));i++)await wait(500)
    await wait(600)
    const q=`(()=>{const b=document.querySelector('.grid-scene-card .geo-accordion-toggle'),s=getComputedStyle(b),r=b.getBoundingClientRect();return{radius:s.borderRadius,bg:s.backgroundColor,color:s.color,w:Math.round(r.width),h:Math.round(r.height),svg:getComputedStyle(b.querySelector('svg')).transform,expanded:b.getAttribute('aria-expanded')}})()`
    const card=await t.rect('.grid-scene-card'),clip={x:card.x-12,y:card.y-12,width:card.width+24,height:Math.min(card.height+160,h-card.y+12)}
    const normal=await t.run(q)
    await t.hover('.grid-scene-card .geo-accordion-toggle');await wait(350)
    const hover=await t.run(q);await t.capture(`${dir}/geo-hover-${w}x${h}.png`,clip)
    await t.click('.grid-scene-card .geo-accordion-toggle');await wait(500)
    const open=await t.run(q)
    const card2=await t.rect('.grid-scene-card');await t.capture(`${dir}/geo-open-${w}x${h}.png`,{x:card2.x-12,y:card2.y-12,width:card2.width+24,height:Math.min(card2.height+24,h-card2.y+12)})
    await t.click('.grid-scene-card .geo-accordion-toggle');await wait(450)
    const closed=await t.run(q)
    await t.mouse('mouseMoved',w/2,h/2,{button:'none'})
    return {normal,hover,open,closed,pass:hover.radius==='0px'&&hover.bg!==normal.bg&&hover.w===normal.w&&hover.h===normal.h&&open.expanded==='true'&&closed.expanded==='false'}
  })
}

// --- Reduced motion: final values at once ---------------------------------
await check('reduced-motion',async()=>{
  await t.size(1440,900);await t.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await t.navigate(BASE);await wait(120)
  const home=await t.run(clipQ('.last-visit-card .ui-charge'))
  await t.run(`app.enterIsland();true`);await wait(5000)
  await t.run(`app.chooseGrid('${REEF}');true`);await wait(80)
  const card=await t.run(clipQ('.postcard-progress .ui-charge'))
  await t.hover('.last-visit-card').catch(()=>{})
  await t.run(`app.chooseGrid('${HARBOR}');app.enterGridById('${HARBOR}');true`);await wait(1200)
  const plane=await t.run(`(()=>{const b=document.querySelector('.route-plane-body');return b?getComputedStyle(b).animationName:null})()`)
  await t.capture(`${dir}/reduced-motion-loading.png`)
  await t.send('Emulation.setEmulatedMedia',{features:[]})
  return {home,card,plane,pass:home.anim==='none'&&/none|inset\(0(px)?( 0(px)?)*\)/.test(home.clip)&&card.anim==='none'&&plane==='none'}
})

const errors=t.errors??[]
await t.close()
writeJSON(`${dir}/polish-qa.json`,{date:new Date().toISOString(),base:BASE,checks,errors})
console.log(checks.filter(c=>c.pass).length+'/'+checks.length,'pass; errors',errors.length)
