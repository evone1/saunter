import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import assert from 'node:assert/strict'
const t=await openTab({width:1440,height:900})
const file=(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'inflight.json':'artifacts/phase04c/04c-f-next/inflight.json'),data={tests:[],errors:t.errors}
const save=()=>writeJSON(file,data)
const harbor='3826-E186000-N2472000',reef='3826-E184000-N2469000'
try{
  await t.send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.jobs=[]
    window.Worker=class extends Worker{
      constructor(...args){
        super(...args)
        this.chunk=String(args[0]).includes('geometry.worker')
        if(this.chunk)this.addEventListener('message',()=>{if(this.test)this.test.reply=performance.now()})
      }
      postMessage(...args){
        const result=super.postMessage(...args)
        if(this.chunk&&window.switchTo){
          const id=window.switchTo
          window.switchTo=''
          this.test={target:id,post:performance.now()}
          jobs.push(this.test)
          window.oldScene=sc.islandGeneration
          queueMicrotask(()=>app.enterGridById(id))
        }
        return result
      }
      terminate(){if(this.test)this.test.terminated=performance.now();return super.terminate()}
    }
  `})
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run("app.enterGridById('"+harbor+"');true")
  const ready=async id=>t.until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
  await ready(harbor)
  for(let i=0;i<5;i++){
    const id=i%2===0?reef:harbor
    await t.run("window.switchTo='"+id+"';document.querySelector('.grid-view-switch button:last-child').click();true")
    await ready(id)
    await wait(500)
    const r=await t.run(`({job:jobs.at(-1),attached:!!oldScene.root.parent,stats:oldScene.streaming.stats(),meshes:oldScene.root.getObjectByName('SceneChunk detail').children.length})`)
    data.tests.push(r);save()
    await t.run('window.oldScene=null;true')
  }
  data.pass=data.tests.every(s=>s.job.terminated>=s.job.post&&!s.job.reply&&!s.attached&&!s.meshes&&!s.stats.building&&!s.stats.cache.refs)&&!t.errors.length
  save();assert(data.pass)
}finally{save();await t.close()}
