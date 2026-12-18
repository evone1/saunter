import * as THREE from 'three'
import {inRing, segmentDistance, type Geography} from './geography'
import type {Structure} from './structure'

export type WirePole={position:THREE.Vector3;anchors:THREE.Vector3[]}

export function* buildUtilityWiresSteps(root:THREE.Group,geo:Geography,structure:Structure,poles:WirePole[],
  trees:{x:number;n:number;y:number;height:number}[]){
  const possible=poles.flatMap((a,i)=>poles.slice(i+1).map(b=>({
    a,b,length:Math.hypot(a.position.x-b.position.x,a.position.z-b.position.z),
  }))).filter(edge=>edge.length>=12&&edge.length<=65).sort((a,b)=>a.length-b.length)
  const bounds=structure.buildings.map(({collision})=>{
    const xs=collision.map(p=>p[0]),ns=collision.map(p=>p[1])
    return [Math.min(...xs)-.5,Math.min(...ns)-.5,Math.max(...xs)+.5,Math.max(...ns)+.5]
  })
  const neighbors=new Map<WirePole,WirePole[]>()
  const chunks=new Map<string,number[]>()
  const spans:{from:number[];to:number[]}[]=[]
  for(const {a,b,length} of possible){
    yield
    const left=neighbors.get(a)??[],right=neighbors.get(b)??[]
    if(left.length>=2||right.length>=2)continue
    const branchesBack=(pole:WirePole,existing:WirePole[],target:WirePole)=>existing.some(other=>{
      const outward=other.position.clone().sub(pole.position)
      const next=target.position.clone().sub(pole.position)
      outward.y=next.y=0
      return outward.normalize().dot(next.normalize())>-.2
    })
    if(branchesBack(a,left,b)||branchesBack(b,right,a))continue
    const poleAxis=(p:WirePole)=>p.anchors[1].clone().sub(p.anchors[0])
    const flip=poleAxis(a).dot(poleAxis(b))<0
    const draft:number[]=[]
    const sag=Math.min(1.2,length*.025,Math.min(...a.anchors.map(p=>p.y-a.position.y),...b.anchors.map(p=>p.y-b.position.y))*.18)
    for(let i=0;i<4;i++){
      const from=a.anchors[i],to=b.anchors[flip?i^1:i]
      let previous:THREE.Vector3|undefined
      const samples=Math.ceil(length/.6)
      for(let j=0;j<=samples;j++){
        if(j%32===0)yield
        const t=j/samples,p=from.clone().lerp(to,t)
        p.y-=4*sag*t*(1-t)
        const point=[p.x,-p.z]
        const clearance=structure.roadDistance(point)<5?5.5:3.1
        if(p.y<geo.height(...point as [number,number])+clearance||
          structure.buildings.some((building,k)=>point[0]>=bounds[k][0]&&point[0]<=bounds[k][2]&&
            point[1]>=bounds[k][1]&&point[1]<=bounds[k][3]&&p.y<building.base+building.height+1.8&&
            p.y>building.foundation-.2&&(inRing(point,building.collision)||
            building.collision.some((v,k)=>segmentDistance(point,v,building.collision[(k+1)%building.collision.length])<.5)))||
          trees.some(tree=>Math.hypot(tree.x-p.x,tree.n+p.z)<tree.height*.33&&p.y>tree.y&&p.y<tree.y+tree.height+.5))break
        if(previous)draft.push(...previous.toArray(),...p.toArray())
        previous=p
      }
      if(draft.length!==(i+1)*samples*6)break
    }
    if(!draft.length||draft.length!==4*Math.ceil(length/.6)*6)continue
    neighbors.set(a,[...left,b]);neighbors.set(b,[...right,a])
    spans.push({from:a.position.toArray(),to:b.position.toArray()})
    const key=[(a.position.x+b.position.x)/2,(a.position.z+b.position.z)/2].map(v=>Math.floor(v/96)).join('/')
    const batch=chunks.get(key)??[]
    batch.push(...draft);chunks.set(key,batch)
  }
  const material=new THREE.LineBasicMaterial({color:0x3b4142,transparent:true,opacity:.78})
  const meshes=[...chunks.values()].map(positions=>{
    const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geometry.computeBoundingSphere()
    const mesh=new THREE.LineSegments(geometry,material)
    mesh.name='Decorative utility wires'
    mesh.userData.provenance='decoration'
    mesh.userData.spans=spans
    root.add(mesh)
    return mesh
  })
  return {
    update(camera:THREE.Camera,overview:boolean){
      for(const mesh of meshes){
        const bounds=mesh.geometry.boundingSphere!
        mesh.visible=!overview&&bounds.center.distanceToSquared(camera.position)<(120+bounds.radius)**2
      }
    },
    dispose(){material.dispose()},
  }
}

