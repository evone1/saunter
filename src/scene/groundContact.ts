import * as THREE from 'three'
import {inLand,type Geography,type Point} from './geography'
import {signedArea,type Structure} from './structure'
import {paintedCoast} from './artProfile'

export type GroundContact={x:number;n:number;radius:number;depth?:number;heading?:number}

/** Local, painted ambient occlusion under walls and objects, independent of the sun map. */
export function* buildGroundContactSteps(root:THREE.Group,geo:Geography,structure:Structure,objects:GroundContact[],style=paintedCoast.contact){
  const positions:number[]=[],colors:number[]=[]
  const onLand=(p:Point)=>inLand(p,geo.cell.land)
  const shade=new THREE.Color(style.color)
  function triangle(points:Point[],alpha:number[]){
    if(!points.every(onLand))return
    for(let i=0;i<3;i++){
      const [x,n]=points[i]
      positions.push(x,geo.height(x,n)+.10,-n)
      colors.push(shade.r,shade.g,shade.b,alpha[i]*style.opacity)
    }
  }
  for(const {collision:ring} of structure.buildings){
    yield
    const side=signedArea(ring)>0?1:-1
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length]
      const dx=b[0]-a[0],dn=b[1]-a[1],d=Math.hypot(dx,dn)
      if(d<.1)continue
      const x=dn/d*side,n=-dx/d*side
      const steps=Math.ceil(d/3)
      for(let j=0;j<steps;j++){
        const p=[a[0]+dx*j/steps,a[1]+dn*j/steps],q=[a[0]+dx*(j+1)/steps,a[1]+dn*(j+1)/steps]
        const outside=(v:Point)=>[v[0]+x*.75,v[1]+n*.75]
        triangle([p,q,outside(q)],[.29,.29,0])
        triangle([p,outside(q),outside(p)],[.29,0,0])
      }
    }
  }
  for(const {x,n,radius,depth=radius,heading=0} of objects){
    yield
    const edge=(angle:number)=>{
      const u=Math.cos(angle)*radius,v=Math.sin(angle)*depth
      return [x+u*Math.cos(heading)+v*Math.sin(heading),n+u*Math.sin(heading)-v*Math.cos(heading)]
    }
    for(let k=0;k<10;k++)triangle([[x,n],edge(k*Math.PI/5),edge((k+1)*Math.PI/5)],[.42,0,0])
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4))
  const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    side:THREE.DoubleSide,toneMapped:false,forceSinglePass:true})
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name='Ground contact shading'
  root.add(mesh)
  return mesh
}

