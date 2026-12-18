import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'
const get=name=>JSON.parse(fs.readFileSync(dir+name+'.json'))
const qa={}
for(const mode of ['stream','official']){
  const read=n=>get('regression-'+mode+'/'+n)
  const result=read('browser-qa'),rows=read('resource-on')
  assert(result.globe&&result.VRM&&result.overviewAndWalk&&result.reefAndPort&&result.resourcePass)
  assert.equal(result.transitions,13)
  assert.equal(new Set(rows.map(r=>r.tile)).size,11)
  assert(rows.every(r=>r.stream===(mode==='stream')))
  assert(read('collision-audit').result.every(x=>x.mismatches===0))
  assert(read('seam-audit').matched===42)
  qa[mode]=result.errors
}
assert.deepEqual(get('regression-official/collision-on'),get('regression-stream/collision-on'))
const life=get('lifecycle'),r=get('retained'),journal=get('journal'),fault=get('fail').rows.at(-1)
assert.deepEqual(journal.before.roads,journal.after.roads)
assert(journal.before.stream&&journal.before.tripVisible&&Object.keys(journal.before.roads).length&&Object.values(journal.after).every(Boolean))
assert(life.cancel.length===15&&life.cancel.every(x=>!x.oldAttached&&!x.oldMeshes&&!x.oldStats.loaded&&!x.oldStats.cache.refs&&!x.oldStats.building))
assert(life.exit.workerCounts.terminated===life.exit.workerCounts.created)
assert(life.hashMatches.every(Boolean)&&life.jump.airborne&&life.rays.mismatch===0&&life.rays.maxError===0)
assert(fault.progress.settled&&fault.stats.failed>0&&fault.stats.failures===fault.stats.failed*3&&!fault.stats.loaded)
assert.equal(new Set(JSON.parse(fs.readFileSync('src/data/geography/liuqiu-pois.json')).map(x=>x.id)).size,221)
assert(get('inflight').pass)
assert([life,r,journal,get('fail')].every(a=>a.errors.length===0))
assert.equal(get('ui').passed,27)
const a=get('summary'),all=Object.values(a.routes)
assert(all.length===5&&all.every(x=>x.runs===3&&x.valid&&!x.duplicates))
assert(a.cost.tiles===11&&a.cost.rows===309&&a.cost.buildings===1919&&!a.cost.failed)
const checks={
  cold:Object.values(a.load).every(v=>v.cold.runs.every(x=>x<=5000)),
  warm:Object.values(a.load).every(v=>v.warm.runs.every(x=>x<=3000)),
  fps:all.every(x=>x.fpsRuns.every(f=>f>=60)),
  tails:all.every(x=>x.low>=30&&x.p99<=33.33),
  originalTails:all.every(x=>x.low>=45&&x.p99<=25&&!x.long),
  slices:all.every(x=>x.slice<=8&&x.moving<=5),
  warmedExit:a.memory.exitCounts.length===1&&a.memory.maxLive===0,
  baselineExit:life.exit.geometries===life.initial.geometries&&!life.exit.attached,
  batches:a.cost.over.drawCalls===0
}
if(process.env.F_FINAL){
  const raw=fs.readdirSync(dir+'perf').filter(n=>!n.includes('-load-')&&n.endsWith('.json')).map(n=>get('perf/'+n.slice(0,-5)).result)
  assert.equal(raw.length,15)
  checks.fps=raw.every(x=>x.fps>=60)
  checks.tails=raw.every(x=>x.low>=30&&x.p99<=33.33)
  checks.originalTails=raw.every(x=>x.low>=45&&x.p99<=25&&!x.long)
  checks.worker=a.cost.over.workerBuild===0
  checks.geometry=a.cost.over.triangles===0
  checks.preparation=a.cost.maxPrep<=8
  checks.exitDOM=r.samples.filter(x=>x.label.startsWith('exit-')).every(x=>!x.attached)
}
const result={checks,failed:Object.keys(checks).filter(k=>!checks[k]),qa}
fs.writeFileSync(dir+'audit.json',JSON.stringify(result,null,2)+'\n')
console.log(result.failed)
if(result.failed.length)process.exitCode=1
