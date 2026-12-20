import fs from 'node:fs'
import pc from 'polygon-clipping'
import assert from 'node:assert/strict'
const read=p=>JSON.parse(fs.readFileSync(p))
const prev='artifacts/phase04f-t11-runtime/',root='artifacts/phase04f-t11-final/'
const pairs=read(prev+'final-tour/bounds.json'),{units}=read('.data/tile11/catalog.json')
const {sites,roads}=read(prev+'coverage/audit.json').ownership
const gis=read('public/assets/scenes/liu-qiu/3826-E186000-N2472000.json')
const area=r=>Math.abs(r.reduce((v,[x,y],i)=>v+x*r[(i+1)%r.length][1]-y*r[(i+1)%r.length][0],0))/2
const norm=r=>r.map(p=>p.slice(0,2))
const met=(r,s)=>pc.intersection([norm(r)],[norm(s)]).reduce((v,p)=>v+area(p[0]),0)
const round=x=>Math.round(x*10000)/10000
function triangles(u,lod){
 const buf=fs.readFileSync('.data/tile11/'+u.files[lod]),len=buf.readUInt32LE(12),g=JSON.parse(buf.subarray(20,len+20))
 const [e,n]=u.frame.position,b=u.frame.bearingDeg*Math.PI/180
 const access=i=>{
  const a=g.accessors[i],v=g.bufferViews[a.bufferView],o=buf.byteOffset+len+28+(v.byteOffset??0)+(a.byteOffset??0)
  assert(!v.byteStride)
  return a.type==='VEC3'?new Float32Array(buf.buffer,o,a.count*3):new (a.componentType===5123?Uint16Array:Uint32Array)(buf.buffer,o,a.count)
 }
 const out=[]
 for(const node of g.nodes){
  assert(!node.rotation&&!node.matrix&&!node.scale&&!node.translation)
  for(const p of g.meshes[node.mesh].primitives){
   const idx=access(p.indices),v=access(p.attributes.POSITION)
   function pt(i){
    const x=v[3*i]+u.origin[0],f=-v[3*i+2]+u.origin[1]
    return [e+x*Math.cos(b)+f*Math.sin(b),n-x*Math.sin(b)+f*Math.cos(b),v[3*i+1]+u.origin[2]]
   }
   for(let i=0;i<idx.length;i+=3)out.push([pt(idx[i]),pt(idx[i+1]),pt(idx[i+2])])
  }
 }
 return out
}
const checks=pairs.map(([id,target,areaM2],index)=>{
 const u=units.find(v=>v.id===id)
 let ring,road=target.startsWith('r')
 if(road){
  const {a:[x,y],b:[u,v],width}=roads.find(r=>r.id===target.slice(1))
  const len=Math.hypot(x-u,y-v),dx=(v-y)/len*width/2,dy=(x-u)/len*width/2
  ring=[[x+dx,y+dy],[x-dx,y-dy],[u-dx,v-dy],[u+dx,v+dy]]
 }else ring=target.startsWith('b')?gis.buildings.find(v=>v.osmId===+target.slice(1)).geometry[0]:sites.find(v=>v.id===target).ring
 const scan=[0,1].map(lod=>{
  const tri=triangles(u,lod)
  const hits=tri.filter(t=>area(t)>1e-6&&met(t,ring)>1e-6)
  const low=hits.filter(t=>Math.min(...t.map(p=>p[2]))<2.2&&Math.max(...t.map(p=>p[2]))>=-.1)
  const min=hits.length?round(Math.min(...hits.flat().map(p=>p[2]))):null
  return {lod,triangles:tri.length,projected:hits.length,low:low.length,min}
 })
 console.log(index+1,id,target,scan.map(v=>[v.low,v.projected,v.min].join('/')).join(' '))
 return {index:index+1,id,target,areaM2,scan}
})
fs.writeFileSync(root+(process.argv[2]==='after'?'contacts-after.json':'contacts.json'),JSON.stringify(checks,null,2))
