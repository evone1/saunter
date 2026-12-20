// Run after check-phase04f.mjs for temple and rock on one runtime revision.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [temple,rock]=process.argv.slice(2).map(label=>{
  assert(/^[\w-]+$/.test(label))
  return JSON.parse(fs.readFileSync('artifacts/phase04f-runtime/'+label+'/audit.json'))
})
assert.equal(temple.commit,rock.commit)
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length
const round=x=>Math.round(x*100)/100
for(const sample of [temple,rock]){
  const {mode,start,expected,exit,links,routes,errors}=sample
  assert.deepEqual(errors,[])
  assert.equal(start.stream.failed,0)
  assert.deepEqual(expected,exit.released)
  assert(start.levels.every(l=>l[2].filter(Boolean).length===1))
  assert(sample.far.every(([a,b])=>!a&&b))
  for(const path of links){
    path.forEach(([h,block],i)=>{
      assert.equal(block,'')
      if(i)assert(Math.abs(h-path[i-1][0])<.2)
    })
  }
  if(mode==='temple'){
    const reason=(x,f)=>start.probes.find(([[a,b]])=>x===a&&f===b)[2]
    assert.equal(reason(-1.775,16),'BUILDING_COLLISION')
    assert.equal(reason(.7,16),'')
    for(const [i,h] of [8.1,8.1,19.2,21,26.6].entries())
      assert(routes[i].steps.some(s=>Math.abs(s[2]-h)<.05))
  }
  for(const [index,{steps}] of routes.entries()){
    const dt=steps.map(s=>s[0]).sort((a,b)=>a-b)
    const q=p=>dt[Math.ceil(dt.length*p)-1]
    const a=steps[0],b=steps.at(-1)
    assert(Math.hypot(a[1]-b[1],a[3]-b[3])>1)
    console.log([mode,index,dt.length,1000/mean(dt),1000/mean(dt.slice(-Math.ceil(dt.length*.01))),
      mean(dt),q(.95),q(.99),q(1),mean(steps.map(s=>s[5])),mean(steps.map(s=>s[6])),a[2],b[2]]
      .map(x=>typeof x==='number'?round(x):x).join(','))
  }
}