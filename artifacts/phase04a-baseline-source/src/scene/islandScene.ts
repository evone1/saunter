import * as THREE from 'three'
import { loadGeography } from './geography'
import {acceleratedRaycast,computeBoundsTree,disposeBoundsTree} from 'three-mesh-bvh'
import { buildStructure, spawnFor, terrainGeometry } from './structure'
import { buildArchitecture } from './architecture'
import { buildEnvironment } from './environment'
import type {OceanOptions} from './oceanDetail'
import { createMaterials, paintTerrain, blendVegetationGround } from './materials'
import type { createModelLoader } from './landscape'
import { dressLandscape } from './landscape'
import { loadEnvironmentManifest } from './environmentAssets'
import { getExplorationArtProfile, meadowQuality } from './artProfile'
import {dressMeadow} from './meadowVegetation'
import { buildLivingSurfaces } from './livingSurfaces'
import { createSurfaceClassification } from './surfaces'
import { attachmentAssetId, describeBuilding, readAppearance } from './buildingAppearance'
import {streetSlice,streetSliceSpec,refineStreetFacade,planStreetGroves} from './streetSlice'
import {paintStreetFrontage} from './facadeArt'
import {addReefShelf} from './reefShelf'
import {dressRoadDetails,paintTerrainDetail} from './groundArt'
import {residentialDetail,residentialFront,type ResidentialDetail} from './residentialDetail'

