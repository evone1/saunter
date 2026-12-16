// Phase 04B pilot: region/style-driven modular buildings, enabled only behind a development flag.
// GIS footprints, building IDs, road IDs and the traveller's collision are untouched: only visuals change.
import * as THREE from 'three'
import type { Geography } from '../geography'
import type { Building, Structure } from '../structure'
import type { createMaterials } from '../materials'
import { Kit, type MatKey } from './kit'
import { buildRecipe, GENERATOR_ID, type Pt } from './recipe'
import { buildTownhouse, buildShelter, type BuildInput } from './building'
import { buildTemple } from './temple'
import type { BuildingRecipe, RegionProfile, StyleProfile } from './types'

type Materials=Awaited<ReturnType<typeof createMaterials>>
export type Phase04bMode='pilot'|'tile'
export type Phase04bOptions={mode:Phase04bMode;center:Pt;radius:number;regionId?:string;styleId?:string;fresh?:boolean}

const TEXTURES:Partial<Record<MatKey,[string,number]>>={
  plaster:['plaster',1],tile:['tile',1],brick:['brick',1],concrete:['concrete',1],'metal-wall':['roof-corrugated-metal',1],
  'tile-roof':['roof-red-tile',1],'metal-roof':['roof-corrugated-metal',1],wood:['wood',1],awning:['awning-fabric',1],
  stone:['concrete',1],trim:['plaster',1],
}

async function json<T>(path:string):Promise<T|undefined>{
  try{const r=await fetch(path);return r.ok?await r.json() as T:undefined}catch{return undefined}
}

export async function loadPhase04bProfiles(regionId='taiwan-subtropical-island-v1',styleId='painted-coast-v1'){
  const [region,style]=await Promise.all([
    json<RegionProfile>(`/assets/phase04/region-profiles/${regionId}.json`),
    json<StyleProfile>(`/assets/phase04/style-profiles/${styleId}.json`),
  ])
  if(!region||!style)throw Error('Phase 04B profiles missing')
  return {region,style}
}

async function createKitMaterials(materials:Materials){
  const out=new Map<MatKey,THREE.Material>()
  await Promise.all(Object.entries(TEXTURES).map(async ([key,[id,uv]])=>{
    const base=await materials.getMaterial(id,uv)
    const m=base.clone() as THREE.MeshStandardMaterial
    m.vertexColors=true;m.color.set('#ffffff');m.side=THREE.DoubleSide
    if(key==='stone'||key==='trim'){m.roughness=.92}
    m.name=`phase04b:${key}`
    out.set(key as MatKey,m)
  }))
  const plain=(key:MatKey,roughness:number,metalness=0)=>{
    const m=new THREE.MeshStandardMaterial({name:`phase04b:${key}`,vertexColors:true,roughness,metalness,side:THREE.DoubleSide})
    out.set(key,m)
  }
  plain('metal',.55,.18);plain('ornament',.62,.04)
  out.set('glass',materials.glass);out.set('dark',materials.dark)
  return out
}

export function partyEdges(ring:Pt[],neighbours:Pt[][]){
  const seg=(p:Pt,a:Pt,b:Pt)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
  return ring.map((a,i)=>{
    const b=ring[(i+1)%ring.length];if(Math.hypot(b[0]-a[0],b[1]-a[1])<1.5)return false
    const mid:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2]
    return neighbours.some(n=>n.some((p,k)=>seg(mid,p,n[(k+1)%n.length])<.9))
  })
}

export async function createPhase04b(geo:Geography,structure:Structure,materials:Materials,options:Phase04bOptions){
  const {region,style}=await loadPhase04bProfiles(options.regionId,options.styleId)
  // Reviewed recipe sets (data-src/phase04/building-appearances, published by scripts/phase04b/export-recipes.mjs).
  // Used only when they were made for the same region profile and generator; otherwise generate afresh.
  const publishedSet=options.fresh?undefined:await json<{regionProfileId:string;generator:string;recipes:Record<string,BuildingRecipe>}>(`/assets/phase04/pilot/${geo.manifest.tileId}.json`)
  const published=publishedSet?.regionProfileId===region.id&&publishedSet.generator===GENERATOR_ID?publishedSet:undefined
  const kitMaterials=await createKitMaterials(materials)
  const near=new Kit(style),low=new Kit(style)
  const recipes=new Map<number,BuildingRecipe>()
  const centroid=(r:Pt[])=>r.reduce((s,p)=>[s[0]+p[0]/r.length,s[1]+p[1]/r.length],[0,0]) as Pt
  const index=structure.buildings.map(b=>({b,c:centroid(b.ring as Pt[])}))
  const handles=(id:number)=>{
    if(options.mode==='tile')return true
    const item=index.find(x=>x.b.id===id);if(!item)return false
    return Math.hypot(item.c[0]-options.center[0],item.c[1]-options.center[1])<=options.radius
  }
  let built=0,failed=0
  const t0=performance.now()
  function add(item:Building){
    const ring=item.ring as Pt[],c=centroid(ring)
    const neighbours=index.filter(x=>x.b.id!==item.id&&Math.hypot(x.c[0]-c[0],x.c[1]-c[1])<45).map(x=>x.b.ring as Pt[])
    const tags=geo.manifest.buildings?.[item.id as unknown as keyof typeof geo.manifest.buildings] as {levels?:number|null;directHeight?:number|null}|undefined
    const recipe=published?.recipes[`osm:way:${item.id}`]??buildRecipe({id:item.id,tileId:geo.manifest.tileId,ring,buildingTag:item.use,
      levels:tags?.levels??null,heightM:tags?.directHeight??null,front:item.front},
      {places:geo.cell.places as {osmId:number;tags:Record<string,string>;center:Pt}[],neighbours,roadDistance:p=>structure.roadDistance(p)},region,style)
    recipes.set(item.id,recipe)
    const input:BuildInput={ring,base:item.base,foundation:item.foundation,recipe,party:partyEdges(ring,neighbours)}
    try{
      if(recipe.module==='temple'&&recipe.temple)buildTemple(near,low,input)
      else if(recipe.module==='shelter')buildShelter(near,low,input)
      else buildTownhouse(near,low,input)
      built++
    }catch(error){failed++;console.warn('Phase 04B building failed',item.id,error)}
  }
  function finish(root:THREE.Group){
    const group=new THREE.Group();group.name='Phase 04B modular architecture'
    const nearTriangles=near.triangles(),lowTriangles=low.triangles()
    const nearGroup=near.build(kitMaterials,'Phase 04B near'),lowGroup=low.build(kitMaterials,'Phase 04B massing')
    lowGroup.visible=false
    group.add(nearGroup,lowGroup);root.add(group)
    const stats={mode:options.mode,buildings:built,failed,nearTriangles,lowTriangles,
      nearMeshes:nearGroup.children.length,lowMeshes:lowGroup.children.length,buildMs:Math.round(performance.now()-t0),
      regionProfile:region.id,styleProfile:style.id,published:!!published}
    const centre=new THREE.Vector3(options.center[0],0,-options.center[1])
    return {
      group,stats,recipes,
      update(camera:THREE.Camera,overview:boolean){
        const far=options.mode==='pilot'&&camera.position.distanceTo(centre)>options.radius+style.lod.nearDetailM
        const massing=(overview&&style.lod.overviewUsesMassing)||far
        nearGroup.visible=!massing;lowGroup.visible=massing
      },
    }
  }
  return {handles,add,finish,recipes,region,style}
}
export type Phase04b=Awaited<ReturnType<typeof createPhase04b>>
