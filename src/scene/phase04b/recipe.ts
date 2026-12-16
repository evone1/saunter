// Phase 04B: GIS facts + RegionProfile rules -> per-building recipe with per-field evidence.
// Pure TypeScript (no Three.js) so the same code runs in the browser and in offline scripts.
import { hashKey, rng, pick, between, intBetween } from './seed'
import type { BuildingRecipe, Claim, Evidence, RegionProfile, StyleProfile, TypologyRule } from './types'

export type Pt=[number,number]
export type RecipeInput={
  id:number; tileId:string; ring:Pt[]; buildingTag:string; levels?:number|null; heightM?:number|null
  front?:{index:number;distance:number}
}
/** Where the footprints and tags came from. Synthetic test data is labelled as such in every derived field. */
export type RecipeSource={id:string;kind:'gis'|'synthetic';namespace:'osm:way'|'synthetic:way'}
export const OSM_SOURCE:RecipeSource={id:'osm-2026-12-09',kind:'gis',namespace:'osm:way'}
export type RecipeContext={
  places:{osmId:number;tags:Record<string,string>;center:Pt}[]
  neighbours:Pt[][]                       // other footprints near this one (for party walls)
  roadDistance?:(p:Pt)=>number
  source?:RecipeSource                    // default: the OSM extract used by every production tile
  rowKey?:string                          // 04C-C1: frontage run of this building (frontageRuns); used only by arcade.fit 'frontage-depth'
}
export const GENERATOR_ID='saunter-phase04b-procedural-v1'

const regional:Evidence={kind:'regional-template'}
const c=<T>(value:T,evidence:Evidence=regional,note?:string):Claim<T>=>note?{value,evidence,note}:{value,evidence}

export function signedArea(r:Pt[]){let s=0;for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];s+=a[0]*b[1]-b[0]*a[1]}return s/2}
export function inRing([x,y]:Pt,r:Pt[]){
  let inside=false
  for(let i=0,j=r.length-1;i<r.length;j=i++){
    const [xi,yi]=r[i],[xj,yj]=r[j]
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside
  }
  return inside
}
function segDist(p:Pt,a:Pt,b:Pt){
  const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy
  const t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)
}
/** Oriented bounding box of a footprint (long axis first). */
export function obb(ring:Pt[]){
  let best={area:Infinity,axis:[1,0] as Pt,u:[0,0] as Pt,v:[0,0] as Pt}
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],l=Math.hypot(b[0]-a[0],b[1]-a[1])
    if(l<.3)continue
    const ax:Pt=[(b[0]-a[0])/l,(b[1]-a[1])/l],cr:Pt=[-ax[1],ax[0]]
    const us=ring.map(p=>p[0]*ax[0]+p[1]*ax[1]),vs=ring.map(p=>p[0]*cr[0]+p[1]*cr[1])
    const u:Pt=[Math.min(...us),Math.max(...us)],v:Pt=[Math.min(...vs),Math.max(...vs)]
    const area=(u[1]-u[0])*(v[1]-v[0])
    if(area<best.area)best={area,axis:ax,u,v}
  }
  let {axis,u,v}=best
  if(v[1]-v[0]>u[1]-u[0]){ // long axis first
    const cr:Pt=[-axis[1],axis[0]]
    const nu=v,nv:Pt=[-u[1],-u[0]]
    axis=cr;u=nu;v=nv
  }
  const cross:Pt=[-axis[1],axis[0]]
  const cu=(u[0]+u[1])/2,cv=(v[0]+v[1])/2
  const center:Pt=[axis[0]*cu+cross[0]*cv,axis[1]*cu+cross[1]*cv]
  return {axis,cross,center,length:u[1]-u[0],width:v[1]-v[0],area:best.area}
}

/** Minimum room depth kept behind an arcade, and the largest sideways drift allowed when the front corners are pulled in. */
export const ARCADE_MIN_ROOM_M=4, ARCADE_MAX_DRIFT_M=.15
/**
 * Can the ground storey be pulled back by `depth` along the front edge's inward normal (building.ts insetEdge) without
 * leaving the footprint, crossing the next corners, or drifting sideways into a neighbour (oblique side walls)?
 */
