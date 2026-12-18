import * as T from 'three'
import type {Kit,MatKey} from '../phase04b/kit'

// Optional GLTF parts are supplied only by a validated asset pool. No probe URL.
export type Library=Record<string,{key:MatKey;vertices:Float32Array}[]>
export const libraries=new WeakMap<Kit,Library>()
export type Prop={provenance:'decoration';owner:string;id:string;x:number;n:number;y:number;angle:number}
export const counts=new WeakMap<Library,Record<string,number>>()
const colors:Partial<Record<MatKey,string>>={wood:'#985237',metal:'#697473',trim:'#d5c7aa',glass:'#80969b',
  ornament:'#ab4736',stone:'#ad9d88',awning:'#983c32','metal-roof':'#637d79'}
export const facadeSockets=new WeakMap<Kit,ReadonlySet<string>>()
const up=new T.Vector3(0,1,0)
export function socket(origin:T.Vector3,axis:T.Vector3){
  // Canonical outward is -Z. A positive footprint tangent points along model -X.
  const x=axis.clone().normalize().negate()
  return new T.Matrix4().makeBasis(x,up,x.clone().cross(up)).setPosition(origin)
}
export function attach(kit:Kit,id:string,origin:T.Vector3,axis:T.Vector3){
  const pieces=libraries.get(kit)?.[id]
  if(!pieces?.length)return false
  const used=counts.get(libraries.get(kit)!)
  if(used)used[id]=(used[id]??0)+1
  const matrix=socket(origin,axis)
  for(const {key,vertices} of pieces){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(vertices,3))
    kit.add(key,g,matrix,colors[key]??'#bcaa93','flat')
    g.dispose()
  }
  return true
}

// Local attachment offsets, metres. Geometry remains owned by the Kit batch.
export function bracket(kit:Kit,origin:T.Vector3,axis:T.Vector3){
  const m=socket(origin,axis)
  if(attach(kit,'temple-bracket-v2',origin,axis))return
  const point=(y:number)=>new T.Vector3(0,y,0).applyMatrix4(m)
  for(const [y,len,h,d,tint] of [[.07,.36,.14,.34,'#72332b'],[.19,.64,.1,.41,'#417068'],
    [.28,.49,.08,.56,'#b48642'],[.39,.94,.14,.38,'#903735'],[.50,1.16,.08,.45,'#447169']] as const)
    kit.box('metal',point(y),axis,len,h,d,tint,'flat')
}
