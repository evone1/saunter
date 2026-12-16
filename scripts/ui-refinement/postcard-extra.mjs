import { openTab, wait, writeJSON } from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
await t.navigate();await t.run('app.enterIsland();true');await t.until('sc.islandLoad.status==="ready"',30000)
const out=[]
for(const [w,h] of [[1536,730],[1366,650],[1280,600],[1024,700]]){
  await t.size(w,h);await wait(800)
  for(const id of ['3826-E186000-N2472000','3826-E185000-N2471000']){
    await t.run(`app.chooseGrid('${id}');true`);await wait(400)
    const q=`(()=>{const c=document.querySelector('.island-side-column'),card=document.querySelector('.postcard-shell').getBoundingClientRect();return{w:card.width,sb:c.offsetWidth-c.clientWidth,scroll:c.scrollHeight-c.clientHeight,hScroll:document.documentElement.scrollWidth>innerWidth}})()`
    const closed=await t.run(q);await t.click('.postcard-geo .geo-accordion-toggle');await wait(450);const open=await t.run(q)
    if(id.includes('E185000'))await t.capture(`artifacts/ui-refinement/shots/postcard-open-${w}x${h}.png`)
    await t.click('.postcard-geo .geo-accordion-toggle');await wait(400)
    out.push({size:`${w}x${h}`,id,closed,open,sameWidth:closed.w===open.w})
  }
}
writeJSON('artifacts/ui-refinement/postcard-extra-sizes.json',out)
for(const r of out)console.log(r.size,r.id.slice(5),'w',r.closed.w,'->',r.open.w,'scroll',r.closed.scroll,'->',r.open.scroll,'sb',r.open.sb,'hScroll',r.open.hScroll)
await t.close()
