import {openTab,BASE,wait,writeJSON} from '../phase04a/cdp.mjs'
const tile='3826-E186000-N2472000',out=(process.env.F_NEXT?(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'):'artifacts/phase04c/04c-f/')
const t=await openTab({width:1440,height:900})
const label=process.argv[2]??'stream'
try{
  await t.navigate(BASE+'?phase04b=tile&phase04c-stream=on'+(label==='paint'?'&phase04e=on':label==='fail'?'&chunk-failure=on':''))
  await t.run("app.enterGridById('"+tile+"');true")
  await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
  await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await wait(500)
  console.log(await t.run('sc.debugPlaceGridPlayer(639,615)'))
  await t.run('sc.resetMovement();sc.cameraYaw=Math.atan2(-7,-18);window.g=sc.islandGeneration;window.st=g.streaming;true')
  const rows=[]
  for(let i=0;i<20;i++){
    await wait(1000)
    const data=await t.run('({stats:st.stats(),progress:st.progress(),events:st.events.slice(-2),worker:g.chunkTimings.slice(-1),calls:sc.renderer.info.render.calls})')
    rows.push(data)
    writeJSON(out+label+'.json',{rows,errors:t.errors})
    if(data.progress.settled&&i>4)break
  }
  console.log(rows.at(-1),t.errors.slice(0,2))
  await t.capture(out+label+'.jpg')
}finally{await t.close()}