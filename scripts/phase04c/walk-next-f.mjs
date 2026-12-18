import {enter,route} from './benchmark-f.mjs'
import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const query='?phase04b=tile&phase04c-stream=on&phase04e=on'
const dir=(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'perf/':'artifacts/phase04c/04c-f-next/perf/')
const harbor='3826-E186000-N2472000',reef='3826-E184000-N2469000'
const ends={sanmin:[[763,412.57],[736,426.34]],reef:[[657.6840784,745.115947],[680.1113569,759.1229578]]}
const orders=[['walk','run','sanmin','overview','reef'],['reef','overview','sanmin','run','walk'],['sanmin','walk','overview','run','reef']]
assert(!process.env.WALK_SECONDS)
for(const [i,order] of orders.entries()){
  let current='',tab
  try{
    for(const mode of order){
      const path=dir+(i+1)+'-'+mode+'.json'
      if(fs.existsSync(path)&&JSON.parse(fs.readFileSync(path)).complete)continue
      const tile=mode==='reef'?reef:harbor
      if(tile!==current){
        await tab?.close()
        tab=await openTab()
        const file=dir+(i+1)+'-load-'+(tile===reef?'reef':'harbor')+'.json'
        const save=!fs.existsSync(file)||!JSON.parse(fs.readFileSync(file)).warm
        const cold=await enter(tab,true,query,tile)
        if(save)writeJSON(file,{cold})
        await tab.send('Network.setCacheDisabled',{cacheDisabled:false})
        await tab.navigate(BASE+query)
        await tab.run("app.enterGridById('"+tile+"');true")
        await tab.until('window.__saunterLoad?.status==="ready"',180000)
        const warm=await enter(tab,false,query,tile)
        if(save)writeJSON(file,{cold,warm})
        for(const a of [cold,warm]){
          assert(a.quality==='balanced'&&a.stream&&/880M.*D3D11/.test(a.gpu))
          assert.deepEqual(a.resolution,[1440,900])
        }
        current=tile
        await tab.until('!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
      }
      await tab.run("document.querySelector('.grid-view-switch button:"+(mode==='overview'?'first':'last')+"-child').click();true")
      await wait(1000)
      let result
      if(mode==='overview'){
        await wait(3800)
        result=await tab.run(`(async()=>{
          const frames=[],r=sc.renderer,raf=()=>new Promise(requestAnimationFrame)
          let t=await raf(),start=t,calls=0,triangles=0
          while(t-start<60000){
            const n=await raf()
            frames.push(n-t);t=n;calls+=r.info.render.calls;triangles+=r.info.render.triangles
          }
          const sorted=frames.slice().sort((a,b)=>a-b),count=frames.length,tail=sorted.slice(-Math.ceil(count*.01))
          return {frames,avg:(t-start)/count,fps:1000*count/(t-start),low:1000*tail.length/tail.reduce((x,y)=>x+y),p95:sorted[Math.ceil(.95*count)-1],p99:sorted[Math.ceil(.99*count)-1],max:sorted.at(-1),long:frames.filter(d=>d>50).length,calls:calls/count,triangles:triangles/count,...r.info.memory}
        })()`)
      }else result=await route(tab,mode==='run',ends[mode])
      const chunk=await tab.run('({stats:sc.islandGeneration.streaming.stats(),events:sc.islandGeneration.streaming.events})')
      const complete=!tab.errors.length&&result.frames.reduce((a,b)=>a+b)>=60000&&(mode==='overview'||(result.distance>95&&result.duplicates===0&&result[mode==='run'?'run':'walk']>.96*result.frames.length))
      writeJSON(path,{mode,round:i+1,result,chunk,errors:tab.errors,complete})
      console.log(i+1,mode,complete,result.fps,result.low,result.p99,result.distance)
    }
  }finally{await tab?.close()}
}
