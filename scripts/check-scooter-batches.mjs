import fs from 'node:fs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Vector3} from 'three'
import assert from 'node:assert/strict'
import {batchScooter} from '../src/scene/scooterBatches.ts'
function measure(root){
  root.updateMatrixWorld(true)
  const points=new Map()
  let calls=0,triangles=0
  root.traverse(o=>{
    if(!o.isMesh)return
    calls++
    const g=o.geometry,p=g.attributes.position
    triangles+=g.index.count/3
    const list=points.get(o.material.name)??[]
    for(let i=0;i<p.count;i++)list.push(new Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld))
    points.set(o.material.name,list)
  })
  return {calls,triangles,points}
}
const results=[]
for(const i of [0,1]){
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(fs.readFileSync('.data/scooter/scooter-lod'+i+'.glb')).buffer,'')
 const grouped=scene.clone()
 batchScooter(grouped,i===1)
 for(const angle of (i?[0]:[0,.4,-.8])){
   for(const o of [scene,grouped]){
     o.getObjectByName('Steering').rotateY(angle)
     o.getObjectByName('FrontWheel').rotateX(angle*4)
     o.getObjectByName('RearWheel').rotateX(angle*4)
     assert(o.getObjectByName('GripL')&&o.getObjectByName('SeatCenter'))
   }
   const a=measure(scene),b=measure(grouped)
   assert.equal(a.triangles,b.triangles)
   assert(b.calls<a.calls)
   let max=0
   for(const [m,points] of a.points){
     const list=b.points.get(m)
     assert.equal(list.length,points.length)
     for(const p of points){
       let min=Infinity
       for(const q of list)min=Math.min(min,p.distanceToSquared(q))
       max=Math.max(max,Math.sqrt(min))
     }
   }
   assert(max<.00001)
   results.push({lod:i,delta:angle,before:a.calls,after:b.calls,triangles:b.triangles,max})
 }
}
console.log(results)
fs.writeFileSync('artifacts/phase05a/batch-check.json',JSON.stringify(results,null,2))
