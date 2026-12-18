import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import assert from 'node:assert/strict'
const t=await openTab({width:1440,height:900})
const report={samples:[],errors:t.errors}
const save=()=>writeJSON('artifacts/phase04c/04c-f/coverage.json',report)
try{
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run("app.enterGridById('3826-E186000-N2472000');true")
  await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
  await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await wait(6500)
  // Drive only the planner, independently of legal walking surfaces.
  const chunks=await t.run(`(()=>{
    cancelAnimationFrame(sc.frame)
    window.g=sc.islandGeneration;window.st=g.streaming
    window.seen=new Set()
    window.tick=()=>{
      st.update({position:window.pos,velocity:[0,0],overview:false,frameMs:16},performance.now()/1000)
      for(const [k,v] of Object.entries(st.states()))if(v==='ready')seen.add(k)
      requestAnimationFrame(tick)
    }
    return st.index.chunks.filter(c=>c.buildings.length)
  })()`)
  let started=false
  for(const {chunkId,visualBoundsLocal:[x,y,X,Y]} of chunks){
    if(await t.run('seen.has('+JSON.stringify(chunkId)+')'))continue
    await t.run('window.pos='+JSON.stringify([(x+X)/2,(y+Y)/2])+(started?'':' ;tick()')+';true')
    started=true
    await t.until('seen.has('+JSON.stringify(chunkId)+')||st.progress().failed>0',45000)
    report.samples.push(await t.run('({position:pos,stats:st.stats(),seen:seen.size})'))
    save()
  }
  report.jobs=await t.run('g.chunkTimings')
  report.events=await t.run('st.events')
  report.ids=await t.run('Array.from(seen)')
  report.buildings=new Set(chunks.filter(c=>report.ids.includes(c.chunkId)).flatMap(c=>c.buildings)).size
  assert.equal(report.ids.length,chunks.length)
  assert(report.jobs.every(j=>!j.failed)&&!report.errors.length)
  console.log(report.ids.length,report.buildings)
}finally{save();await t.close()}
