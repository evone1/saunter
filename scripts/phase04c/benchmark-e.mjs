// Run serially with no other captures or builds. Persist each view before continuing.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,BASE,wait} from '../phase04a/cdp.mjs'
import {POSES} from '../phase04b/poses.mjs'

const out='artifacts/phase04c/04c-e/perf'
fs.mkdirSync(out,{recursive:true})
const order=['before','painted','painted','before']
for(const [i,label] of order.entries()){
  const file=out+'/'+(i+1)+'-'+label+'.json'
  if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file)).complete)continue
  const tab=await openTab({width:1440,height:900})
  const sample={label,views:{},errors:tab.errors}
  const save=()=>fs.writeFileSync(file,JSON.stringify(sample,null,1))
  try{
    await tab.navigate(BASE+'?phase04b=pilot'+(label==='painted'?'&phase04e=on':''))
    const start=Date.now()
    await tab.run('app.enterGridById("3826-E186000-N2472000");true')
    await tab.until('!!sc.islandGeneration?.phase04b&&!!sc.activeTraveler&&!!document.querySelector(".grid-view-switch")',180000)
    sample.explorableMs=Date.now()-start
    await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await wait(12000)
    sample.env=await tab.run(`(()=>{
      const r=sc.renderer,gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
      return {gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),resolution:[r.domElement.width,r.domElement.height],
        stats:sc.islandGeneration.phase04b.stats,ocean:sc.islandGeneration.oceanStats().quality,
        painted:!!sc.scene.getObjectByName('Phase 04B near:ridge')}
    })()`)
    save()
    assert.equal(sample.env.painted,label==='painted')
    assert.equal(sample.env.stats.buildings,35)
    assert.deepEqual(sample.env.resolution,[1440,900])
    assert.match(sample.env.gpu,/880M.*D3D11/)
    const placed=await tab.run('sc.resetMovement();sc.cameraYaw=Math.atan2(16,9);sc.debugPlaceGridPlayer(655,606)')
    assert.equal(placed,'PLACED')
    await wait(900)
    for(const name of ['walk','temple-front','street-third','temple-block','roofline']){
      const walk=name==='walk'
      if(walk)await tab.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
      const v=await tab.run(`(${(async pose=>{
        const g=sc.islandGeneration,c=sc.camera,r=sc.renderer
        if(pose){
          cancelAnimationFrame(sc.frame)
          sc.player.visible=false
          c.fov=pose.fov;c.updateProjectionMatrix()
          const point=([x,n,y])=>[x,g.height(x,n)+y,-n]
          c.position.set(...point(pose.cam));c.lookAt(...point(pose.tgt))
        }
        const tick=()=>new Promise(requestAnimationFrame)
        const render=()=>{if(pose){g.update(18,c,false);r.render(sc.scene,c)}}
        let t=await tick(),warm=t
        while(t-warm<1500){render();t=await tick()}
        const start=t,from=sc.player.position.toArray(),frames=[]
        let calls=0,triangles=0,moving=0
        while(t-start<(pose?6000:15000)){
          render()
          const now=await tick()
          frames.push(now-t);t=now
          calls+=r.info.render.calls;triangles+=r.info.render.triangles
          if(sc.animationState==='walk')moving++
        }
        const n=frames.length,s=[...frames].sort((a,b)=>a-b),worst=s.slice(-Math.ceil(n*.01))
        const avgMs=(t-start)/n
        return {from,to:sc.player.position.toArray(),moving,n,avgMs,fps:1000/avgMs,
          low1:1000*worst.length/worst.reduce((a,b)=>a+b),p95:s[Math.ceil(n*.95)-1],p99:s[Math.ceil(n*.99)-1],
          max:s.at(-1),calls:calls/n,triangles:triangles/n,...r.info.memory,frames}
      }).toString()})(${JSON.stringify(POSES[name]??null)})`)
      if(walk)await tab.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
      sample.views[name]=v
      save()
      console.log(i,label,name,v.fps,v.moving,v.n)
    }
    await tab.run('document.querySelector(".grid-scene-back")?.click();true')
    await wait(4000)
    sample.unload=await tab.run(`({...sc.renderer.info.memory,attached:!!sc.scene.getObjectByName('Phase 04B modular architecture')})`)
    sample.complete=true
    save()
  }finally{await tab.close()}
}
