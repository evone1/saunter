import {enter} from './benchmark-f.mjs'
import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const file='artifacts/phase04c/04c-f-final/release/preload-final.json'
const query='?phase04b=tile&phase04c-stream=on&phase04e=on'
const rows=[]
for(const mode of ['hit','failure','cancel']){
  const t=await openTab()
  try{
    await t.send('Network.setCacheDisabled',{cacheDisabled:true})
    if(mode==='failure')await t.send('Network.setBlockedURLs',{urls:['*.vrm*']})
    await t.navigate(BASE+query)
    await t.run('window.at=performance.now();app.enterIsland();true')
    if(mode==='cancel'){
      await t.until('!!sc.travelerPromise',10000)
      await t.run('app.mode="world";true')
      await wait(4000)
      rows.push({mode,cache:await t.run('sc.debugResidency()'),errors:t.errors})
    }else{
      await wait(500)
      const preload=await t.run(`(async()=>{
        const scheduled=!!sc.travelerPromise
        const ok=scheduled&&await sc.travelerPromise.then(()=>true,()=>false)
        return {scheduled,ok,elapsed:performance.now()-at,cache:sc.debugResidency()}
      })()`)
      if(mode==='failure')await t.send('Network.setBlockedURLs',{urls:[]})
      const result=await enter(t,true,query,undefined,true)
      rows.push({mode,preload,result,errors:t.errors})
    }
  }finally{writeJSON(file,rows);await t.close()}
}