export function arcadeFits(ring:Pt[],index:number,depth:number){
  const n=ring.length,a=ring[index],b=ring[(index+1)%n]
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1e-6)return false
  const dir:Pt=[(b[0]-a[0])/len,(b[1]-a[1])/len],inward:Pt=[-dir[1],dir[0]]   // ring is counter-clockwise
  const depthOf=(p:Pt)=>(p[0]-a[0])*inward[0]+(p[1]-a[1])*inward[1]
  if(Math.max(...ring.map(depthOf))<depth+ARCADE_MIN_ROOM_M)return false
  // the two side walls that meet the front corners
  for(const [corner,next] of [[a,ring[(index-1+n)%n]],[b,ring[(index+2)%n]]] as [Pt,Pt][]){
    const dx=next[0]-corner[0],dy=next[1]-corner[1],l=Math.hypot(dx,dy)
    const d=depthOf(next);if(l<1e-6||d<depth+1)return false            // side wall too short: the inset would cross it
    const sideways=Math.abs(dx*dir[0]+dy*dir[1])/l, cos=Math.sqrt(Math.max(1e-9,1-sideways*sideways))
    if(depth*sideways/cos>ARCADE_MAX_DRIFT_M)return false                  // oblique side wall: inset corner leaves the party line
  }
  return true
}

/**
 * 04C-C1: group row houses into frontage runs so one street face shares one arcade decision and depth.
 * Two buildings join when they share a wall (< 0.9 m), face the same way (< 15 deg) and their fronts lie on the
 * same street line (< 2 m apart). Returns building id -> run key (the smallest id of the run). Pure; deterministic.
 */
export function frontageRuns(items:{id:number;ring:Pt[];front?:{index:number}}[]):Map<number,string>{
  const parent=new Map<number,number>(items.map(b=>[b.id,b.id]))
  const find=(x:number):number=>{let r=x;while(parent.get(r)!==r)r=parent.get(r)!;parent.set(x,r);return r}
  const info=items.filter(b=>b.front).map(b=>{
    const n=b.ring.length,a=b.ring[b.front!.index],c=b.ring[(b.front!.index+1)%n],l=Math.hypot(c[0]-a[0],c[1]-a[1])||1
    const dir:Pt=[(c[0]-a[0])/l,(c[1]-a[1])/l],out:Pt=[dir[1],-dir[0]]
    const centre=b.ring.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]) as Pt
    return {b,dir,out,a,centre}
  })
  for(let i=0;i<info.length;i++)for(let j=i+1;j<info.length;j++){
    const p=info[i],q=info[j]
    if(Math.hypot(p.centre[0]-q.centre[0],p.centre[1]-q.centre[1])>45)continue
    if(p.out[0]*q.out[0]+p.out[1]*q.out[1]<Math.cos(15*Math.PI/180))continue
    if(Math.abs((q.a[0]-p.a[0])*p.out[0]+(q.a[1]-p.a[1])*p.out[1])>2)continue
    const shared=p.b.ring.some((m,k)=>{const nx=p.b.ring[(k+1)%p.b.ring.length],mid:Pt=[(m[0]+nx[0])/2,(m[1]+nx[1])/2]
      return Math.hypot(nx[0]-m[0],nx[1]-m[1])>=1.5&&q.b.ring.some((r,t)=>segDist(mid,r,q.b.ring[(t+1)%q.b.ring.length])<.9)})
    if(shared){const ri=find(p.b.id),rj=find(q.b.id);if(ri!==rj)parent.set(Math.max(ri,rj),Math.min(ri,rj))}
  }
  return new Map(items.map(b=>[b.id,String(find(b.id))]))
}

export function poiKinds(tags:Record<string,string>){
  const kinds:string[]=[]
  if(tags.shop){kinds.push('shop',tags.shop)}
  if(tags.amenity){kinds.push(tags.amenity);if(['restaurant','fast_food','food_court'].includes(tags.amenity))kinds.push('food')}
  if(tags.tourism){kinds.push(tags.tourism);if(['hotel','guest_house','hostel','motel','apartment'].includes(tags.tourism))kinds.push('lodging')}
  return kinds
}

function matches(rule:TypologyRule,f:{tags:Record<string,string[]>;kinds:string[];area:number;frontage:number;partyWalls:boolean}){
  const w=rule.when
  if(w.tags&&!Object.entries(w.tags).some(([k,values])=>(f.tags[k]??[]).some(v=>values.includes(v))))return false
  if(w.poiKinds&&!w.poiKinds.some(k=>f.kinds.includes(k)))return false
  if(w.areaM2&&(f.area<w.areaM2[0]||f.area>w.areaM2[1]))return false
  if(w.frontageMaxM!==undefined&&!(f.frontage<=w.frontageMaxM))return false
  if(w.partyWalls!==undefined&&w.partyWalls!==f.partyWalls)return false
  return true
}

