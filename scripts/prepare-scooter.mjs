import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Vector3, Box3} from 'three'
const dir=process.argv[2]??'C:/dev/saunter-assets/scooter'
const dst='.data/scooter'
const expected={Steering:[0,.855,.475],FrontFork:[0,.690,.530],FrontWheel:[0,.248,.640],RearWheel:[0,.248,-.636],Stand:[0,.240,-.242],SeatCenter:[0,.763,-.419],FootboardCenter:[0,.363,-.027],GripL:[.245,1.007,.388],GripR:[-.245,1.007,.388],FootrestL:[.09,.364,.019],FootrestR:[-.09,.364,.019]}
const files=[]
for(const lod of [0,1]){
 const file='scooter-lod'+lod+'.glb', bytes=fs.readFileSync(path.join(dir,file))
 const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)))
 assert(!j.images?.length&&!j.buffers.some(b=>b.uri)&&bytes.length<=8e6)
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 const node=n=>scene.getObjectByName(n),pos=n=>node(n).getWorldPosition(new Vector3())
 const box=new Box3().setFromObject(scene,true)
 let triangles=0
 scene.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index??o.geometry.attributes.position).count/3})
 console.log(file,triangles,box.min.y,box.getSize(new Vector3()).toArray())
 assert.equal(triangles,[9942,2472][lod])
 assert(Math.abs(box.min.y)<.003)
 for(const [n,v] of Object.entries(expected))assert(pos(n).distanceTo(new Vector3(...v))<.002,n)
 for(const [p,kids] of Object.entries({Scooter:'Body RearWheel Steering',Body:'RiderAnchors Stand',RiderAnchors:'SeatCenter FootboardCenter FootrestL FootrestR',Steering:'FrontFork GripL GripR',FrontFork:'FrontWheel'})){
  for(const k of kids.split(' '))assert.equal(node(k).parent.name,p)
 }
 const axis=new Vector3(0,1,0).transformDirection(node('Steering').matrixWorld)
 assert(Math.abs(Math.atan2(-axis.z,axis.y)-13*Math.PI/180)<.001)
 for(const k of ['FrontWheel','RearWheel']){
  const v=pos(k)
  assert(new Vector3(1,0,0).transformDirection(node(k).matrixWorld).x>.999)
  node(k).rotateX(.7)
  assert(v.distanceTo(pos(k))<1e-5)
 }
 const before=['FrontWheel','GripL','RearWheel'].map(pos)
 node('Steering').rotateY(.35)
 const pivot=pos('Steering')
 const turned=before[0].clone().sub(pivot).applyAxisAngle(axis,.35).add(pivot)
 console.log('front displacement',before[0].distanceTo(turned))
 assert(turned.distanceTo(pos('FrontWheel'))<1e-5&&before[0].distanceTo(turned)>1e-5&&before[1].distanceTo(pos('GripL'))>.01&&before[2].distanceTo(pos('RearWheel'))<1e-5)
 files.push({file,bytes,triangles,sha256:createHash('sha256').update(bytes).digest('hex')})
}
fs.mkdirSync(dst,{recursive:true})
for(const {file,bytes} of files)fs.writeFileSync(path.join(dst,file),bytes)
fs.mkdirSync('artifacts/phase05a',{recursive:true})
fs.writeFileSync('artifacts/phase05a/model-check.json',JSON.stringify({source:'user supplied / ChatGPT Dot',scope:'local experimental only',expected,files:files.map(({bytes,...f})=>({...f,size:bytes.length}))},null,2))
