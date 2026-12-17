import {strongPaths} from './heap-paths-f.mjs'
const baseline=new Set(),closeRun=['close','release'].includes(process.env.F_FINAL)
import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
const samples=[],save=()=>writeJSON((process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'retained.json':'artifacts/phase04c/04c-f-next/retained.json'),{samples,errors:t.errors})
// Keep only aggregate constructor counts. No page strings, URLs or raw heap dumps on disk.
let parts
t.on('HeapProfiler.addHeapSnapshotChunk',e=>parts?.push(e.chunk))
async function census(label){
  parts=[]
  await t.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false})
  const raw=JSON.parse(parts.join(''))
  const {snapshot,nodes,strings}=raw
  parts=undefined
  const {node_fields:f,node_types:types}=snapshot.meta,groups=Object.create(null)
  for(let i=0;i<nodes.length;i+=f.length){
    const type=types[0][nodes[i]],name=strings[nodes[i+f.indexOf('name')]]
    const key=type==='object'&&/^[A-Za-z_$][A-Za-z0-9_$]{0,60}$/.test(name)?'obj.'+name:type
    const g=groups[key]??={count:0,bytes:0}
    g.count++;g.bytes+=nodes[i+f.indexOf('self_size')]
  }
  if(closeRun)samples.at(-1).newStrongPaths=strongPaths(raw,baseline,label==='exit-5')
  return groups
}
async function sample(label){
  await t.send('HeapProfiler.collectGarbage')
  await wait(200)
  await t.send('HeapProfiler.collectGarbage')
  const usage=await t.send('Runtime.getHeapUsage')
  const dom=await t.send('Memory.getDOMCounters')
  samples.push({label,usage,dom,...await t.run('({...sc.renderer.info.memory,workers:workers.size,measures:performance.getEntriesByType("measure").length,retained:refs.map(r=>Object.keys(r).filter(k=>r[k].deref())),programs:sc.renderer.info.programs.length,attached:!!sc.scene.getObjectByName("SceneChunk detail")})'),heap:(await t.send('Runtime.getHeapUsage')).usedSize})
  if(closeRun)samples.at(-1).residency=await t.run('sc.debugResidency()')
  if(process.env.F_FINAL&&['exit-0','exit-5','exit-10','exit-20','purged'].includes(label))samples.at(-1).census=await census(label)
  save()
}
try{
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run(`window.refs=[];window.workers=new Set()
    window.Worker=class extends Worker{
      constructor(...args){super(...args);workers.add(this)}
      terminate(){workers.delete(this);super.terminate()}
    };true`)
  await wait(3000);await sample('home')
  for(let i=0;i<=(process.env.F_FINAL?20:15);i++){
    await t.run("app.enterGridById('3826-E186000-N2472000');true")
    await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
    await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await t.until('!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
    await t.run(`(()=>{
      const g=sc.islandGeneration,detail=g.root.getObjectByName('SceneChunk detail').children[0],mesh=detail?.children[0]
      const targets={generation:g,root:g.root,registry:g.streaming,mesh,material:mesh?.material,
        geo:mesh?.geometry,buffer:mesh?.geometry.attributes.position.array.buffer,bvh:g.surfaces.find(o=>o.geometry.boundsTree)?.geometry.boundsTree}
      refs.push(Object.fromEntries(Object.entries(targets).filter(([,v])=>v).map(([k,v])=>[k,new WeakRef(v)])))
      return true
    })()`)
    await wait(1500);await sample('walk-'+i)
    await t.run('document.querySelector(".grid-scene-back").click();true')
    await t.until('!sc.islandGeneration',20000)
    await wait(3000);await sample('exit-'+i)
    console.log(i,samples.at(-1).heap,samples.at(-1).retained.flat().length,samples.at(-1).workers)
  }
  if(closeRun){
    await t.run('sc.debugResidency(true)')
    await wait(3000);await sample('purged')
    const r=samples.at(-1).residency
    if(r.active||r.idle||r.avatar||r.idleBytes)throw Error('Incomplete purge')
    for(const s of samples)if(s.residency.idleBytes>s.residency.maxBytes||s.residency.idle>s.residency.maxEntries)throw Error('Idle pool overflow')
  }
}finally{save();await t.close()}