export function buildRecipe(input:RecipeInput,ctx:RecipeContext,region:RegionProfile,style:StyleProfile):BuildingRecipe{
  const ring=input.ring
  const area=Math.abs(signedArea(ring))
  const box=obb(ring)
  const source=ctx.source??OSM_SOURCE
  const synthetic=source.kind==='synthetic'
  const featureId=`${source.namespace}:${input.id}`
  const gis:Evidence={kind:source.kind,reference:source.id}
  const inferred:Evidence=synthetic?{kind:'synthetic',reference:source.id}:{kind:'data-inferred'}
  const tagInferred:Evidence=synthetic?inferred:{kind:'data-inferred',reference:source.id}
  const seed=hashKey(featureId)
  const random=rng(seed)
  // --- GIS facts
  const tags:Record<string,string[]>={building:[input.buildingTag]}
  const kinds:string[]=[]
  // The building's own OSM tags win: a POI node that merely falls inside the footprint (e.g. a temple's
  // name node drawn inside its forecourt shelter) must not override what the way itself says it is.
  const own=ctx.places.find(p=>p.osmId===input.id)?.tags??{}
  for(const [k,v] of Object.entries(own)){(tags[k]??=[]).push(v)}
  kinds.push(...poiKinds(own))
  for(const place of ctx.places){
    if(place.osmId===input.id||!inRing(place.center,ring))continue
    for(const [k,v] of Object.entries(place.tags)){if(!(k in own))(tags[k]??=[]).push(v)}
    kinds.push(...poiKinds(own.amenity?{...place.tags,amenity:''}:place.tags).filter(Boolean))
  }
  const edges=ring.map((a,i)=>[a,ring[(i+1)%ring.length]] as [Pt,Pt])
  const party=edges.map(([a,b])=>{
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1.5)return false
    const mid:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2]
    return ctx.neighbours.some(n=>n.some((p,i)=>segDist(mid,p,n[(i+1)%n.length])<.9))
  })
  const partyWalls=party.some(Boolean)
  const frontage=input.front?.distance??Infinity
  // --- typology from region rules (highest priority match)
  const rules=[...region.typologyRules].sort((a,b)=>b.priority-a.priority)
  const rule=rules.find(r=>matches(r,{tags,kinds,area,frontage,partyWalls}))
  // fallback = the region's catch-all rule (gated: every RegionProfile must have one)
  const typologyId=rule?.typology??region.typologyRules.find(r=>!Object.keys(r.when).length)?.typology??'bungalow'
  const spec=region.typologies[typologyId]
  if(!spec)throw Error(`RegionProfile ${region.id}: typology "${typologyId}" is not defined`)
  const typeEvidence:Evidence=rule&&(rule.when.tags||rule.when.poiKinds)?tagInferred:regional
  // --- storeys / heights
  let storeys:Claim<number>
  if(input.levels)storeys=c(input.levels,gis)
  else{
    let s=pick(random,spec.storeys)
    if(area<30)s=Math.min(s,2)
    if(area<55&&!partyWalls)s=Math.min(s,3)
    storeys=c(s,regional)
  }
  const groundH=between(random,region.groundStoreyHeightM),storeyH=between(random,region.storeyHeightM)
  // --- front edge
  const frontEdge=input.front?c(input.front.index,inferred,'nearest road edge (GIS)'):c(null,{kind:'unknown'})
  const frontLen=input.front?Math.hypot(edges[input.front.index][1][0]-edges[input.front.index][0][0],edges[input.front.index][1][1]-edges[input.front.index][0][1]):0
  // arcade decided per street line (row houses on the same frontage share it)
  let arcade:Claim<{depthM:number}|null>=c(null)
  if(input.front&&spec.arcade.probability>0&&storeys.value>=2&&ring.length<=6&&frontLen>=spec.arcade.minFrontM&&input.front.distance<9){
    const [a,b]=edges[input.front.index]
    const bearing=Math.round(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI/12)
    const nx=(b[1]-a[1])/frontLen,ny=-(b[0]-a[0])/frontLen
    const line=Math.round((a[0]*nx+a[1]*ny)/3)
    const v2=(spec.arcade.fit??'obb')==='frontage-depth'
    const rowRandom=rng(hashKey(v2&&ctx.rowKey?`${input.tileId}:run:${ctx.rowKey}`:`${input.tileId}:frontage:${((bearing%15)+15)%15}:${line}`))
    const depth=between(rowRandom,spec.arcade.depthM)
    // v1 ('obb', default): both OBB sides > depth + 4 m, which rejects every 4-6 m wide row house.
    // 'frontage-depth' (04C-C1 experiment): what the builder needs is room BEHIND the arcade, perpendicular to the frontage.
    const depthOk=v2?
      !party[input.front.index]&&arcadeFits(ring,input.front.index,depth):box.width>depth+4&&box.length>depth+4
    if(rowRandom()<spec.arcade.probability&&depthOk)arcade=c({depthM:+depth.toFixed(2)},regional)
  }
  const balcony=storeys.value>=2&&input.front&&random()<spec.balcony.probability?
    c({storeys:Array.from({length:storeys.value-1},(_,i)=>i+1).filter(()=>random()<.8),depthM:+between(random,spec.balcony.depthM).toFixed(2),
      railing:pick(random,spec.balcony.railing)},regional):c(null)
  if(balcony.value&&!balcony.value.storeys.length)balcony.value.storeys=[1]
  const finish=pick(random,spec.wallFinish)
  const templeType=spec.module==='temple'
  const pal=(name:string)=>pick(random,region.palettes[name]??[{value:'#eeeeee',weight:1}])
  const palette=c({
    wall:finish==='tile'?pal('tileWall'):templeType?pal('templeWall'):pal('wall'),
    trim:pal('trim'),plinth:pal('plinth'),door:pal('door'),shutter:pal('shutter'),
    roof:templeType?pal('templeRoof'):pal('tileRoof'),awning:pal('awning'),tank:pal('tank'),
    accent:templeType?pal('templeAccent'):pal('metalRoof'),
  },regional)
  let roof=pick(random,spec.roof)
  const rect=area/box.area
  // a shelter that holds a place-of-worship node is a temple forecourt pavilion (拜亭): use the temple canopy
  const forecourt=spec.module==='shelter'&&ctx.places.some(p=>p.osmId!==input.id&&p.tags.amenity==='place_of_worship'&&inRing(p.center,ring))
  if(forecourt)roof='temple-canopy'
  if(['gabled-tile','hipped-tile','gabled-metal','shed-metal'].includes(roof)&&rect<.82)roof=storeys.value>1?'flat-parapet':roof==='shed-metal'?'flat-parapet':roof
  const recipe:BuildingRecipe={
    $type:'BuildingRecipe',schemaVersion:1,geographicFeatureId:featureId,tileId:input.tileId,
    regionProfileId:region.id,styleProfileId:style.id,seed,generator:GENERATOR_ID,
    footprint:c(synthetic?'synthetic':'osm',gis),typology:c(typologyId,typeEvidence),module:spec.module,
    storeys,groundStoreyHeightM:c(+groundH.toFixed(2),regional),storeyHeightM:c(+storeyH.toFixed(2),regional),
    roof:c(roof,forecourt?tagInferred:regional),frontEdge,arcade,balconies:balcony,
    groundFloor:c(kinds.some(k=>['shop','food','cafe','restaurant'].includes(k))&&spec.groundFloor.some(g=>g.value.startsWith('shop'))?
      (random()<.5?'shop-glazing':'shop-shutter'):pick(random,spec.groundFloor),kinds.length?inferred:regional),
    grilles:c(random()<spec.grilles),wallFinish:c(finish),palette,
    rooftop:c({waterTanks:roof.startsWith('flat')?intBetween(random,spec.waterTanks):0,
      stairHousing:roof.startsWith('flat')&&storeys.value>=2&&area>35&&random()<spec.stairHousing}),
    airConditioners:c(intBetween(random,spec.airConditioners)),awning:c(!!input.front&&random()<spec.awning),
    pipes:c(random()<spec.pipes),signFrame:c(!!input.front&&random()<spec.signFrame),
  }
  if(spec.temple){
    const t=spec.temple
    // the temple faces the short end with the most open approach (nearest road beyond that end)
    const ends=edges.map(([a,b],i)=>{
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dir:Pt=[(b[0]-a[0])/len,(b[1]-a[1])/len]
      const along=Math.abs(dir[0]*box.axis[0]+dir[1]*box.axis[1])
      const out:Pt=[dir[1],-dir[0]],mid:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2]
      const probe:Pt=[mid[0]+out[0]*8,mid[1]+out[1]*8]
      return {i,len,along,score:(ctx.roadDistance?.(probe)??0)}
    }).filter(e=>e.along<.5&&e.len>2).sort((a,b)=>a.score-b.score)
    const frontIndex=ends[0]?.i??input.front?.index??0
    recipe.temple=c({
      frontEdge:frontIndex,platformM:t.platformM,wallHeightM:+between(random,t.wallHeightM).toFixed(2),
      porticoDepthM:+(box.length*t.porticoDepthRatio).toFixed(2),columns:t.columnCount,swallowtailM:+between(random,t.swallowtailM).toFixed(2),
      ornaments:{ridgeFinial:random()<t.ornaments.ridgeFinial,ridgeDragons:random()<t.ornaments.ridgeDragons,lanterns:random()<t.ornaments.lanterns,
        incenseBurner:random()<t.ornaments.incenseBurner,stoneLions:random()<t.ornaments.stoneLions,plaqueFrame:random()<t.ornaments.plaqueFrame},
    },regional,'Regional Minnan temple vocabulary; not the documented appearance of this temple')
    recipe.frontEdge=c(frontIndex,inferred,'short end facing the nearest open approach (GIS)')
  }
  return recipe
}
