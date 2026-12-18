import * as T from 'three'
import type {Kit,MatKey} from '../phase04b/kit'

// Optional GLTF parts are supplied only by a validated asset pool. No probe URL.
export type ModulePart={root:T.Object3D;anchor:string;roles:ReadonlyMap<string,MatKey>}
export const facadeSockets=new WeakMap<Kit,ReadonlySet<string>>()
const up=new T.Vector3(0,1,0)
export function socket(origin:T.Vector3,axis:T.Vector3){
  // Canonical outward is -Z. A positive footprint tangent points along model -X.
  const x=axis.clone().normalize().negate()
  return new T.Matrix4().makeBasis(x,up,x.clone().cross(up)).setPosition(origin)
}
export function assemble(part:ModulePart,target:T.Matrix4,kit:Kit){
  const anchor=part.root.getObjectByName('anchor:'+part.anchor)
  if(!anchor)return false
  part.root.updateWorldMatrix(true,true)
  if(Math.abs(anchor.matrixWorld.determinant()-1)>1e-5)return false
  const placement=target.clone().multiply(anchor.matrixWorld.clone().invert())
  const pending:{mesh:T.Mesh;key:MatKey;matrix:T.Matrix4;color:T.Color}[]=[]
  let valid=true
  part.root.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    const key=part.roles.get(node.material.name)
    if(!key||Array.isArray(node.material)||!node.geometry.attributes.normal||node.matrixWorld.determinant()<=0){
      valid=false;return
    }
    pending.push({mesh:node,key,matrix:placement.clone().multiply(node.matrixWorld),color:node.material.color})
  })
  if(!valid||!pending.length)return false
  for(const {mesh,key,matrix,color} of pending)kit.add(key,mesh.geometry,matrix,color,'flat')
  return true
}

// Local attachment offsets, metres. Geometry remains owned by the Kit batch.
export function bracket(kit:Kit,origin:T.Vector3,axis:T.Vector3,module?:ModulePart){
  const m=socket(origin,axis)
  if(module&&assemble(module,m,kit))return
  const point=(y:number)=>new T.Vector3(0,y,0).applyMatrix4(m)
  for(const [y,len,h,d,tint] of [[.07,.36,.14,.34,'#72332b'],[.19,.64,.1,.41,'#417068'],
    [.28,.49,.08,.56,'#b48642'],[.39,.94,.14,.38,'#903735'],[.50,1.16,.08,.45,'#447169']] as const)
    kit.box('metal',point(y),axis,len,h,d,tint,'flat')
}
