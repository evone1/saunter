import {enter,route} from './benchmark-f.mjs'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const g3=process.env.F_FINAL==='g3'
const finish=process.argv[2]==='finish'
const dir='artifacts/phase04c/04c-f-final/'+(g3?'g3/':'')+(finish?'finish/':'compare/')
const switches=['f5','f6-geo','f6-metal','f6-trim','f7']
const poses={
  temple:[[638,605,3],[632,596,4],58],
  street:[[614,636,3],[600,624,6.7],24],
  templeMid:[[667,651,24],[632,596,4],24],
  streetMid:[[652,660,19],[600,624,6],18],
  templeFar:[[703,706,60],[632,596,4],22],
  streetFar:[[708,704,45],[600,624,6],18],
}
function render([eye,target,fov]){
  const g=sc.islandGeneration,c=sc.camera,r=sc.renderer
  cancelAnimationFrame(sc.frame)
  sc.player.visible=false
  const point=([x,n,y])=>[x,g.height(x,n)+y,-n]
  c.fov=fov;c.updateProjectionMatrix()
  c.position.set(...point(eye));c.lookAt(...point(target));c.updateMatrixWorld(true)
  g.update(18,c,false);r.render(sc.scene,c)
  const groups=g.root.getObjectByName('SceneChunk detail').children.filter(x=>x.visible)
  return {fixed:{eye:c.position.toArray(),q:c.quaternion.toArray(),fov,time:18,
    lights:sc.scene.children.filter(o=>o.isLight).map(o=>[o.intensity,o.color.getHex(),...o.position.toArray()]),
    size:[r.domElement.width,r.domElement.height]},calls:r.info.render.calls,triangles:r.info.render.triangles,
    detail:groups.map(x=>({name:x.name,lod:x.userData.lod,prep:x.userData.prep,
      cards:x.children.filter(m=>m.visible&&m.material.map?.mipmaps.length).map(m=>[m.material.name,m.material.map.mipmaps.length,m.geometry.drawRange.count])}))}
}
for(const label of (finish?['before','after']:g3?['before','after','g3-parallel','g3-stripes','fallback']:['before','after',...switches])){
  const path=dir+label+'.json'
  if(fs.existsSync(path))continue
  const off=label==='before'?(finish?['g3-finish']:g3?['g3']:switches):['after','fallback'].includes(label)?[]:[label]
  const query='?phase04b=tile&phase04c-stream=on&phase04e=on'+off.map(x=>'&'+x+'=off').join('')
  const t=await openTab()
  try{
    if(label==='fallback')await t.send('Network.setBlockedURLs',{urls:['*p04-atlas-lod-mask-v2*']})
    const load=await enter(t,true,query)
    const settled='!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled'
    await t.until(settled,180000)
    const walk=await route(t,false)
    await t.run('sc.debugPlaceGridPlayer(639,615);sc.resetMovement();true')
    await wait(1400);await t.until(settled,180000)
    const stats=await t.run('sc.islandGeneration.streaming.stats()')
    const images={}
    if(g3){
      const names=await t.run("Array.from(new Set(sc.islandGeneration.root.getObjectByName('SceneChunk detail').children.flatMap(o=>o.children.filter(m=>m.name==='ironwork').map(m=>m.material.map.name))))")
      assert.deepEqual(names,[!finish&&['fallback','before'].includes(label)?'p04-trim-ironwork-v1':'p04-atlas-lod-mask-v2'])
      if(!finish&&['before','after'].includes(label)){
        await t.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
        try{
          for(let i=0;i<8;i++){
            await wait(140)
            images['move'+i]=await t.run('[sc.player.position.toArray(),sc.camera.position.toArray(),sc.animationState]')
            await t.capture(dir+label+'-move'+i+'.jpg')
          }
        }finally{await t.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})}
        await t.run('sc.debugPlaceGridPlayer(639,615);sc.resetMovement();true')
        await wait(1400);await t.until(settled,180000)
      }
    }
    for(const [key,pose] of Object.entries(poses)){
      images[key]=await t.run('('+render.toString()+')('+JSON.stringify(pose)+')')
      if(['before','after'].includes(label))await t.capture(dir+label+'-'+key+'.jpg')
    }
    writeJSON(path,{query,load,walk,stats,images,errors:t.errors})
    console.log(label,load.firstMovement,walk.fps,t.errors.length)
  }finally{await t.close()}
}
const read=label=>JSON.parse(fs.readFileSync(dir+label+'.json')).images
for(const key of Object.keys(poses))assert.deepEqual(read('before')[key].fixed,read('after')[key].fixed)
