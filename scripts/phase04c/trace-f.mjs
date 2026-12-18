import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const root=process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'
const configs={official:'',tile:'?phase04b=tile&phase04c-stream=off',stream:'?phase04b=tile&phase04c-stream=on&phase04e=on'}
const args=process.argv.slice(2),duration=Number(process.env.WALK_SECONDS??60)
const key=(tab,down)=>tab.send('Input.dispatchKeyEvent',{type:down?'rawKeyDown':'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
async function enter(tab,cold,query){
  await tab.send('Network.setCacheDisabled',{cacheDisabled:cold})
  await tab.navigate(BASE+query)
  await tab.run(`window.ops=[];window.frames=[];
  const gl=sc.renderer.getContext()
  for(const method of ['texImage2D','texSubImage2D','bufferData','compileShader','linkProgram','getProgramParameter']){
    const fn=gl[method]
    gl[method]=function(...args){const a=performance.now();try{return fn.apply(this,args)}finally{const dt=performance.now()-a;if(dt>.05)ops.push([method,a,dt])}}
  }
  const observe=(t)=>{frames.push([t,performance.now(),sc.islandGeneration?.streaming?.stats().loaded]);requestAnimationFrame(observe)}
  requestAnimationFrame(observe);performance.mark('F-start');performance.clearMeasures();window.enterAt=performance.now();app.enterGridById('3826-E186000-N2472000');true`)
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

const tab=await openTab(),name=process.argv[2]||'baseline',events=[]
try{
  const done=new Promise(ok=>tab.on('Tracing.tracingComplete',ok))
  tab.on('Tracing.dataCollected',p=>{for(const e of p.value)if(e.name==='F-start'||e.dur>=1000)events.push([e.name,e.ts,e.dur,e.pid,e.tid])})
  await tab.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,v8,gpu,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'})
  await tab.send('Profiler.enable');await tab.send('Profiler.start')
  const load=await enter(tab,true,configs.stream)
  const {profile}=await tab.send('Profiler.stop')
  const counts={}
  for(const n of profile.nodes){const k=n.callFrame.functionName||'(anon)';counts[k]=(counts[k]||0)+n.hitCount}
  const top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,50)
  await key(tab,false)
  await tab.run('sc.debugPlaceGridPlayer(639,615);true')
  await wait(16000)
  await key(tab,true);await wait(8000);await key(tab,false)
  await tab.send('Tracing.end');await done
  const data=await tab.run(`({ops,frames,enterAt,events:sc.islandGeneration.streaming.events,stats:sc.islandGeneration.streaming.stats(),resources:performance.getEntriesByType('resource').filter(r=>r.startTime>=enterAt).map(r=>[r.name.split('/').pop().split('?')[0],r.startTime-enterAt,r.duration,r.transferSize]),marks:window.__saunterLoad.marks,stages:performance.getEntriesByType('measure').map(x=>[x.name,x.startTime-enterAt,x.duration])})`)
  const mark=events.find(e=>e[0]==='F-start')
  const trace=mark?events.filter(e=>e[3]===mark[3]&&e[4]===mark[4]&&e[1]>=mark[1]).map(e=>[e[0],(e[1]-mark[1])/1000,e[2]/1000]):[]
  writeJSON(root+name+'.json',{load,top,...data,trace,errors:tab.errors})
  console.log(load.firstMovement,top.slice(0,10),trace.length)
}finally{await tab.close()}
