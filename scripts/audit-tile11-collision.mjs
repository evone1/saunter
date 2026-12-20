// Preserve the strict historical comparison; explain only geometrically verified deltas.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p))
const folder='artifacts/phase04f-t11-runtime/'
const ref=read('artifacts/saunter-phase03e4c-collision-off.json')
const u=read('data-src/phase04f/tile11/units/ferry-pier/unit.json')
const angle=u.frame.bearingDeg*Math.PI/180
const summary={}
for(const version of ['qa','fixed']){
  const diffs=[]
  for(const t of read(folder+version+'/regression-stream/collision-on.json')){
    const old=ref.find(r=>r.tile===t.tile)?.probes
    for(const [i,probe] of t.probes.entries()){
      if(JSON.stringify(probe)===JSON.stringify(old[i]))continue
      const [e,n]=probe.point.map((v,j)=>v-u.frame.position[j])
      const x=e*Math.cos(angle)-n*Math.sin(angle),f=e*Math.sin(angle)+n*Math.cos(angle)
      const nearest=Math.min(...[-10.8,-5.4,0,5.4,10.8].flatMap(a=>[-2,-5.4].map(b=>Math.hypot(x-a,f-b))))
      const post=t.tile==='3826-E186000-N2472000'&&nearest<.13+.32&&old[i].blocked===''&&probe.blocked==='BUILDING_COLLISION'&&old[i].height===probe.height
      diffs.push({tile:t.tile,i,probe,old:old[i],nearest,post})
    }
  }
  summary[version]=diffs
}
fs.writeFileSync(folder+'collision-delta.json',JSON.stringify(summary,null,2))
console.log(summary.fixed.map(v=>[v.i,v.nearest,v.post]))
assert.equal(summary.fixed.length,2)
assert(summary.fixed.every(x=>x.post))
