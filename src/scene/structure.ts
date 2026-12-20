import * as THREE from 'three'
import { inLand, inRing, segmentDistance, segmentIndex, ringClearanceIndex, stableNoise, type Geography, type GridSceneCell, type HeightSampler, type Point, type Ring } from './geography'

export type RoadSegment = { id: string; a: Point; b: Point; length: number; width: number }
export type Building = {
  id: number; ring: Ring; collision: Ring; base: number; foundation: number; height: number; floors: number
  roof: 'flat'|'gabled'|'shed'; finish: string; roofFinish: string; use: string; provenance: 'tagged-height'|'levels-estimate'|'regional-estimate'
  front: { index: number; distance: number } | undefined
}
export type Structure = {
  terrain: THREE.BufferGeometry
  roads: { surface: 'asphalt'|'concrete'|'gravel'|'pavers'|'marking'; geometry: THREE.BufferGeometry }[]
  segments: RoadSegment[]
  buildings: Building[]
  coast: Ring[]
  coastDistance: (point: Point) => number
  harborDistance: (point: Point) => number
  roadDistance: (point: Point) => number
  buildingClearance: (point: Point) => number
}

function polygonClip(poly: Point[], distance: (p: Point)=>number): Point[] {
  const output: Point[]=[]
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i],da=distance(a),db=distance(b)
    if((da>=0)!==(db>=0)){
      const t=da/(da-db)
      output.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])
    }
    if(db>=0)output.push(b)
  }
  return output
}

export function signedArea(ring: Ring) {
  return ring.reduce((sum,p,i)=>{
    const next=ring[(i+1)%ring.length]
    return sum+p[0]*next[1]-next[0]*p[1]
  },0)*.5
}

export function terrainGeometry(cell: GridSceneCell, height: HeightSampler, offset: Point=[0,0], preview=false, refine?:(x:number,n:number)=>boolean|number) {
  const grid=cell.terrain.sampleSpacingMeters
  const step=preview?grid*4:grid
  const vertices=new Map<string,number>(),position:number[]=[],index:number[]=[],uv:number[]=[]
  function vertex([x,n]:Point){
    const e=Math.round((x+offset[0])*1e5)/1e5, y=Math.round((n+offset[1])*1e5)/1e5
    const key=`${e}/${y}`
    const existing=vertices.get(key)
    if(existing!==undefined)return existing
    const id=position.length/3
    vertices.set(key,id)
    position.push(e,height(e,y),-y)
    uv.push(e/7,y/7)
    return id
  }
  function append(poly: Point[]){
    const area=signedArea(poly)
    if(Math.abs(area)<1e-7)return
    const p=(area<0?[...poly].reverse():poly).map(vertex)
    for(let i=1;i+1<p.length;i++)if(p[0]!==p[i]&&p[i]!==p[i+1]&&p[0]!==p[i+1])index.push(p[0],p[i],p[i+1])
  }

  for(const [outer,...voids] of cell.land){
    const vec=(ring:Ring)=>ring.map(([x,y])=>new THREE.Vector2(x,y))
    const contour=vec(outer),holes=voids.map(vec)
    const faces=THREE.ShapeUtils.triangulateShape(contour,holes)
    const points=[...contour,...holes.flat()]
    for(const face of faces){
      const tri=face.map(i=>[points[i].x,points[i].y])
      const minX=Math.floor(Math.min(...tri.map(p=>p[0]))/step)*step
      const minY=Math.floor(Math.min(...tri.map(p=>p[1]))/step)*step
      const maxX=Math.max(...tri.map(p=>p[0])),maxY=Math.max(...tri.map(p=>p[1]))
      for(let y=minY;y<maxY;y+=step){
        const band=polygonClip(polygonClip(tri,p=>p[1]-y),p=>y+step-p[1])
        if(band.length<3)continue
        for(let x=minX;x<maxX;x+=step){
          const square=polygonClip(polygonClip(band,p=>p[0]-x),p=>x+step-p[0])
          if(square.length<3)continue
          const split=refine?.(x+step/2,y+step/2)
          if(split){
            // Preserve GIS clipping, refine only the small area touched by the landmark.
            const divisions=split===true?16:split,pitch=step/divisions
            for(let j=0;j<divisions;j++){
              const b=y+j*pitch
              const row=polygonClip(polygonClip(square,p=>p[1]-b),p=>b+pitch-p[1])
              if(row.length<3)continue
              for(let i=0;i<divisions;i++){
                const a=x+i*pitch
                const q=polygonClip(polygonClip(row,p=>p[0]-a),p=>a+pitch-p[0])
                append(polygonClip(q,p=>a+b+pitch-p[0]-p[1]))
                append(polygonClip(q,p=>p[0]+p[1]-a-b-pitch))
              }
            }
          }else if(preview)append(square)
          else {
            append(polygonClip(square,p=>x+y+step-p[0]-p[1]))
            append(polygonClip(square,p=>p[0]+p[1]-x-y-step))
          }
        }
      }
    }
  }
  return makeGeometry(position,uv,index)
}

