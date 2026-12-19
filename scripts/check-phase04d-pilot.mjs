import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import {enter,route} from './phase04c/benchmark-f.mjs'
const dir='artifacts/phase04d/d2-sync/'
const base='?phase04b=tile&phase04c-stream=on&phase04e=on'
const path=[[629.2,520.7],[651.2,542.7]]
assert.equal(process.env.SAUNTER_CDP_PORT,'9253')
assert.equal(process.env.SAUNTER_DEV_URL,'http://127.0.0.1:5183/')
const sample=process.argv[2]??'perf'
const tasks=sample==='perf'?['1-base','1-pilot','2-pilot','2-base']:[sample]
for(const id of tasks){
  const file=dir+id+'.json'
  if(fs.existsSync(file))continue
  const tab=await openTab(),pilot=!id.endsWith('base')
  const data={id,path,errors:tab.errors}
  try{
    if(['fallback','context-off','asset-off'].includes(id)){
      await tab.send('Network.enable')
      await tab.send('Network.setBlockedURLs',{urls:[id==='asset-off'?'*temple-bracket-v2.glb*':id==='context-off'?'*context-features.png*':'*pilot-semantics.png*']})
    }
    data.load=await enter(tab,true,base+(pilot?'&phase04d=pilot':''))
    const {run,until}=tab
    await until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
    data.block=await run('!!sc.islandGeneration.pilotBlock')
    assert.equal(data.block,pilot&&id!=='fallback')
    if(data.block){
      data.pilot=await run('(()=>{const p=sc.islandGeneration.pilotBlock;return {width:p.texture.image.width,modules:p.modules,usage:p.usage}})()')
      assert.equal(data.pilot.width,id==='context-off'?400:560)
      assert.equal(data.pilot.modules.length,id==='asset-off'?19:20)
    }
    assert.match(data.load.gpu,/880M.*D3D11/)
    assert.equal(data.load.quality,'balanced')
    assert.deepEqual(data.load.resolution,[1440,900])
    if(sample==='perf'||sample==='diagnostic'){
      data.result=await route(tab,false,path)
      data.stream=await run('sc.islandGeneration.streaming.stats()')
      console.log(id,data.result.fps,data.result.low,data.result.distance)
    }else if(id==='zones'||id==='south'){
      data.views=[]
      for(const [x,n,bearing] of id==='south'?[[632,498,25],[650,495,0]]:[[601,545,48],[639.01,608.92,205.2],[611,631,139],[645,490,0],[607,495,35],[639,631,205]]){
        const placed=await run('sc.resetMovement();sc.cameraYaw=sc.followYaw='+(-bearing*Math.PI/180)+';sc.debugPlaceGridPlayer('+x+','+n+')')
        if(placed!=='PLACED'){data.views.push({x,n,placed});continue}
        await wait(1500)
        await until('sc.islandGeneration.streaming.progress().settled',45000)
        data.views.push(await run('('+async function(){
          const player=sc.player.position.toArray(),frames=[]
          const start=await new Promise(requestAnimationFrame)
          let t=start
          while(t-start<6000){
            const next=await new Promise(requestAnimationFrame)
            const {calls,triangles}=sc.renderer.info.render
            frames.push([next-t,calls,triangles]);t=next
          }
          return {player,frames,fps:frames.length*1000/(t-start),
            calls:frames.reduce((s,r)=>s+r[1],0)/frames.length,triangles:frames.reduce((s,r)=>s+r[2],0)/frames.length}
        }.toString()+')()'))
        writeJSON(file,data)
      }
    }else if(id==='sanmin'){
      await run('sc.resetMovement();sc.debugPlaceGridPlayer(561.5,580.1);sc.cameraYaw=-131.3*Math.PI/180;true')
      await wait(1200)
      const key=type=>tab.send('Input.dispatchKeyEvent',{type,key:'w',code:'KeyW',windowsVirtualKeyCode:87})
      await key('rawKeyDown')
      const start=Date.now()
      data.frames=[]
      try{
        for(let i=0;i<=15;i++){
          await wait(Math.max(0,start+i*2000-Date.now()))
          data.frames.push(await run('[performance.now(),sc.player.position.toArray(),sc.animationState]'))
          await tab.capture(dir+'sanmin/'+i+'.jpg')
        }
      }finally{await key('keyUp')}
    }else if(id==='release'){
      data.live=await run('('+function(){
        const p=sc.islandGeneration.pilotBlock
        window.released=[]
        for(const [name,resource] of Object.entries({surface:p.mesh.geometry,strip:p.track.geometry,
          shader:p.mesh.material,material:p.track.material,mask:p.texture}))
          resource.addEventListener('dispose',()=>released.push(name))
        return {...sc.renderer.info.memory}
      }.toString()+')()')
      await run('document.querySelector(".grid-scene-back").click();true')
      await until('!sc.islandGeneration',20000)
      await wait(3000)
      data.exit=await run('({released,memory:{...sc.renderer.info.memory},cache:sc.debugResidency()})')
      assert.equal(new Set(data.exit.released).size,5)
      assert.equal(data.exit.released.length,5)
    }
  }finally{writeJSON(file,data);await tab.close()}
}
