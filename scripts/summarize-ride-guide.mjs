import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir='artifacts/phase05cd/'
const read=p=>JSON.parse(fs.readFileSync(p))
const unit=read('data-src/phase04f/tile11/units/ferry-pier/unit.json')
const theta=unit.frame.bearingDeg*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
const poles=[-10.8,-5.4,0,5.4,10.8].flatMap(x=>[-2,-5.4].map(f=>[unit.frame.position[0]+x*c+f*s,unit.frame.position[1]-x*s+f*c]))
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const max=a=>Math.max(...a)
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
const stats={}
for(const label of ['temple','pier','shop']){
 const a=read(dir+label+'/audit.json')
 const frames=a.frames,rows=frames.slice(1)
 const step=rows.map((v,i)=>dist(v.slice(1,3),frames[i].slice(1,3)))
 const pelvis=rows.map((v,i)=>dist(v.slice(6,9),frames[i].slice(6,9)))
 const camera=rows.map((v,i)=>dist(v.slice(9,12),frames[i].slice(9,12)))
 const parked=a.bikes.filter(b=>b.id!==a.trip[0].vehicle.vehicleId)
 const nearest=pts=>Math.min(...frames.map(v=>Math.min(...pts.map(p=>dist([v[1],v[2]],p)))))
 const t=a.trip.at(-1)
 stats[label]={...a.stats,frames:frames.length,meanMs:mean(frames.map(v=>v[0])),drawCalls:mean(frames.map(v=>v[4])),triangles:mean(frames.map(v=>v[5])),
  maxStepM:max(step),distanceM:step.reduce((a,b)=>a+b,0),maxRelativeHipStepM:max(pelvis),maxCameraStepM:max(camera),
  maxRootDeltaM:max(frames.map(v=>v[12])),nearestParkedCenterM:nearest(parked.map(b=>[b.x,-b.z])),
  nearestPierPostCenterM:nearest(poles),drawStarts:new Set(frames.map(v=>v[13])).size,remainingM:t.remaining,roads:a.roads,...a.check}
 assert(t.arrived&&t.vehicle.speedMps===0&&a.check.drawCount===0&&!a.errors.length)
 assert(max(step)<=.701&&max(pelvis)<.001)
}
for(const name of ['turn0','turn1']){
 const frames=read(dir+name+'/audit.json').frames
 const changes=k=>max(frames.slice(1).map((v,i)=>dist(k(v),k(frames[i]))))
 stats[name]={frames:frames.length,headNdc:changes(v=>v.pixel.slice(0,2)),hip:changes(v=>v.bones[0]),head:changes(v=>v.bones[1]),leftHand:changes(v=>v.bones[2])}
}
fs.writeFileSync(dir+'metrics.json',JSON.stringify(stats,null,2))
