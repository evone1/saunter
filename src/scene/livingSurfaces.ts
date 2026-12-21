import * as THREE from 'three'
import clip,{type MultiPolygon as ClipLand,type Polygon as ClipPolygon,type Ring as ClipRing} from 'polygon-clipping'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {runSync} from './timeSlice'
import {inLand,inRing,segmentIndex,segmentDistance,type Geography,type Point,type Polygon,type Ring,type ScenePlacement} from './geography'
import {capeId} from './capeSun'
import {terrainGeometry,type Structure} from './structure'
import type {BuildingAppearance} from './buildingAppearance'
import type {createMaterials} from './materials'
import type {StreetSlice} from './streetSlice'
import type {ResidentialDetail} from './residentialDetail'
import {buildPortQuay,isBaishaQuay} from './portQuay'

type Materials=Awaited<ReturnType<typeof createMaterials>>
type Finish='concrete'|'tile'|'gravel'|'drain'
type Patch={finish:Finish;land:Polygon[];source:string;anchor?:Point;frontage?:{id:number;heading:number;approach:Point}}
const bins=(ring:Ring)=>ring.reduce(([x,y,X,Y],[e,n])=>[Math.min(x,e),Math.min(y,n),Math.max(X,e),Math.max(Y,n)],
  [Infinity,Infinity,-Infinity,-Infinity])
const dist=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1])
const snap=(ring:Ring):ClipRing=>ring.map(([x,y])=>[Math.round(x*1000)/1000,Math.round(y*1000)/1000])
const rect=(a:Point,b:Point,lo:number,hi:number):Ring=>{
  const d=dist(a,b),en=(b[1]-a[1])/d,nn=(a[0]-b[0])/d
  return [[a[0]+en*lo,a[1]+nn*lo],[b[0]+en*lo,b[1]+nn*lo],
    [b[0]+en*hi,b[1]+nn*hi],[a[0]+en*hi,a[1]+nn*hi]]
}
const index=<T>(entries:T[],area:(item:T)=>Ring)=>{
  const chunks=new Map<string,T[]>()
  const keys=(ring:Ring)=>{
    const [x,y,X,Y]=bins(ring).map(v=>Math.floor(v/32)), result:string[]=[]
    for(let i=x;i<=X;i++)for(let j=y;j<=Y;j++)result.push(i+'/'+j)
    return result
  }
  for(const entry of entries)for(const key of keys(area(entry))){
    const group=chunks.get(key)??[];group.push(entry);chunks.set(key,group)
  }
  return (ring:Ring)=>[...new Set(keys(ring).flatMap(key=>chunks.get(key)??[]))]
}

