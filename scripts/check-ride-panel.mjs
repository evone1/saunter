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
 const rect=async()=>run(`(()=>{
 const a=document.querySelector('.ride-guide').getBoundingClientRect()
 const b=document.querySelector('.grid-scene-card').getBoundingClientRect()
 return [a.left,a.top,a.right,a.bottom,b.right,b.bottom,innerWidth,innerHeight,Math.max(0,Math.min(b.right,a.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(b.bottom,a.bottom)-Math.max(a.top,b.top))]
 })()`)
 const view=()=>run('[sc.cameraYaw,sc.cameraPitch,sc.cameraDistance,sc.player.position.x,sc.player.position.z,document.querySelector(".ride-guide canvas").toDataURL().length]')
 out.idle=await view()
 const c=await tab.rect('.ride-guide canvas')
 const mouse=(type,x=0,y=0)=>tab.send('Input.dispatchMouseEvent',{type,x:c.x+c.width/2+x,y:c.y+c.height/2+y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,...(type==='mouseWheel'?{deltaX:0,deltaY:-150}:{})})
 await mouse('mousePressed');await mouse('mouseMoved',40,38);await mouse('mouseReleased',40,38);await wait(300);out.pan=await view()
 await mouse('mouseWheel');await wait(350);out.zoom=await view()
 await click('.tools button:last-child');await wait(240);out.locate=await view()
 await run('document.querySelector(".ride-guide input").focus();true')
 await key('w');await wait(550);await key('w',false);out.typing=await view()
 await search('城隍廟')
 out.layouts=[]
 for(const [w,h] of [[1440,900],[1024,768],[390,844],[1440,900]]){
   await tab.size(w,h,false,true);await wait(600);out.layouts.push(await rect())
   await snap('view-'+w)
 }
 await click('.details .row:last-child button')
 await wait(300)
 out.walk=await read()
 // A test-only placement to exercise off-route notification; never used by the pilot.
 out.probe=await run(`(()=>{for(const o of sc.fleet.bikes.filter(b=>b.id.includes('parking')))for(const a of [0,1,2,3]){
 if(sc.debugPlaceGridPlayer(o.x+2*Math.sin(a),-o.z-2*Math.cos(a))==='PLACED')return o.id
 }})()`)
 await wait(1200);out.lost=await read()
 await wait(5200);out.replanned=await read()
 await click('.details .row:last-child button:last-child')
 out.cancelled=await read()
 save()
 await run(`(()=>{const b=sc.fleet.bikes[0];return sc.debugPlaceGridPlayer(b.x+Math.cos(b.yaw),-b.z+Math.sin(b.yaw))})()`)
 await wait(600);await tap('r')
 await search('澎坊')
 await click('.details .row:last-child button:nth-child(2)');await wait(1000)
 await click('.handle');await wait(320)
 out.collapsed=await read()
 await tap('a');out.takeover=await read()
 await click('.handle');await click('.details .row:last-child button:last-child')
 await run('document.querySelector(".grid-scene-back").click();true')
 await until('!sc.islandGeneration',30000)
 out.exit=await run('[!!sc.guide,!!sc.fleet,!!document.querySelector(".ride-guide")]')
 save()
 assert(out.layouts.every(r=>!r.at(-1)))
 for(const k of ['pan','zoom','typing','locate'])assert.deepEqual(out[k].slice(0,5),out.idle.slice(0,5))
 assert(out.pan[5]!==out.idle[5]&&out.pan[5]!==out.zoom[5])
 assert(out.lost.status==='off-route'&&out.replanned.reroutes>0&&!out.cancelled.active&&out.collapsed.auto&&!out.takeover.auto&&out.exit.every(v=>!v))
}finally{save();await tab.close()}
