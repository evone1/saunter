import {inLand,inRing,segmentDistance,stableNoise,type Geography,type Point} from './geography'
import type {Structure,Building} from './structure'
import type {BuildingAppearance,Opening,Attachment,Evidence} from './buildingAppearance'

type SliceSpec={tileId:string;roadFeatureId:number;endpoints:[Point,Point];frontageMeters:number;groveReachMeters:number}
const slices:SliceSpec[]=[{
  tileId:'3826-E186000-N2472000',roadFeatureId:631441297,
  endpoints:[[765.20,411.45],[673.67,483.13]],frontageMeters:16,groveReachMeters:190,
}]

export function streetSlice(geo:Geography,structure:Structure){
  const spec=streetSliceSpec(geo.manifest.tileId)
  if(!spec)return undefined
  // Resolve the configured window through the original GIS centre-line segments.
  const [a,b]=spec.endpoints
  const axis=b.map((v,i)=>v-a[i])
  const size=axis[0]**2+axis[1]**2
  const segments=structure.segments.filter(seg=>{
    if(!seg.id.startsWith(spec.roadFeatureId+':'))return false
    const mid=seg.a.map((v,i)=>(v+seg.b[i])/2)
    const t=((mid[0]-a[0])*axis[0]+(mid[1]-a[1])*axis[1])/size
    return t>=0&&t<=1&&segmentDistance(mid,a,b)<9
  })
  if(!segments.length)return undefined
  const gap=(p:Point)=>Math.min(...segments.map(s=>segmentDistance(p,s.a,s.b)))
  const frontage=(p:Point)=>gap(p)<=spec.frontageMeters
  return {...spec,segments,gap,frontage}
}
export const streetSliceSpec=(tileId:string)=>slices.find(item=>item.tileId===tileId)
export type StreetSlice=NonNullable<ReturnType<typeof streetSlice>>
export type SlicePlant={x:number;n:number;height:number;yaw:number;spread:number;depth:number;kind:'tree'|'shrub'|'palm'|'groundcover';source:'regional-template'|'gis';referenceId?:string}

export function* planStreetGroveSteps(geo:Geography,structure:Structure,slice:StreetSlice,isPaved:(point:Point)=>boolean){
  const [oe,on]=geo.manifest.sceneOrigin
  const {widthMeters,heightMeters}=geo.cell.properties
  const plants:SlicePlant[]=[]
  const greens=geo.landUse.filter(a=>/wood|forest|scrub|orchard|grassland|meadow/.test(a.kind))
    .map(a=>({id:a.id,ring:a.ring.map(([e,n])=>[e-oe,n-on])}))
  // The nearest centreline minus the largest half-width is a lower bound.
  const halfWidth=structure.segments.reduce((d,v)=>Math.max(d,v.width*.5),0)
  const roadGap=(p:Point)=>structure.segments.reduce((d,v)=>Math.min(d,segmentDistance(p,v.a,v.b)-v.width/2),Infinity)
  const suitable=(p:Point,clear:number)=>{
    const [x,n]=p
    return x>3&&x<widthMeters-3&&n>3&&n<heightMeters-3&&inLand(p,geo.cell.land)&&!isPaved(p)&&
      structure.harborDistance(p)>14&&(structure.roadDistance(p)>halfWidth+clear||roadGap(p)>clear)&&structure.buildingClearance(p)>clear&&
      Math.hypot(geo.height(x+1,n)-geo.height(x-1,n),geo.height(x,n+1)-geo.height(x,n-1))<1.23
  }
  function add(p:Point,height:number,seed:number,kind:SlicePlant['kind'],source:SlicePlant['source']='regional-template',referenceId?:string){
    const form=Math.floor(stableNoise(seed,92)*3)
    const [spread,depth]=[[1.04,1.15],[1.23,1.07],[.82,.88]][form]
    plants.push({x:p[0],n:p[1],height,yaw:stableNoise(seed,18)*Math.PI*2,spread,depth,kind,source,referenceId})
  }
  const [a,b]=slice.endpoints
  const bounds=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]
  const spaced=(p:Point,gap:number)=>!plants.some(v=>(v.kind==='tree'||v.kind==='palm')&&Math.hypot(p[0]-v.x,p[1]-v.n)<gap)
  for(const place of geo.cell.places.filter(p=>p.tags.natural==='tree')){
    if(slice.gap(place.center)>slice.groveReachMeters||!suitable(place.center,1.2))continue
    const tagged=Number(place.tags.height)
    add(place.center,tagged>=3&&tagged<=14?tagged:7,place.osmId,'tree','gis','osm:node:'+place.osmId)
  }
  // Clear planting pockets at entrances and an irregular canopy belt on higher ground.
  const candidates:{p:Point;score:number;seed:number;building:number;green:boolean}[]=[]
  for(let e=Math.max(3,bounds[0]-175);e<Math.min(widthMeters-3,bounds[2]+175);e+=7)
    for(let n=Math.max(3,bounds[1]-180);n<Math.min(heightMeters-3,bounds[3]+180);n+=7){
      yield
      const seed=Math.imul(Math.round(e+oe),73856093)^Math.imul(Math.round(n+on),19349663)
      const p=[e+(stableNoise(seed,2)-.5)*5,n+(stableNoise(seed,3)-.5)*5], gap=slice.gap(p)
      if(gap>slice.groveReachMeters||!suitable(p,gap<28?4.60:3.2))continue
      const building=structure.buildingClearance(p), green=greens.some(g=>inRing(p,g.ring))
      const patch=.5+.5*Math.sin(e*.075+n*.018)*Math.cos(n*.10-e*.02)
      if(gap>=28&&!green&&(patch<.59||geo.height(e,n)<12))continue
      if(gap<28&&building<3.1)continue
      candidates.push({p,seed,building,green,score:(gap<28?gap*.04:1.1)+(green?-1:0)-patch*.55+stableNoise(seed,17)*.24})
    }
  candidates.sort((a,b)=>a.score-b.score)
  let streetCount=0, groveCount=0
  for(const {p,seed,building,green} of candidates){
    yield
    const street=slice.gap(p)<28
    if((street?streetCount>=14:groveCount>=70)||!spaced(p,street?9:6.8))continue
    const kind=street&&building>5&&stableNoise(seed,62)>.80?'palm':'tree'
    add(p,kind==='palm'?5.3+3*stableNoise(seed,81):street?
      5.1+Math.min(5.9,building*.28)*stableNoise(seed,8):5.6+5.5*stableNoise(seed,8),seed,kind)
    if(street)streetCount++;else groveCount++
    for(let i=0;i<(street?4:3);i++){
      const theta=stableNoise(seed,41+i)*Math.PI*2, radius=2.5+i*.67
      const point=[p[0]+Math.cos(theta)*radius,p[1]+Math.sin(theta)*radius]
      if(suitable(point,.95)){
        add(point,i===0?1.15+stableNoise(seed,51+i)*.85:.42+stableNoise(seed,51+i)*.60,seed+i,'shrub')
        const fringe=[point[0]+Math.cos(theta)*1.35,point[1]+Math.sin(theta)*1.35]
        if(suitable(fringe,.95))add(fringe,.22+stableNoise(seed,72+i)*.28,seed+i,'groundcover')
      }
    }
  }
  return plants
}

