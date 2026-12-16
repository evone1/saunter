import { openTab, wait } from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
await t.navigate()
await t.run('app.enterIsland();true');await t.until('sc.islandLoad.status==="ready"',30000)
await t.run('app.enterGridById("3826-E186000-N2472000");true');await t.until('sc.loadView.status==="ready"',120000);await wait(800)
await t.run(`app.openPoi('osm:node:3938771517');true`);await wait(300)
await t.click('.trip-picker-trigger');await wait(300)
await t.click('.trip-picker-create');await wait(700)
console.log(await t.run(`({tab:app.state.activeTab,exp:JSON.stringify(app.expandedJournalGroups),creating:app.creatingTrip,dest:app.tripDraft.destinationId,forms:document.querySelectorAll('.trip-editor').length,inputRect:JSON.stringify(document.querySelector('.trip-editor input')?.getBoundingClientRect())})`))
await t.capture('artifacts/ui-refinement/probe/trip-create.png')
// walk mode markers
await t.run('app.journal=false;app.gridViewMode="walk";true');await wait(4000)
for(let i=0;i<4;i++){
  const m=await t.run(`[...document.querySelectorAll('.poi-marker')].map(b=>{const e=b.querySelector('.poi-emblem');const r=e.getBoundingClientRect();return{n:b.getAttribute('aria-label'),x:Math.round(r.x),y:Math.round(r.y),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.poi-marker')===b}})`)
  console.log(i,JSON.stringify(m))
  // rotate camera with a drag on the canvas
  await t.mouse('mouseMoved',900,500,{button:'none'});await t.mouse('mousePressed',900,500);for(let k=1;k<=10;k++){await t.mouse('mouseMoved',900-k*25,500);await wait(16)}await t.mouse('mouseReleased',650,500);await wait(1200)
}
await t.close()
