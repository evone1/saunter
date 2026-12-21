import {reviewFeatures} from './reviewFeatures'
import {bendVerge} from './capeJunction'
import {capeId} from './capeSun'
import {capeBuildings,capeLookouts,pigment} from './capeArt'
import {capeLighting} from './capeLighting'
import {createDaylight} from './time/daylight'
import {capeSolids} from './capeSolids'
import {segmentIndex} from './geography'
import {createChunkStreamer} from './streaming/streamer'
import {buildingBuilder,loadIndex,runtimeIndex} from './streaming/buildings'
import {createCache} from './streaming/cache'
import {createMassing} from './streaming/massing'
import type {StreamView} from './streaming/types'
import * as THREE from 'three'
import { loadGeography } from './geography'
import {acceleratedRaycast,computeBoundsTree,disposeBoundsTree} from 'three-mesh-bvh'
import { buildStructure, spawnFor, terrainGeometry } from './structure'
import { paintForecourt } from './phase04b/forecourt'
import { loadPaint } from './phase04b/paint'
import { createPhase04b } from './phase04b'
import { buildArchitecture } from './architecture'
import { buildEnvironment } from './environment'
import type {OceanOptions} from './oceanDetail'
import { createMaterials, paintTerrain, blendVegetationGround } from './materials'
import type { createModelLoader } from './landscape'
import { dressLandscapeSteps } from './landscape'
import { runSync, runSliced, yieldFrame } from './timeSlice'
import { loadEnvironmentManifest } from './environmentAssets'
import { getExplorationArtProfile, meadowQuality } from './artProfile'
import {dressMeadowSteps} from './meadowVegetation'
import { buildLivingSurfaces } from './livingSurfaces'
import { createSurfaceClassification } from './surfaces'
import { attachmentAssetId, describeBuilding, readAppearance } from './buildingAppearance'
import {streetSlice,streetSliceSpec,refineStreetFacade,planStreetGroveSteps} from './streetSlice'
import {paintStreetFrontage} from './facadeArt'
import {addReefShelf} from './reefShelf'
import {dressRoadDetails,dressRoadDetailsSteps,paintTerrainDetail,terrainDetailSteps} from './groundArt'
import {residentialDetail,residentialFront,type ResidentialDetail} from './residentialDetail'

// Phase 04A: staged loading. Stage ids are reported to the loading UI in the
// order they actually run; `deferDetails` moves purely visual dressing
// (landscape planting, meadow grass, road decals, neighbour previews) into
// `finishDetails()`, which the caller runs after the traveller can explore.
export type SceneStage='data'|'terrain'|'roads'|'traveler'|'scenery'|'arrive'
export type SceneLoadHooks={
  stage?:(stage:SceneStage,detail?:{done:number;total:number})=>void
  alive?:()=>boolean
  releaseBuffers?:()=>void
  prepareChunk?:(object:THREE.Object3D,signal:AbortSignal)=>Promise<void>
  deferDetails?:boolean
}
export class SceneLoadCancelled extends Error{constructor(){super('Scene load superseded');this.name='SceneLoadCancelled'}}
const nextFrame=()=>yieldFrame(true)
const measure=(name:string,start:number)=>{try{performance.measure(`saunter:${name}`,{start,end:performance.now()})}catch{/* optional */}}

