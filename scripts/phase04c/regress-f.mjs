// Keep the existing acceptance scripts and their archived results unchanged.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const d2=process.env.PILOT_04D==='1'
const out=d2?'artifacts/phase04d/d2-check/':process.env.INTEGRATION_04C==='1'?'artifacts/phase04d/integration/':(process.env.F_NEXT?(process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'):'artifacts/phase04c/04c-f/')
const port=process.env.SAUNTER_CDP_PORT??'9253'
const base=process.env.SAUNTER_DEV_URL??'http://127.0.0.1:5183/'
const read=f=>fs.readFileSync('scripts/phase04a/'+f,'utf8')
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const mode=process.argv[2]??'official'
if(mode==='ui'||mode==='journal'){
  // Use a new browser context, including for reloads and reduced-motion tests.
  const version=await (await fetch('http://127.0.0.1:'+port+'/json/version')).json()
  const socket=new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail})
  let seq=0
  const pending=new Map()
  const send=(method,params={})=>new Promise((ok,fail)=>{
    pending.set(++seq,[ok,fail]);socket.send(JSON.stringify({id:seq,method,params}))
  })
  socket.onmessage=e=>{
    const m=JSON.parse(e.data),p=pending.get(m.id)
    if(p){pending.delete(m.id);m.error?p[1](Error(m.error.message)):p[0](m.result)}
  }
  const {browserContextId}=await send('Target.createBrowserContext',{disposeOnDetach:true})
  try{
    globalThis.openIsolatedTarget=async()=>{
      const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId})
      return {id:targetId,webSocketDebuggerUrl:'ws://127.0.0.1:'+port+'/devtools/page/'+targetId}
    }
    const cdp=read('cdp.mjs').replace(/const tab=await .*json\(\)/,'const tab=await globalThis.openIsolatedTarget()')
    assert(cdp.includes('await globalThis.openIsolatedTarget()'))
    if(mode==='journal'){
      const {openTab,wait,writeJSON}=await import(data(cdp))
      const t=await openTab()
      try{
        const url=base+'?phase04b=tile&phase04c-stream=on&phase04e=on'+(d2?'&phase04d=pilot':'')
        await t.navigate(url)
        await t.run("app.enterGridById('3826-E186000-N2472000');true")
        await t.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
        await t.run('document.querySelector(".grid-view-switch button:last-child").click();true')
        await wait(1000)
        await t.run(`(()=>{
          for(const seg of sc.islandGeneration.structure.segments){
            const [x,y]=seg.a,[X,Y]=seg.b
            if(sc.debugPlaceGridPlayer((x+X)/2,(y+Y)/2)==='PLACED'&&Object.keys(app.state.gridRoadVisits).length)break
          }
          app.openPoi('cave');app.toggleFavorite('cave');app.recordPoiVisit('cave')
          app.noteDraft='港邊步道';app.saveNote();app.beginCreateTrip()
          Object.assign(app.tripDraft,{name:'白沙測試',poiIds:['cave','forest']})
          app.saveTrip();app.openJournalTab('旅程');return true
        })()`)
        await wait(700)
        await t.run(`document.querySelector('.place-group-toggle[aria-expanded="false"]')?.click();true`)
        await wait(450)
        const before=await t.run(`({stream:!!sc.islandGeneration.streaming,journal:app.journal,tripVisible:document.body.innerText.includes('白沙測試'),roads:JSON.parse(JSON.stringify(app.state.gridRoadVisits))})`)
        await t.navigate(url)
        const after=await t.run(`({favorite:app.state.favorites.includes('cave'),visit:app.state.poiVisits.some(v=>v.poiId==='cave'),note:app.state.notes.some(n=>n.content==='港邊步道'),trip:app.state.itineraries.some(i=>i.name==='白沙測試'&&i.poiIds.join(',')==='cave,forest'),roads:JSON.parse(JSON.stringify(app.state.gridRoadVisits))})`)
        writeJSON(out+'journal.json',{before,after,errors:t.errors})
        assert(Object.keys(before.roads).length&&before.stream&&before.journal&&before.tripVisible&&Object.values(after).every(Boolean))
        assert.deepEqual(after.roads,before.roads)
      }finally{await t.close()}
    }else{
    const code=read('qa-ui.mjs').replace('./cdp.mjs',data(cdp))
      // Wait for the world transition to release the search input before clicking.
      .replace("app.searchMessage='';true`);await wait(250)", "app.searchMessage='';true`);await wait(1200)")
      .replaceAll('artifacts/phase04a/qa',out+'ui').replaceAll('artifacts/saunter-phase04a-browser-qa.json',out+'ui.json')
      .replace("p.targetInfo?.type==='page'","p.targetInfo?.browserContextId==="+JSON.stringify(browserContextId)+"&&p.targetInfo.type==='page'")
    assert(code.includes('browserContextId==='))
    await import(data(code))
    }
  }finally{
    await send('Target.disposeBrowserContext',{browserContextId});socket.close()
  }
}else{
  assert(['official','stream'].includes(mode))
  const dir=out+'regression-'+mode
  process.env.SAUNTER_DEV_URL=base+(mode==='stream'?'?phase04b=tile&phase04c-stream=on&phase04e=on'+(d2?'&phase04d=pilot':''):'')
  const code=read('regress-phase03e4c.mjs').replace('i<120;i++','i<600;i++').replace("process.argv[2]??'9253'",JSON.stringify(port)).replaceAll('artifacts/phase04a/regress-03e4c',dir)
    .replace('return {tile:g.manifest.tileId,style:',"return {stream:!!g.streaming,owners:g.streaming?.index.chunks.length,tile:g.manifest.tileId,style:")
  await import(data(code))
}