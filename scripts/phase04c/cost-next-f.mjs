import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const pilot=process.argv[2]==='d2'
const focus=pilot?undefined:process.argv[2]
if(focus)assert(['split','whole','reuse'].includes(focus))
const dir=pilot?'artifacts/phase04d/d2-sync/isolated-cost/':focus?'artifacts/phase04c/04c-f-final/close/'+focus+'/':(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'cost/':'artifacts/phase04c/04c-f-next/cost/')
const tiles=fs.readdirSync('public/assets/phase04/chunks').filter(f=>f.endsWith('.json')).sort().reverse()
for(const f of tiles){
  if((pilot||focus)&&!f.startsWith('3826-E186000-N2472000'))continue
  const path=dir+f,tile=f.slice(0,-5)
  if(fs.existsSync(path)&&JSON.parse(fs.readFileSync(path)).complete)continue
  const t=await openTab({width:1440,height:900})
  const data={tile,painted:tile==='3826-E186000-N2472000',errors:t.errors,rows:[]}
  const save=()=>writeJSON(path,data)
  try{
    await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on'+(pilot?'&phase04d=pilot':'')+(focus==='split'?'&close-buffers=on':''))
    await t.run("app.enterGridById('"+tile+"');true")
    await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
    await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await t.until('!!sc.islandGeneration.streaming&&!!window.__saunterLoad.marks.backgroundComplete',180000)
    // Return to massing first so no previously drawn detail can bias buffer timings.
    await t.run('document.querySelector(".grid-view-switch button:first-child").click();true')
    await t.until('sc.islandGeneration.root.getObjectByName("SceneChunk detail").children.length===0',30000)
    const chunks=await t.run(`(()=>{
      cancelAnimationFrame(sc.frame)
      const g=sc.islandGeneration,s=g.streaming,r=sc.renderer,camera=sc.camera,scene=sc.scene
      const detail=g.root.getObjectByName('SceneChunk detail'),mass=g.root.getObjectByName('SceneChunk massing')
      const gl=r.getContext(),fn=gl.bufferData
      let bytes=0,cpu=0
      gl.bufferData=function(...args){
        const t=performance.now()
        const out=fn.apply(this,args)
        cpu+=performance.now()-t;bytes+=args[1]?.byteLength??0
        return out
      }
      // Count shared texture residency once per tile as well as referenced bytes per chunk.
      const tileTextures=new Map()
      window.textureTotals=()=>({count:tileTextures.size,estimatedBytes:[...tileTextures.values()].reduce((a,b)=>a+b,0)})
      const lights=[]
      scene.traverse(o=>{if(o.isLight)lights.push(o)})
      const measure=(target,draw)=>{
        const geometries=new Set(),maps=new Set(),materials=new Set(),meshes=[]
        let triangles=0,geometryBytes=0,textureBytesEstimate=0
        target.traverse(m=>{
          if(!m.isMesh)return
          geometries.add(m.geometry);materials.add(m.material)
          meshes.push(m)
          for(const v of Object.values(m.material))if(v?.isTexture)maps.add(v)
        })
        for(const geo of geometries){
          triangles+=(geo.index??geo.attributes.position).count/3
          for(const a of Object.values(geo.attributes))geometryBytes+=a.array.byteLength
          geometryBytes+=geo.index?.array.byteLength??0
        }
        for(const m of maps)textureBytesEstimate+=(m.image?.width||0)*(m.image?.height||0)*4*(m.generateMipmaps?4/3:1)
        for(const m of maps)tileTextures.set(m.uuid,Math.round((m.image?.width||0)*(m.image?.height||0)*4*(m.generateMipmaps?4/3:1)))
        const stats={triangles,drawCalls:meshes.length,geometries:geometries.size,materials:materials.size,textures:maps.size,geometryBytes,textureBytesEstimate:Math.round(textureBytesEstimate)}
        if(draw){
          const old=[camera,...lights,...meshes].map(o=>[o,o.layers.mask,o.frustumCulled])
          for(const [o] of old){o.layers.set(27);o.frustumCulled=false}
          bytes=cpu=0
          try{
            const start=performance.now()
            r.render(scene,camera)
            Object.assign(stats,{isolatedRenderCpuMs:performance.now()-start,rendererCalls:r.info.render.calls,bufferUploadCpuMs:cpu,bufferUploadBytes:bytes})
          }finally{for(const [o,mask,cull] of old){o.layers.mask=mask;o.frustumCulled=cull}}
        }
        return stats
      }
      window.costs={}
      window.tick=()=>{
        s.update({position:pos,velocity:[0,0],overview:false,frameMs:16},performance.now()/1000)
        for(const o of detail.children){
          const id=o.name.slice(7)
          if(!o.visible||costs[id])continue
          const event=s.events.findLast(e=>e.id===id&&e.event==='ready'),job=g.chunkTimings.findLast(e=>e.id===id)
          const ch=s.index.chunks.find(c=>c.chunkId===id)
          const center=ch.visualBoundsLocal
          o.userData.setLod?.((center[0]+center[2])/2,(center[1]+center[3])/2)
          const near=measure(o,true),proxy=measure(mass.getObjectByName(id),false)
          const limits=s.index.budgets.chunk
          const local={...o.userData.lod}
          o.userData.setLod?.(1e6,1e6)
          const distant={...o.userData.lod}
          costs[id]={id,local,distant,buildings:ch.buildings.length,estimate:ch.estimate,near,massing:proxy,workerMs:job.workerMs,failed:job.failed,mainMs:event.cpu,readyMs:event.ms,prep:o.userData.prep,
            over:{triangles:near.triangles>limits.triangles,drawCalls:near.drawCalls>limits.drawCalls,workerBuild:job.workerMs>limits.buildMs,wall: event.ms>limits.buildMs}}
          break
        }
        requestAnimationFrame(tick)
      }
      return s.index.chunks
    })()`)
    data.budget=await t.run('sc.islandGeneration.streaming.index.budgets')
    let start=true
    const targets=focus?chunks.filter(x=>x.chunkId==='3826-c125-E186125-N2472750'):chunks
    for(const ch of targets){
      if(data.rows.some(x=>x.id===ch.chunkId))continue
      const [x,y,X,Y]=ch.visualBoundsLocal
      await t.run('window.pos='+JSON.stringify([(x+X)/2,(y+Y)/2])+(start?';tick()':'')+';true')
      start=false
      await t.until('!!costs['+JSON.stringify(ch.chunkId)+']',45000)
      data.rows=await t.run('Object.values(costs)')
      save()
    }
    if(pilot)data.modules=await t.run('sc.islandGeneration.pilotBlock.usage')
    data.textures=await t.run('textureTotals()')
    data.events=await t.run('sc.islandGeneration.streaming.events')
    data.complete=(focus?targets.length===1&&targets.every(ch=>data.rows.some(r=>r.id===ch.chunkId)):data.rows.length===chunks.length)&&!data.errors.length&&data.rows.every(x=>x.failed===0)
    save()
    console.log(tile,data.complete,data.rows.length)
    assert(data.complete)
  }catch(e){data.error=String(e).slice(0,250);save();console.error(tile,data.error)}
  finally{await t.close()}
}