export async function loadIslandScene(tileId:string, models:ReturnType<typeof createModelLoader>, regionId='liu-qiu'){
  const [geography,artAssets]=await Promise.all([loadGeography(tileId,regionId),loadEnvironmentManifest()])
  const testMode=import.meta.env.DEV?new URLSearchParams(location.search).get('phase03d'):null
  const dev=import.meta.env.DEV?new URLSearchParams(location.search):new URLSearchParams()
  const qualityName=dev.get('vegetation-quality')
  const meadow=dev.get('phase03e3')==='off'?undefined:meadowQuality[qualityName==='high'||qualityName==='performance'?qualityName:'balanced']
  const useGroundArt=testMode!=='off'
  const structure=buildStructure(geography,streetSliceSpec(tileId),useGroundArt)
  const slice=streetSlice(geography,structure)
  const finishScope=slice?'street':['3826-E183000-N2469000','3826-E184000-N2469000'].includes(tileId)?'secondary':undefined
  const profile=getExplorationArtProfile(regionId,!!slice,import.meta.env.DEV?location.search:'')
  const overrides=artAssets?.buildingOverrides??{}
  const useResidential=!import.meta.env.DEV||new URLSearchParams(location.search).get('phase03e2')!=='off'
  const residential=new Map<number,ResidentialDetail>()
  const spawn=spawnFor(geography,structure)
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
  const [materials,assets]=await Promise.all([createMaterials(artAssets,profile,!!slice||useGroundArt,[...appearances.values()].some(a=>
    a.facades.some(f=>f.openings.value.some(o=>o.atlasCell))),!!finishScope,useGroundArt?{
      origin:geography.manifest.sceneOrigin,shore:!!finishScope,roads:!!finishScope&&testMode!=='no-decals',debug:testMode==='weights',
    }:undefined,!!meadow),models.load(ids,artAssets)])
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
  const environment=buildEnvironment(geography,structure,materials.sky,materials.skyProjection,profile,oceanOptions)
  root.add(environment.ocean,environment.sky)
  paintTerrain(structure.terrain,geography,structure)
  const terrainAudit=materials.groundArt.enabled?paintTerrainDetail(structure.terrain,geography,structure):null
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
  for(const neighbor of geography.adjacent){
    const {gridEasting,gridNorthing}=neighbor.properties
    const offset=[gridEasting-manifest.sceneOrigin[0],gridNorthing-manifest.sceneOrigin[1]]
    const geometry=terrainGeometry(neighbor,height,offset,true)
    paintTerrain(geometry,geography,structure)
    if(materials.groundArt.enabled)paintTerrainDetail(geometry,geography,structure)
    const preview=new THREE.Mesh(geometry,materials.land)
    preview.name=`Low detail terrain preview: ${neighbor.id}`
    preview.userData.environmentOnly=true
    root.add(preview)
  }

  const roadMeshes=structure.roads.map(({surface,geometry})=>{
    const mesh=new THREE.Mesh(geometry,materials.roads[surface])
    mesh.name=`Joined GIS road network: ${surface}`
    mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  })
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
  const architecture=buildArchitecture(root,structure,materials,assets,overrides,appearances,
    wallMaterials,photoMaterials,artAssets?.models??{},materialOverrides,profile,finishScope,height,residential)
  const living=await buildLivingSurfaces(root,geography,structure,materials,appearances,placements,slice,residential,
    dev.get('phase03e4b')==='off'?undefined:{debug:dev.get('port-debug')})
  const ground=createSurfaceClassification(geography,structure)
  const isPaved=(point:number[])=>living.isPaved(point)||['asphalt','concrete','tile'].includes(ground(point,false).surface)
  const bark=await materials.getMaterial('bark')
  const groves=slice?planStreetGroves(geography,structure,slice,isPaved):[]
  const landscape=dressLandscape(root,geography,structure,assets,profile,artAssets,materials.cards,materialOverrides,bark,living.placements,isPaved,groves,appearances,materials.vegetationTextures,meadow)
  const vegetation=dressMeadow(root,geography,structure,artAssets?.vegetationAtlases,materials.vegetationTextures,meadow,p=>{
    if(living.isPaved(p))return false
    const value=ground(p,false).surface
    return value==='grass'||value==='soil'||value==='gravel'
  },dev.get('vegetation-debug')==='density')
  if(materials.vegetationTextures.has('broadleaf-crown'))blendVegetationGround(structure.terrain,landscape.vegetationGround)
  root.updateMatrixWorld(true)
  const surfaces=[terrain,...roadMeshes.filter(mesh=>!mesh.name.endsWith('marking')),...(living.thresholds?[living.thresholds]:[])]
  const indexedSurfaces=slice?surfaces.filter(mesh=>mesh.geometry.getAttribute('position').count>250):[]
  for(const mesh of indexedSurfaces){
    computeBoundsTree.call(mesh.geometry,{indirect:true})
    mesh.raycast=acceleratedRaycast
  }
  const roadArt=dressRoadDetails(root,geography,structure,roadMeshes.find(m=>m.name.endsWith('asphalt')),materials.groundArt.roadDecal)
  const surfaceAudit={terrain:terrainAudit,reef:reef?.audit()??reefAudit,decals:roadArt.placements,
    quay:root.children.filter(n=>n.name==='Inferred quay face on mapped water boundary').length}

  const materialSet=new Set<THREE.Material>()
  root.traverse(node=>{
    if(node instanceof THREE.Mesh&&!node.userData.sharedMaterial){
      for(const material of Array.isArray(node.material)?node.material:[node.material])materialSet.add(material)
    }
  })
  return {
    root,cell,manifest,height,structure,spawn,profile,appearances,living,slice,groves,vegetationStats:landscape.vegetationStats,
    facadeFinishes:architecture.facadeFinishes,residential,buildingLod:architecture.stats,
    surfaceAudit,meadowStats:vegetation?.stats,reefStats:reef?.audit,portStats:living.quay?.stats,oceanStats:environment.stats,
    surfaces,
    cameraObstacles:[terrain,...architecture.blockers],
    update(seconds:number,camera:THREE.Camera,overview:boolean){
      environment.update(seconds)
      architecture.update(camera,overview)
      landscape.update(seconds,overview,camera)
      roadArt.update(camera,overview)
      reef?.update(camera,overview)
      living.quay?.update(camera,overview)
      vegetation?.update(seconds,camera,overview)
    },
    dispose(){
      for(const mesh of indexedSurfaces)disposeBoundsTree.call(mesh.geometry)
      root.traverse(node=>{if(node instanceof THREE.Mesh&&!node.userData.sharedGeometry)node.geometry.dispose()})
      for(const material of materialSet)material.dispose()
      environment.dispose()
      architecture.dispose()
      landscape.dispose()
      vegetation?.dispose()
      reef?.dispose()
      living.dispose()
      materials.dispose()
    },
  }
}
