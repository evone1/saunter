// CDP-only D5 probe. Replay the captured geometry jobs one owner at a time,
// retaining common and mid ranges, using the loaded Kit materials and C5 lighting.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
const root='artifacts/phase04d/d2-sync/'
const ref=JSON.parse(fs.readFileSync(root+'pilot/review.json'))
const dir=root+(process.argv[2]??'lod')+'/'
assert(!fs.existsSync(dir))
assert.equal(process.env.SAUNTER_CDP_PORT,'9253')
const t=await openTab({width:1440,height:900})
const {run,until}=t
const results={errors:t.errors}
try{
  await t.navigate(ref.url)
  await until('typeof app!=="undefined"',30000)
  await run('('+function(){
    window.jobs=new Map()
    const post=Worker.prototype.postMessage
    Worker.prototype.postMessage=function(data,...args){
      if(data?.library)jobs.set(data.inputs[0].recipe.geographicFeatureId,structuredClone(data))
      return post.call(this,data,...args)
    }
    app.enterGridById('3826-E186000-N2472000')
    return true
  }.toString()+')()')
  await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await until('!!sc.player&&!!window.__saunterLoad.marks.backgroundComplete',180000)
  await run('sc.debugPlaceGridPlayer(639.01,608.92);true')
  await wait(2000)
  await until('sc.islandGeneration.streaming.progress().settled',90000)
  results.ids=await run('('+async function(){
    const T=await import('/node_modules/.vite/deps/three.js')
    const g=sc.islandGeneration,detail=g.root.getObjectByName('SceneChunk detail')
    const mass=g.root.getObjectByName('SceneChunk massing')
    const mats=new Map()
    detail.traverse(o=>{if(o.isMesh)mats.set(o.name,o.material)})
    const worker=new Worker('/src/scene/streaming/geometry.worker.ts?worker_file&type=module',{type:'module'})
    const ids=[]
    window.maskGroups=[new T.Group(),new T.Group()]
    window.hideMass=[]
    for(const job of [...jobs.values()]){
      const ch=g.streaming.index.chunks.find(c=>c.buildings.includes(job.inputs[0].recipe.geographicFeatureId))
      if(!ch)throw Error('Owner missing '+job.inputs[0].recipe.geographicFeatureId+' '+JSON.stringify(g.streaming.index.chunks[0].buildings.slice(0,2)))
      const proxy=mass.getObjectByName(ch.chunkId)
      hideMass.push(proxy)
      let start=0
      for(const input of job.inputs){
        const id=input.recipe.geographicFeatureId
        const ring=input.ring.map(p=>new T.Vector2(...p))
        const eligible=!!job.pilotModules[id]
        const size=(eligible?18:6)*ring.length+3*T.ShapeUtils.triangulateShape(ring,[]).length
        const owner=eligible?ids.push(id):0
        const pg=proxy.geometry.clone()
        pg.setDrawRange(start,size)
        start+=size
        const pm=new T.Mesh(pg,proxy.material)
        pm.userData.owner=owner;pm.receiveShadow=true
        maskGroups[0].add(pm)
        if(!eligible){
          maskGroups[1].add(pm.clone())
          continue
        }
        const reply=await new Promise((resolve,reject)=>{
          worker.onmessage=e=>resolve(e.data)
          worker.onerror=e=>reject(Error(e.message))
          worker.postMessage({...job,inputs:[input]})
        })
        if(reply.failed.length)throw Error(id)
        for(const {key,attributes,ranges} of reply.batches){
          const material=mats.get(key)
          if(!material)throw Error('Missing batch '+key)
          const geom=new T.BufferGeometry()
          for(const [name,array] of Object.entries(attributes))geom.setAttribute(name,new T.BufferAttribute(array,name==='uv'?2:3))
          const indices=[]
          for(const [lod,offset,count] of ranges)if(lod<=0)for(let i=offset;i<offset+count;i++)indices.push(i)
          if(!indices.length)continue
          geom.setIndex(indices)
          const mesh=new T.Mesh(geom,material)
          mesh.userData.owner=owner;mesh.receiveShadow=true
          mesh.castShadow=!['glass','dark','window'].includes(key)
          maskGroups[1].add(mesh)
        }
      }
      if(start!==proxy.geometry.attributes.position.count)throw Error('Proxy range mismatch')
    }
    worker.terminate()
    return ids
  }.toString()+')()')
  assert(results.ids.length>0)
  await run('document.querySelector(".grid-view-switch button:first-child").click();true')
  await wait(4000)
  await until('sc.islandGeneration.streaming.progress().settled',90000)
  results.view=await run('('+function(p){
    cancelAnimationFrame(sc.frame)
    const c=sc.camera,r=sc.renderer
    c.position.fromArray(p.position);c.quaternion.fromArray(p.quaternion)
    c.near=p.near;c.far=p.far;c.fov=p.fov;c.updateProjectionMatrix()
    sc.islandGeneration.update(18,c,true)
    for(const m of hideMass)m.visible=false
    window.renderD5=(i,mask)=>{
      const group=maskGroups[i]
      sc.scene.add(group)
      for(const mesh of group.children){
        const id=mesh.userData.owner
        if(!mask||!id)continue
        const original=mesh.material,m=original.clone()
        m.customProgramCacheKey=()=>original.customProgramCacheKey()+'-mask-'+id
        m.onBeforeCompile=(s,r)=>{
          original.onBeforeCompile(s,r)
          const end=s.fragmentShader.lastIndexOf('}')
          s.fragmentShader=s.fragmentShader.slice(0,end)+'gl_FragColor=vec4('+id+'.0,251.,17.,255.)/255.;}'
        }
        mesh.material=m
      }
      r.render(sc.scene,c)
      sc.scene.remove(group)
      return r.domElement.toDataURL('image/png')
    }
    return {projection:c.projectionMatrix.toArray(),position:c.position.toArray(),resolution:[r.domElement.width,r.domElement.height],exposure:r.toneMappingExposure}
  }.toString()+')('+JSON.stringify(ref.records.C5)+')')
  assert.deepEqual(results.view.projection,ref.records.C5.projection)
  assert.deepEqual(results.view.resolution,ref.records.C5.resolution)
  fs.mkdirSync(dir,{recursive:true})
  for(const i of [0,1])for(const mask of [false,true]){
    const png=await run('renderD5('+i+','+mask+')')
    fs.writeFileSync(dir+i+(mask?'-ids':'')+'.png',Buffer.from(png.split(',')[1],'base64'))
  }
}finally{writeJSON(dir+'probe.json',results);await t.close()}