function makeGeometry(position:number[],uv:number[],index:number[]){
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  return geometry
}

type RoadSurface = Structure['roads'][number]['surface']

type RoadDetail={roadFeatureId:number;endpoints:[Point,Point]}
function makeRoads(geo: Geography,detail?:RoadDetail,groundArt=false) {
  const buffers = new Map<RoadSurface,{surface:RoadSurface;position:number[];uv:number[];index:number[]}>()
  const [worldE,worldN]=geo.manifest.sceneOrigin
  const markUV=(e:number,n:number,surface:RoadSurface):[number,number]=>{
    if(!groundArt)return [e/5,n/5]
    const coverage=surface==='asphalt'?7:4
    return [(e+worldE%coverage)/5,(n+worldN%coverage)/5]
  }
  const paverUV=(e:number,n:number):[number,number]=>{
    const d=.73715414,k=-.67572463
    const a=(worldE*d+worldN*k)%1.84,b=(-worldE*k+worldN*d)%.66
    return [(e*d+n*k+a)/5,(-e*k+n*d+b)/5]
  }
  const pavedRuns=groundArt?geo.cell.roads.filter(r=>/paving_stones|sett/.test(geo.manifest.roads[r.osmId]?.surface??r.surface??''))
    .flatMap(r=>r.geometry.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b] as const))):[]
  const segments:RoadSegment[]=[]
  const junctions=new Map<string,{center:Point;radius:number;surface:RoadSurface;ends:number;paver?:{direction:Point;distance:number;radius:number};mixed?:boolean}>()
  function buffer(surface:RoadSurface){
    let value=buffers.get(surface)
    if(!value){value={surface,position:[],uv:[],index:[]};buffers.set(surface,value)}
    return value
  }
  function pushVertex(target:ReturnType<typeof buffer>,e:number,n:number,lift:number,uv?:[number,number]){
    const id=target.position.length/3
    target.position.push(e,geo.height(e,n)+lift,-n)
    target.uv.push(...(target.surface==='pavers'&&groundArt?paverUV(e,n):uv??markUV(e,n,target.surface)))
    return id
  }
  function ribbon(path: Ring,width:number,surface:RoadSurface,lift:number){
    if(path.length<2)return
    const out=buffer(surface)
    const normals=path.slice(1).map((b,i)=>new THREE.Vector2(path[i][1]-b[1],b[0]-path[i][0]).normalize())
    let along=0
    for(let i=0;i<path.length;i++){
      const before=normals[i-1]??normals[i],after=normals[i]??before
      const miter=before.clone().add(after)
      if(miter.lengthSq()<.01)miter.copy(after)
      miter.normalize()
      miter.multiplyScalar(width*.5/Math.max(.55,miter.dot(after)))
      const [e,n]=path[i]
      if(i&&surface==='pavers')along+=Math.hypot(e-path[i-1][0],n-path[i-1][1])
      const terminal=surface==='asphalt'&&(i===0||i===path.length-1)&&pavedRuns.some(([a,b])=>
        segmentDistance([e,n],a,b)<.85)
      const span=terminal?(i===0?path[1]:path[i-1]):null
      const direction=span?new THREE.Vector2(span[0]-e,span[1]-n):null
      const inset=direction?Math.min(.43,direction.length()*.25):0
      direction?.normalize()
      const ox=e+(direction?.x??0)*inset,on=n+(direction?.y??0)*inset
      const left=pushVertex(out,ox+miter.x,on+miter.y,lift,surface==='pavers'?[along/5,width/10]:undefined)
      const right=pushVertex(out,ox-miter.x,on-miter.y,lift,surface==='pavers'?[along/5,-width/10]:undefined)
      if(i)out.index.push(left-2,right-2,left,right-2,right,left)
    }
    // Fill short rounded ends only inside confirmed mapped-paving junctions.
    if(surface==='asphalt')for(const i of [0,path.length-1]){
      const [e,n]=path[i]
      if(!pavedRuns.some(([a,b])=>segmentDistance([e,n],a,b)<.85))continue
      const end=path[i===0?1:i-1],inward=new THREE.Vector2(end[0]-e,end[1]-n)
      const inset=Math.min(.43,inward.length()*.25)
      inward.normalize()
      const lateral=new THREE.Vector2(inward.y,-inward.x)
      const ox=e+inward.x*inset,on=n+inward.y*inset
      const center=pushVertex(out,ox,on,lift)
      const points:number[]=[]
      for(let j=0;j<=8;j++){
        const u=j/4-1,extent=inset*(1-u*u)
        points.push(pushVertex(out,ox+lateral.x*u*width/2-inward.x*extent,
          on+lateral.y*u*width/2-inward.y*extent,lift))
      }
      for(let j=1;j<points.length;j++)out.index.push(center,points[j-1],points[j])
    }
  }
  function subdivide(path: Ring){
    return path.slice(1).reduce<Ring>((out,b,i)=>{
      const a=path[i],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2.5))
      for(let j=1;j<=steps;j++)out.push([THREE.MathUtils.lerp(a[0],b[0],j/steps),THREE.MathUtils.lerp(a[1],b[1],j/steps)])
      return out
    },[path[0]])
  }

  const same=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.03
  const lifts={asphalt:.075,concrete:.061,pavers:.065,gravel:.047,marking:.088}
  for(const road of geo.cell.roads){
    const tags=geo.manifest.roads[road.osmId]
    const type=road.highway
    const foot=['footway','path','steps','pedestrian'].includes(type)
    const width=road.widthM&&road.widthM>1?THREE.MathUtils.clamp(road.widthM,2,10):
      foot?1.65:tags?.lanes?Math.min(10,Math.max(3,tags.lanes*2.8)):type==='service'?3.2:type==='tertiary'?6.2:4.4
    const tag=tags?.surface||road.surface||''
    const defaultSurface:RoadSurface=groundArt&&/paving_stones|sett/.test(tag)?'pavers':/concrete|paving_stones|sett/.test(tag)?'concrete':
      /unpaved|gravel|dirt|earth|ground|grass/.test(tag)||(!tag&&foot)?'gravel':'asphalt'
    let part=0
    const paths:Ring[]=[]
    for(const section of road.geometry){
      for(let i=1;i<section.length;i++){
        const a=section[i-1],b=section[i],length=Math.hypot(b[0]-a[0],b[1]-a[1])
        if(length<.5||![...a,...b].every(Number.isFinite))continue
        segments.push({id:`${road.osmId}:${part++}`,a,b,length,width})
        const path=paths.at(-1)
        if(path&&same(path.at(-1)!,a))path.push(b)
        else paths.push([a,b])
      }
    }
    const runs=paths.flatMap(line=>{
      if(!detail||road.osmId!==detail.roadFeatureId||!/paving_stones|sett/.test(tag))return [{line,surface:defaultSurface}]
      const render:{line:Ring;surface:RoadSurface}[]=[]
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],mid=a.map((v,k)=>(v+b[k])/2)
        const surface=segmentDistance(mid,...detail.endpoints)<9?'pavers':defaultSurface
        const previous=render.at(-1)
        if(previous?.surface===surface)previous.line.push(b)
        else render.push({line:[a,b],surface})
      }
      return render
    })
    for(const {line,surface} of runs){
      const dense=subdivide(line)
      if(/^(both|left|right)$/.test(tags?.sidewalk??'')){
        // A tagged sidewalk is rendered as a shallow band on the specified side.
        for(const side of tags!.sidewalk==='both'?[-1,1]:[tags!.sidewalk==='left'?1:-1]){
          const shifted=dense.map((p,i)=>{
            const previous=dense[Math.max(0,i-1)],next=dense[Math.min(dense.length-1,i+1)]
            const dx=next[0]-previous[0],dy=next[1]-previous[1],span=Math.hypot(dx,dy)||1
            return [p[0]-dy/span*side*(width*.5+.45),p[1]+dx/span*side*(width*.5+.45)]
          })
          ribbon(shifted,1.05,'concrete',lifts.concrete)
        }
      }
      ribbon(dense,width,surface,lifts[surface])
      let distance=0
      for(const [index,center] of line.entries()){
        if(index)distance+=Math.hypot(center[0]-line[index-1][0],center[1]-line[index-1][1])
        const before=line[Math.max(0,index-1)],after=line[Math.min(line.length-1,index+1)]
        const length=Math.hypot(after[0]-before[0],after[1]-before[1])||1
        const paver=surface==='pavers'?{direction:[(after[0]-before[0])/length,(after[1]-before[1])/length] as Point,distance,radius:width*.5}:undefined
        const key=`${center[0].toFixed(2)}/${center[1].toFixed(2)}`
        const current=junctions.get(key)
        if(current){
          current.ends++
          current.mixed ||= current.surface!==surface
          current.paver ??= paver
          if(width/2>current.radius){current.radius=width/2;current.surface=surface}
        }else junctions.set(key,{center,radius:width/2,surface,ends:1,paver})
      }
      if(tags?.lanes===2 && ['primary','secondary','tertiary'].includes(type) && surface==='asphalt'){
        let traveled=0
        for(let i=1;i<dense.length;i++){
          const a=dense[i-1],b=dense[i],length=Math.hypot(a[0]-b[0],a[1]-b[1])
          if(traveled%10<3.5)ribbon([a,b],.085,'marking',lifts.marking)
          traveled+=length
        }
      }
    }
  }
  for(const {center,radius,surface,ends,mixed,paver} of junctions.values()){
    if(ends<2)continue
    // Keep the paving through a mixed junction, below the connecting road ribbon.
    const usePavers=!!paver&&(mixed||surface==='pavers')
    const out=buffer(usePavers?'pavers':surface), [x,n]=center
    const y=usePavers?lifts.pavers-.005:lifts[surface]
    const r=usePavers?paver.radius:radius
    const steps=usePavers?20:12
    const uv=(e:number,n:number):[number,number]|undefined=>usePavers?
      [(paver.distance+e*paver.direction[0]+n*paver.direction[1])/5,
        (-e*paver.direction[1]+n*paver.direction[0])/5]:undefined
    const id=pushVertex(out,x,n,y,uv(0,0))
    for(let i=0;i<steps;i++){
      const a=i*2*Math.PI/steps, e=Math.cos(a)*r, north=Math.sin(a)*r
      pushVertex(out,x+e,n+north,y,uv(e,north))
      out.index.push(id,id+1+i,id+1+(i+1)%steps)
    }
  }
  return {segments,roads:[...buffers].map(([surface,b])=>({surface,geometry:makeGeometry(b.position,b.uv,b.index)}))}
}

