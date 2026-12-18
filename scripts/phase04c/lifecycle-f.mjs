import assert from 'node:assert/strict'
import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const dir=(process.env.F_NEXT?(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'):'artifacts/phase04c/04c-f/')
const tab=await openTab({width:1440,height:900})
const {run,until,send}=tab
const report={samples:[],cancel:[],errors:tab.errors}
const save=()=>writeJSON(dir+'lifecycle.json',report)
const harbor='3826-E186000-N2472000',reef='3826-E184000-N2469000'
const stream='?phase04b=tile&phase04c-stream=on&phase04e=on'
async function enter(tile=harbor){
  await run(`app.enterGridById('${tile}');true`)
  await until(`sc.islandGeneration?.manifest.tileId==='${tile}'&&window.__saunterLoad?.status==='ready'&&!!document.querySelector('.grid-view-switch')`,180000)
  await run("document.querySelector('.grid-view-switch button:last-child').click();true")
  await until("!!sc.islandGeneration?.streaming&&!!sc.player",10000)
}
async function place(x,n){
  const reason=await run(`sc.resetMovement();sc.cameraYaw=Math.atan2(-7,-18);sc.debugPlaceGridPlayer(${x},${n})`)
  assert.equal(reason,'PLACED')
  await wait(400)
}
async function settle(){
  await until(`sc.islandGeneration.streaming.progress().settled&&sc.islandGeneration.streaming.stats().retiring===0`,60000)
  await wait(3300)
  await until('sc.islandGeneration.streaming.stats().retiring===0&&sc.islandGeneration.streaming.progress().settled',60000)
}
async function sample(label){
  await send('HeapProfiler.collectGarbage')
  const data=await run(`(async()=>{
    const g=sc.islandGeneration,s=g.streaming,r=sc.renderer
    const detail=g.root.getObjectByName('SceneChunk detail')
    const hashes={}
    for(const o of detail.children.filter(o=>o.visible)){
      const bytes=o.children.map(m=>new Uint8Array(m.geometry.attributes.position.array.buffer))
      const buffer=new Uint8Array(bytes.reduce((n,b)=>n+b.length,0))
      let offset=0
      for(const b of bytes){buffer.set(b,offset);offset+=b.length}
      hashes[o.name]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))).map(v=>v.toString(16).padStart(2,'0')).join('')
    }
    return {hashes,stats:s.stats(),states:s.states(),position:sc.player.position.toArray(),memory:{...r.info.memory},
      calls:r.info.render.calls,triangles:r.info.render.triangles,progress:s.progress()}
  })()`)
  report.samples.push({label,...data,heap:(await send('Runtime.getHeapUsage')).usedSize})
  console.log(label,data.stats.loaded,data.memory,data.stats.failed)
  save()
}
try{
  if(process.env.F_NEXT)await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.chunkWorkers={created:0,terminated:0,requested:0,replied:0}
    window.Worker=class extends Worker{
      constructor(...args){
        super(...args)
        this.chunk=String(args[0]).includes('geometry.worker')
        if(this.chunk){
          chunkWorkers.created++
          this.addEventListener('message',()=>chunkWorkers.replied++)
        }
      }
      postMessage(...args){if(this.chunk)chunkWorkers.requested++;return super.postMessage(...args)}
      terminate(){if(this.chunk)chunkWorkers.terminated++;return super.terminate()}
    }
  `})
  await tab.navigate(BASE+stream)
  report.coldHome=await run('({...sc.renderer.info.memory})')
  await enter()
  await wait(3500)
  await run('document.querySelector(".grid-scene-back").click();true')
  await wait(3000)
  report.initial=await run('({...sc.renderer.info.memory})')
  await enter()
  await place(639,615)
  await until('!!window.__saunterLoad.marks.backgroundComplete',180000)
  await settle()
  report.rays=await run(`(()=>{
    const g=sc.islandGeneration,ray=new sc.travelerGroundRay.constructor()
    let tested=0,mismatch=0,maxError=0
    ray.ray.direction.set(0,-1,0)
    for(const mesh of g.surfaces.filter(o=>o.geometry.boundsTree)){
      for(let i=0;i<72;i++){
        const seg=g.structure.segments[(i*17)%g.structure.segments.length]
        ray.ray.origin.set((seg.a[0]+seg.b[0])/2,200,-(seg.a[1]+seg.b[1])/2)
        const a=[],b=[]
        mesh.raycast(ray,a)
        Object.getPrototypeOf(mesh).raycast.call(mesh,ray,b)
        tested++
        if(a.length!==b.length){mismatch++;continue}
        if(a.length)maxError=Math.max(maxError,Math.abs(Math.min(...a.map(x=>x.distance))-Math.min(...b.map(x=>x.distance))))
      }
    }
    return {tested,mismatch,maxError}
  })()`)
  // Warm Three.js frustum-dependent GPU allocations with the same round trip.
  await sample('first-view')
  await tab.capture(dir+'temple.jpg')
  const far=await run(`(()=>{
    const g=sc.islandGeneration
    for(const seg of g.structure.segments){
      const x=(seg.a[0]+seg.b[0])/2,n=(seg.a[1]+seg.b[1])/2
      if(Math.hypot(x-639,n-615)>470&&!sc.gridBlockReason([x,n]))return [x,n]
    }
  })()`)
  assert(far)
  await place(...far);await settle()
  await place(639,615);await settle();await sample('temple-0')
  for(let i=1;i<=3;i++){
    await place(...far);await settle();await sample('away-'+i)
    await place(639,615);await settle();await sample('temple-'+i)
  }
  const s=report.samples.filter(r=>r.label.startsWith('temple'))
  report.hashMatches=s.slice(1).map(x=>Object.keys(s[0].hashes).every(k=>s[0].hashes[k]===x.hashes[k]))
  await tab.key(' ','Space')
  await wait(250)
  report.jump=await run('({state:sc.animationState,airborne:sc.airborne})')
  await wait(900)
  await run("document.querySelector('.grid-view-switch button:first-child').click();true")
  await wait(4200);await sample('overview')
  await tab.capture(dir+'overview.jpg')
  await run("document.querySelector('.grid-view-switch button:last-child').click();true")
  await settle();await sample('walk-again')
  report.events=await run('sc.islandGeneration.streaming.events')
  report.jobs=await run('sc.islandGeneration.chunkTimings')
  save()
  for(let i=0;i<(process.env.F_NEXT?15:5);i++){
    const target=i%2===0?reef:harbor
    await run("window.prior=sc.islandGeneration;true")
    await run("document.querySelector('.grid-view-switch button:first-child').click();true")
    await wait(3400)
    await run("document.querySelector('.grid-view-switch button:last-child').click();true")
    await until('prior.streaming.stats().building===1',15000,20)
    await enter(target)
    report.cancel.push(await run(`({workerCounts:window.chunkWorkers,oldAttached:!!prior.root.parent,oldStats:prior.streaming.stats(),
      oldMeshes:prior.root.getObjectByName('SceneChunk detail')?.children.length,current:sc.islandGeneration.manifest.tileId})`))
    save()
  }
  await run('window.prior=null;document.querySelector(".grid-scene-back").click();true')
  await wait(3000)
  report.exit=await run('({workerCounts:window.chunkWorkers,...sc.renderer.info.memory,attached:!!sc.scene.getObjectByName("SceneChunk detail")})')
  save()
}finally{save();await tab.close()}