export function refineStreetFacade(base:BuildingAppearance,building:Building,slice:StreetSlice):BuildingAppearance{
  if(!building.front||base.evidence.kind==='photo-checked'||base.evidence.kind==='measured')return base
  const faceIndex=building.front.index
  const a=building.ring[faceIndex],b=building.ring[(faceIndex+1)%building.ring.length]
  if(!slice.frontage([(a[0]+b[0])/2,(a[1]+b[1])/2]))return base
  const evidence:Evidence={kind:'regional-template',reference:'Saunter Phase 02 / GIS frontage and building use'}
  const commercial=base.type.value==='shop'||base.type.value==='guesthouse'
  const group=Math.floor(stableNoise(building.id,41)*5)
  const facade=base.facades.map(f=>{
    if(f.edge!==faceIndex||f.openings.evidence.kind!=='regional-template')return f
    const openings=f.openings.value.map((part,i):Opening=>{
      if(part.kind!=='window')return {...part,style:commercial?'shop-glazing':group===2?'metal-door':group===4?'double-door':'wood-door'}
      const style=group===0?'sliding':group===1?'guarded':group===2?'narrow':group===3?'ribbon':'casement'
      return {...part,style,curtain:(i+group)%3===0,
        width:part.width*(style==='narrow'?.74:style==='ribbon'?1.19:1),
        height:part.height*(style==='narrow'?1.10:style==='ribbon'?.80:1)}
    })
    const fixtures=f.attachments.value.map((part):Attachment=>part.kind==='balcony'?
      {...part,style:group===1?'masonry':group===3?'glazed':'metal-railing'}:part)
    const first=openings.find(p=>p.kind==='door'||p.kind==='shutter')
    if(first&&!fixtures.some(p=>p.kind==='awning')&&group!==1){
      fixtures.push({kind:'awning',along:first.along,bottom:first.bottom+first.height+.12,outward:.37,
        size:[first.width+.65,.16,.72],evidence})
    }
    return {...f,openings:{value:openings,evidence},attachments:{value:fixtures,evidence},
      trim:{value:{base:group===2?'brick':'tile',accent:group===1?'metal':group===4?'tile':'plaster',
        cornice:true,vine:group===4&&building.front!.distance>3.5},evidence}}
  })
  return {...base,facades:facade,evidence}
}

