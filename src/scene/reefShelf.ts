import * as THREE from 'three'
import clip,{type MultiPolygon} from 'polygon-clipping'
import {inLand, stableNoise, type Geography,type Point} from './geography'
import type {Structure} from './structure'
import {buildReefRelief,type ReefOptions} from './reefRelief'

export async function addReefShelf(root:THREE.Group,geo:Geography,structure:Structure,material:THREE.Material,
  focus:Point,reach:number,cliff?:THREE.Material|null,options?:ReefOptions){
  if(cliff)return continuousShelf(root,geo,structure,material,cliff,focus,reach,options)
  const positions:number[]=[],uv:number[]=[]
  const vertex=([x,n]:Point,y:number)=>{positions.push(x,y,-n);uv.push(x,n)}
  const face=(a:Point,b:Point,c:Point,ay:number,by:number,cy:number)=>{vertex(a,ay);vertex(b,by);vertex(c,cy)}
  for(const ring of structure.coast)for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i],dx=b[0]-a[0],dn=b[1]-a[1],len=Math.hypot(dx,dn)
    if(len<.9)continue
    const pieces=Math.ceil(len/3.1)
    for(let j=0;j<pieces;j++){
      const from=j/pieces,to=(j+1)/pieces,mid=(from+to)/2
      const center=[a[0]+dx*mid,a[1]+dn*mid]
      if(Math.hypot(center[0]-focus[0],center[1]-focus[1])>reach||
        structure.harborDistance(center)<28||structure.roadDistance(center)<9)continue
      for(const side of [-1,1]){
        const offset=(t:number,width:number):[number,number]=>[a[0]+dx*t-dn/len*side*width,a[1]+dn*t+dx/len*side*width]
        if(inLand(offset(mid,1),geo.cell.land))continue
        const seed=Math.imul(Math.round(center[0]),531019)^Math.round(center[1])
        const width=1.35+stableNoise(seed,21)*2.2
        const along=(t:number)=>from+(to-from)*t
        const strip=[offset(from,0),offset(to,0),offset(to,width*.23),offset(along(.84),width*.57),
          offset(along(.67),width),offset(along(.48),width*.81),offset(along(.20),width*.64),offset(from,width*.31)]
        const water=clip.difference([strip],geo.cell.land as MultiPolygon)
        for(const polygon of water){
          const ribs=polygon.map(r=>r.slice(0,-1).map(([x,n])=>new THREE.Vector2(x,n)))
          const top=THREE.ShapeUtils.triangulateShape(ribs[0],ribs.slice(1))
          const points=ribs.flat().map(p=>p.toArray())
          const height=([x,n]:Point)=>-.15+.14*stableNoise(seed,5)+.13*Math.sin(x*2+n*.71)+.045*Math.sin(x*4.1-n*1.13)
          for(const [i,j,k] of top)face(points[i],points[j],points[k],height(points[i]),height(points[j]),height(points[k]))
          for(const ring of polygon)for(let k=1;k<ring.length;k++){
            const p=ring[k-1],q=ring[k],y=height(p),z=height(q)
            face(p,q,q,y,z,-.32)
            face(p,q,p,y,-.32,-.32)
          }
        }
      }
    }
  }
  if(!positions.length)return
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  const stone=material.clone()
  stone.side=THREE.DoubleSide
  const shelf=new THREE.Mesh(geometry,stone)
  shelf.name='Inferred reef shelf / water-side micro relief'
  shelf.userData.provenance='regional-template'
  shelf.receiveShadow=true
  root.add(shelf)
}

function continuousShelf(root:THREE.Group,geo:Geography,structure:Structure,rock:THREE.Material,cliff:THREE.Material,
  focus:Point,reach:number,options?:ReefOptions){
  const strips:number[][][][]=[]
  for(const ring of structure.coast)for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i],len=Math.hypot(b[0]-a[0],b[1]-a[1])
    if(len<.2)continue
    const steps=Math.ceil(len/1.4),dx=(b[0]-a[0])/len,dn=(b[1]-a[1])/len
    for(let j=0;j<steps;j++){
      const p=a.map((v,k)=>v+(b[k]-v)*j/steps),q=a.map((v,k)=>v+(b[k]-v)*(j+1)/steps)
      const center=p.map((v,k)=>(v+q[k])*.5)
      if(Math.hypot(center[0]-focus[0],center[1]-focus[1])>reach||
        structure.harborDistance(center)<28||structure.roadDistance(center)<9)continue
      const scale=(s:Point)=>1.88+.42*Math.sin(s[0]*.31+s[1]*.23)+.26*Math.sin(s[0]*.41-s[1]*.37)
      const offset=(s:Point,w:number)=>[s[0]-dn*w,s[1]+dx*w]
      for(const side of [-1,1]){
        if(inLand(offset(center,side),geo.cell.land)||!inLand(offset(center,-side*.35),geo.cell.land))continue
        strips.push([[offset(p,-side*.12),offset(q,-side*.12),offset(q,side*scale(q)),offset(p,side*scale(p))]])
      }
    }
  }
  if(!strips.length)return {patches:0}
  const [first,...rest]=strips as Parameters<typeof clip.union>
  const union=clip.difference(clip.union(first,...rest),geo.cell.land as MultiPolygon)
  if(options)return buildReefRelief(root,geo,structure,union,rock,cliff,focus,options)
  const tops={p:[] as number[],uv:[] as number[]},walls={p:[] as number[],uv:[] as number[]}
  const height=(p:Point)=>.04+.13*Math.sin(p[0]*.52+p[1]*.36)+.055*Math.sin(p[0]*1.23-p[1]*1.17)
  const vertex=(buffer:typeof tops,p:Point,y:number,u:number,v:number)=>{
    buffer.p.push(p[0],y,-p[1]);buffer.uv.push(u,v)
  }
  for(const polygon of union){
    const contours=polygon.map(r=>r.slice(0,-1).map(([e,n])=>new THREE.Vector2(e,n)))
    const points=contours.flat().map(v=>v.toArray())
    for(const triangle of THREE.ShapeUtils.triangulateShape(contours[0],contours.slice(1)))
      for(const i of triangle){const p=points[i];vertex(tops,p,height(p),p[0],p[1])}
    let along=0
    for(const loop of polygon)for(let i=1;i<loop.length;i++){
      const p=loop[i-1],q=loop[i],span=Math.hypot(q[0]-p[0],q[1]-p[1])
      const m=p.map((v,k)=>(v+q[k])*.5)
      if(structure.coastDistance(m)<.10)continue
      const bottom=-.37
      for(const [point,y,u] of [[p,height(p),along],[q,height(q),along+span],[q,bottom,along+span],
        [p,height(p),along],[q,bottom,along+span],[p,bottom,along]] as [Point,number,number][])
        vertex(walls,point,y,u,(y+.37)*2.15)
      along+=span
    }
  }
  for(const [buffer,material,label] of [[tops,rock,'top'],[walls,cliff,'vertical edge']] as const){
    if(!buffer.p.length)continue
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(buffer.p,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(buffer.uv,2))
    geometry.computeVertexNormals()
    const finish=material.clone()
    finish.side=THREE.DoubleSide
    const mesh=new THREE.Mesh(geometry,finish)
    mesh.name='Phase 03D inferred reef shelf / '+label
    mesh.receiveShadow=true;mesh.userData.provenance='regional-inference, visual only'
    root.add(mesh)
  }
  return {patches:union.length,topTriangles:tops.p.length/9,wallTriangles:walls.p.length/9}
}

