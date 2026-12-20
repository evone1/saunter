import fs from 'node:fs'
import assert from 'node:assert/strict'
import * as THREE from 'three'
const root='artifacts/phase04f-t11-final/'
const data=JSON.parse(fs.readFileSync(root+'apron-before/audit.json'))
const {units}=JSON.parse(fs.readFileSync('.data/tile11/catalog.json'))
const pairs=JSON.parse(fs.readFileSync(root+'contacts.json'))
const {envelopes,ownership}=data
// Verify in 3-D, including vertical triangles whose horizontal projection is a line.
// The epsilon is internal to each wall footprint, not a relaxed overlap area threshold.
const wall=pairs.filter(p=>!p.target.startsWith('r'))
const results=[]
for(const {index,id,target} of wall){
 const unit=units.find(u=>u.id===id),other=units.find(u=>u.id===target)
 const env=envelopes.find(b=>b.id===(other?.replace[0]??+target.slice(1)))
 const ceiling=Math.max(env.base+env.height,other?other.frame.heightM+other.origin[2]+other.bounds[1]:-Infinity)
 const edge=env.ring.map(p=>new THREE.Vector2(...p))
 const cells=THREE.ShapeUtils.triangulateShape(edge,[]).map(t=>{
   const tri=t.map(i=>edge[i])
   return [...tri.map((a,i)=>{
     const b=tri[(i+1)%3]
     return p=>((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))/a.distanceTo(b)-.001
   }),p=>ceiling-p.z,p=>p.z-env.foundation]
 })
 function area(t,planes){
   let p=t
   for(const fn of planes){
    const q=[]
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],x=fn(a),y=fn(b)
      if(x>=0)q.push(a)
      if(x*y<0)q.push(a.clone().lerp(b,x/(x-y)))
    }
    p=q
    if(p.length<3)return 0
   }
   let result=0
   for(let i=2;i<p.length;i++)result+=new THREE.Triangle(p[0],p[i-1],p[i]).getArea()
   return result
 }
 const entries=[]
 for(const lod of [0,1])for(const state of ['source','prepared']){
   const path=state==='source'?'data-src/phase04f/tile11/models/p04f-t11-'+id+'-lod'+lod+'.glb':'.data/tile11/'+unit.files[lod]
   const buf=fs.readFileSync(path),n=buf.readUInt32LE(12),g=JSON.parse(buf.subarray(20,20+n))
   const [e,north]=unit.frame.position,theta=unit.frame.bearingDeg*Math.PI/180,s=Math.sin(theta),c=Math.cos(theta)
   const get=i=>{
     const a=g.accessors[i],v=g.bufferViews[a.bufferView]
     const C=({5126:Float32Array,5125:Uint32Array,5123:Uint16Array})[a.componentType]
     return new C(buf.buffer,buf.byteOffset+28+n+(v.byteOffset??0)+(a.byteOffset??0),a.count*(a.type==='SCALAR'?1:3))
   }
   let clipped=0,faces=0
   for(const m of g.meshes)for(const p of m.primitives){
     const v=get(p.attributes.POSITION),idx=get(p.indices)
     const vertices=Array.from({length:v.length/3},(_,i)=>{
       const x=unit.origin[0]+v[3*i],f=unit.origin[1]-v[3*i+2]
       return new THREE.Vector3(e+x*c+f*s,north-x*s+f*c,unit.frame.heightM+unit.origin[2]+v[3*i+1])
     })
     for(let i=0;i<idx.length;i+=3){
       const t=[vertices[idx[i]],vertices[idx[i+1]],vertices[idx[i+2]]]
       const m2=cells.reduce((r,planes)=>r+area(t,planes),0)
       if(m2>1e-8){faces++;clipped+=m2}
     }
   }
   entries.push({lod,state,faces,insideAreaM2:clipped})
 }
 results.push({index,id,target,ceiling,entries})
 console.log(index,entries.map(x=>x.insideAreaM2.toFixed(5)).join('/'))
}
fs.writeFileSync(root+'solid-check.json',JSON.stringify(results,null,2))
assert(results.every(x=>x.entries.filter(e=>e.state==='prepared').every(e=>e.faces===0)))
