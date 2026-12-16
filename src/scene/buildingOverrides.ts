// Phase 04B: pure resolution of BuildingOverride records (no Three.js, testable in Node).
// An override is keyed by its owner feature (`osm:way:<id>`). Optional `groupIds` / `exclusionPolygon`
// let one reconstructed asset stand in for several OSM footprints; the members are then hidden so the
// building is never drawn twice. Collision is resolved but *not* changed at runtime in Phase 04B: the
// character still collides with the GIS footprints unless a later phase explicitly enables proxies.
import type { BuildingOverride } from './environmentAssets'

type Pt=[number,number]
export type OverrideFootprint={id:number;ring:Pt[]}
export type OverrideResolution={
  /** feature key -> owner key, for every footprint replaced by an override (owner included). */
  ownerOf:Map<string,string>
  /** Footprints whose procedural/regional visual must be suppressed because a group asset covers them. */
  hidden:Set<string>
  /** Collision mode per owner (default 'footprint' = unchanged GIS collision). */
  collision:Map<string,'footprint'|'proxy'|'none'>
  conflicts:{feature:string;owners:string[]}[]
  warnings:string[]
}

const key=(id:number)=>`osm:way:${id}`
function inside(p:Pt,ring:Pt[]){
  let hit=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j]
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit
  }
  return hit
}
const centroid=(r:Pt[])=>r.reduce((s,p)=>[s[0]+p[0]/r.length,s[1]+p[1]/r.length] as Pt,[0,0] as Pt)

/** An override only takes effect when it can actually replace the visual (same rule as architecture.ts). */
export const overrideActive=(o:BuildingOverride|undefined,hasModel:(assetId:string)=>boolean)=>
  !!(o?.reference&&o.assetId&&hasModel(o.assetId))

export function resolveBuildingOverrides(overrides:Record<string,BuildingOverride>,footprints:OverrideFootprint[],
  hasModel:(assetId:string)=>boolean):OverrideResolution{
  const known=new Set(footprints.map(f=>key(f.id)))
  const claims=new Map<string,string[]>()
  const res:OverrideResolution={ownerOf:new Map(),hidden:new Set(),collision:new Map(),conflicts:[],warnings:[]}
  const claim=(feature:string,owner:string)=>{const list=claims.get(feature)??[];if(!list.includes(owner))list.push(owner);claims.set(feature,list)}
  for(const [owner,o] of Object.entries(overrides).sort(([a],[b])=>a.localeCompare(b))){
    if(!overrideActive(o,hasModel))continue
    if(!known.has(owner)){res.warnings.push(`${owner}: owner footprint not in this tile`);continue}
    claim(owner,owner)
    for(const member of o.groupIds??[]){
      if(!known.has(member)){res.warnings.push(`${owner}: group member ${member} not in this tile`);continue}
      claim(member,owner)
    }
    if(o.exclusionPolygon&&o.exclusionPolygon.length>=3){
      for(const f of footprints)if(inside(centroid(f.ring),o.exclusionPolygon))claim(key(f.id),owner)
    }
    const mode=o.collision??'footprint'
    if(mode==='proxy'&&!o.collisionProxyPath)res.warnings.push(`${owner}: collision 'proxy' without collisionProxyPath, keeping footprint collision`)
    res.collision.set(owner,mode==='proxy'&&!o.collisionProxyPath?'footprint':mode)
  }
  for(const [feature,owners] of claims){
    // A feature claimed by two different active overrides is a conflict: neither group may hide it, and the
    // owner itself keeps priority for its own footprint. Lexicographic order keeps the result deterministic.
    const self=owners.includes(feature)?feature:undefined
    if(owners.length>1&&!self){res.conflicts.push({feature,owners});continue}
    if(owners.length>1)res.conflicts.push({feature,owners})
    const owner=self??owners[0]
    res.ownerOf.set(feature,owner)
    if(owner!==feature)res.hidden.add(feature)
  }
  return res
}

/** Three.js yaw (radians, about +Y) for a bearing in degrees clockwise from north.
 *  Legacy `headingDegrees` keeps its historic meaning (counter-clockwise about +Y) so existing scenes do not move. */
export function yawFor(o:BuildingOverride){
  if(o.bearingDegrees!==undefined)return -o.bearingDegrees*Math.PI/180
  return (o.headingDegrees??0)*Math.PI/180
}
export function scaleFor(o:BuildingOverride):[number,number,number]{
  if(o.scale3)return o.scale3
  const s=o.scale??1;return [s,s,s]
}
