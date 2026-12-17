import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
const samples=[],save=()=>writeJSON('artifacts/phase04c/04c-f-next/retained.json',{samples,errors:t.errors})
async function sample(label){
  await t.send('HeapProfiler.collectGarbage')
  await wait(200)
  await t.send('HeapProfiler.collectGarbage')
  const usage=await t.send('Runtime.getHeapUsage')
  samples.push({label,usage,...await t.run('({...sc.renderer.info.memory,workers:workers.size,measures:performance.getEntriesByType("measure").length,retained:refs.map(r=>Object.keys(r).filter(k=>r[k].deref())),programs:sc.renderer.info.programs.length,attached:!!sc.scene.getObjectByName("SceneChunk detail")})'),heap:(await t.send('Runtime.getHeapUsage')).usedSize})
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
  for(let i=0;i<=15;i++){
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
}finally{save();await t.close()}
