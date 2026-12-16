import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
const samples=[],save=()=>writeJSON('artifacts/phase04c/04c-f/unload.json',{samples,errors:t.errors})
async function sample(label){
  await t.send('HeapProfiler.collectGarbage')
  samples.push({label,...await t.run('({...sc.renderer.info.memory,programs:sc.renderer.info.programs.length,attached:!!sc.scene.getObjectByName("SceneChunk detail")})'),heap:(await t.send('Runtime.getHeapUsage')).usedSize})
  save()
}
try{
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await wait(3000);await sample('home')
  for(let i=0;i<=3;i++){
    await t.run("app.enterGridById('3826-E186000-N2472000');true")
    await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
    await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await t.until('!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
    await wait(1500);await sample('walk-'+i)
    await t.run('document.querySelector(".grid-scene-back").click();true')
    await t.until('!sc.islandGeneration',20000)
    await wait(3000);await sample('exit-'+i)
  }
}finally{save();await t.close()}
