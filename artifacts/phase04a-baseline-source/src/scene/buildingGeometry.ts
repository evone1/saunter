import * as THREE from 'three'
import type { Ring } from './geography'
import type { BuildingAppearance, Opening } from './buildingAppearance'

function geometry(positions:number[],uv:number[]){
  const mesh=new THREE.BufferGeometry()
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  mesh.computeVertexNormals()
  return mesh
}

export function roofGeometry(ring:Ring, roof:BuildingAppearance['roof']['value'], top:number, directional=false){
  const points=ring.map(([x,n])=>new THREE.Vector2(x,n))
  const axis=new THREE.Vector2(1,0)
  let longest=0
  for(let i=0;i<points.length;i++){
    const next=points[(i+1)%points.length].clone().sub(points[i])
    if(next.lengthSq()>longest){longest=next.lengthSq();axis.copy(next).normalize()}
  }
  const cross=new THREE.Vector2(-axis.y,axis.x)
  function limits(direction:THREE.Vector2){
    const values=points.map(p=>p.dot(direction))
    return [Math.min(...values),Math.max(...values)]
  }
  const [a0,a1]=limits(axis),[b0,b1]=limits(cross)
  if(b1-b0>a1-a0){axis.copy(cross);cross.set(-axis.y,axis.x)}
  const [u0,u1]=limits(axis),[v0,v1]=limits(cross)
  const slope=Math.tan(THREE.MathUtils.degToRad(roof.slopeDegrees))
  const near=(p:THREE.Vector2)=>p.dot(cross)-v0, far=(p:THREE.Vector2)=>v1-p.dot(cross)
  const planes=roof.type==='flat'?[(p:THREE.Vector2)=>0]:roof.type==='shed'?[near]:roof.type==='gabled'?[near,far]:
    [near,far,(p:THREE.Vector2)=>p.dot(axis)-u0,(p:THREE.Vector2)=>u1-p.dot(axis)]
  const height=(p:THREE.Vector2)=>top+.10+slope*Math.max(0,Math.min(...planes.map(plane=>plane(p))))
  const position:number[]=[],uv:number[]=[],fasciaPosition:number[]=[],fasciaUV:number[]=[]
  let sample: [number,number,number]|undefined, sampleArea=0
  const vertex=(p:THREE.Vector2,y=height(p),uvPair=[p.x,p.y],fascia=false)=>{
    const pos=directional&&fascia?fasciaPosition:position,tex=directional&&fascia?fasciaUV:uv
    pos.push(p.x,y,-p.y);tex.push(...uvPair)
  }
  const triangles=THREE.ShapeUtils.triangulateShape(points,[])
  function clip(poly:THREE.Vector2[],distance:(p:THREE.Vector2)=>number){
    const result:THREE.Vector2[]=[]
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[j],b=poly[i],da=distance(a),db=distance(b)
      if((da>=0)!==(db>=0))result.push(a.clone().lerp(b,da/(da-db)))
      if(db>=0)result.push(b)
    }
    return result
  }
  for(const face of triangles)for(const plane of planes){
    const offset=directional?plane(new THREE.Vector2()):0
    const e=directional?plane(new THREE.Vector2(1,0))-offset:0
    const n=directional?plane(new THREE.Vector2(0,1))-offset:0
    let poly=face.map(i=>points[i])
    for(const other of planes)if(other!==plane)poly=clip(poly,p=>other(p)-plane(p))
    for(let i=1;i+1<poly.length;i++){
      const [a,b,c]=[poly[0],poly[i],poly[i+1]]
      const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
      if(Math.abs(area)<.000001)continue
      if(directional&&Math.abs(area)>sampleArea){
        const center=a.clone().add(b).add(c).divideScalar(3)
        sampleArea=Math.abs(area);sample=[center.x,height(center),-center.y]
      }
      for(const p of area>0?[a,b,c]:[a,c,b])
        vertex(p,height(p),directional?[n*p.x-e*p.y,plane(p)*Math.hypot(1,slope)]:undefined)
    }
  }
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],steps=[0,1]
    for(let j=0;j<planes.length;j++)for(let k=j+1;k<planes.length;k++){
      const u=planes[j](a)-planes[k](a),v=planes[j](b)-planes[k](b),t=u/(u-v)
      if(t>0&&t<1)steps.push(t)
    }
    steps.sort((a,b)=>a-b)
    for(let j=1;j<steps.length;j++){
      if(steps[j]-steps[j-1]<.000001)continue
      const p=a.clone().lerp(b,steps[j-1]),q=a.clone().lerp(b,steps[j])
      const foot=(v:THREE.Vector2,y=height(v))=>vertex(v,y,directional?[v.distanceTo(a),y-top]:undefined,true)
      foot(p,top);foot(q,top);foot(q);foot(p,top);foot(q);foot(p)
    }
  }
  return {mesh:geometry(position,uv),fascia:directional&&fasciaPosition.length?geometry(fasciaPosition,fasciaUV):undefined,height,sample}
}

export type WallOpening=Opening&{left:number;right:number}
export function facadeWall(x:number,n:number,dx:number,dn:number,length:number,low:number,high:number,
  openings:WallOpening[],photo:boolean){
  const position:number[]=[],uv:number[]=[]
  const levels=[...new Set([low,high,...openings.flatMap(o=>[o.bottom,o.bottom+o.height]).filter(y=>y>low&&y<high)])].sort((a,b)=>a-b)
  function quad(l:number,r:number,b:number,t:number){
    if(r-l<.001||t-b<.001)return
    for(const [u,y] of [[l,b],[r,b],[r,t],[l,b],[r,t],[l,t]]){
      position.push(x+dx*u,y,-n-dn*u);uv.push(photo?u/length:u,photo?(y-low)/(high-low):y)
    }
  }
  for(let i=1;i<levels.length;i++){
    const b=levels[i-1],t=levels[i]
    const holes=openings.filter(o=>o.bottom<t&&o.bottom+o.height>b).sort((a,b)=>a.left-b.left)
    let left=0
    for(const hole of holes){quad(left,hole.left,b,t);left=Math.max(left,hole.right)}
    quad(left,length,b,t)
  }
  return geometry(position,uv)
}
