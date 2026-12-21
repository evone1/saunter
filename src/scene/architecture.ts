import {capeBuildings} from './capeArt'
import {fuAn,fuAnHallId} from './fuAnTemple'
import {capeHouses} from './capeHouses'
import {inkMaterial} from './capeInk'
﻿import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Ring } from './geography'
import type { Structure } from './structure'
import type { createMaterials } from './materials'
import type { Model } from './landscape'
import type { BuildingOverride,ModelAsset } from './environmentAssets'
import type { BuildingAppearance } from './buildingAppearance'
import { createAttachmentBatch } from './assetAttachments'
import { resolveBuildingOverrides,yawFor,scaleFor } from './buildingOverrides'
import { buildFacades } from './buildingFacades'
import { paintedCoast } from './artProfile'
import type {FinishSample,FinishScope} from './facadeFinishes'
import type {ResidentialDetail} from './residentialDetail'

type Materials=Awaited<ReturnType<typeof createMaterials>>

function shapeFor(ring: Ring){
  return new THREE.Shape(ring.map(([x,n])=>new THREE.Vector2(x,n)))
}

function wallShell(ring:Ring, base:number,top:number){
  const geometry=new THREE.ExtrudeGeometry(shapeFor(ring),{depth:top-base,bevelEnabled:false,curveSegments:1})
  geometry.rotateX(-Math.PI/2)
  geometry.translate(0,base,0)
  geometry.clearGroups()
  return geometry
}

type Detail={material:THREE.Material;matrix:THREE.Matrix4;kind:'box'|'tank'}
type Bucket={meshes:THREE.InstancedMesh[];x:number;z:number;near:boolean;visible:boolean}
const axis=new THREE.Vector3(0,1,0)

