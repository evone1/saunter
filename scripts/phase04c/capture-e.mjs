import fs from 'node:fs'
import {openTab, BASE, wait} from '../phase04a/cdp.mjs'
import {POSES} from '../phase04b/poses.mjs'

const label=process.argv[2]??'after'
const out='artifacts/phase04c/04c-e/'+label
fs.mkdirSync(out,{recursive:true})
const poses={...POSES,
  fascia:{cam:[641,616,3.6],tgt:[639.2,611.5,4.06],fov:22},
  mainBeam:{cam:[636,602.3,2.7],tgt:[634.5,599.2,4.55],fov:35},
  entrance:{cam:[635.8,602.5,1.7],tgt:[633.3,596.8,2.1],fov:45},
  ridge:{cam:[638,604,10.5],tgt:[631,592,7.8],fov:35},
  sidewall:{cam:[637.8,601,2.3],tgt:[636,597,2.7],fov:50},
  windows:{cam:[614,636,3],tgt:[600,624,6.7],fov:24},
  lane2:{cam:[639,615,1.7],tgt:[621,627,2],fov:55},
  lane3:{cam:[622,626,1.7],tgt:[605,637,2],fov:55},
  beam:{cam:[638,614,3.8],tgt:[635,608,4.4],fov:33},
  door:{cam:[638,614,1.7],tgt:[634,606,2],fov:39},
  tiles:{cam:[640,617,11],tgt:[635,605,5.5],fov:32},
  brick:{cam:[646,600,2],tgt:[637,596,2.4],fov:31},
  lane:{cam:[655,606,1.7],tgt:[636,618,2.1],fov:55},
  distant:{cam:[850,865,90],tgt:[632,600,2],fov:21},
}
const tab=await openTab({width:1440,height:900})
try{
  await tab.navigate(BASE+'?phase04b=pilot'+(label.startsWith('before')?'':'&phase04e=on'))
  await tab.until('!!document.querySelector("#app")?.__vue_app__',60000)
  await tab.run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;app.enterGridById("3826-E186000-N2472000");true')
  await tab.until('!!sc.islandGeneration?.phase04b&&!!sc.activeTraveler&&!!document.querySelector(".grid-view-switch")',180000)
  await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await wait(12000)
  const meta={stats:await tab.run('sc.islandGeneration.phase04b.stats'),poses:{},errors:tab.errors,
    paving:await tab.run('sc.islandGeneration.root.getObjectByName("DEM surface clipped to the GIS land polygon").material.userData.forecourt'),
    pilot:await tab.run('sc.islandGeneration.structure.buildings.filter(b=>sc.islandGeneration.phase04b.recipes.has(b.id)).map(({id,ring,base})=>({id,ring,base}))')}
  meta.player=await tab.run('sc.debugPlaceGridPlayer(639,615)')
  await tab.run('sc.resetMovement();sc.cameraYaw=Math.atan2(17,11);true')
  await wait(1200)
  await tab.capture(out+'/traveler.jpg')
  await tab.run('sc.player.visible=false;true')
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
    await tab.capture(out+'/'+name+'.jpg')
    meta.poses[name]=info
    fs.writeFileSync(out+'/meta.json',JSON.stringify(meta,null,2))
    console.log(name)
    if(label==='final'&&['temple-front-high','distant','ridge'].includes(name)){
      const debug=name==='ridge'?'uv':name==='distant'?'lod':'material'
      await tab.run(`(${(debug=>{
        const group=sc.scene.getObjectByName('Phase 04B modular architecture')
        const originals=[]
        group.traverseVisible(o=>{
          if(!o.isMesh)return
          const m=o.material.clone()
          originals.push([o,o.material])
          const index=originals.length
          m.onBeforeCompile=shader=>{
            const code=debug==='uv'&&m.map?'vec3(fract(vMapUv),.35)':debug==='lod'?'vec3(.95,.38,.04)':
              'vec3('+[.17,.47,.73].map(x=>((index*x)%1).toFixed(3)).join(',')+')'
            shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight='+code+';\n#include <opaque_fragment>')
          }
          m.customProgramCacheKey=()=>debug+index
          o.material=m
        })
        sc.renderer.render(sc.scene,sc.camera)
        for(const [o,m] of originals){o.material.dispose();o.material=m}
        return true
      }).toString()})(${JSON.stringify(debug)})`)
      await tab.capture(out+'/debug-'+debug+'.jpg')
    }
  }
}finally{await tab.close()}
