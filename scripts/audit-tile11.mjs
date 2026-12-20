import fs from 'node:fs'
import pc from 'polygon-clipping'
const dir='artifacts/phase04f-t11-runtime/'+process.argv[2]+'/'
const {ownership:o}=JSON.parse(fs.readFileSync(dir+'audit.json'))
const r=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu/3826-E186000-N2472000.json'))
const area=ring=>Math.abs(ring.reduce((v,[x,y],i)=>v+x*ring[(i+1)%ring.length][1]-y*ring[(i+1)%ring.length][0],0)/2)
const overlaps=[]
function compare(a,ring,id){
  const box=p=>[Math.min(...p.map(d=>d[0])),Math.max(...p.map(d=>d[0])),Math.min(...p.map(d=>d[1])),Math.max(...p.map(d=>d[1]))]
  const [x,X,y,Y]=box(a.ring),[u,U,v,V]=box(ring)
  if(x>=U||X<=u||y>=V||Y<=v)return
  const m=pc.intersection([a.ring],[ring]).reduce((s,r)=>s+area(r[0]),0)
  if(m>.1)overlaps.push([a.id,id,Math.round(m*100)/100])
}
const ids=new Set(o.sites.flatMap(a=>a.removed.map(b=>b[0])))
for(const [i,a] of o.sites.entries()){
 for(const b of o.sites.slice(i+1))compare(a,b.ring,b.id)
 for(const b of r.buildings)if(!ids.has(b.osmId))compare(a,b.geometry[0],'b'+b.osmId)
 for(const {a:[x,y],b:[u,v],width,id} of o.roads){
   const len=Math.hypot(x-u,y-v)
   if(!len)continue
   const dx=(v-y)/len*width/2,dy=(x-u)/len*width/2
   compare(a,[[x+dx,y+dy],[x-dx,y-dy],[u-dx,v-dy],[u+dx,v+dy]],'r'+id)
 }
}
const sorted=overlaps.sort((a,b)=>b[2]-a[2])
console.log('sites',o.sites.length,'no access',o.sites.filter(a=>!a.approach).map(a=>a.id),'unreachable',o.pois.filter(a=>!a[1]).map(a=>a[0]))
console.log('below foundation',o.sites.filter(a=>Math.min(...a.heights)<a.base-.01).map(a=>a.id))
console.log('intersections',overlaps.length,sorted.slice(0,10))
fs.writeFileSync(dir+'bounds.json',JSON.stringify(sorted))