export function buildStructure(geo: Geography,detail?:RoadDetail,groundArt=false,refine?:(x:number,n:number)=>boolean|number): Structure {
  const started=performance.now()
  const {segments,roads}=makeRoads(geo,detail,groundArt)
  // Phase 04A: grid-indexed exact queries (same results as the former linear scans).
  const roadDistance=segmentIndex(segments.map(s=>[s.a,s.b] as const))
  const origin=geo.manifest.sceneOrigin
  const local=(ring:Ring)=>ring.map(p=>[p[0]-origin[0],p[1]-origin[1]])
  const coast=geo.coastline.map(local)
  const harbors=geo.harborWater.map(({ring})=>local(ring))
  const harborEdges=harbors.flatMap(ring=>ring.slice(1).map((b,i)=>[ring[i],b]))
  const harborDistance=segmentIndex(harborEdges as [Point,Point][],32)
  const edges=coast.flatMap(ring=>ring.slice(1).map(([east,north],i)=>{
    const [x,y]=ring[i], dx=east-x, dy=north-y
    return {x,y,dx,dy,inverseLength:1/(dx*dx+dy*dy||1),
      left:Math.min(x,east),right:Math.max(x,east),bottom:Math.min(y,north),top:Math.max(y,north)}
  }))
  const coastDistance=([east,north]:Point)=>{
    let best=Infinity
    for(const {x,y,dx,dy,inverseLength,left,right,bottom,top} of edges){
      const bx=Math.max(left-east,0,east-right), by=Math.max(bottom-north,0,north-top)
      if(bx*bx+by*by>=best)continue
      const ex=east-x, ey=north-y
      const t=Math.min(1,Math.max(0,(ex*dx+ey*dy)*inverseLength))
      const px=ex-t*dx, py=ey-t*dy
      best=Math.min(best,px*px+py*py)
    }
    return Math.sqrt(best)
  }
  const buildings=geo.cell.buildings.flatMap((item):Building[]=>{
    const collision=item.geometry[0]
    if(!collision||collision.length<3||Math.abs(signedArea(collision))<.05)return []
    const original=geo.wholeBuildings[item.osmId]
    let ring=original?original.map(p=>[p[0]-origin[0],p[1]-origin[1]]):collision.slice()
    if(Math.hypot(ring[0][0]-ring.at(-1)![0],ring[0][1]-ring.at(-1)![1])<.002)ring=ring.slice(0,-1)
    if(signedArea(ring)<0)ring.reverse()
    const centroid=ring.reduce((sum,p)=>[sum[0]+p[0]/ring.length,sum[1]+p[1]/ring.length],[0,0])
    const heights=ring.map(p=>geo.height(p[0],p[1]))
    const base=geo.height(centroid[0],centroid[1])
    const foundation=Math.min(...heights,base)-.18
    const tags=geo.manifest.buildings[item.osmId]
    const area=Math.abs(signedArea(ring)), variation=stableNoise(item.osmId,31)
    const estimate=area>180?7.2+variation*5.5:area>70?5.4+variation*3.7:3.6+variation*2.6
    const height=tags?.directHeight??(tags?.levels?tags.levels*3.1:estimate)
    const roof:Building['roof']=/gabled|hipped|pyramidal/.test(tags?.roof??'')?'gabled':
      /skillion/.test(tags?.roof??'')?'shed':tags?.roof?'flat':
      stableNoise(item.osmId,9)>.78?'gabled':'flat'
    let front:Building['front']
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length]
      if(Math.hypot(a[0]-b[0],a[1]-b[1])<2.4)continue
      const point=[(a[0]+b[0])/2,(a[1]+b[1])/2]
      const distance=roadDistance(point)
      if(distance<35&&(!front||distance<front.distance))front={index:i,distance}
    }
    return [{id:item.osmId,ring,collision,base,foundation,height:Math.max(2.1,height),floors:Math.max(1,Math.min(12,Math.round(tags?.levels??height/3.15))),
      roof,finish:tags?.material??'',roofFinish:tags?.roofMaterial??'',use:item.building??'',
      provenance:tags?.directHeight?'tagged-height':tags?.levels?'levels-estimate':'regional-estimate',front}]
  })
  const buildingClearance=ringClearanceIndex(buildings.map(b=>b.collision))
  performance.measure('saunter:road-collision',{start:started})
  const meshStart=performance.now(),terrain=terrainGeometry(geo.cell,geo.height,[0,0],false,refine)
  performance.measure('saunter:terrain-grid',{start:meshStart})
  return {terrain,roads,segments,buildings,coast,roadDistance,coastDistance,harborDistance,buildingClearance}
}

