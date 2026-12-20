import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Only these rigid assemblies can share a transform. Keep sockets and bind rotations intact.
export function batchScooter(root:T.Group,parked:boolean){
 root.updateMatrixWorld(true)
 const batches=new Map<T.Object3D,Map<T.Material,T.Mesh[]>>()
 root.traverse(o=>{
   if(!(o instanceof T.Mesh)||Array.isArray(o.material)||o.material.transparent||o.children.length)return
   let pivot:T.Object3D=root
   if(!parked)for(let n=o.parent;n;n=n.parent){
     if(['FrontWheel','RearWheel','Steering','Stand','Body'].includes(n.name)){pivot=n;break}
   }
   if(!batches.has(pivot))batches.set(pivot,new Map())
   const byMaterial=batches.get(pivot)!
   if(!byMaterial.has(o.material))byMaterial.set(o.material,[])
   byMaterial.get(o.material)!.push(o)
 })
 const removed=new Set<T.BufferGeometry>()
 for(const [pivot,groups] of batches){
   const inverse=pivot.matrixWorld.clone().invert()
   for(const [material,meshes] of groups){
     if(meshes.length<2)continue
     const parts=meshes.map(o=>o.geometry.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld)))
     const geometry=mergeGeometries(parts)
     parts.forEach(g=>g.dispose())
     if(!geometry)continue
     for(const m of meshes){removed.add(m.geometry);m.removeFromParent()}
     pivot.add(new T.Mesh(geometry,material))
   }
 }
 root.traverse(o=>{if(o instanceof T.Mesh)removed.delete(o.geometry)})
 removed.forEach(g=>g.dispose())
}