export async function buildLivingSurfaces(root:THREE.Group,geo:Geography,structure:Structure,materials:Materials,
  appearances:ReadonlyMap<number,BuildingAppearance>,placements:ScenePlacement[],slice?:StreetSlice,
  residential:ReadonlyMap<number,ResidentialDetail>=new Map(), port?:{debug:string|null},deferVisual=false){
  const land=geo.cell.land as ClipLand
  // Only skip intersection when a bounding disk lies entirely inside the
  // land polygon. Include all hole boundaries and the closing segment.
  const boundary=deferVisual?segmentIndex(land.flatMap(poly=>poly.flatMap(ring=>
    ring.map((a,i)=>[a,ring[(i+1)%ring.length]] as const)))):null
  const buildings=structure.buildings.map(b=>b.collision)
  const nearBuildings=index(buildings,r=>r)
  const strips=structure.segments.map(segment=>({segment,ring:rect(segment.a,segment.b,-segment.width/2,segment.width/2)}))
  const nearRoads=index(strips,v=>v.ring)
  const patches:Patch[]=[]
  const stepParts:THREE.BufferGeometry[]=[]
  function add(ring:Ring,finish:Finish,source:string,anchor?:Point){
    const points=snap(ring),first=points[0]
    const inside=boundary&&boundary(first)>Math.max(...points.map(p=>dist(p,first)))+.001&&inLand(first,land)
    const cut=inside?[[points]]:clip.intersection(land,[points])
    if(!cut.length)return
    const obstacles=[...nearBuildings(ring),...nearRoads(ring).map(v=>v.ring)]
    const paved=obstacles.length?clip.difference(cut,...obstacles.map(r=>[snap(r)] as ClipPolygon)):cut
    if(!paved.length)return
    const patch:Patch={finish,land:paved,source,anchor}
    patches.push(patch)
    return patch
  }
  for(const building of structure.buildings){
    const face=building.front
    if(!face||face.distance>12||/warehouse|industrial|shed|roof|temple|church/.test(building.use))continue
    const appearance=appearances.get(building.id)
    const facade=appearance?.facades.find(value=>value.edge===face.index)
    const doors=facade?.openings.value.filter(o=>o.bottom<.55&&o.kind!=='window')??[]
    if(!doors.length)continue
    const a=building.ring[face.index],b=building.ring[(face.index+1)%building.ring.length],span=dist(a,b)
    if(span<2.3)continue
    const dx=(b[0]-a[0])/span,dn=(b[1]-a[1])/span
    const point=(u:number,d:number)=>[a[0]+dx*u+dn*d,a[1]+dn*u-dx*d]
    const entry=doors[0]
    const style=residential.get(building.id)
    const depth=Math.min(8,Math.max(1.4,face.distance+.25))
    const width=Math.min(span*.48,Math.max(entry.width*.65,1.2)+(doors.length>1?.85:.0))
    const center=point(entry.along,.8),outer=point(entry.along,depth)
    const urbanFront=slice?.frontage(center)&&face.distance<7
    if(!inLand(center,land)||Math.abs(geo.height(...outer as [number,number])-geo.height(...center as [number,number]))>depth*.27)continue
    const at=(u:number,d:number)=>point(THREE.MathUtils.clamp(u,.12,span-.12),d)
    const sideCourt=style&&urbanFront&&span>5.6&&face.distance>2.6&&style.seed>.36
    const apron=add(sideCourt?[
      at(entry.along-width,.025),at(span-.28,.025),at(span-.30,depth*.47),
      at(entry.along+width*.72,depth+.36),at(entry.along-width*.52,depth+.3),at(entry.along-width*.86,depth*.56),
    ]:urbanFront?[
      at(.30,.025),at(span-.34,.025),at(span-.25,depth*.68),at(span-.7,depth*.88),
      at(entry.along+width*.72,depth+.48),at(entry.along-width*.58,depth+.46),
      at(.46,depth*.87),at(.24,depth*.58),
    ]:[at(entry.along-width,.02),at(entry.along+width,.02),
      at(entry.along+width*.82,depth*.57),at(entry.along+width*.60,depth),
      at(entry.along-width*.62,depth),at(entry.along-width*.93,depth*.52)],
      /hotel|guest|commercial|retail/.test(building.use)||entry.kind==='shutter'?'tile':'concrete',
      'regional-entry',center)
    if(!apron)continue
    if(style)apron.frontage={id:building.id,heading:Math.atan2(dx,dn),approach:outer}
    const ground=geo.height(center[0],center[1])
    const rise=building.base+entry.bottom-ground
    if(rise<.13||rise>.46||depth<1.2)continue
    const count=Math.ceil(rise/.15)
    for(let step=0;step<count;step++){
      const run=(count-step)*.32
      const width=Math.min(entry.width+.22,span-.28)
      const footprint=[at(entry.along-width/2,.03),at(entry.along+width/2,.03),
        at(entry.along-width/2,run),at(entry.along+width/2,run)]
      if(!footprint.every(p=>apron.land.some(([outer,...holes])=>inRing(p,outer)&&!holes.some(r=>inRing(p,r)))))continue
      const position=point(entry.along,run/2)
      const h=rise*(step+1)/count
      stepParts.push(new THREE.BoxGeometry(width,h+.045,run).rotateY(Math.atan2(dn,dx))
        .translate(position[0],ground+(h-.045)/2,-position[1]))
    }
  }
  for(const {segment:{a,b,length,width}} of strips){
    if(length<2.2||width<3.1)continue
    for(const side of [-1,1]){
      const inner=width*.5,center=[(a[0]+b[0])*.5+(b[1]-a[1])/length*side*(inner+.4),
        (a[1]+b[1])*.5+(a[0]-b[0])/length*side*(inner+.4)]
      if(!inLand(center,land))continue
      // The broad white strip was a regional template, not a tagged sidewalk.
      if(geo.cell.id===capeId&&Math.hypot(center[0]-805,center[1]-502)<36)continue
      const urban=structure.buildingClearance(center)<13||structure.harborDistance(center)<12
      if(urban&&slice?.frontage(center)){
        const [dx,dn]=[(b[0]-a[0])/length,(b[1]-a[1])/length]
        const offset=(s:number,w:number)=>[a[0]+dx*s+dn*w*side,a[1]+dn*s-dx*w*side]
        const taper=Math.min(1.8,length*.25)
        const grain=.55+.19*Math.sin((a[0]+a[1])*.57)
        add([offset(0,inner-.05),offset(length,inner-.05),offset(length,inner+.23),
          offset(length-taper,inner+grain),offset(taper,inner+grain*.84),offset(0,inner+.23)],
          'concrete','regional-worn-shoulder')
        if(length>7&&structure.buildingClearance(center)<7){
          add(rect(offset(taper,0),offset(length-taper,0),side*(inner+grain),side*(inner+grain+.13)),
            'drain','regional-drain-channel')
        }
        continue
      }
      if(urban){
        add(rect(a,b,side*inner,side*(inner+.58)),'concrete','regional-road-shoulder')
        add(rect(a,b,side*(inner+.58),side*(inner+.76)),'drain','regional-drain-channel')
      }else if(width>=3.5){
        if(!materials.groundArt.enabled)add(rect(a,b,side*inner,side*(inner+.78)),'gravel','regional-road-verge')
        // The natural verge is now painted into the continuous land mesh.
      }
    }
  }
  const harborParts:Polygon[]=[]
  const quayPositions:number[]=[],quayUV:number[]=[]
  const [oe,on]=geo.manifest.sceneOrigin
  const portEdges:Parameters<typeof buildPortQuay>[3]=[];
  for(const {id,ring:world} of geo.harborWater){
    const ring=world.map(([e,n])=>[e-oe,n-on])
    const [a,b,c,d]=bins(ring)
    const {widthMeters,heightMeters}=geo.cell.properties
    if(c<0||d<0||a>widthMeters||b>heightMeters)continue
    let along=0
    for(let i=1;i<ring.length;i++){
      const a=ring[i-1],b=ring[i],span=dist(a,b)
      if(span<.1)continue
      along+=span
      const center=[(a[0]+b[0])/2,(a[1]+b[1])/2]
      if(center[0]<0||center[1]<0||center[0]>widthMeters||center[1]>heightMeters)continue
      for(const side of [-1,1]){
        const p=[center[0]+(b[1]-a[1])/span*side*.6,center[1]+(a[0]-b[0])/span*side*.6]
        if(!inLand(p,land))continue
        harborParts.push([rect(a,b,0,side*5.2)])
        if(port&&materials.groundArt.quay&&isBaishaQuay(geo.manifest.tileId,id)){
          portEdges.push({a,b,length:span,along:along-span,inward:[(b[1]-a[1])*side/span,(a[0]-b[0])*side/span]})
          continue
        }
        const steps=Math.ceil(span/2.5)
        for(let j=0;j<steps;j++){
          const start=a.map((v,k)=>THREE.MathUtils.lerp(v,b[k],j/steps))
          const end=a.map((v,k)=>THREE.MathUtils.lerp(v,b[k],(j+1)/steps))
          const h0=geo.height(start[0],start[1]),h1=geo.height(end[0],end[1])
          const corners=[[start[0],h0,-start[1]],[end[0],h1,-end[1]],[end[0],-.26,-end[1]],[start[0],-.26,-start[1]]]
          const order=side===1?[0,2,1,0,3,2]:[0,1,2,0,2,3]
          for(const k of order){
            quayPositions.push(...corners[k])
            const u=(j+(k===1||k===2?1:0))*span/steps
            quayUV.push(...(materials.groundArt.quay?[along-span+u,.67+(corners[k][1]+.24)*1.05]:[u/5,corners[k][1]/5]))
          }
        }
      }
    }
  }
  if(harborParts.length){
    const band=clip.intersection(clip.union(...[harborParts[0],...harborParts.slice(1)].map(p=>p.map(snap)) as [ClipPolygon,...ClipPolygon[]]),land)
    if(band.length)patches.push({finish:'concrete',land:band,source:'inferred-quay-surface'})
  }
  if(quayPositions.length){
    const walls=new THREE.BufferGeometry()
    walls.setAttribute('position',new THREE.Float32BufferAttribute(quayPositions,3))
    walls.setAttribute('uv',new THREE.Float32BufferAttribute(quayUV,2))
    walls.computeVertexNormals()
    const quay=new THREE.Mesh(walls,materials.groundArt.quay??materials.roads.concrete)
    quay.name='Inferred quay face on mapped water boundary'
    quay.receiveShadow=true
    quay.userData.provenance='regional-inference on mapped harbor-water edge'
    root.add(quay)
  }

  const quay=port&&materials.groundArt.quay?buildPortQuay(root,geo,structure,portEdges,
    await materials.getMaterial('concrete',1),materials.groundArt.quay,port.debug):undefined

  const relocated:ScenePlacement[]=[]
  const targets=new Set(['scooter','bicycle','planter','planter-concrete'])
  const busy=placements.filter(p=>!targets.has(p.assetId)&&p.assetId!=='fishing-boat')
    .map(p=>p.coordinates==='projected'?[p.position[0]-oe,p.position[1]-on]:[p.position[0],p.position[1]])
  const contains=(patch:Patch,point:Point)=>patch.land.some(([outer,...holes])=>inRing(point,outer)&&!holes.some(h=>inRing(point,h)))
  const entries=patches.filter(p=>p.anchor)
  for(const prop of placements){
    if(prop.assetId==='fishing-boat'&&prop.referenceId){
      const water=geo.harborWater.find(w=>w.id===prop.referenceId)
      if(water){
        const ring=water.ring.map(([e,n])=>[e-oe,n-on]), [a,b,c,d]=bins(ring)
        const old=prop.position, anchor=[(a+c)*.5,(b+d)*.5]
        let best:Point|undefined,score=Infinity
        for(let x=Math.max(5,a+5);x<Math.min(c-5,geo.cell.properties.widthMeters-5);x+=4)
          for(let n=Math.max(5,b+5);n<Math.min(d-5,geo.cell.properties.heightMeters-5);n+=4){
            const p=[x,n],distance=dist(p,anchor)
            if(distance>=score||inLand(p,land)||!inRing(p,ring)||structure.harborDistance(p)<9||
              structure.roadDistance(p)<8||structure.buildingClearance(p)<9)continue
            best=p;score=distance
          }
        if(best){relocated.push({...prop,position:[best[0],best[1]]});continue}
        relocated.push({...prop,position:old});continue
      }
    }
    if(!targets.has(prop.assetId)||prop.provenance==='gis'||prop.provenance==='surveyed'){
      relocated.push(prop);continue
    }
    const old=prop.coordinates==='projected'?[prop.position[0]-oe,prop.position[1]-on]:[prop.position[0],prop.position[1]]
    const planter=prop.assetId.startsWith('planter'),radius=planter?.43:1.02
    const candidates: {p:Point;heading:number;cost:number;bay?:Ring}[]=[]
    for(const entry of entries){
      const anchor=entry.anchor!
      if(dist(anchor,old)>29)continue
      for(let x=anchor[0]-4;x<=anchor[0]+4;x+=.55)for(let n=anchor[1]-4;n<=anchor[1]+4;n+=.55){
        const p=[x,n]
        if(dist(p,anchor)<(planter?.85:1.6)||!contains(entry,p))continue
        if(![[radius,0],[-radius,0],[0,radius],[0,-radius]].every(([e,d])=>contains(entry,[x+e,n+d])))continue
        const frontage=entry.frontage
        if(frontage&&segmentDistance(p,anchor,frontage.approach)<(planter?.72:1.22))continue
        candidates.push({p,heading:frontage&&!planter?frontage.heading:prop.heading,
          cost:dist(p,old)+(planter?0:1.5)-(frontage?.id?1.25:0)})
      }
    }
    if(!planter){
      for(const {segment:v} of nearRoads([[old[0]-14,old[1]-14],[old[0]+14,old[1]+14]])){
        if(v.width<3||v.length<4)continue
        const dx=(v.b[0]-v.a[0])/v.length,dn=(v.b[1]-v.a[1])/v.length
        for(const side of [-1,1])for(let offset=2;offset<v.length-1.5;offset+=2.2){
          const a=[v.a[0]+dx*(offset-1.65),v.a[1]+dn*(offset-1.65)]
          const b=[v.a[0]+dx*(offset+1.65),v.a[1]+dn*(offset+1.65)]
          const edge=v.width*.5,near=edge+1.9
          const p=[v.a[0]+dx*offset+dn*side*near,v.a[1]+dn*offset-dx*side*near]
          const bay=rect(a,b,side*(edge+.46),side*(edge+3.12))
          if(structure.buildingClearance(p)>13||dist(p,old)>18||
            !bay.every(q=>inLand(q,land)&&structure.buildingClearance(q)>.3))continue
          candidates.push({p,heading:Math.atan2(dx,dn),cost:dist(p,old)+4,bay})
        }
      }
    }
    candidates.sort((a,b)=>a.cost-b.cost)
    for(const {p,heading,bay} of candidates){
      if(busy.some(q=>dist(q,p)<(planter?1.15:2.6))||
        structure.buildingClearance(p)<radius+.27||
        structure.segments.some(v=>segmentDistance(p,v.a,v.b)<v.width/2+radius+.25)||
        Math.abs(geo.height(p[0]-.9,p[1])-geo.height(p[0]+.9,p[1]))>.35||
        Math.abs(geo.height(p[0],p[1]-.9)-geo.height(p[0],p[1]+.9))>.35)continue
      if(bay){
        const patch=add(bay,'concrete','regional-parking')
        if(!patch||!contains(patch,p))continue
      }
      busy.push(p)
      relocated.push({...prop,coordinates:'tile',position:[p[0],p[1]],heading})
      break
    }
  }

  const tile=await materials.getMaterial('tile',1.2)
  const steps=stepParts.length?mergeGeometries(stepParts):null
  stepParts.forEach(part=>part.dispose())
  const thresholds=steps?new THREE.Mesh(steps,materials.roads.concrete):null
  if(thresholds){
    thresholds.name='Inferred low entry thresholds'
    thresholds.receiveShadow=true
    root.add(thresholds)
  }
  const drain=new THREE.MeshStandardMaterial({color:'#69776f',roughness:.9})
  const surfaces={concrete:materials.roads.concrete,tile,gravel:materials.roads.gravel,drain}
  function* visualSteps(target:THREE.Group){
    for(const [finish,material] of Object.entries(surfaces)){
      const items=patches.filter(p=>p.finish===finish)
      const groups=new Map<string,Polygon[]>()
      for(const patch of items)for(const polygon of patch.land){
        const [x,y]=polygon[0][0],key=Math.floor(x/96)+'/'+Math.floor(y/96)
        const group=groups.get(key)??[];group.push(polygon);groups.set(key,group)
      }
      const geometryParts:THREE.BufferGeometry[]=[]
      for(const group of groups.values()){
        yield
        const cell={...geo.cell,land:group,terrain:{...geo.cell.terrain,sampleSpacingMeters:4}}
        const lift=finish==='drain'?.031:finish==='tile'?.054:finish==='concrete'?.043:.026
        const geometry=terrainGeometry(cell,(x,n)=>geo.height(x,n)+lift)
        if(!geometry.index?.count){geometry.dispose();continue}
        const uv=geometry.getAttribute('uv')
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*(finish==='tile'?7:7/5),uv.getY(i)*(finish==='tile'?7:7/5))
        geometryParts.push(geometry)
      }
      if(!geometryParts.length)continue
      const joined=mergeGeometries(geometryParts)
      geometryParts.forEach(g=>g.dispose())
      if(!joined)continue
      const mesh=new THREE.Mesh(joined,material)
      mesh.name='Living surfaces / '+finish
      mesh.receiveShadow=true
      mesh.userData.provenance='regional-inference'
      target.add(mesh)
    }
  }
  if(!deferVisual)runSync(visualSteps(root))
  const entrances=patches.filter(p=>p.anchor)
  const nearPaving=index(patches.flatMap(p=>p.land.map(polygon=>({polygon,patch:p}))),v=>v.polygon[0])
  return {
    apronAt(point:Point){return entrances.find(p=>p.land.some(([outer,...holes])=>inRing(point,outer)&&!holes.some(h=>inRing(point,h))))},
    isPaved(point:Point){
      return nearPaving([point]).some(({polygon:[outer,...holes],patch})=>patch.finish!=='gravel'&&inRing(point,outer)&&!holes.some(h=>inRing(point,h)))
    },
    visualSteps,entrances,placements:relocated,patchCount:patches.length,thresholds,quay,
    dispose(){drain.dispose()},
  }
}