export function buildArchitecture(root:THREE.Group, structure:Structure, materials:Materials,
  models:ReadonlyMap<string,Model>, overrides:Record<string,BuildingOverride>, appearances:ReadonlyMap<number,BuildingAppearance>,
  wallMaterials:ReadonlyMap<string,THREE.Material>, photoMaterials:ReadonlyMap<string,THREE.Material>,
  modelRecords:Record<string,ModelAsset>, modelMaterials:ReadonlyMap<string,THREE.Material>,profile=paintedCoast,
  finishScope?:FinishScope,heightAt:(east:number,north:number)=>number=()=>0,residential:ReadonlyMap<number,ResidentialDetail>=new Map(),
  phase04b?:{handles(id:number):boolean;add(item:Structure['buildings'][number]):void}){
  const surfaces=new Map<THREE.Material,THREE.BufferGeometry[]>()
  const facadeFinishes:FinishSample[]=[]
  const detailBuckets=new Map<string,{x:number;z:number;parts:Detail[];near:boolean}>()
  const blockers:THREE.Mesh[]=[]
  const detailMaterials=new Map<THREE.Material,THREE.Material>()
  function metreDetail(material:THREE.Material){
    if(!(material instanceof THREE.MeshStandardMaterial)||!material.map)return material
    const existing=detailMaterials.get(material)
    if(existing)return existing
    const copy=material.clone()
    copy.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        #ifdef USE_INSTANCING
          vec3 meters=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vec2 faceMeters=abs(normal.x)>.5?meters.zy:abs(normal.y)>.5?meters.xz:meters.xy;
          #ifdef USE_MAP
            vMapUv*=faceMeters;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv*=faceMeters;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv*=faceMeters;
          #endif
        #endif
      `)
    }
    copy.customProgramCacheKey=()=> 'saunter-metre-box-uv'
    detailMaterials.set(material,copy)
    return copy
  }
  const colliderMaterial=new THREE.MeshBasicMaterial()
  const data=new THREE.Group()
  data.name='OSM visual structures'
  root.add(data)
  const assets=createAttachmentBatch(data,models,modelRecords,modelMaterials)
  const replacements:{visual:THREE.Group;shell:THREE.Mesh}[]=[]
  const addSurface=(material:THREE.Material,geometry:THREE.BufferGeometry)=>{
    const group=surfaces.get(material)??[]
    group.push(geometry)
    surfaces.set(material,group)
  }
  const position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3()
  const overrideResolution=resolveBuildingOverrides(overrides,structure.buildings.map(b=>({id:b.id,ring:b.ring as [number,number][]})),id=>models.has(id))
  for(const warning of overrideResolution.warnings)console.warn('[building override]',warning)
  const cape=capeBuildings.has(structure)
  const ink=cape?inkMaterial():undefined
  const houses=ink?capeHouses(root,ink,heightAt):undefined
  for(const item of structure.buildings){
    const top=item.base+item.height
    const collider=new THREE.Mesh(wallShell(item.collision,item.foundation,top),colliderMaterial)
    collider.name=`Collision proxy / osm:way:${item.id}`
    collider.userData.sourceId=`osm:way:${item.id}`
    collider.userData.heightProvenance=item.provenance
    collider.userData.appearance='regional-inference'
    collider.updateMatrixWorld(true)
    blockers.push(collider)

    const middle=item.ring.reduce(([e,n],p)=>[e+p[0]/item.ring.length,n+p[1]/item.ring.length],[0,0])
    if(overrideResolution.hidden.has(`osm:way:${item.id}`))continue // drawn by its group's reconstructed asset
    const override=overrides[`osm:way:${item.id}`]
    const replacement=override?.reference&&override.assetId&&models.get(override.assetId)
    if(replacement){
      const visual=replacement.root.clone(true)
      const center=replacement.bounds.getCenter(new THREE.Vector3())
      const [east,north,height]=override.offsetMeters??[0,0,0]
      const wrapper=new THREE.Group()
      wrapper.name=`Building visual / osm:way:${item.id}`
      wrapper.userData={geographicFeatureId:`osm:way:${item.id}`,reference:override.reference,appearance:'reference-supplied'}
      wrapper.position.set(middle[0]+east,item.base+height,-middle[1]-north)
      wrapper.rotation.y=yawFor(override)
      wrapper.scale.set(...scaleFor(override))
      visual.position.sub(new THREE.Vector3(center.x,replacement.bounds.min.y,center.z))
      visual.traverse(node=>{
        if(node instanceof THREE.Mesh){
          node.userData.sharedGeometry=true
          node.userData.sharedMaterial=true
          node.castShadow=node.receiveShadow=true
        }
      })
      wrapper.add(visual);data.add(wrapper)
      const shell=new THREE.Mesh(wallShell(item.ring,item.foundation,top),materials.walls[0])
      data.add(shell);replacements.push({visual:wrapper,shell})
      continue
    }
    // Phase 04B (development flag only): modular region/style generator replaces the visual; the collider above is unchanged.
    if(phase04b?.handles(item.id)){phase04b.add(item);continue}
    const gx=Math.floor(middle[0]/80)*80,gz=Math.floor(-middle[1]/80)*80
    const key=`${gx}:${gz}`
    function part(material:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,kind:Detail['kind']='box',near=false){
      const id=near?key+':near':key
      const bucket=detailBuckets.get(id)??{x:gx+40,z:gz+40,parts:[],near}
      detailBuckets.set(id,bucket)
      bucket.parts.push({material,kind,matrix:new THREE.Matrix4().compose(position.set(x,y,z),rotation.setFromAxisAngle(axis,yaw),scale.set(w,h,d))})
    }
    if(ink&&item.id===fuAnHallId&&appearances.get(item.id)?.type.value==='temple'&&!override){
      fuAn(root,item,heightAt,ink)
      continue
    }
    if(houses&&!override){houses.build(item,appearances.get(item.id)!,middle);continue}
    buildFacades(item,appearances.get(item.id)!,middle,materials,wallMaterials,photoMaterials,assets,part,addSurface,
      override?.appearancePath?undefined:finishScope,facadeFinishes,heightAt,residential.get(item.id))
  }
  houses?.finish()
  assets.build()

  for(const [material,geometries] of surfaces){
    const result=mergeGeometries(geometries)
    geometries.forEach(geometry=>geometry.dispose())
    if(!result)throw new Error('Incompatible architectural surface attributes')
    const mesh=new THREE.Mesh(result,material)
    mesh.castShadow=material!==materials.weathering?.material
    if(!mesh.castShadow)mesh.renderOrder=1
    mesh.receiveShadow=true
    data.add(mesh)
  }

  const details:Bucket[]=[]
  let transitions=0,nearInstances=0,midInstances=0
  for(const {x,z,parts,near} of detailBuckets.values()){
    if(near)nearInstances+=parts.length
    else midInstances+=parts.length
    const groups=new Map<string,Detail[]>()
    for(const part of parts){
      const id=`${part.material.uuid}:${part.kind}`
      const list=groups.get(id)??[]
      list.push(part)
      groups.set(id,list)
    }
    const meshes=[]
    for(const items of groups.values()){
      if(!items.length)continue
      const {kind,material}=items[0]
      const geometry=kind==='tank'?new THREE.CylinderGeometry(.5,.5,1,12):new THREE.BoxGeometry(1,1,1)
      const mesh=new THREE.InstancedMesh(geometry,kind==='box'?metreDetail(material):material,items.length)
      items.forEach((item,i)=>mesh.setMatrixAt(i,item.matrix))
      mesh.computeBoundingSphere()
      mesh.receiveShadow=true
      mesh.castShadow=kind==='tank'
      data.add(mesh)
      meshes.push(mesh)
    }
    details.push({meshes,x,z,near,visible:true})
  }

  return {
    facadeFinishes,
    blockers,
    stats:()=>({transitions,nearInstances,midInstances,batches:details.reduce((n,b)=>n+b.meshes.length,0),
      visible:details.reduce((n,b)=>n+(b.visible?b.meshes.length:0),0)}),
    update(camera:THREE.Camera, overview:boolean){
      assets.update(camera,overview)
      for(const {visual,shell} of replacements){
        visual.visible=!overview&&visual.position.distanceToSquared(camera.position)<profile.detail.architecture**2
        shell.visible=!visual.visible
      }
      for(const bucket of details){
        const {x,z,meshes,near}=bucket
        const range=near?(bucket.visible?115:100):profile.detail.architecture
        const show=!overview && (camera.position.x-x)**2+(camera.position.z-z)**2 < range**2
        if(show!==bucket.visible){if(near)transitions++;bucket.visible=show}
        for(const mesh of meshes)mesh.visible=show
      }
    },
    dispose(){
      assets.dispose()
      for(const {meshes} of details)for(const mesh of meshes)mesh.dispose()
      for(const mesh of blockers)mesh.geometry.dispose()
      colliderMaterial.dispose()
    },
  }
}