export function spawnFor(geo:Geography,structure:Structure){
  const {widthMeters:w,heightMeters:h}=geo.cell.properties
  const hint=geo.manifest.spawnHint
  const near=hint?.near??[w/2,h/2]
  let point:Point|undefined,direction:Point=[0,1],best=-Infinity
  const safe=(p:Point)=>inLand(p,geo.cell.land)&&structure.buildingClearance(p)>1&&
    [[.45,0],[-.45,0],[0,.45],[0,-.45]].every(([x,y])=>inLand([p[0]+x,p[1]+y],geo.cell.land))
  for(const {a,b} of structure.segments){
    const p=[(a[0]+b[0])/2,(a[1]+b[1])/2]
    if(!safe(p))continue
    const score=Math.min(24,structure.buildingClearance(p))-(hint ? .8 : .025)*Math.hypot(p[0]-near[0],p[1]-near[1])
    if(score>best){best=score;point=p;direction=[b[0]-a[0],b[1]-a[1]]}
  }
  if(!point){
    for(let y=2;y<h&&!point;y+=2)for(let x=2;x<w;x+=2)if(safe([x,y])){point=[x,y];break}
  }
  if(!point)throw new Error(`No safe spawn in ${geo.cell.id}`)
  if(hint&&(hint.lookToward[0]-point[0])*direction[0]+(hint.lookToward[1]-point[1])*direction[1]<0){
    direction=direction.map(n=>-n)
  }
  return {point,yaw:Math.atan2(direction[0],-direction[1])}
}
