// Preserve the strict historical comparison; explain only geometrically verified deltas.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p))
const folder='artifacts/phase04f-t11-final/'
const ref=read('artifacts/saunter-phase03e4c-collision-off.json')
const u=read('data-src/phase04f/tile11/units/ferry-pier/unit.json')
const angle=u.frame.bearingDeg*Math.PI/180
import * as THREE from 'three'
const unit=read('.data/tile11/catalog.json').units.find(v=>v.id==='ferry-pier')
function clearance(lod,x,f,height){
  const buf=fs.readFileSync('.data/tile11/'+unit.files[lod])
  const n=buf.readUInt32LE(12),g=JSON.parse(buf.subarray(20,20+n))
  function get(i){
    const a=g.accessors[i],v=g.bufferViews[a.bufferView]
    assert(!v.byteStride)
    const C=({5126:Float32Array,5125:Uint32Array,5123:Uint16Array})[a.componentType]
    return new C(buf.buffer,buf.byteOffset+28+n+(v.byteOffset??0)+(a.byteOffset??0),a.count*(a.type==='SCALAR'?1:3))
  }
  const [dx,df,dy]=unit.origin
  const point=new THREE.Vector3(x-dx,height-u.frame.heightM-dy,df-f)
  const plane=new THREE.Plane(new THREE.Vector3(0,1,0),-point.y)
  let min=Infinity
  for(const mesh of g.meshes)for(const p of mesh.primitives){
    const pos=get(p.attributes.POSITION),idx=get(p.indices)
    for(let i=0;i<idx.length;i+=3){
      const vs=[0,1,2].map(k=>new THREE.Vector3().fromArray(pos,3*idx[i+k]))
      const hits=vs.map((a,k)=>plane.intersectLine(new THREE.Line3(a,vs[(k+1)%3]),new THREE.Vector3())).filter(Boolean)
      for(const a of hits)for(const b of hits){
        const q=new THREE.Line3(a,b).closestPointToPoint(point,true,new THREE.Vector3())
        min=Math.min(min,q.distanceTo(point))
      }
    }
  }
  return min
}
const summary={}
for(const version of ['qa']){
  const diffs=[]
  for(const t of read(folder+version+'/regression-stream/collision-on.json')){
    const old=ref.find(r=>r.tile===t.tile)?.probes
    for(const [i,probe] of t.probes.entries()){
      if(JSON.stringify(probe)===JSON.stringify(old[i]))continue
      const [e,n]=probe.point.map((v,j)=>v-u.frame.position[j])
      const x=e*Math.cos(angle)-n*Math.sin(angle),f=e*Math.sin(angle)+n*Math.cos(angle)
      const nearest=Math.min(...[-10.8,-5.4,0,5.4,10.8].flatMap(a=>[-2,-5.4].map(b=>Math.hypot(x-a,f-b))))
      const post=t.tile==='3826-E186000-N2472000'&&nearest<.13+.32&&old[i].blocked===''&&probe.blocked==='BUILDING_COLLISION'&&old[i].height===probe.height
      const hull=[0,1].map(l=>clearance(l,x,f,probe.height+.8))
      diffs.push({hull,tile:t.tile,i,probe,old:old[i],nearest,post})
    }
  }
  summary[version]=diffs
}
fs.writeFileSync(folder+'collision-delta.json',JSON.stringify(summary,null,2))
console.log(summary.qa.map(v=>[v.i,v.nearest,v.post]))
assert.equal(summary.qa.length,2)
assert(summary.qa.every(x=>x.post&&x.hull.every(d=>d<.32)))
