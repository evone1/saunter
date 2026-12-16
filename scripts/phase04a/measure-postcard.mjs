// Phase 04A UI tune: measure the postcard column collapsed vs expanded at several sizes.
// Usage: node scripts/phase04a/measure-postcard.mjs [tag]
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'
const tag=process.argv[2]??'probe'
const tiles=['3826-E183000-N2469000','3826-E186000-N2472000','3826-E185000-N2471000']
const t=await openTab({width:1440,height:900})
await t.navigate(BASE);await t.run(`app.enterIsland();true`);await t.until('sc.islandLoad.status==="ready"',30000);await wait(600)
const q=`(()=>{const c=document.querySelector('.island-side-column'),card=document.querySelector('.postcard-shell'),img=document.querySelector('.postcard-art'),cs=getComputedStyle(c),r=card.getBoundingClientRect(),cr=c.getBoundingClientRect();return{column:{top:Math.round(cr.top),bottom:Math.round(cr.bottom),height:Math.round(cr.height),clientW:c.clientWidth,offsetW:c.offsetWidth,scrollH:c.scrollHeight,clientH:c.clientHeight,overflowY:cs.overflowY,maxHeight:cs.maxHeight},card:{left:Math.round(r.left),top:Math.round(r.top),width:+r.width.toFixed(1),height:Math.round(r.height),bottom:Math.round(r.bottom)},img:+img.getBoundingClientRect().width.toFixed(1),title:getComputedStyle(document.querySelector('.postcard-title>span')).fontSize,scrollbar:c.offsetWidth-c.clientWidth,viewport:innerHeight}})()`
const out=[]
for(const [w,h] of [[1920,1080],[1440,900],[1366,768],[1280,720]]){
  await t.size(w,h);await wait(900)
  for(const id of tiles){
    await t.run(`app.chooseGrid('${id}');true`);await wait(500)
    const closed=await t.run(q)
    await t.click('.postcard-geo .geo-accordion-toggle');await wait(500)
    const open=await t.run(q)
    if(tag!=='probe'&&id===tiles[0])await t.capture(`artifacts/phase04a/tune/${tag}-postcard-open-${w}x${h}.png`)
    await t.click('.postcard-geo .geo-accordion-toggle');await wait(450)
    if(tag!=='probe'&&id===tiles[0])await t.capture(`artifacts/phase04a/tune/${tag}-postcard-closed-${w}x${h}.png`)
    out.push({size:`${w}x${h}`,tile:id,closed,open,sameWidth:closed.card.width===open.card.width&&closed.img===open.img,scrollbarOpen:open.scrollbar>0,cardFits:open.card.bottom<=h})
  }
}
writeJSON(`artifacts/phase04a/tune/postcard-${tag}.json`,out)
for(const r of out)console.log(r.size,r.tile.slice(5,20),'w',r.closed.card.width,'->',r.open.card.width,'img',r.closed.img,'->',r.open.img,'h',r.closed.card.height,'->',r.open.card.height,'bottom',r.open.card.bottom,'/',r.closed.viewport,'col',r.open.column.top,r.open.column.bottom,'scrollH',r.open.column.scrollH,'clientH',r.open.column.clientH,'sb',r.open.scrollbar,r.open.column.overflowY,r.open.column.maxHeight)
await t.close()
