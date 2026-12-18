import * as THREE from 'three'
import { runSync } from './timeSlice'
import {inLand,segmentDistance,stableNoise,type Geography,type Point} from './geography'
import {createSurfaceClassification} from './surfaces'
import type {RoadSegment,Structure} from './structure'

export function paintTerrainDetail(mesh:THREE.BufferGeometry,geo:Geography,structure:Structure){
  return runSync(terrainDetailSteps(mesh,geo,structure))
}
export function* terrainDetailSteps(mesh:THREE.BufferGeometry,geo:Geography,structure:Structure){
  const xyz=mesh.attributes.position,main=mesh.attributes.surfaceMix,paved=mesh.attributes.pavedMix
  const weights=new Float32Array(xyz.count*3)
  const cells=new Map<string,RoadSegment[]>()
  for(const s of structure.segments){
    const [x,n]=s.a,[X,N]=s.b
    for(let a=Math.floor((Math.min(x,X)-12)/24);a<=Math.floor((Math.max(x,X)+12)/24);a++)
      for(let b=Math.floor((Math.min(n,N)-12)/24);b<=Math.floor((Math.max(n,N)+12)/24);b++){
        const key=a+'/'+b,list=cells.get(key)??[];list.push(s);cells.set(key,list)
      }
  }
  const classify=createSurfaceClassification(geo,structure), stats={mappedGravel:0,vergeVertices:0,meadowVertices:0}
  for(let i=0;i<xyz.count;i++){
    if(i%256===0)yield
    const p=[xyz.getX(i),-xyz.getZ(i)], ground=classify(p,false)
    if(ground.surface==='water'||paved.getX(i)>.5||main.getW(i)>.3)continue
    const natural=ground.surface==='grass'||ground.surface==='soil'
    if(ground.surface==='gravel'){
      main.setX(i,0);weights[i*3+2]=.95;stats.mappedGravel++
    }else if(natural){
      const y=xyz.getY(i), [e,n]=p
      const verge=(cells.get(Math.floor(e/24)+'/'+Math.floor(n/24))??[]).reduce((best,s)=>
        Math.min(best,segmentDistance(p,s.a,s.b)-s.width*.5),Infinity)
      const slope=Math.hypot(geo.height(e+1,n)-geo.height(e-1,n),geo.height(e,n+1)-geo.height(e,n-1))*.5
      if(verge>=0&&verge<4&&slope<.57&&structure.harborDistance(p)>10&&structure.buildingClearance(p)>1){
        weights[i*3]=(1-THREE.MathUtils.smoothstep(verge,.35,4))*.79
        stats.vergeVertices++
      }
      weights[i*3+1]=Math.max(-.35,Math.min(.5, y*.014-slope*.43))
      stats.meadowVertices++
    }
  }
  const existing=mesh.getAttribute('terrainDetail')
  if(existing){existing.array.set(weights);existing.needsUpdate=true;main.needsUpdate=true}
  else mesh.setAttribute('terrainDetail',new THREE.Float32BufferAttribute(weights,3))
  return stats
}

