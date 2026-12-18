import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const root='artifacts/phase04c/04c-f/perf/'
const configs={official:'',tile:'?phase04b=tile&phase04c-stream=off',stream:'?phase04b=tile&phase04c-stream=on&phase04e=on'}
const args=process.argv.slice(2),duration=Number(process.env.WALK_SECONDS??60)
const key=(tab,down)=>tab.send('Input.dispatchKeyEvent',{type:down?'rawKeyDown':'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
export async function enter(tab,cold,query,tile='3826-E186000-N2472000',samePage=false){
  await tab.send('Network.setCacheDisabled',{cacheDisabled:cold})
  if(!samePage)await tab.navigate(BASE+query)
  await tab.run(`performance.clearMeasures();window.enterAt=performance.now();app.enterGridById('${tile}');true`)
  await tab.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000,40)
  await tab.run("document.querySelector('.grid-view-switch button:last-child').click();true")
  await tab.until('!!sc.player&&app.sceneCanvas.loadView.status==="ready"',30000,30)
  await tab.run("sc.resetMovement();window.startPoint=sc.player.position.toArray();true")
  await key(tab,true)
  await tab.until('sc.animationState==="walk"&&sc.player.position.distanceToSquared({x:startPoint[0],y:startPoint[1],z:startPoint[2]})>.00001',5000,15)
  const result=await tab.run(`(()=>{
    const g=sc.islandGeneration,r=sc.renderer,gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {cold:${cold},firstMovement:performance.now()-enterAt,spawn:startPoint,stats:g.phase04b?.stats,stream:!!g.streaming,
      gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),resolution:[r.domElement.width,r.domElement.height],quality:g.oceanStats().quality,
      marks:Object.fromEntries(Object.entries(window.__saunterLoad.marks).map(([k,v])=>[k,v-enterAt])),
      stages:performance.getEntriesByType('measure').filter(x=>x.name.startsWith('saunter:')).map(x=>[x.name.slice(8),x.startTime-enterAt,x.duration])}
  })()`)
  await key(tab,false)
  return result
}
export async function route(tab,run,ends=[[633,619],[617,629]]){
  const placed=await tab.run(`sc.resetMovement();sc.cameraYaw=Math.atan2(16,10);sc.debugPlaceGridPlayer(${ends[0]})`)
  assert.equal(placed,'PLACED')
  await wait(1000)
  if(run){await key(tab,true);await wait(35);await key(tab,false);await wait(45)}
  await key(tab,true)
  try{
    return await tab.run(`(${(async (seconds,ends)=>{
      const sc=window.sc,g=sc.islandGeneration,r=sc.renderer,s=g.streaming
      const raf=()=>new Promise(requestAnimationFrame),frames=[],trace=[],p=sc.player.position
      const ids=s?.index.chunks.flatMap(c=>c.buildings)??[]
      const proxy=g.root.getObjectByName('SceneChunk massing')
      const near=g.root.getObjectByName('SceneChunk detail')
      const owners=new Map(s?.index.chunks.flatMap(c=>c.buildings.map(id=>[id,c.chunkId]))??[])
      const proxies=new Map(proxy?.children.map(m=>[m.name,m])??[])
      let target=ends[1],turns=0,crossings=0,walk=0,run=0,maxCalls=0,duplicates=0,distance=0,calls=0,tris=0
      let t=await raf(),start=t,x=p.x,n=-p.z
      while(t-start<seconds*1000){
        if(Math.hypot(p.x-target[0],-p.z-target[1])<.25){
          target=target===ends[1]?ends[0]:ends[1];turns++
        }
        sc.cameraYaw=Math.atan2(p.x-target[0],target[1]+p.z)
        const now=await raf()
        frames.push(now-t);t=now
        if(Math.floor(x/125)!==Math.floor(p.x/125))crossings++
        if(Math.floor(n/125)!==Math.floor(-p.z/125))crossings++
        distance+=Math.hypot(p.x-x,-p.z-n);x=p.x;n=-p.z
        walk+=Number(sc.animationState==='walk');run+=Number(sc.animationState==='run')
        calls+=r.info.render.calls;tris+=r.info.render.triangles;maxCalls=Math.max(maxCalls,r.info.render.calls)
        if(s){
          const attached=new Set(near.children.filter(o=>o.visible).map(o=>o.name.slice(7)))
          for(let i=0;i<100;i++){
            const id=ids[(i+frames.length*100)%ids.length]
            const owner=owners.get(id),detail=attached.has(owner),mass=proxies.get(owner).visible
            if(detail===mass||detail!==(s.visibleRepresentation(id)==='near'))duplicates++
          }
        }
        if(!trace.length||t-start-trace.at(-1).ms>=1000)trace.push({ms:t-start,x,n,state:sc.animationState,stats:s?.stats(),...r.info.memory})
      }
      const sorted=[...frames].sort((a,b)=>a-b),count=frames.length,tail=sorted.slice(-Math.ceil(count*.01))
      return {frames,trace,walk,run,crossings,distance,turns,duplicates,checks:ids.length?100*count:0,
        fps:1000*count/(t-start),avg:(t-start)/count,low:1000*tail.length/tail.reduce((a,b)=>a+b),
        p95:sorted[Math.ceil(.95*count)-1],p99:sorted[Math.ceil(.99*count)-1],max:sorted.at(-1),
        long:frames.filter(x=>x>50).length,calls:calls/count,maxCalls,triangles:tris/count,...r.info.memory}
    }).toString()})(${duration},${JSON.stringify(ends)})`)
  }finally{await key(tab,false)}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)for(let round=1;round<=(duration===60?3:1);round++){
  const order=['official','tile','stream']
  order.push(...order.splice(0,round-1))
  for(const name of order){
    if(args.length&&!args.includes(name))continue
    const file=root+(duration===60?'':'probe-')+round+'-'+name+'.json'
    if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file)).complete)continue
    const tab=await openTab({width:1440,height:900})
    const data={round,name,errors:tab.errors}
    const save=()=>writeJSON(file,data)
    try{
      data.cold=await enter(tab,true,configs[name]);save()
      console.log(name,round,'cold',data.cold.firstMovement)
      assert.equal(data.cold.stream,name==='stream')
      assert.match(data.cold.gpu,/880M.*D3D11/)
      assert.deepEqual(data.cold.resolution,[1440,900])
      assert.equal(data.cold.quality,'balanced')
      // Enable normal browser caching and prime the same assets before the warm entry.
      await tab.send('Network.setCacheDisabled',{cacheDisabled:false})
      await tab.run('document.querySelector(".grid-scene-back").click();true')
      await tab.until('!sc.islandGeneration',20000)
      await wait(500)
      if(duration===60){
        await tab.navigate(BASE+configs[name])
        await tab.run("app.enterGridById('3826-E186000-N2472000');true")
        await tab.until('window.__saunterLoad?.status==="ready"',180000)
      }
      data.warm=await enter(tab,false,configs[name]);save()
      await tab.until('!!window.__saunterLoad.marks.backgroundComplete&&(!sc.islandGeneration.streaming||sc.islandGeneration.streaming.progress().settled)',180000)
      data.background=await tab.run('window.__saunterLoad.marks.backgroundComplete-enterAt')
      await tab.send('HeapProfiler.collectGarbage')
      data.heap=(await tab.send('Runtime.getHeapUsage')).usedSize
      data.ready=await tab.run('({stats:sc.islandGeneration.streaming?.stats(),...sc.renderer.info.memory})')
      for(const mode of (name==='stream'?['walk','run']:['walk'])){
        data[mode]=await route(tab,mode==='run');save()
        const m=data[mode]
        console.log(name,round,mode,m.fps,m.distance,m.crossings,m.walk,m.run,m.duplicates)
      }
      data.chunks=await tab.run('({events:sc.islandGeneration.streaming?.events,worker:sc.islandGeneration.chunkTimings})')
      await tab.run('document.querySelector(".grid-scene-back").click();true')
      await wait(1800)
      data.unload=await tab.run('({...sc.renderer.info.memory,attached:!!sc.scene.getObjectByName("SceneChunk detail")})')
      data.complete=true;save()
      await wait(250)
    }catch(e){data.error=String(e).slice(0,500);save();throw e}
    finally{await tab.close()}
    if(duration!==60)break
  }
}