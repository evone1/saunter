import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const label=process.argv[2],cycles=Number(process.argv[3]||1)
assert(/^[a-z0-9-]+$/.test(label))
const path='artifacts/daylight-quality/'+label+'.json'
assert(!fs.existsSync(path))
const t=await openTab(),{run,until,send}=t
const report={errors:t.errors,cycles:[]}
const sample=async()=>{
 await send('HeapProfiler.collectGarbage')
 const {usedSize}=await send('Runtime.getHeapUsage')
 return run('({heap:'+usedSize+',...sc.renderer.info.memory,programs:sc.renderer.info.programs?.length,ride:!!sc.fleet,guide:!!sc.guide,models:document.querySelectorAll(".ride-guide").length})')
}
try{
 await t.navigate('http://127.0.0.1:5188/?visit=harbour-terminal&time=15:00')
 for(let i=0;i<cycles;i++){
  await run('app.enterGridById("3826-E186000-N2472000");true')
  await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await until('sc.fleet?.bikes.some(b=>b.lod===0)&&sc.guide?.ui.ready&&sc.islandGeneration.detailsReady',180000)
  await wait(600)
  await t.key('r','KeyR')
  await until('!!sc.fleet.riding',9000)
  const row={on:await sample()}
  if(!i){
   const trace=JSON.parse(fs.readFileSync('artifacts/phase05cd/temple/audit.json')).frames
   const probes=trace.filter((_,i)=>i%6===0).map(([,x,n],i)=>[x,-n,i*.17])
   await run('window.pts='+JSON.stringify(probes)+';true')
   row.runs=[]
   for(let j=0;j<9;j++){
    const result=await run(`(()=>{const f=sc.fleet,ts=performance.now();const hits=pts.map(([x,z,y])=>+f.canPass(x,z,y)).join('');return {hits,ms:performance.now()-ts}})()`)
    row.hits??=result.hits
    assert.equal(result.hits,row.hits)
    row.runs.push(result.ms)
    await wait(100)
   }
  }
  await run('document.querySelector(".grid-scene-back").click();true')
  await until('!sc.islandGeneration&&!sc.fleet&&!sc.guide&&!document.querySelector(".scene-loading")',80000)
  await wait(750);row.off=await sample()
  report.cycles.push(row);writeJSON(path,report)
  console.log(i,row.off)
 }
}finally{await t.close()}
