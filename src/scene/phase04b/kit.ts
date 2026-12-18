// Phase 04B geometry kit: collects triangles per material with world-metre UVs and painted vertex shading.
import * as THREE from 'three'
import {frameEnds} from './levels'
import { paintings } from './paint'
import type { StyleProfile } from './types'

export type MatKey='plaster'|'tile'|'brick'|'concrete'|'metal-wall'|'tile-roof'|'metal-roof'|'wood'|'metal'|'glass'|'dark'|'trim'|'awning'|'stone'|'ornament'
export type Shade='wall'|'soffit'|'reveal'|'flat'|'roof'
type Buffers={pos:number[];nor:number[];uv:number[];col:number[]}

const UP=new THREE.Vector3(0,1,0)
const tmp=new THREE.Vector3(),tmpN=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3(),cc=new THREE.Vector3()
const color=new THREE.Color()

/** Tile-local [east, north, height] -> Three.js world space. */
export const v3=(e:number,n:number,h:number)=>new THREE.Vector3(e,h,-n)

export class Kit{
  readonly parts=new Map<MatKey,Buffers>()
  private details=new Map<string,Buffers>()
  base=0; eave=3; private jitter=1
  constructor(readonly style:StyleProfile){}
  setFrame(base:number,eave:number,jitter=1){this.base=base;this.eave=eave;this.jitter=jitter}
  private buf(key:MatKey){let p=this.parts.get(key);if(!p){p={pos:[],nor:[],uv:[],col:[]};this.parts.set(key,p)}return p}
  private shadeFactor(y:number,shade:Shade){
    const s=this.style.shading
    if(shade==='soffit')return s.soffitDarkening
    if(shade==='reveal')return s.revealDarkening
    if(shade==='flat')return 1
    const g=1-s.groundOcclusion.strength*(1-THREE.MathUtils.smoothstep(y-this.base,0,s.groundOcclusion.heightM))
    const w=1-s.weatherBand.strength*(1-THREE.MathUtils.smoothstep(y-this.base,0,s.weatherBand.heightM))
    if(shade==='roof')return 1+s.topLift*.5
    const e=1-s.eaveOcclusion.strength*THREE.MathUtils.smoothstep(y,this.eave-s.eaveOcclusion.heightM,this.eave)
    return g*w*e*(1+s.topLift*THREE.MathUtils.smoothstep(y-this.base,0,this.eave-this.base))
  }
  /** Append any Three.js geometry (indexed or not). UVs: 'world' metres, or keep the geometry's own (glass panes). */
  add(key:MatKey,geometry:THREE.BufferGeometry,matrix:THREE.Matrix4|null,tint:string|THREE.Color,shade:Shade='wall',uv:'world'|'keep'='world'){
    const g=geometry.index?geometry.toNonIndexed():geometry
    const p=g.getAttribute('position'),src=g.getAttribute('uv')
    const normalMatrix=matrix?new THREE.Matrix3().getNormalMatrix(matrix):null
    const paint=paintings.get(this.style),role=geometry.userData.paintRole as string|undefined
    if(role&&!this.details.has(role))this.details.set(role,{pos:[],nor:[],uv:[],col:[]})
    const out=role?this.details.get(role)!:this.buf(key)
    const painted=paint?.near.has(key)
    color.set(painted?'#ffffff':tint).multiplyScalar(this.jitter)
    for(let i=0;i<p.count;i+=3){
      a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);cc.fromBufferAttribute(p,i+2)
      if(matrix){a.applyMatrix4(matrix);b.applyMatrix4(matrix);cc.applyMatrix4(matrix)}
      tmpN.subVectors(cc,b).cross(tmp.subVectors(a,b)).normalize()
      if(!Number.isFinite(tmpN.x))continue
      const horizontal=Math.abs(tmpN.y)>.7
      const target=horizontal&&painted&&key==='plaster'?this.buf('trim'):out
      const tx=-tmpN.z,tz=tmpN.x,tl=Math.hypot(tx,tz)||1
      for(const [k,v] of [[0,a],[1,b],[2,cc]] as const){
        target.pos.push(v.x,v.y,v.z);target.nor.push(tmpN.x,tmpN.y,tmpN.z)
        if(uv==='keep'&&src)target.uv.push(src.getX(i+k),src.getY(i+k))
        else if(painted&&key==='tile-roof'&&Math.abs(tmpN.y)<.9999&&Math.abs(tmpN.y)>.1){
          // Tangent along the eave, bitangent up the slope on planar roofs.
          target.uv.push((v.x*tx+v.z*tz)/tl,v.y/tl)
        }
        else if(horizontal)target.uv.push(v.x,v.z)
        else target.uv.push((v.x*tx+v.z*tz)/tl,v.y)
        const f=this.shadeFactor(v.y,shade)
        target.col.push(color.r*f,color.g*f,color.b*f)
      }
    }
    if(g!==geometry)g.dispose()
    void normalMatrix
  }
  /** Oriented box: centre (Three space), horizontal unit axis U (length), height, depth along U x Y. */
  box(key:MatKey,center:THREE.Vector3,axisU:THREE.Vector3,len:number,height:number,depth:number,tint:string|THREE.Color,shade:Shade='wall'){
    if(len<.005||height<.005||depth<.005)return
    const w=axisU.clone().cross(UP).normalize()
    const m=new THREE.Matrix4().makeBasis(axisU.clone().normalize(),UP,w).scale(new THREE.Vector3(len,height,depth)).setPosition(center)
    // Only tagged frames touch both opposing reveals. Do not remove exposed ends.
    const box=frameEnds.has(this)?(len>height?NO_X_ENDS:NO_Y_ENDS):BOX
    this.add(key,box,m,tint,shade)
  }
  /** Quad from four Three-space corners (counter-clockwise seen from the front). */
  quad(key:MatKey,p0:THREE.Vector3,p1:THREE.Vector3,p2:THREE.Vector3,p3:THREE.Vector3,tint:string|THREE.Color,shade:Shade='wall',unitUV=false){
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute([...p0.toArray(),...p1.toArray(),...p2.toArray(),...p0.toArray(),...p2.toArray(),...p3.toArray()],3))
    if(unitUV)g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,0,1],2))
    this.add(key,g,null,tint,shade,unitUV?'keep':'world')
    g.dispose()
  }
  /** Horizontal polygon (Three space y), facing up or down. */
  polygon(key:MatKey,ring:[number,number][],y:number,tint:string|THREE.Color,down=false,shade:Shade='flat'){
    const pts=ring.map(([e,n])=>new THREE.Vector2(e,n))
    const tris=THREE.ShapeUtils.triangulateShape(pts,[])
    const pos:number[]=[]
    for(const t of tris){
      const [p,q,r]=t.map(i=>pts[i])
      const ccw=(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)>0
      const order=ccw!==down?t:[t[0],t[2],t[1]]
      for(const i of order)pos.push(pts[i].x,y,-pts[i].y)
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    this.add(key,g,null,tint,shade);g.dispose()
  }
  triangles(){let n=0;for(const p of [...this.parts.values(),...this.details.values()])n+=p.pos.length/9;return n}
  build(materials:ReadonlyMap<MatKey,THREE.Material>,name:string){
    const group=new THREE.Group();group.name=name
    const palette=paintings.get(this.style)?.[name.endsWith('massing')?'far':'near']
    const batches=new Map<string,Buffers>(this.parts)
    for(const [key,p] of this.details)batches.set(key,p)
    for(const [key,p] of batches){
      if(!p.pos.length)continue
      const g=new THREE.BufferGeometry()
      g.setAttribute('position',new THREE.Float32BufferAttribute(p.pos,3))
      g.setAttribute('normal',new THREE.Float32BufferAttribute(p.nor,3))
      g.setAttribute('uv',new THREE.Float32BufferAttribute(p.uv,2))
      g.setAttribute('color',new THREE.Float32BufferAttribute(p.col,3))
      g.computeBoundingSphere()
      const mesh=new THREE.Mesh(g,palette?.get(key)??materials.get(key as MatKey)!)
      mesh.name=`${name}:${key}`
      mesh.castShadow=key!=='glass'&&key!=='dark';mesh.receiveShadow=true
      group.add(mesh)
    }
    this.details.clear()
    this.parts.clear() // release the JS number[] build buffers (the Float32 attributes now own the data)
    return group
  }
}
const BOX=new THREE.BoxGeometry(1,1,1)

function withoutEnds(axis:'x'|'y'){
  const g=BOX.clone(),indices:number[]=[]
  const n=g.getAttribute('normal')
  for(const i of BOX.index!.array)if((axis==='x'?n.getX(i):n.getY(i))===0)indices.push(i)
  g.setIndex(indices)
  return g
}
const NO_X_ENDS=withoutEnds('x'),NO_Y_ENDS=withoutEnds('y')
