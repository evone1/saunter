// Focused diagnostic, independent of the formal uninstrumented 60 s measurements.
import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const root=(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/')
const t=await openTab({width:1440,height:900})
try{
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run("app.enterGridById('3826-E186000-N2472000');true")
  await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
  await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await t.until('!!sc.islandGeneration?.streaming&&!!sc.player')
  await t.run('sc.debugPlaceGridPlayer(633,619);sc.cameraYaw=Math.atan2(16,10);true')
  await t.until('!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
  await wait(1200)
  await t.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
  const events=[]
  const done=new Promise(ok=>t.on('Tracing.tracingComplete',ok))
  t.on('Tracing.dataCollected',p=>{for(const e of p.value)if(e.name==='F2' || e.dur>500)events.push([e.name,e.ts,e.dur,e.pid,e.tid])})
  await t.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,v8,gpu,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'})
  const sample=await t.run(`(async()=>{
    const r=sc.renderer,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const frame=()=>new Promise(requestAnimationFrame)
    const rows=[],pending=[],p=sc.player.position
    const render=r.render,original=sc.islandGeneration.update
    let update=0,last=0,disjoint=0,target=[617,629]
    const start=performance.now()
    performance.mark('F2')
    sc.islandGeneration.update=function(...args){
      const a=performance.now()
      try{return original.apply(this,args)}finally{update=performance.now()-a}
    }
    const poll=()=>{
      if(!ext)return
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
        disjoint++
        for(const {q} of pending)gl.deleteQuery(q)
        pending.length=0
      }
      while(pending.length&&gl.getQueryParameter(pending[0].q,gl.QUERY_RESULT_AVAILABLE)){
        const {q,row}=pending.shift()
        const ns=gl.getQueryParameter(q,gl.QUERY_RESULT)
        if(ns>0&&Number.isFinite(ns)&&ns<1e9)row.gpu=ns/1e6
        gl.deleteQuery(q)
      }
    }
    r.render=function(...args){
      if(args[0]!==sc.scene)return render.apply(this,args)
      poll()
      const q=ext&&pending.length<12?gl.createQuery():null
      if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      const a=performance.now()
      const row={at:a-start,interval:last?a-last:0,update,loaded:sc.islandGeneration.streaming.stats().loaded}
      last=a
      try{return render.apply(this,args)}finally{
        row.render=performance.now()-a
        if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push({q,row})}
        rows.push(row)
      }
    }
    try{
      while(performance.now()-start<16000){
        if(Math.hypot(p.x-target[0],-p.z-target[1])<.25)target=target[0]===617?[633,619]:[617,629]
        sc.cameraYaw=Math.atan2(p.x-target[0],target[1]+p.z)
        await frame()
      }
    }finally{r.render=render;sc.islandGeneration.update=original}
    for(let i=0;i<30&&pending.length;i++){await frame();poll()}
    pending.forEach(({q})=>gl.deleteQuery(q))
    return {rows,extension:!!ext,disjoint,stats:sc.islandGeneration.streaming.stats()}
  })()`)
  await t.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
  await t.send('Tracing.end');await done
  const mark=events.find(e=>e[0]==='F2')
  sample.trace=mark?events.filter(e=>e[1]>=mark[1]&&e[3]===mark[3]&&e[4]===mark[4]).map(e=>[e[0],(e[1]-mark[1])/1000,e[2]/1000]):[]
  sample.errors=t.errors
  writeJSON(root+'gpu.json',sample)
  console.log('gpu',sample.extension,sample.rows.length,sample.rows.filter(x=>x.gpu).length,sample.disjoint)
}finally{await t.close()}
