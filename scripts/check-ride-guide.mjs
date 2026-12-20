import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(process.env.SAUNTER_CDP_PORT,'9254')
const dir='artifacts/phase05cd/'+process.argv[2]+'/'
assert(!fs.existsSync(dir)&&/^[\w-]+$/.test(process.argv[2]))
const tab=await openTab(),{run,until}=tab
const out={errors:tab.errors}
const save=()=>writeJSON(dir+'audit.json',out)
const snap=async name=>{await wait(350);await tab.capture(dir+name+'.jpg')}
const key=async (key,down=true)=>tab.send('Input.dispatchKeyEvent',{type:down?'rawKeyDown':'keyUp',key,code:key===' '?'Space':'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)})
const tap=async k=>{await key(k);await key(k,false);await wait(200)}
const state=()=>run('sc.fleet.getState()')
try{
 await tab.navigate('http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal&phase05a=on&phase05c=on')
 await run('app.enterGridById("3826-E186000-N2472000");true')
 await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
 await run('document.querySelector(".grid-view-switch button:last-child").click();true')
 await until('sc.fleet?.bikes.some(b=>b.lod===0)',30000)
 await wait(2000)
 out.start=await state()
 out.bikes=await run('sc.fleet.bikes.map(({id,x,z,yaw,lod})=>({id,x,z,yaw,lod,d:Math.hypot(x-sc.player.position.x,z-sc.player.position.z)})).sort((a,b)=>a.d-b.d)')
 save()
 const click=sel=>run("document.querySelector("+JSON.stringify('.ride-guide '+sel)+").click();true")
 await until("sc.guide?.ui.ready&&document.querySelector('.ride-guide')!==null",30000)
 await click('.handle')
 await snap('open')
 const search=async txt=>{
   await run(`(()=>{const e=document.querySelector('.ride-guide input');e.focus();e.value=${JSON.stringify(txt)};e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
   await wait(200)
   await click('.results button')
   await wait(250)
 }
 const read=()=>run(`(()=>{const u=sc.guide.ui,s=u.state;return {mode:u.mode,active:u.active,auto:u.auto,paused:u.paused,warning:u.warning,note:u.note,arrived:u.arrived,lead:u.lead,travel:s?.traveledM,remaining:s?.remainingM,reroutes:u.reroutes,walkLeg:s?.route?.walkLeg?.distanceM,status:s?.status,vehicle:sc.fleet.getState()}})()`)
 await search('城隍廟')
 out.walk=await read();await snap('walk')
 await click('.details .row:last-child button')
 await wait(500);out.walking=await read();await click('.details .row:last-child button:last-child')
 await tap('r')
 await search(process.argv[3]||'澎坊')
 out.preview=await read()
 await snap('preview')
 await click('.details .row:last-child button:nth-child(2)')
 await wait(1300)
 out.driving=await read()
 await click('.details .row:last-child button:first-child');await wait(500)
 out.pause=await read()
 await click('.details .row:last-child button:first-child')
 await run(`(()=>{
  let prev=performance.now()
  window.trace=[]
  const root=sc.fleet.riding.root,hip=sc.activeTraveler.vrm.humanoid.getRawBoneNode('hips')
  const point=hip.position.clone()
  window.routeMesh=sc.scene.getObjectByName('05C • route')
  window.monitor={minWidth:Infinity,roadClasses:[],positionLag:0,wrongMode:0}
  const route=sc.guide.ui.state.route
  const ways=new Set(route.segments.map(o=>o.wayId))
  monitor.roadClasses=[...new Set(route.segments.map(o=>o.roadClass))]
  for(const road of sc.islandGeneration.structure.segments)if(ways.has(Number(road.id.split(':')[0])))monitor.minWidth=Math.min(monitor.minWidth,road.width)
  function sample(){
    const v=sc.fleet.getState(),t=performance.now(),r=sc.renderer.info.render
    trace.push([+(t-prev).toFixed(3),v.east,v.north,v.speedMps,r.calls,r.triangles])
    const hipPos=root.worldToLocal(hip.getWorldPosition(point))
    const u=sc.guide.ui
    const lag=Math.hypot(u.position[0]-186000-v.east,u.position[1]-2472000-v.north)
    monitor.positionLag=Math.max(monitor.positionLag,lag)
    if(u.mode!==v.mode)monitor.wrongMode++
    trace[trace.length-1].push(...hipPos.toArray(),...sc.camera.position.toArray(),sc.player.position.distanceTo(root.position),routeMesh.children[0]?.geometry.drawRange.start)
    prev=t
    if(sc.guide.ui.auto&&trace.length<16000)requestAnimationFrame(sample)
  }
  sample();return true
 })()`)
 await wait(900);await snap('auto')
 out.trip=[]
 for(let i=0;i<150;i++){
   await wait(800)
   const a=await read()
   out.trip.push(a);save()
   if(i===15)await snap('road')
   if(!a.auto)break
 }
 await snap('end')
 out.check=await run(`({...monitor,auto:sc.guide.ui.auto,drawCount:routeMesh.children[0]?.geometry.drawRange.count,header:document.querySelector('.ride-guide .handle').innerText,blocked:sc.gridBlockReason([sc.player.position.x,-sc.player.position.z])})`)
 if(out.trip.at(-1).arrived&&out.trip.at(-1).walkLeg){
   await tap('r');await wait(650);out.transfer=await read()
   await snap('walk-leg')
 }
 out.roads=await run('Object.keys(app.state.gridRoadVisits["3826-E186000-N2472000"]||{}).length')
 out.frames=await run('window.trace')
 const times=out.frames.map(f=>f[0]).sort((a,b)=>a-b),mean=a=>a.reduce((s,n)=>s+n,0)/a.length
 out.stats={fps:1000/mean(times),low:1000/mean(times.slice(-Math.ceil(times.length*.01))),p95:times[Math.ceil(.95*times.length)-1],p99:times[Math.ceil(.99*times.length)-1],max:times.at(-1),seconds:mean(times)*times.length/1000}
 save()
 assert(out.check.wrongMode===0&&out.check.positionLag<2&&out.check.drawCount===0&&!out.check.blocked&&!out.check.auto)
 assert(out.frames.every(f=>f[12]<.0001)&&out.trip.at(-1).vehicle.speedMps===0)
 assert(out.walking.active&&out.driving.auto&&out.pause.paused&&out.trip.at(-1).arrived)
 if(out.trip.at(-1).walkLeg)assert.equal(out.transfer.mode,'walk')
 console.log(out.trip.at(-1))
}finally{save();await tab.close()}
