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
 await tab.navigate('http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal&phase05a=on')
 await run('app.enterGridById("3826-E186000-N2472000");true')
 await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
 await run('document.querySelector(".grid-view-switch button:last-child").click();true')
 await until('sc.fleet?.bikes.some(b=>b.lod===0)',30000)
 await wait(2000)
 out.start=await state()
 out.bikes=await run('sc.fleet.bikes.map(({id,x,z,yaw,lod})=>({id,x,z,yaw,lod,d:Math.hypot(x-sc.player.position.x,z-sc.player.position.z)})).sort((a,b)=>a.d-b.d)')
 save()
 await tap('r')
 await until('!!sc.fleet.riding',5000)
 await run(`(()=>{
 const v=sc.activeTraveler.vrm,h=v.humanoid,b=sc.fleet.riding,p=sc.player,V=p.position.constructor
 window.samples=[]
 function tick(){
 const r=b.root,local=o=>r.worldToLocal(o.getWorldPosition(new V())).toArray()
 samples.push({t:performance.now(),speed:sc.fleet.getState().speedMps,xyz:p.position.toArray(),q:p.quaternion.toArray(),mesh:[...new Set(v.scene.children.filter(c=>c.isSkinnedMesh).map(m=>m.visible))],seat:local(r.getObjectByName('SeatCenter')),bones:['hips','head','leftHand','leftFoot','rightHand','rightFoot'].map(n=>local(h.getRawBoneNode(n))),norm:local(h.getNormalizedBoneNode('hips')),root:v.scene.position.toArray(),cam:sc.camera.position.toArray(),pixel:h.getRawBoneNode('head').getWorldPosition(new V()).project(sc.camera).toArray()})
 if(samples.length<1500)requestAnimationFrame(tick)
 }
 tick();return true})()`)
 await wait(1200);await key('w');await wait(700);await key('d');await wait(1500);await key('d',false);await key('a');await wait(650);await key('a',false);await key('w',false);await key(' ');await wait(1200);await key(' ',false)
 await wait(1600)
 out.frames=await run('samples')
 await snap('mounted')
}finally{save();await tab.close()}
