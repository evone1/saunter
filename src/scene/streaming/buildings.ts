import doorContract from '../../../data-src/phase04/textures/temple-door-v3-contract.json'
import {prepareImage,disposeImage} from './prepare'
import * as THREE from 'three'
import {feature} from './prepare'
import {loadTrims} from './trims'
import {createLevels} from './levels'
import {loadPhase04bProfiles,partyEdges} from '../phase04b'
import {buildRecipe,GENERATOR_ID,type Pt} from '../phase04b/recipe'
import type {BuildInput} from '../phase04b/building'
import type {BuildingRecipe} from '../phase04b/types'
import {loadPaint,paintings} from '../phase04b/paint'
import type {Geography} from '../geography'
import {signedArea,type Structure} from '../structure'
import type {createMaterials} from '../materials'
import type {ChunkBuilder,ResourceHandle,SceneChunkIndex} from './types'
import type {Job,Reply} from './geometry.worker'

type Materials=Awaited<ReturnType<typeof createMaterials>>
export async function loadIndex(tile:string,signal:AbortSignal){
  try{
    const r=await fetch('/assets/phase04/chunks/'+tile+'.json',{signal})
    if(!r.ok)throw Error('Missing index')
    const data=await r.json() as SceneChunkIndex
    if(data.$type!=='SceneChunkIndex'||data.schemaVersion!==1||data.crs!=='EPSG:3826'||data.tileId!==tile||
      data.grid.detailSizeM!==125||data.grid.groupSizeM!==250||!(data.budgets.frame.buildMsMoving>0)||
      !(data.budgets.scene.nearTriangles>0)||!(data.radii.nearUnloadM>data.radii.nearLoadM)||
      !data.chunks.every(c=>c.chunkId&&c.visualBoundsLocal.length===4&&c.visualBoundsLocal.every(Number.isFinite)&&
        c.estimate.triangles>=0&&Array.isArray(c.buildings))||
      new Set(data.chunks.map(c=>c.chunkId)).size!==data.chunks.length)throw Error('Invalid index')
    return data
  }catch(e){if(!signal.aborted)console.warn('SceneChunk index fallback',e)}
}
// The exporter keeps sub-0.05 m² clipped fragments. Mirror buildStructure's
// exclusion only in the runtime view. Any other mismatch still falls back.
export function runtimeIndex(index:SceneChunkIndex,geo:Geography,structure:Structure){
  if(validOwners(index,structure))return index
  const fragments=new Set(geo.cell.buildings.filter(b=>{
    const ring=b.geometry[0]
    return ring?.length>=3&&Math.abs(signedArea(ring))<.05
  }).map(b=>'osm:way:'+b.osmId))
  const ids=index.chunks.flatMap(c=>c.buildings)
  if(!fragments.size||new Set(ids).size!==ids.length)return
  const chunks=index.chunks.map(c=>{
    const buildings=c.buildings.filter(id=>!fragments.has(id))
    return {...c,buildings,counts:{buildings:buildings.length}}
  }).filter(c=>c.buildings.length)
  const view={...index,chunks}
  return validOwners(view,structure)?view:undefined
}
export function validOwners(index:SceneChunkIndex,structure:Structure){
  const ids=index.chunks.flatMap(c=>c.buildings),owners=new Set(ids)
  return ids.length===owners.size&&owners.size===structure.buildings.length&&structure.buildings.every(b=>owners.has('osm:way:'+b.id))
}

