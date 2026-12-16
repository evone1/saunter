import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,BASE,wait} from '../phase04a/cdp.mjs'

const out='artifacts/phase04c/04c-e'
for(const fallback of [false,true]){
  const tab=await openTab({width:1440,height:900})
  try{
    if(fallback){
      await tab.send('Network.setCacheDisabled',{cacheDisabled:true})
      await tab.send('Network.setBlockedURLs',{urls:['*p04-tex-temple-brick-v1/base-color.webp*']})
    }
    await tab.navigate(BASE+'?phase04b=pilot&phase04e=on')
    await tab.run('app.enterGridById("3826-E186000-N2472000");true')
    await tab.until('!!sc.islandGeneration?.phase04b&&!!sc.activeTraveler',180000)
    await tab.until('!!document.querySelector(".grid-view-switch")',120000)
    await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await wait(7000)
    const result=await tab.run(`(()=>{
      const g=sc.islandGeneration,c=sc.camera,r=sc.renderer
      cancelAnimationFrame(sc.frame)
      const mesh=g.root.getObjectByName('Phase 04B near:beam')
      const info={stats:g.phase04b.stats,hasBeam:!!mesh,ocean:g.oceanStats().quality,
        paving:!!g.root.getObjectByName('DEM surface clipped to the GIS land polygon').material.userData.forecourt}
      if(!mesh)return info
      const p=mesh.geometry.attributes.position
      // Find the northern long face of the pavilion beam, away from the hall.
      let best=Infinity
      for(let i=0;i<p.count;i+=6){
        const a=c.position.clone().fromBufferAttribute(p,i),b=c.position.clone().fromBufferAttribute(p,i+2)
        const center=a.add(b).multiplyScalar(.5)
        if(center.z>=best)continue
        best=center.z
        const axis=b.fromBufferAttribute(p,i+1).sub(a.fromBufferAttribute(p,i)).normalize()
        const normal=axis.clone().cross(c.up)
        if(normal.z>0)normal.negate()
        center.addScaledVector(axis,1.3)
        c.position.copy(center).addScaledVector(normal,2.6)
        c.position.y-=.36
        c.lookAt(center)
      }
      c.fov=19;c.updateProjectionMatrix();c.updateMatrixWorld()
      g.update(18,c,false);r.render(sc.scene,c)
      return {...info,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,time:18}
    })()`)
    if(!fallback)await tab.capture(out+'/final/beam-detail.jpg')
    fs.writeFileSync(out+'/'+(fallback?'fallback':'detail')+'.json',JSON.stringify({...result,errors:tab.errors.map(x=>JSON.stringify(x).slice(0,220))},null,2))
    assert.equal(result.stats.failed,0)
    assert.equal(result.stats.buildings,35)
    assert.equal(result.hasBeam,!fallback)
    assert.equal(result.paving,!fallback)
    assert.equal(result.ocean,'balanced')
  }finally{await tab.close()}
}