export async function loadIslandScene(tileId:string, models:ReturnType<typeof createModelLoader>, regionId='liu-qiu',hooks:SceneLoadHooks={}){
  const staged=!!hooks.stage
  let clock=performance.now()
  const lifetime=new AbortController()
  const onCancel=new Set<()=>void>()
  if(hooks.releaseBuffers)onCancel.add(hooks.releaseBuffers)
  lifetime.signal.addEventListener('abort',()=>{for(const cleanup of onCancel)cleanup();onCancel.clear()},{once:true})
  const step=async(name:string,next?:SceneStage)=>{
    measure(name,clock)
    if(hooks.alive&&!hooks.alive()){lifetime.abort();throw new SceneLoadCancelled()}
    if(next)hooks.stage?.(next)
    if(staged)await nextFrame()
    clock=performance.now()
  }
  hooks.stage?.('data')
  const [original,artAssets]=await Promise.all([loadGeography(tileId,regionId),loadEnvironmentManifest()])
  await step('data','terrain')
  const testMode=import.meta.env.DEV?new URLSearchParams(location.search).get('phase03d'):null
  const dev=import.meta.env.DEV?reviewFeatures():new URLSearchParams()
  const all=dev.get('phase04f')==='tile11'
  const trial=(all||dev.get('phase04f')==='v2')&&tileId==='3826-E186000-N2472000'
  const v2=import.meta.env.DEV&&trial?await import('./landmarks04f').then(m=>m.loadLandmarks(original,lifetime.signal))
    .catch(error=>{console.warn('04F intact tile fallback',error);return undefined}):undefined
  const expanded=import.meta.env.DEV&&v2&&all?await import('./tile11').then(m=>m.extendTile(v2,original,lifetime.signal,dev.get('visit')))
    .catch(error=>{console.warn('Tile11 unavailable, keeping V2',error);return undefined}):undefined
  const landmarks=expanded??v2
  const tile11=expanded?.tile
  if(landmarks)onCancel.add(landmarks.dispose)
  const geography=landmarks?{...original,height:landmarks.height}:original
  const streamRequested=trial||dev.get('phase04b')==='tile'&&dev.get('phase04c-stream')==='on'
  const pendingIndex=streamRequested?loadIndex(tileId,lifetime.signal):undefined
  const qualityName=dev.get('vegetation-quality')
  const meadow=dev.get('phase03e3')==='off'?undefined:meadowQuality[qualityName==='high'||qualityName==='performance'?qualityName:'balanced']
  const useGroundArt=testMode!=='off'
  const full=buildStructure(geography,streetSliceSpec(tileId),useGroundArt,
    landmarks?(e,n)=>Math.abs(e-241)<65&&Math.abs(n-984)<70?16:tile11?.refine(e,n)?8:0:undefined)
  tile11?.connect(full)
  const structure=landmarks?{...full,buildings:full.buildings.filter(b=>!landmarks.replaced.has(b.id))}:full
  await step('structure','roads')
  const candidate=await pendingIndex
  const complete=candidate&&runtimeIndex(candidate,geography,full)
  const index=complete&&landmarks?{...complete,chunks:complete.chunks.map(chunk=>{
    const buildings=chunk.buildings.filter(id=>!landmarks.replaced.has(Number(id.split(':').pop())))
    return {...chunk,buildings,counts:{...chunk.counts,buildings:buildings.length}}
  }).filter(chunk=>chunk.buildings.length)}:complete
  if(candidate&&!index)console.warn('SceneChunk ownership mismatch, using legacy tile')
  const deferred=!!index&&!!hooks.deferDetails
  if(index){
    structure.coastDistance=segmentIndex(structure.coast.flatMap(r=>r.slice(1).map((b,i)=>[r[i],b] as const)))
  }
  const streamPaint=!!index&&dev.get('phase04e')==='on'&&tileId==='3826-E186000-N2472000'
  const pilot=streamPaint?fetch('/assets/phase04/pilot/'+tileId+'.json',{signal:lifetime.signal})
    .then(async r=>r.ok?await r.json():undefined).catch(()=>undefined):undefined
  const slice=streetSlice(geography,structure)
  const finishScope=slice?'street':['3826-E183000-N2469000','3826-E184000-N2469000'].includes(tileId)?'secondary':undefined
  const profile=getExplorationArtProfile(regionId,!!slice,import.meta.env.DEV?location.search:'')
  const overrides=artAssets?.buildingOverrides??{}
  const useResidential=!import.meta.env.DEV||new URLSearchParams(location.search).get('phase03e2')!=='off'
  const residential=new Map<number,ResidentialDetail>()
  const arrival=landmarks?.spawn(dev.get('visit')==='rock')
  const spawn=arrival&&structure.buildingClearance(arrival.point)>1?arrival:spawnFor(geography,structure)
  const nearSpawn=(b:typeof structure.buildings[number])=>
    Math.hypot(b.ring[0][0]-spawn.point[0],b.ring[0][1]-spawn.point[1])
  const secondary=new Set(!slice&&finishScope?structure.buildings.filter(b=>b.front&&b.front.distance<10)
    .sort((a,b)=>nearSpawn(a)-nearSpawn(b))
    .slice(0,4).map(b=>b.id):[])
  const placements=[...(geography.manifest.placements??[]),...(artAssets?.regionPlacements?.[tileId]??[])]
  const appearances=new Map(await Promise.all(structure.buildings.map(async item=>{
    const id=`osm:way:${item.id}`, override=overrides[id]
    let input
    if(override?.appearancePath&&/^\/assets\/[\w./-]+\.json$/.test(override.appearancePath)){
      try{
        const response=await fetch(override.appearancePath)
        if(!response.ok)throw Error(`HTTP ${response.status}`)
        input=readAppearance(await response.json(),id)
        if(!input)throw Error('Invalid appearance description')
      }catch(error){console.warn(`Using regional appearance for ${id}`,error)}
    }
    const appearance=describeBuilding(item,geography,input)
    const regional=slice&&!input?paintStreetFrontage(refineStreetFacade(appearance,item,slice),item):appearance
    if(!useResidential||input||override?.assetId||!item.front||
      !(regional.facades.some(f=>f.trim&&f.edge===item.front?.index)||secondary.has(item.id)))return [item.id,regional] as const
    const detail=residentialDetail(item,regional)
    residential.set(item.id,detail)
    return [item.id,residentialFront(item,regional,detail)] as const
  })))
  const replacements=structure.buildings.flatMap(({id})=>{
    const asset=overrides[`osm:way:${id}`]
    return asset?.reference&&asset.assetId?[asset.assetId]:[]
  })
  const attachmentIds=[...appearances.values()].flatMap(a=>
    [...a.roofAttachments.value,...a.facades.flatMap(face=>face.attachments.value)].map(attachmentAssetId))
  const ids=[...geography.manifest.assets,...Object.values(profile.vegetation),'grass-clump','palm-distance','island-tree-distance',
    'shore-boulder-pillar','shore-boulder-slab',...(slice?['palm-slice']:[]),
    ...placements.map(item=>item.assetId),...replacements,...attachmentIds]
  await step('appearances')
  if(hooks.alive&&!hooks.alive())throw new SceneLoadCancelled()
  const paintedPilot=dev.get('phase04e')==='on'&&dev.get('phase04b')==='pilot'&&
    tileId==='3826-E186000-N2472000'&&Number(dev.get('phase04b-radius')??100)===100
  const [materials,assets]=await Promise.all([createMaterials(artAssets,profile,!!slice||useGroundArt,streamPaint||paintedPilot||[...appearances.values()].some(a=>
    a.facades.some(f=>f.openings.value.some(o=>o.atlasCell))),!!finishScope,useGroundArt?{
      origin:geography.manifest.sceneOrigin,shore:!!finishScope,roads:!!finishScope&&testMode!=='no-decals',debug:testMode==='weights',
    }:undefined,!!meadow),models.load(ids,artAssets)])
  const releaseMaterials=()=>materials.dispose()
  onCancel.add(releaseMaterials)
  const {manifest,cell,height}=geography
  const root=new THREE.Group()
  root.name=manifest.sceneId
  const waterStyle=dev.get('ocean-style'),waterQuality=dev.get('ocean-quality')
  const oceanOptions:OceanOptions|undefined=dev.get('phase03e4c')==='off'||waterStyle==='a'?undefined:{
    style:waterStyle==='c'?'c':'b',
    quality:waterQuality==='performance'||waterQuality==='high'?waterQuality:'balanced',
    debug:dev.get('ocean-debug'),foam:dev.get('ocean-foam')!=='off',
    caustics:dev.get('ocean-caustics')!=='off',seabed:dev.get('ocean-seabed')!=='off',
    sand:dev.get('ocean-seabed')==='off'?null:materials.seabed.sand,
    rubble:materials.seabed.rubble,
  }
  measure('materials-models',clock);clock=performance.now()
  const environment=buildEnvironment(geography,structure,materials.sky,materials.skyProjection,profile,oceanOptions)
  root.add(environment.ocean,environment.sky)
  measure('ocean-sky',clock)
  paintTerrain(structure.terrain,geography,structure)
  tile11?.paint(structure.terrain)
  if(deferred&&materials.groundArt.enabled)structure.terrain.setAttribute('terrainDetail',
    new THREE.BufferAttribute(new Float32Array(structure.terrain.attributes.position.count*3),3))
  const terrainAudit=materials.groundArt.enabled&&!deferred?paintTerrainDetail(structure.terrain,geography,structure):null
  const terrain=new THREE.Mesh(structure.terrain,materials.land)
  terrain.name='DEM surface clipped to the GIS land polygon'
  terrain.receiveShadow=true
  root.add(terrain)
  const reefAudit=tileId==='3826-E184000-N2469000'?
    await addReefShelf(root,geography,structure,await materials.getMaterial('rock',1),[686,730],39,materials.groundArt.reefCliff,
      dev.get('phase03e4a')==='off'?undefined:{debug:dev.get('reef-debug'),models:assets}):null
  const reef=reefAudit&&'audit' in reefAudit?reefAudit:null
  if(reef)environment.attachReef(root.getObjectByName('Phase 03E-4A reef relief'))

  // Adjacent tiles provide scenery only. Active-grid collision/progress and
  // land tests continue to use the selected tile's exact boundaries.
  function* neighbourSteps(target:THREE.Object3D){for(const neighbor of geography.adjacent){
    const {gridEasting,gridNorthing}=neighbor.properties
    const offset=[gridEasting-manifest.sceneOrigin[0],gridNorthing-manifest.sceneOrigin[1]]
    const geometry=terrainGeometry(neighbor,height,offset,true)
    paintTerrain(geometry,geography,structure)
    if(materials.groundArt.enabled)paintTerrainDetail(geometry,geography,structure)
    const preview=new THREE.Mesh(geometry,materials.land)
    preview.name=`Low detail terrain preview: ${neighbor.id}`
    preview.userData.environmentOnly=true
    target.add(preview)
    yield
  }}
  if(!hooks.deferDetails)runSync(neighbourSteps(root))
  await step('terrain-ocean')

  const roadMeshes=structure.roads.map(({surface,geometry})=>{
    const mesh=new THREE.Mesh(geometry,materials.roads[surface])
    mesh.name=`Joined GIS road network: ${surface}`
    mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  })
  const cape=cell.id===capeId
  if(cape){
    capeLookouts(root,height)
    pigment(materials.land,true,structure.segments)
    pigment(materials.roads.asphalt,false,structure.segments)
    materials.roads.asphalt.color.setRGB(1.48,1.37,1.24)
    materials.roads.concrete.color.set('#c6bdab')
    materials.roads.marking.color.set('#d5cbb1')
    materials.glass.roughness=.31
  }
  const materialOverrides=new Map<string,THREE.Material>()
  await Promise.all([...assets.keys()].map(async id=>{
    const material=artAssets?.models[id]?.material
    if(material&&material!=='embedded'&&artAssets?.materials[material]){
      materialOverrides.set(id,await materials.getMaterial(material))
    }
  }))
  const materialIds=new Set<string>()
  const photoRequests=new Map<string,{id:string;path:string}>()
  for(const appearance of appearances.values()){
    materialIds.add(appearance.roof.value.material)
    for(const face of appearance.facades){
      materialIds.add(face.material.value)
      if(face.trim){materialIds.add(face.trim.value.base);materialIds.add(face.trim.value.accent)}
      if(face.texture?.evidence.reference&&overrides[appearance.geographicFeatureId]?.license)
        photoRequests.set(`${face.material.value}:${face.texture.value}`,{id:face.material.value,path:face.texture.value})
    }
  }
  const wallMaterials=new Map(await Promise.all([...materialIds].map(async id=>[id,await materials.getMaterial(id)] as const)))
  const photoMaterials=new Map<string,THREE.Material>()
  await Promise.all([...photoRequests].map(async ([key,{id,path}])=>{
    const material=await materials.facadeTexture(id,path)
    if(material)photoMaterials.set(key,material)
  }))
  // Phase 04B pilot (development flag only): ?phase04b=pilot (City God temple block) or ?phase04b=tile (whole tile).
  const phase04bMode=dev.get('phase04b')
  const phase04b=!index&&(phase04bMode==='pilot'||phase04bMode==='tile')?await createPhase04b(geography,structure,materials,{
    mode:phase04bMode,center:[632.2,600.7],radius:Number(dev.get('phase04b-radius')??100),fresh:dev.has('phase04b-fresh')}).catch(error=>{console.warn('Phase 04B disabled',error);return undefined}):undefined
  const disposePaint=paintedPilot&&phase04b?
    await loadPaint(phase04b.style,materials.facadeAtlases.get('window-atlas')):undefined
  const massStart=performance.now()
  const massing=index?createMassing(index,structure):undefined
  measure('massing',massStart)
  const detailRoot=new THREE.Group()
  detailRoot.name='SceneChunk detail'
  if(massing)root.add(massing.group,detailRoot)
  const built=massing?buildingBuilder(geography,structure,materials,streamPaint,massing.failed,lifetime.signal,
    dev.get('chunk-failure')==='on',pilot):undefined
  const streaming=index&&massing&&built?createChunkStreamer({index,root:detailRoot,massing,builders:[built.builder],
    resources:createCache(30),signal:lifetime.signal,prepare:(o,signal)=>hooks.prepareChunk?.(o,signal)??Promise.resolve()}):undefined
  if(cape)capeBuildings.add(structure)
  const architecture=buildArchitecture(root,structure,materials,assets,overrides,appearances,
    wallMaterials,photoMaterials,artAssets?.models??{},materialOverrides,profile,finishScope,height,residential,streaming?{handles:()=>true,add:()=>{}}:phase04b)
  const phase04bScene=phase04b?.finish(root)
  const paintedRecipes=disposePaint&&phase04bScene?phase04bScene.recipes:streamPaint?
    await pilot?.then(data=>{
      if(!data)return
      return new Map(Object.entries(data.recipes).map(([id,value])=>[Number(id.split(':').pop()),value as import('./phase04b/types').BuildingRecipe]))
    }).catch(()=>undefined):undefined
  const paving=paintedRecipes?paintForecourt(geography,structure,paintedRecipes,materials.land):undefined
  await step('architecture','traveler')
  const living=await buildLivingSurfaces(root,geography,structure,materials,appearances,placements,slice,residential,
    dev.get('phase03e4b')==='off'?undefined:{debug:dev.get('port-debug')},deferred)
  measure('living',clock)
  const ground=createSurfaceClassification(geography,structure)
  const isPaved=(point:number[])=>landmarks?.clear(point)||paving?.isPaved(point)||living.isPaved(point)||['asphalt','concrete','tile'].includes(ground(point,false).surface)
  const bark=await materials.getMaterial('bark')
  const groveStart=performance.now()
  const plan=slice?planStreetGroveSteps(geography,structure,slice,isPaved):undefined
  const later=deferred&&dev.get('close-groves')!=='off'
  const groves=plan&&!later?runSync(plan):[]
  if(!later)measure('grove-planning',groveStart)
  // Collision-relevant ground for the traveller: terrain, roads and thresholds.
  const surfaces=[terrain,...roadMeshes.filter(mesh=>!mesh.name.endsWith('marking')),...(living.thresholds?[living.thresholds]:[])]
  const indexedSurfaces=slice?surfaces.filter(mesh=>mesh.geometry.getAttribute('position').count>250):[]
  const bvhStart=performance.now()
  for(const mesh of indexedSurfaces){
    computeBoundsTree.call(mesh.geometry,{indirect:true})
    mesh.raycast=acceleratedRaycast
  }
  measure('bvh',bvhStart)
  await step('living-ground-bvh')

  // --- Purely visual dressing: built now, or later through finishDetails(). ---
  let landscape:(ReturnType<typeof dressLandscapeSteps> extends Generator<unknown,infer R,unknown>?R:never)|undefined
  let vegetation:(ReturnType<typeof dressMeadowSteps> extends Generator<unknown,infer R,unknown>?R:never)|undefined
  let roadArt:ReturnType<typeof dressRoadDetails>|undefined
  const surfaceAudit={terrain:terrainAudit,reef:reef?.audit()??reefAudit,decals:[] as ReturnType<typeof dressRoadDetails>['placements'],
    quay:root.children.filter(n=>n.name==='Inferred quay face on mapped water boundary').length}
  const materialSet=new Set<THREE.Material>()
  const collectMaterials=(node:THREE.Object3D)=>node.traverse(child=>{
    if(child instanceof THREE.Mesh&&!child.userData.sharedMaterial){
      for(const material of Array.isArray(child.material)?child.material:[child.material])materialSet.add(material)
    }
  })
  let disposed=false,detailsDone=false
  const details=new THREE.Group()
  details.name='Phase 04A scenery details'
  const nearbySteps=(target:THREE.Group)=>dressLandscapeSteps(target,geography,structure,assets,profile,artAssets,materials.cards,materialOverrides,bark,living.placements,isPaved,groves,appearances,materials.vegetationTextures,meadow)
  const grassSteps=(target:THREE.Group)=>dressMeadowSteps(target,geography,structure,artAssets?.vegetationAtlases,materials.vegetationTextures,meadow,p=>{
      if(landmarks?.clear(p)||paving?.isPaved(p)||living.isPaved(p))return false
      const value=ground(p,false).surface
      return value==='grass'||value==='soil'||value==='gravel'
    },dev.get('vegetation-debug')==='density')
  const blendGround=()=>{if(landscape&&materials.vegetationTextures.has('broadleaf-crown'))blendVegetationGround(structure.terrain,landscape.vegetationGround)}
  const roadSteps=(target:THREE.Group)=>dressRoadDetailsSteps(target,geography,structure,roadMeshes.find(m=>m.name.endsWith('asphalt')),materials.groundArt.roadDecal)
  const dressRoads=(target:THREE.Group)=>{
    roadArt=runSync(roadSteps(target))
    surfaceAudit.decals=roadArt.placements
  }
  if(!hooks.deferDetails){
    landscape=runSync(nearbySteps(root));vegetation=runSync(grassSteps(root));blendGround()
    root.updateMatrixWorld(true);dressRoads(root)
    collectMaterials(root);detailsDone=true
  }else{
    root.updateMatrixWorld(true)
    collectMaterials(root)
  }
  measure('scenery-inline',clock)

  onCancel.delete(releaseMaterials)
  if(landmarks){
    landmarks.sweep(root)
    root.add(landmarks.root)
    onCancel.delete(landmarks.dispose)
  }
  const verge=cape?bendVerge(root,geography,structure):undefined
  // Keep the original building priority order. Only move the player's start.
  if(cape){
    spawn.point=[811,510.8]
    spawn.yaw=2.515-Math.PI
  }
  const scene={
    tile11,landmarks,collisionBuildings:full.buildings,
    root,cell,manifest,height,structure,spawn,profile,appearances,living,slice,groves,streaming,chunkTimings:built?.timings,
    // Props outside the Fu An footprint (altar, shelter posts, railing, scooters, trees).
    blockers:cape?capeSolids(structure.buildings):undefined,
    // Every tile follows the shared clock; tile 01 adds its own grade.
    daylight:cape?capeLighting(environment.sky.material,environment.ocean.material):createDaylight(profile,environment.sky.material,environment.ocean.material),
    get vegetationStats(){return landscape?.vegetationStats},
    phase04b:phase04bScene?{stats:phase04bScene.stats,recipes:phase04bScene.recipes}:undefined,
    facadeFinishes:architecture.facadeFinishes,residential,buildingLod:architecture.stats,
    surfaceAudit,get meadowStats(){return vegetation?.stats},reefStats:reef?.audit,portStats:living.quay?.stats,oceanStats:environment.stats,
    surfaces,
    cameraObstacles:[terrain,...architecture.blockers,...(tile11?.obstacles??[])],
    get detailsReady(){return detailsDone},
    /** Builds the deferred visual detail, one part per animation frame, nearest
     *  to the traveller first. `prepare` may compile/upload a part before it is
     *  attached (avoids a first-draw stall). Safe to call once. */
    async finishDetails(options:{prepare?:(part:THREE.Object3D)=>Promise<void>;progress?:(done:number,total:number,name:string)=>void;budgetMs?:number}={}){
      if(detailsDone)return
      const budget=options.budgetMs??(streaming?3:6),stop=()=>disposed
      const parts:[string,(g:THREE.Group)=>void|Promise<void>][]=[
        ['nearby-planting',async g=>{
          if(plan&&later){
            const start=performance.now()
            const planted=await runSliced(plan,budget,stop)
            if(!planted||disposed)return
            groves.push(...planted)
            measure('grove-planning',start)
          }
          landscape=await runSliced(nearbySteps(g),budget,stop)
        }],
        ['meadow',async g=>{vegetation=await runSliced(grassSteps(g),budget,stop);if(!disposed){const t=performance.now();blendGround();measure('detail:blend-ground',t)}}],
        ['road-details',async g=>{const art=await runSliced(roadSteps(g),budget,stop);if(art){roadArt=art;surfaceAudit.decals=art.placements}}],
        ['neighbour-previews',async g=>{await runSliced(neighbourSteps(g),budget,stop)}],
      ]
      if(deferred){
        parts.unshift(['paving',async g=>{await runSliced(living.visualSteps(g),budget,stop)}])
        if(materials.groundArt.enabled)parts.unshift(['terrain-detail',async ()=>{
          surfaceAudit.terrain=await runSliced(terrainDetailSteps(structure.terrain,geography,structure),budget,stop)??null
        }])
      }
      root.add(details)
      for(let i=0;i<parts.length;i++){
        await nextFrame()
        if(disposed)return
        const [name,build]=parts[i],start=performance.now()
        const part=new THREE.Group();part.name=`Phase 04A ${name}`
        await build(part)
        if(disposed){disposePart(part);return}
        part.updateMatrixWorld(true)
        if(name==='meadow'){
          // meadow sections attach/detach themselves at runtime under `part`
        }
        landmarks?.sweep(part)
        collectMaterials(part)
        if(options.prepare)await options.prepare(part)
        if(disposed){disposePart(part);return}
        details.add(part)
        measure(`detail:${name}`,start)
        options.progress?.(i+1,parts.length,name)
      }
      detailsDone=true
    },
    update(seconds:number,camera:THREE.Camera,overview:boolean,viewer?:StreamView){
      if(viewer)streaming?.update(viewer,seconds)
      if(streaming&&!overview){
        // Camera-to-facade distance, conservative in plan even for tall buildings.
        for(const chunk of detailRoot.children)if(chunk.visible)
          chunk.userData.setLod?.(camera.position.x,-camera.position.z)
      }
      if(expanded)expanded.update(camera,overview,viewer)
      else v2?.update(camera,overview)
      verge?.(seconds,camera)
      environment.update(seconds)
      architecture.update(camera,overview)
      phase04bScene?.update(camera,overview)
      landscape?.update(seconds,overview,camera)
      roadArt?.update(camera,overview)
      reef?.update(camera,overview)
      living.quay?.update(camera,overview)
      vegetation?.update(seconds,camera,overview)
    },
    dispose(){
      if(disposed)return
      lifetime.abort()
      disposed=true
      landmarks?.dispose()
      for(const mesh of indexedSurfaces)disposeBoundsTree.call(mesh.geometry)
      collectMaterials(root)
      disposePart(root)
      for(const material of materialSet)material.dispose()
      environment.dispose()
      architecture.dispose()
      landscape?.dispose()
      vegetation?.dispose()
      reef?.dispose()
      living.dispose()
      paving?.dispose()
      disposePaint?.()
      materials.dispose()
    },
  }
  function disposePart(part:THREE.Object3D){
    part.traverse(node=>{
      // Instanced attributes belong to the batch even when the model owns its geometry.
      if(node instanceof THREE.InstancedMesh)node.dispose()
      if((node instanceof THREE.Mesh||node instanceof THREE.Line||node instanceof THREE.Points)&&!node.userData.sharedGeometry)node.geometry.dispose()
    })
  }
  return scene
}