type Pilot={regionProfileId:string;generator:string;recipes:Record<string,BuildingRecipe>}
async function sharedKit(materials:Materials,painted:boolean,tile:string,signal:AbortSignal,pilot?:Promise<Pilot|undefined>){
  const {region,style}=await loadPhase04bProfiles()
  signal.throwIfAborted()
  let published:Record<string,BuildingRecipe>={}
  if(tile==='3826-E186000-N2472000'){
    const set=await pilot??await fetch('/assets/phase04/pilot/'+tile+'.json',{signal}).then(async r=>{
      if(!r.ok)throw Error('Recipe set unavailable')
      return r.json() as Promise<Pilot>
    })
    if(set&&set.regionProfileId===region.id&&set.generator===GENERATOR_ID)published=set.recipes
  }
  const trimLoad=painted?loadTrims(signal):undefined
  const disposePaint=painted?await loadPaint(style,materials.facadeAtlases.get('window-atlas'),true,trimLoad?.then(x=>!!x?.mask)):undefined
  const trims=await trimLoad
  if(painted&&!disposePaint){trims?.dispose();throw Error('Missing paint')}
  const palette=paintings.get(style)
  const mats=new Map<string,THREE.Material>(palette?.near)
  trims?.result.forEach((m,k)=>mats.set(k,m))
  const current=(mats.get('window-framed') as THREE.MeshStandardMaterial)?.map?.name==='p04-trim-window-framed-v2'
  if(current)(mats.get('window') as THREE.MeshStandardMaterial|undefined)?.color.multiplyScalar(1.4)
  const owned:THREE.Material[]=[]
  let door:THREE.Texture|undefined
  const dispose=()=>{if(door)disposeImage(door);trims?.dispose();disposePaint?.();owned.forEach(m=>m.dispose())}
  try{
    const textures:Record<string,string>={plaster:'plaster',tile:'tile',brick:'brick',concrete:'concrete',
      'metal-wall':'roof-corrugated-metal','tile-roof':'roof-red-tile','metal-roof':'roof-corrugated-metal',
      wood:'wood',awning:'awning-fabric',stone:'concrete',trim:'plaster'}
    for(const [key,id] of Object.entries(textures)){
      if(mats.has(key))continue
      signal.throwIfAborted()
      const m=(await materials.getMaterial(id,1)).clone()
      m.color.set('#ffffff');m.vertexColors=true;m.side=THREE.DoubleSide
      owned.push(m);mats.set(key,m)
    }
    for(const key of ['metal','ornament']){
      const m=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
        roughness:key==='metal'?.55:.62,metalness:key==='metal'?.18:.04})
      if(key==='metal'&&trims?.mask&&feature('g3-finish')){
        if(current&&feature('door-v3')){
          try{
            door=await prepareImage(doorContract.texture.near.slice(6))
            door.name=doorContract.assetId;door.colorSpace=THREE.SRGBColorSpace
            door.anisotropy=doorContract.texture.anisotropy
            door.wrapS=door.wrapT=THREE.ClampToEdgeWrapping
            m.map=door
          }catch{console.warn('Door unavailable, retaining geometric panels')}
        }
        m.userData.door=!!door
        m.userData.finish=true
        m.customProgramCacheKey=()=>m.map?'saunter-door-v3':'saunter-stream-pbr-uv-v1'
        const white=doorContract.sharedMaterial.whiteUv.join(',')
        // Negative U encodes the untextured material. All three vertices of
        // each face use the same branch, so no interpolation across cells.
        const finish=m.map?'if(uv.x<0.){vMapUv=vec2('+white+');vFinish=vec2(-uv.x,uv.y);}else{vFinish=vec2(.62,.04);}':'vFinish=uv;'
        m.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec2 vFinish;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n '+finish)
          shader.fragmentShader='varying vec2 vFinish;\n'+shader.fragmentShader
            .replace('#include <roughnessmap_fragment>','float roughnessFactor=vFinish.x;')
            .replace('#include <metalnessmap_fragment>','float metalnessFactor=vFinish.y;')
        }
      }
      owned.push(m);mats.set(key,m)
    }
    mats.set('glass',materials.glass);mats.set('dark',materials.dark)
    const uniqueMaps=new Set<THREE.Texture>()
    for(const m of mats.values())for(const v of Object.values(m))if(v instanceof THREE.Texture)uniqueMaps.add(v)
    let byteLength=0
    for(const t of uniqueMaps)byteLength+=t.mipmaps?.length?t.mipmaps.reduce((sum,level)=>sum+level.width*level.height*4,0):
      (t.image?.width??0)*(t.image?.height??0)*4*(t.generateMipmaps?4/3:1)
    return {region,style,dispose,palette,mats,published,byteLength}
  }catch(e){dispose();throw e}
}
type Shared=Awaited<ReturnType<typeof sharedKit>>
export function buildingBuilder(geo:Geography,structure:Structure,materials:Materials,painted:boolean,
    failed:Map<string,string[]>,signal:AbortSignal,simulateFailure=false,pilot?:Promise<Pilot|undefined>,block?:import('./pilotBlock').PilotBlock){
  const centroid=(r:Pt[])=>r.reduce((s,p)=>[s[0]+p[0]/r.length,s[1]+p[1]/r.length],[0,0]) as Pt
  const buildings=structure.buildings.map(b=>({b,c:centroid(b.ring as Pt[])}))
  const byId=new Map(buildings.map(x=>['osm:way:'+x.b.id,x]))
  const tile=geo.manifest.tileId
  let worker:Worker|undefined
  function stop(){worker?.terminate();worker=undefined}
  signal.addEventListener('abort',stop,{once:true})
  const timings:{id:string;workerMs:number;failed:number}[]=[]
  const builder:ChunkBuilder={
    kind:'buildings',
    *steps(chunk,ctx){
      let handle:ResourceHandle<Shared>|undefined,error:unknown,reply:Reply|undefined
      let delivered=false,running=false
      const group=new THREE.Group()
      group.name='Detail '+chunk.chunkId
      function dispose(){
        group.children.forEach(o=>(o as THREE.Mesh).geometry.dispose())
        handle?.release()
      }
      try{
        if(simulateFailure)throw Error('Simulated builder failure')
        void ctx.resources.acquire('kit',()=>sharedKit(materials,painted,tile,signal,pilot),kit=>kit.dispose())
          .then(h=>{if(ctx.signal.aborted)h.release();else handle=h},e=>{error=e})
        while(!handle&&!error)yield
        if(error)throw error
        const {style,region,published,palette,mats}=handle!.value
        const inputs:BuildInput[]=[]
        let start=performance.now()
        for(const id of chunk.buildings){
          ctx.signal.throwIfAborted()
          const {b,c}=byId.get(id)!
          const neighbours=buildings.filter(x=>x.b.id!==b.id&&Math.hypot(x.c[0]-c[0],x.c[1]-c[1])<45).map(x=>x.b.ring as Pt[])
          const ring=b.ring as Pt[]
          const tags=geo.manifest.buildings?.[b.id as unknown as keyof typeof geo.manifest.buildings] as {levels?:number;directHeight?:number}|undefined
          const recipe=published[id]??buildRecipe({id:b.id,tileId:tile,ring,buildingTag:b.use,levels:tags?.levels??null,
            heightM:tags?.directHeight??null,front:b.front},{places:geo.cell.places as {osmId:number;tags:Record<string,string>;center:Pt}[],
            neighbours,roadDistance:p=>structure.roadDistance(p)},region,style)
          inputs.push({ring,base:b.base,foundation:b.foundation,recipe,party:partyEdges(ring,neighbours)})
          if(performance.now()-start>=Math.min(1.5,ctx.frameBudgetMs()*.4)){yield;start=performance.now()}
        }
        yield
        worker??=new Worker(new URL('./geometry.worker.ts',import.meta.url),{type:'module'})
        yield
        ctx.signal.throwIfAborted()
        running=true
        worker.onmessage=(e:MessageEvent<Reply>)=>{reply=e.data}
        worker.onerror=e=>{error=e.message||'Worker failed'}
        worker.onmessageerror=()=>{error='Invalid geometry reply'}
        const roof=mats.get('metal-roof') as THREE.MeshStandardMaterial
        const wall=mats.get('metal-wall') as THREE.MeshStandardMaterial
        const compatible=roof.isMeshStandardMaterial&&wall.isMeshStandardMaterial&&roof.color.equals(wall.color)
          &&(['map','normalMap','roughnessMap','metalnessMap','roughness','metalness','side','transparent','opacity',
            'alphaTest','depthWrite','vertexColors','onBeforeCompile'] as const).every(k=>roof[k]===wall[k])
        const pilotModules=block?Object.fromEntries(block.block.buildings.filter(x=>block.ids.has(x.featureId))
          .map(x=>[x.featureId,x.modules])):undefined
        if(pilotModules)for(const item of inputs){
          // Only canopy footprints inside the contracted context margin.
          const [x,n]=centroid(item.ring)
          const m=block!.block.contextMarginM
          if(item.recipe.roof.value==='temple-canopy'&&x>=block!.x0-m&&x<=block!.x0+100+m&&
            n>=block!.n1-100-m&&n<=block!.n1+m)pilotModules[item.recipe.geographicFeatureId]=['temple-bracket-v1']
        }
        const job:Job={pilotModules,door:!!mats.get('metal')?.userData.door,finish:!!mats.get('metal')?.userData.finish,current:(mats.get('window-framed') as THREE.MeshStandardMaterial)?.map?.name==='p04-trim-window-framed-v2',mask:!!(mats.get('ironwork') as THREE.MeshStandardMaterial)?.map?.name?.startsWith('p04-atlas-lod-mask-'),trim:mats.has('ironwork')&&mats.has('window-framed'),geometry:feature('f6-geo'),
          mergeMetal:feature('f6-metal')&&compatible,style,inputs,keys:[...palette?.near.keys()??[]],windows:palette?.windows??{}}
        worker.postMessage(job)
        const deadline=performance.now()+20000
        while(!reply&&!error){if(performance.now()>deadline)throw Error('Worker timeout');yield}
        if(error)throw error
        running=false
        worker.onmessage=worker.onerror=worker.onmessageerror=null
        const result=reply!
        failed.set(chunk.chunkId,result.failed.map(i=>chunk.buildings[i]))
        timings.push({id:chunk.chunkId,workerMs:result.ms,failed:result.failed.length})
        if(timings.length>512)timings.shift()
        yield
        let triangles=0
        start=performance.now()
        const levels=createLevels(result.bounds)
        for(const {key,attributes,sphere,ranges} of result.batches){
          ctx.signal.throwIfAborted()
          const mat=mats.get(key)
          if(!mat)throw Error('Unknown material '+key)
          const g=new THREE.BufferGeometry()
          for(const [name,array] of Object.entries(attributes))g.setAttribute(name,new THREE.BufferAttribute(array,name==='uv'?2:3))
          triangles+=attributes.position.length/9
          const mesh=new THREE.Mesh(g,mat)
          mesh.name=key;mesh.receiveShadow=true;mesh.castShadow=!['glass','dark','window'].includes(key)
          mesh.userData.sharedMaterial=true
          if(job.trim)levels.add(mesh,ranges)
          group.add(mesh)
          g.boundingSphere=new THREE.Sphere(new THREE.Vector3().fromArray(sphere),sphere[3])
          if(performance.now()-start>=Math.min(1.5,ctx.frameBudgetMs()*.4)){yield;start=performance.now()}
        }
        if(job.trim){
          group.userData.lod=levels.stats
          group.userData.setLod=levels.update
        }
        delivered=true
        return {object:group,triangles,drawCalls:group.children.length,
          buildings:chunk.buildings.filter((_,i)=>!result.failed.includes(i)),dispose}
      }finally{
        if(running)stop()
        if(!delivered)dispose()
      }
    },
  }
  return {builder,timings}
}