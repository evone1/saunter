// Keep hard performance gates separate from regression and artifact integrity.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const dir='artifacts/phase04c/04c-f/'
const read=name=>JSON.parse(fs.readFileSync(dir+name+'.json'))
const life=read('lifecycle'),all=read('coverage'),summary=read('summary'),fail=read('fail')
const checks={}
for(const a of [life,all,fail,read('unload'),read('journal')])assert.equal(a.errors.length,0)
assert.equal(life.cancel.length,5)
assert(life.cancel.every(x=>!x.oldAttached&&!x.oldMeshes&&!x.oldStats.building&&!x.oldStats.cache.refs&&!x.oldStats.loaded))
assert.deepEqual(life.hashMatches,[true,true,true])
assert(life.jump.airborne&&life.jump.state==='jump')
assert(life.rays.tested>0&&!life.rays.mismatch&&!life.rays.maxError)
const last=fail.rows.at(-1)
assert(last.progress.settled&&last.progress.failed>0&&last.stats.failures===last.progress.failed*3&&!last.stats.loaded)
const files=fs.readdirSync('public/assets/phase04/chunks').filter(f=>f.endsWith('.json'))
assert.equal(files.length,11)
for(const f of files)assert(fs.readFileSync('public/assets/phase04/chunks/'+f).equals(fs.readFileSync('data-src/phase04/chunks/'+f)))
const pois=JSON.parse(fs.readFileSync('src/data/geography/liuqiu-pois.json'))
assert.equal(new Set(pois.map(p=>p.id)).size,221)
assert.equal(pois.length,221)
assert(all.buildings===537&&new Set(all.ids).size===52&&all.jobs.every(j=>!j.failed))
for(const mode of ['official','stream']){
  const get=n=>read('regression-'+mode+'/'+n)
  const qa=get('browser-qa'),seam=get('seam-audit'),rows=get('resource-on')
  assert(qa.globe&&qa.VRM&&qa.overviewAndWalk&&qa.reefAndPort&&qa.resourcePass&&qa.transitions===13)
  assert.equal(new Set(rows.map(r=>r.tile)).size,11)
  assert(rows.every(r=>r.stream===(mode==='stream')))
  assert(get('collision-audit').result.every(r=>r.mismatches===0))
  assert(seam.matched===seam.total&&seam.total>0)
}
assert.deepEqual(read('regression-official/collision-on'),read('regression-stream/collision-on'))
const j=read('journal')
assert(Object.keys(j.before.roads).length&&j.before.stream&&j.before.journal&&j.before.tripVisible&&Object.values(j.after).every(Boolean))
assert.deepEqual(j.before.roads,j.after.roads)
const s=summary.stream
checks.ui=read('ui').passed===27
checks.cold=s.cold.movement<=5000
checks.warm=s.warm.movement<=summary.official.warm.movement+500
checks.average=[s.walk,s.run].every(v=>v.fpsRuns.every(x=>x>=60))
checks.tails=[s.walk,s.run].every(v=>v.p99<=25&&v.low>=45&&!v.long)
checks.slices=Math.max(s.walk.slice,s.run.slice)<=8&&Math.max(s.walk.moving,s.run.moving)<=5
checks.heap=s.gcHeapMB<=summary.official.gcHeapMB+60
checks.exit=life.initial.geometries===life.exit.geometries&&!life.exit.attached
checks.warmCycles=life.samples.filter(x=>x.label.startsWith('temple')).every(v=>Math.abs(v.memory.geometries-life.samples.find(x=>x.label==='temple-0').memory.geometries)<=5)
checks.sampledNear=all.samples.every(v=>v.stats.nearTriangles<=900000&&v.stats.drawCalls<=300)
const result={checks,failed:Object.keys(checks).filter(k=>!checks[k])}
fs.writeFileSync(dir+'audit.json',JSON.stringify(result,null,2)+'\n')
console.log(result)
if(result.failed.length)process.exitCode=1
