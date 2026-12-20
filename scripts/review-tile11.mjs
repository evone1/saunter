import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(process.env.SAUNTER_CDP_PORT,'9254')
const final=process.env.T11_FINAL==='1'
const base=final?'artifacts/phase04f-t11-final/':'artifacts/phase04f-t11-runtime/'
const dir=base+process.argv[2]+'/'
assert(/^[\w-]+$/.test(process.argv[2])&&!fs.existsSync(dir))
const tab=await openTab(),{run,until}=tab
const root='http://127.0.0.1:5184/'
const data={errors:tab.errors}
try{
  await tab.send('Page.navigate',{url:root+base+'compare.html'})
  await until('document.getElementById("units")?.options.length===82',20000)
  data.links=await run(`(async()=>{
    const el=id=>document.getElementById(id)
    const views=[]
    for(const option of el('views').options){
      el('views').value=option.value
      el('views').dispatchEvent(new Event('change'))
      const dims=await Promise.all([...document.images].map(async i=>{await i.decode();return [i.naturalWidth,i.naturalHeight]}))
      views.push([option.value,dims])
    }
    const links=[]
    for(const option of el('units').options){
      el('units').value=option.value
      el('units').dispatchEvent(new Event('change'))
      links.push([option.value,el('go').href])
    }
    el('views').value='chenghuang-temple';el('views').dispatchEvent(new Event('change'))
    return {views,links}
  })()`)
  assert.equal(data.links.views.length,final?18:9)
  assert.equal(new Set(data.links.links.map(a=>a[1])).size,82)
  await wait(500);await tab.capture(dir+'compare.jpg')
  const u=JSON.parse(fs.readFileSync('.data/tile11/catalog.json')).units.find(x=>x.id==='harbour-terminal')
  await tab.send('Network.setBlockedURLs',{urls:['*'+u.files[0]+'*']})
  await tab.navigate(data.links.links.find(x=>x[0]===u.id)[1])
  await run("app.enterGridById('3826-E186000-N2472000');true")
  await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',120000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await until('sc.islandGeneration.tile11.stats().failed.includes("harbour-terminal")',30000)
  data.fail=await run('sc.islandGeneration.tile11.stats()')
  await tab.send('Network.setBlockedURLs',{urls:[]})
  await until('sc.islandGeneration.tile11.sites.find(s=>s.u.id==="harbour-terminal").current?.lod===0',45000)
  data.recovery=await run('sc.islandGeneration.tile11.stats()')
  assert.equal(data.recovery.failed.length,0)
  await run('document.querySelector(".grid-scene-back").click();true')
  await until('!sc.islandGeneration',30000)
}finally{writeJSON(dir+'review.json',data);await tab.close()}
