import * as THREE from 'three'
import clip from 'polygon-clipping'
import {inLand, stableNoise, type Geography,type Point} from './geography'
import type {Structure} from './structure'

export async function addReefShelf(root:THREE.Group,geo:Geography,structure:Structure,material:THREE.Material,
  focus:Point,reach:number){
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
        const water=clip.difference([strip],geo.cell.land)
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