type RoadDecal={cells:Record<string,{uv:[number,number,number,number]}>;material:THREE.Material}
export function dressRoadDetails(...args:Parameters<typeof dressRoadDetailsSteps>){return runSync(dressRoadDetailsSteps(...args))}
// Phase 04A: generator form so the deferred scenery pass can time-slice it;
// loop order and output are identical to the synchronous call.
export function* dressRoadDetailsSteps(root:THREE.Group,geo:Geography,structure:Structure,asphalt:THREE.Mesh|undefined,config:RoadDecal|null){
  const batches=new Map<string,{position:number[];uv:number[];anchor:Point}>()
  const placements:{point:Point;kind:string;segment:string}[]=[]
  if(!asphalt||!config)return {placements,update:(_camera:THREE.Camera,_overview:boolean)=>{}}
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,2.5)
  const sample=([e,n]:Point)=>{
    const height=geo.height(e,n)
    ray.ray.origin.set(e,height+1,-n)
    return ray.intersectObject(asphalt,false)[0]?.point.y
  }
  for(const s of structure.segments){
    yield
    if(s.length<4||s.width<2.3)continue
    const [e,n]=s.a
    const [east,north]=geo.manifest.sceneOrigin
    const seed=Math.imul(Math.round(e+east),73856093)^Math.imul(Math.round(n+north),19349663)
    const count=Math.min(2,Math.floor(s.length/14)+1)
    const [dx,dn]=[(s.b[0]-e)/s.length,(s.b[1]-n)/s.length]
    for(let j=0;j<count;j++){
      const roll=stableNoise(seed,43+j)
      if(roll>.62)continue
      const kind=roll<.19?'worn-edge':roll<.35?'hairline-cracks':roll<.47?'asphalt-patch':'surface-specks'
      const cell=config.cells[kind]
      if(!cell)continue
      const length=(kind==='worn-edge'?1.83:kind==='surface-specks'?.95:1.35)*(.76+.42*stableNoise(seed,62+j))
      const width=kind==='worn-edge'?.37:kind==='asphalt-patch'?.82:.87
      const d=(s.length-2.8)*(j+.42+stableNoise(seed,12+j)*.24)/count+1.4
      const edge=stableNoise(seed,18+j)<.5?1:-1
      const lane=edge*(kind==='worn-edge'?s.width*.5-width*.62:s.width*(.06+stableNoise(seed,73+j)*.17))
      const point=[e+dx*d+dn*lane,n+dn*d-dx*lane]
      if(!inLand(point,geo.cell.land)||structure.harborDistance(point)<6||
        placements.some(p=>Math.hypot(p.point[0]-point[0],p.point[1]-point[1])<3.7))continue
      const rot=kind==='worn-edge'?0:(stableNoise(seed,102+j)-.5)*.36
      const tx=dx*Math.cos(rot)-dn*Math.sin(rot),tn=dx*Math.sin(rot)+dn*Math.cos(rot)
      const verts:number[][]=[],uv:number[][]=[]
      const [u,v,U,V]=cell.uv
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){
        const along=(a/2-.5)*length, across=(b/2-.5)*width
        const p=[point[0]+tx*along+tn*across,point[1]+tn*along-tx*across]
        const y=sample(p)
        if(y===undefined||!inLand(p,geo.cell.land))continue
        verts.push([p[0],y+.008,-p[1]])
        uv.push([edge===1?u+(U-u)*b/2:U-(U-u)*b/2,a/2*(V-v)+v])
      }
      if(verts.length!==9)continue
      const key=Math.floor(point[0]/65)+'/'+Math.floor(point[1]/65)
      const batch=batches.get(key)??{position:[],uv:[],anchor:point}
      for(const a of [0,3])for(const b of [0,1]){
        const p=a+b
        for(const i of [p,p+1,p+3,p+1,p+4,p+3]){batch.position.push(...verts[i]);batch.uv.push(...uv[i])}
      }
      batches.set(key,batch);placements.push({point,kind,segment:s.id})
    }
  }
  const meshes=[...batches.values()].map(b=>{
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(b.position,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2))
    geometry.computeVertexNormals();geometry.computeBoundingSphere()
    const mesh=new THREE.Mesh(geometry,config.material)
    mesh.name='Phase 03D road wear';mesh.receiveShadow=true;mesh.userData.provenance='regional-inference'
    mesh.userData.sharedMaterial=true
    root.add(mesh)
    return mesh
  })
  return {placements,update(camera:THREE.Camera,overview:boolean){
    for(const mesh of meshes){
      const bounds=mesh.geometry.boundingSphere!
      mesh.visible=!overview&&bounds.center.distanceToSquared(camera.position)<(65+bounds.radius)**2
    }
  }}
}

