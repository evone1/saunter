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
 await snap('start')
 await run(`(()=>{
 const b=sc.fleet.bikes.find(b=>b.id==='${out.bikes[0].id}')
 window.b=b

 sc.cameraYaw=sc.followYaw=b.yaw+Math.PI+.65
 return true})()`)
 out.contact=await run('sc.fleet.parkedAt(b.x,b.z)')
 assert(out.contact)
 await snap('park')
 await tap('r')
 out.on=await state();save()
 assert.equal(out.on.mode,'scooter')
 await run('sc.followYaw=sc.cameraYaw=b.yaw+1.6;true')
 await snap('side')
 await run('sc.followYaw=sc.cameraYaw=b.yaw+.6;true')
 await snap('front')
 await key('w');await wait(1200)
 out.moving=await state();await key('d');await wait(400)
 out.turn=await state()
 out.parts=await run(`({yaw:b.yaw,spin:b.spin,roll:b.root.rotation.z,steer:b.root.getObjectByName("Steering").quaternion.toArray(),lod:b.lod})`)
 await tap('r')
 assert.equal((await state()).mode,'scooter')
 await key('d',false);await key('w',false)
 await snap('ride')
 await key(' ');await wait(1200);await key(' ',false)
 out.stop=await state();await tap('r');out.off=await state();save()
 await snap('off')
 assert(out.moving.speedMps>0&&out.stop.speedMps===0&&out.off.mode==='walk')
 assert(Math.abs(out.turn.headingRad-out.moving.headingRad)>.01&&Math.abs(out.parts.roll)>.01&&Math.abs(out.parts.spin)>.01)
 await key('w');await wait(550);await key('w',false)
 out.walk=await state()
 await run('sc.debugPlaceGridPlayer(b.x+Math.cos(b.yaw),-b.z+Math.sin(b.yaw));true')
 await tap('r')
 out.remount=await state();save()
 if(out.remount.mode==='scooter'){
   await key('w')
   await wait(6500)
   out.wall=await run('({state:sc.fleet.getState(),block:sc.gridBlockReason([b.x,-b.z]),next:[.58,.7,.8,1].map(d=>sc.gridBlockReason([b.x+d*Math.sin(b.yaw),-b.z-d*Math.cos(b.yaw)]))})')
   await key('w',false);await key(' ');await wait(1500);await key(' ',false)
   await key('x');await wait(900);out.reverse=await state();await key('x',false)
   await key(' ');await wait(600);await key(' ',false);await tap('r')
 }
 out.later=await state();save()
 if(out.later.mode==='walk'){
   out.lod=[]
   for(const id of ['parking-547243761','parking-940496175','parking-685714321','port-terminal']){
     const sample=await run(`(()=>{
       const o=sc.fleet.bikes.find(b=>b.id==='${id}')
       if(!o)return 'missing'
       for(const a of [0,1,2,3,4,5])if(sc.debugPlaceGridPlayer(o.x+2*Math.sin(a),-o.z-2*Math.cos(a))==='PLACED'){
         sc.cameraYaw=sc.followYaw=a
         return true
       }
       return false
     })()`)
     await wait(1600)
     out.lod.push({id,sample,visible:await run('sc.fleet.bikes.filter(b=>b.lod>=0).map(b=>[b.id,b.lod])')})
     if(id==='parking-547243761')await snap('parking')
   }
 }
 assert(out.later.mode==='walk'&&out.reverse.speedMps<0)
 assert(out.lod.every(v=>v.sample===true&&v.visible.some(([id,lod])=>id===v.id&&lod===0)))
 await run('document.querySelector(".grid-view-switch button:first-child").click();true')
 await wait(900)
 out.overview=await run('sc.fleet.bikes.filter(o=>o.lod>=0).length')
 await run('document.querySelector(".grid-view-switch button:last-child").click();true')
 await wait(1000)
 out.back=await state()
 await run('document.querySelector(".grid-scene-back").click();true')
 await until('!sc.islandGeneration',30000)
 out.exit=await run('({fleet:!!sc.fleet,groupAttached:!!b.root.parent,memory:sc.renderer.info.memory})')
 assert(!out.exit.fleet&&!out.exit.groupAttached)
 console.log(out.parts,out.exit)
}finally{save();await tab.close()}
