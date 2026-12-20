import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(process.env.SAUNTER_CDP_PORT,'9254')
const dir='artifacts/phase05a/'+process.argv[2]+'/'
assert(!fs.existsSync(dir)&&/^[\w-]+$/.test(process.argv[2]))
const tab=await openTab(),{run,until}=tab
const out={errors:tab.errors}
const save=()=>writeJSON(dir+'audit.json',out)
const snap=async name=>{await wait(350);await tab.capture(dir+name+'.jpg')}
const key=async (key,down=true)=>tab.send('Input.dispatchKeyEvent',{type:down?'rawKeyDown':'keyUp',key,code:key===' '?'Space':'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)})
const tap=async k=>{await key(k);await key(k,false);await wait(200)}
const state=()=>run('sc.fleet.getState()')
try{
 await tab.navigate('http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal&phase05a=on')
 await run('app.enterGridById("3826-E186000-N2472000");true')
 await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
 await run('document.querySelector(".grid-view-switch button:last-child").click();true')
 await until('sc.fleet?.bikes.some(b=>b.lod===0)',30000)
 await wait(2000)
 out.start=await state()
 out.bikes=await run('sc.fleet.bikes.map(({id,x,z,yaw,lod})=>({id,x,z,yaw,lod,d:Math.hypot(x-sc.player.position.x,z-sc.player.position.z)})).sort((a,b)=>a.d-b.d)')
 save()
 await until('sc.islandGeneration.detailsReady&&sc.islandGeneration.streaming.progress().settled',120000)
 await tap('r')
 out.mount=await state()
 assert.equal(out.mount.mode,'scooter')
 out.before=await run(`(()=>{
   const r=sc.renderer,g=r.getContext()
   const b=sc.fleet.riding
   const x=b.x,z=b.z,s=Math.sin(b.yaw),c=Math.cos(b.yaw)
   const frames=window.rideFrames=[]
   let prev=performance.now(),start=prev,key=''
   function drive(k){
     if(k===key)return
     if(key)window.dispatchEvent(new KeyboardEvent('keyup',{key,code:'Key'+key.toUpperCase()}))
     key=k
     if(k)window.dispatchEvent(new KeyboardEvent('keydown',{key,code:'Key'+key.toUpperCase()}))
   }
   drive('w')
   function sample(){
     const now=performance.now(),t=now-start,dist=(b.x-x)*s+(b.z-z)*c
     frames.push([+(now-prev).toFixed(3),+dist.toFixed(3),+sc.fleet.getState().speedMps.toFixed(2),r.info.render.calls,r.info.render.triangles])
     prev=now
     if(t>=60000){drive('');window.driveDone=true;return}
     if(dist>4)drive('x')
     if(dist<.5)drive('w')
     requestAnimationFrame(sample)
   }
   requestAnimationFrame(sample)
   return {gpu:g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),size:[g.drawingBufferWidth,g.drawingBufferHeight],memory:r.info.memory}
 })()`)
 await until('window.driveDone',90000)
 const frames=await run('rideFrames')
 writeJSON(dir+'frames.json',frames)
 const times=frames.map(f=>f[0]).sort((a,b)=>a-b)
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length
 const q=p=>times[Math.ceil(times.length*p)-1]
 out.stats={count:times.length,seconds:avg(times)*times.length/1000,fps:1000/avg(times),low:1000/avg(times.slice(-Math.ceil(times.length*.01))),mean:avg(times),p95:q(.95),p99:q(.99),max:q(1),moving:frames.filter(f=>Math.abs(f[2])>.1).length,calls:avg(frames.map(f=>f[3])),triangles:avg(frames.map(f=>f[4]))}
 out.end=await run('sc.renderer.info.memory')
 await snap('ride')
 console.log(out.stats)
}finally{save();await tab.close()}
