import {onLookout} from './capeArt'
import {capeId} from './capeSun'
import * as THREE from 'three'
import { inLand, inRing, segmentDistance, stableNoise, type Geography } from './geography'
import type { Structure } from './structure'
import { paintedCoast } from './artProfile'
import type { SlicePlant } from './streetSlice'
import { runSync } from './timeSlice'

type Plant={e:number;n:number;y:number;h:number;w:number;angle:number;kind:number;seed:number}

export function dressVegetationCards(...args:Parameters<typeof dressVegetationCardsSteps>){return runSync(dressVegetationCardsSteps(...args))}
export function* dressVegetationCardsSteps(root:THREE.Group,geo:Geography,structure:Structure,
  cards:Map<string,THREE.Texture>,profile=paintedCoast,isPaved:(point:number[])=>boolean=()=>false,
  clustered:SlicePlant[]=[]){
  const textures=['grass','leaf','flower'].map(id=>cards.get(id))
  const first=textures.find(Boolean)
  if(!first)return
  const settings=profile.cards
  const [originE,originN]=geo.manifest.sceneOrigin
  const {widthMeters:tileWidth,heightMeters:tileHeight}=geo.cell.properties
  const plots=geo.landUse.map(area=>{
    const bounds=new THREE.Box2().setFromPoints(area.ring.map(([e,n])=>new THREE.Vector2(e-originE,n-originN)))
    return {...area,bounds}
  })
  const section=new THREE.Vector2()
  const sectionKey=(e:number,n:number)=>`${Math.floor(e/settings.cell)}/${Math.floor(n/settings.cell)}`
  const roads=new Map<string,Structure['segments']>()
  for(const road of structure.segments){
    const margin=road.width/2+settings.shoulderMax+2
    const x0=Math.floor((Math.min(road.a[0],road.b[0])-margin)/settings.cell)
    const y0=Math.floor((Math.min(road.a[1],road.b[1])-margin)/settings.cell)
    const x1=Math.floor((Math.max(road.a[0],road.b[0])+margin)/settings.cell)
    const y1=Math.floor((Math.max(road.a[1],road.b[1])+margin)/settings.cell)
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const key=`${x}/${y}`, list=roads.get(key)??[]
      list.push(road);roads.set(key,list)
    }
  }
  const groups=new Map<string,Plant[]>()
  const plantCells=new Set<string>()
  const counts=[0,0,0]
  for(const plant of clustered){
    if(plant.kind!=='shrub'&&plant.kind!=='groundcover')continue
    const {x:e,n,height:h,yaw}=plant
    if(geo.cell.id===capeId&&onLookout(e,n))continue
    const key=sectionKey(e,n),group=groups.get(key)??[]
    const spacing=`${Math.floor(e/1.65)}/${Math.floor(n/1.65)}`
    if(plantCells.has(spacing)||group.length>=settings.maxPerCell)continue
    const seed=Math.imul(Math.round(e+originE),374761393)^Math.round(n+originN)
    const kind=plant.kind==='shrub'&&textures[1]?1:stableNoise(seed,28)>.94&&textures[2]?2:0
    const size=kind===2?Math.min(.36,h):h
    group.push({e,n,y:geo.height(e,n)-.02,h:size,w:size*(kind===1?1.22:1),kind,seed,angle:yaw})
    plantCells.add(spacing);groups.set(key,group);counts[kind]++
  }
  function place(e:number,n:number,seed:number,edge:boolean){
    if(e<0||n<0||e>tileWidth||n>tileHeight)return
    const cape=geo.cell.id===capeId
    if(cape&&(onLookout(e,n)||Math.hypot(e-805,n-502)<22||Math.hypot(e-904,n-448)<18||Math.sin(e*.51+Math.cos(n*.38))*Math.cos(n*.43)<-.04))return
    const point=[e,n], ground=geo.height(e,n)
    if(ground<.18||!inLand(point,geo.cell.land)||structure.harborDistance(point)<7||isPaved(point))return
    section.set(e,n)
    const landUse=plots.find(area=>area.bounds.containsPoint(section)&&inRing([e+originE,n+originN],area.ring))?.kind??''
    if(/harbou?r|industrial|commercial|sand|beach|water|bare_rock/.test(landUse))return
    const neighbors=roads.get(sectionKey(e,n))??[]
    const clearance=neighbors.reduce((d,road)=>Math.min(d,segmentDistance(point,road.a,road.b)-road.width/2),Infinity)
    if(clearance<.7||(edge&&clearance>settings.shoulderMax))return
    const slope=Math.hypot(geo.height(e+1,n)-geo.height(e-1,n),geo.height(e,n+1)-geo.height(e,n-1))*.5
    if(slope>.53)return
    const patch=.5+.5*Math.sin((originE+e)*.041)*Math.cos((originN+n)*.065)
    const planted=/forest|grass|wood|scrub|meadow/.test(landUse)
    const shore=structure.coastDistance(point)
    const chance=(edge?.40:planted?.45:shore<55?.24:.14)+patch*.42
    if(stableNoise(seed,3)>chance)return
    const kindRoll=stableNoise(seed,12)
    const kind=kindRoll>.94&&textures[2]&&(edge||shore<65)?2:
      kindRoll>.76&&textures[1]?1:textures[0]?0:undefined
    if(kind===undefined)return
    const [minimum,maximum]=settings.heights[kind]
    const h=(minimum+stableNoise(seed,16)*(maximum-minimum))*(cape?.66:1)
    const w=h*(.83+stableNoise(seed,20)*.40)
    if(clearance<w*.56+.65||structure.buildingClearance(point)<w*.60+.52)return
    const spacing=`${Math.floor(e/1.65)}/${Math.floor(n/1.65)}`
    if(plantCells.has(spacing))return
    const key=sectionKey(e,n), group=groups.get(key)??[]
    if(group.length>=settings.maxPerCell)return
    plantCells.add(spacing)
    group.push({e,n,y:ground-.018,h,w,kind,seed,angle:stableNoise(seed,23)*Math.PI*2})
    groups.set(key,group)
    counts[kind]++
  }
  for(const {a,b,width,length} of structure.segments){
    yield
    if(length<2.5)continue
    const dx=(b[0]-a[0])/length,dn=(b[1]-a[1])/length
    for(let d=1.5;d<length;d+=3.9)for(const side of [-1,1]){
      const seed=Math.imul(Math.round((a[0]+originE+dx*d)*9),374761393)^Math.round((a[1]+originN+dn*d)*7)^side
      const verge=width/2+1.10+stableNoise(seed,7)*2.65
      place(a[0]+dx*d-dn*verge*side,a[1]+dn*d+dx*verge*side,seed,true)
    }
  }
  for(let n=4;n<tileHeight;n+=7){yield;for(let e=4;e<tileWidth;e+=7){
    const seed=Math.imul(e+originE,73856093)^Math.imul(n+originN,19349663)
    const x=e+6*(stableNoise(seed,5)-.5),y=n+6*(stableNoise(seed,6)-.5)
    place(x,y,seed,false)
  }}

  const material=new THREE.MeshStandardMaterial({
    name:'Saunter hand-painted plant cutouts',map:first,side:THREE.DoubleSide,alphaTest:.34,roughness:1,
  })
  const time={value:0}
  material.onBeforeCompile=shader=>{
    shader.uniforms.plantClock=time
    shader.uniforms.plantGrass={value:textures[0]??first}
    shader.uniforms.plantLeaf={value:textures[1]??first}
    shader.uniforms.plantFlower={value:textures[2]??first}
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      uniform float plantClock;
      attribute vec3 plantData;
      varying float vPlantKind;
    `).replace('#include <begin_vertex>',`#include <begin_vertex>
      vPlantKind=plantData.x;
      vec3 anchor=instanceMatrix[3].xyz;
      float fade=1.-smoothstep(50.,95.,distance(cameraPosition,anchor));
      float sway=sin(plantClock*plantData.z+plantData.y)*.61+sin(plantClock*.93+dot(anchor.xz,vec2(.12,.08)))*.39;
      vec3 eastWind=vec3(.88,0.,.47);
      vec3 cardWind=vec3(dot(normalize(instanceMatrix[0].xyz),eastWind),0.,dot(normalize(instanceMatrix[2].xyz),eastWind));
      transformed+=cardWind*sway*position.y*position.y*.13*fade;
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D plantGrass,plantLeaf,plantFlower;
      varying float vPlantKind;
    `).replace('#include <map_fragment>',`
      vec4 painted= vPlantKind<.5?texture2D(plantGrass,vMapUv):
        vPlantKind<1.5?texture2D(plantLeaf,vMapUv):texture2D(plantFlower,vMapUv);
      diffuseColor*=painted;
    `)
  }
  material.customProgramCacheKey=()=> 'saunter-painted-cutouts-v1'
  const base=new THREE.PlaneGeometry(1,1,1,2).translate(0,.5,0)
  const cross=new THREE.BufferGeometry()
  const positions:number[]=[], uvs:number[]=[], indices:number[]=[]
  const p=base.getAttribute('position'), uv=base.getAttribute('uv')
  for(const angle of [0,Math.PI/2]){
    const head=positions.length/3
    for(let i=0;i<p.count;i++){
      positions.push(p.getX(i)*Math.cos(angle),p.getY(i),p.getX(i)*Math.sin(angle))
      uvs.push(uv.getX(i),uv.getY(i))
    }
    for(const index of base.index!.array)indices.push(head+index)
  }
  cross.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  cross.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  cross.setIndex(indices);cross.computeVertexNormals()

  const batches:{near:THREE.InstancedMesh; far?:THREE.InstancedMesh}[]=[]
  const transform=new THREE.Object3D()
  const tint=new THREE.Color()
  function batch(items:Plant[],template:THREE.BufferGeometry, detail:string){
    const geometry=template.clone()
    const info=new Float32Array(items.length*3)
    const mesh=new THREE.InstancedMesh(geometry,material,items.length)
    mesh.name=`Painted vegetation · ${detail}`
    mesh.receiveShadow=true
    items.forEach((item,i)=>{
      transform.position.set(item.e,item.y,-item.n)
      transform.rotation.y=item.angle
      transform.scale.set(item.w,item.h,item.w)
      transform.updateMatrix()
      mesh.setMatrixAt(i,transform.matrix)
      const brightness=.84+stableNoise(item.seed,37)*.16
      mesh.setColorAt(i,tint.setRGB(brightness,brightness,brightness))
      info.set([item.kind,stableNoise(item.seed,41)*6.283,1.17+stableNoise(item.seed,43)*.76],i*3)
    })
    geometry.setAttribute('plantData',new THREE.InstancedBufferAttribute(info,3))
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius+=.2
    root.add(mesh)
    return mesh
  }
  for(const items of groups.values()){
    yield
    const near=batch(items,cross,'near')
    const sparse=items.filter(item=>item.kind!==2&&stableNoise(item.seed,51)<.28)
    batches.push({near,far:sparse.length?batch(sparse,base,'far'):undefined})
  }
  base.dispose();cross.dispose()
  return {
    counts,
    update(seconds:number,overview:boolean,camera:THREE.Camera){
      time.value=seconds
      for(const {near,far} of batches){
        const sphere=near.boundingSphere!
        const distance=Math.max(0,sphere.center.distanceTo(camera.position)-sphere.radius)
        near.visible=!overview&&distance<settings.near
        if(far)far.visible=!overview&&!near.visible&&distance<settings.far
      }
    },
    dispose(){for(const {near,far} of batches){near.dispose();far?.dispose()}},
  }
}
