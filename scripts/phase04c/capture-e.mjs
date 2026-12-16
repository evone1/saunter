import fs from 'node:fs'
import {openTab, BASE, wait} from '../phase04a/cdp.mjs'
import {POSES} from '../phase04b/poses.mjs'

const label=process.argv[2]??'after'
const out='artifacts/phase04c/04c-e/'+label
fs.mkdirSync(out,{recursive:true})
const poses={...POSES,
  beam:{cam:[638,614,3.8],tgt:[635,608,4.4],fov:33},
  door:{cam:[638,614,1.7],tgt:[634,606,2],fov:39},
  tiles:{cam:[640,617,11],tgt:[635,605,5.5],fov:32},
  brick:{cam:[646,600,2],tgt:[637,596,2.4],fov:31},
  lane:{cam:[655,606,1.7],tgt:[636,618,2.1],fov:55},
  distant:{cam:[850,865,90],tgt:[632,600,2],fov:21},
}
const tab=await openTab({width:1440,height:900})
try{
  await tab.navigate(BASE+'?phase04b=pilot'+(label==='before'?'':'&phase04e=on'))
  await tab.until('!!document.querySelector("#app")?.__vue_app__',60000)
  await tab.run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;app.enterGridById("3826-E186000-N2472000");true')
  await tab.until('!!sc.islandGeneration?.phase04b&&!!sc.activeTraveler&&!!document.querySelector(".grid-view-switch")',180000)
  await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await wait(12000)
  const meta={stats:await tab.run('sc.islandGeneration.phase04b.stats'),poses:{},errors:tab.errors}
  for(const [name,pose] of Object.entries(poses)){
    const info=await tab.run(`(${(pose=>{
      const g=sc.islandGeneration,c=sc.camera,r=sc.renderer
      cancelAnimationFrame(sc.frame)
      const point=([x,n,y])=>[x,g.height(x,n)+y,-n]
      c.fov=pose.fov;c.updateProjectionMatrix()
      c.position.set(...point(pose.cam));c.lookAt(...point(pose.tgt));c.updateMatrixWorld()
      g.update(18,c,false);r.render(sc.scene,c)
      const group=sc.scene.getObjectByName('Phase 04B modular architecture')
      return {camera:c.position.toArray(),q:c.quaternion.toArray(),fov:c.fov,time:18,
        lights:sc.scene.children.filter(o=>o.isLight).map(o=>[o.intensity,o.color.getHex(),...o.position.toArray()]),
        size:[r.domElement.width,r.domElement.height],lod:group.children.filter(x=>x.visible).map(x=>x.name),
        materials:group.children.find(x=>x.visible).children.map(x=>x.material.name)}
    }).toString()})(${JSON.stringify(pose)})`)
    await tab.capture(out+'/'+name+'.png')
    meta.poses[name]=info
    fs.writeFileSync(out+'/meta.json',JSON.stringify(meta,null,2))
    console.log(name)
  }
}finally{await tab.close()}
