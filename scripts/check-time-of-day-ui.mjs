// Global time of day across all 11 tiles (claude/time-of-day).
//   SAUNTER_DEV_URL=http://127.0.0.1:5197/ SAUNTER_CDP_PORT=9314 node scripts/check-time-of-day-ui.mjs <run-name>
// Writes artifacts/time-of-day/<run-name>/{audit.json,*.jpg}. Exit 1 on a failed check.
import fs from 'node:fs'
import {BASE,openTab,wait,writeJSON} from './phase04a/cdp.mjs'

const name=process.argv[2]
if(!/^[\w-]+$/.test(name??''))throw Error('usage: check-time-of-day-ui.mjs <run-name>')
const dir=`artifacts/time-of-day/${name}/`
const FLAGS='?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&phase05a=on&phase05c=on'
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'))
const tiles=catalog.manifests.map(m=>typeof m==='string'?m:m.tileId??m.id).filter(Boolean)
const CAPE='3826-E183000-N2469000',T11='3826-E186000-N2472000'
const out={base:BASE,tiles:{},checks:[],weather:{},residue:{},errors:[]}
const check=(ok,label,detail)=>{out.checks.push({ok:!!ok,label,detail});if(!ok)console.log('FAIL',label,JSON.stringify(detail??''))}
const save=()=>writeJSON(dir+'audit.json',out)

const tab=await openTab({width:1600,height:900})
const {run,until,key,capture}=tab
await tab.send('Page.addScriptToEvaluateOnNewDocument',{source:`
  window.__weatherCalls=0
  const f=window.fetch.bind(window)
  window.fetch=(u,...a)=>{if(String(u).includes('open-meteo'))window.__weatherCalls++;return f(u,...a)}
`})
const frames=n=>run(`new Promise(r=>{let n=${n};const f=()=>n--?requestAnimationFrame(f):r(1);f()})`)
const store=()=>run('(()=>{const s=document.querySelector("#app").__vue_app__.config.globalProperties.$pinia._s.get("timeOfDay");return {selected:s.selected,minute:s.minute,presets:s.day.presets.map(p=>p.minute),first:s.day.first,last:s.day.last}})()')
const light=()=>run('sc.debugGridTools.lighting()')
const shaderErrors=()=>run('sc.renderer.info.programs.filter(p=>p.diagnostics).length')
async function enter(id){
  await run(`app.enterGridById(${JSON.stringify(id)});true`)
  await until(`window.__saunterLoad?.tileId===${JSON.stringify(id)}&&window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")`,180000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await frames(30)
}
async function slider(minute){
  if(!await run('!!document.querySelector(".time-of-day input[type=range]")'))await run('document.querySelector(".time-of-day .sun-toggle").click();true')
  await frames(2)
  await run(`(()=>{const e=document.querySelector(".time-of-day input[type=range]");e.value=${minute};e.dispatchEvent(new Event("input",{bubbles:true}));return true})()`)
  await frames(4)
}

try{
  await tab.navigate(BASE+FLAGS)
  await run('sessionStorage.removeItem("saunter-weather-v1");true')
  await tab.navigate(BASE+FLAGS)
  check(tiles.length===11,'catalog lists 11 tiles',tiles.length)

  // 1. Residue: tile 11 at 16:00, then tile 01, then tile 11 again at 16:00.
  await enter(T11);await slider(960);out.residue.before=await light()
  await enter(CAPE);out.residue.cape=await light()
  await enter(T11);out.residue.after=await light()
  const strip=({tile,...rest})=>JSON.stringify(rest)
  check(strip(out.residue.before)===strip(out.residue.after),'tile 11 lighting identical before and after visiting tile 01',out.residue)
  check(out.residue.cape.minute===960,'time kept while switching tiles',out.residue.cape.minute)
  save()

  // 2. Every tile: four presets (keys 1-4), the slider, 0 back to clock, and carry-over.
  let carry=null
  for(const [i,id] of tiles.entries()){
    await enter(id)
    const t={}
    const s0=await store()
    if(carry!==null)check(s0.selected===carry&&(await light()).minute===carry,`${id} keeps ${carry} from previous tile`,s0)
    t.presets=[]
    for(let k=1;k<=4;k++){
      await key(String(k),'Digit'+k);await frames(4)
      const s=await store(),l=await light()
      t.presets.push({k,selected:s.selected,expected:s.presets[k-1],light:l})
      check(s.selected===s.presets[k-1]&&l.minute===s.presets[k-1],`${id} preset ${k}`,{selected:s.selected,expected:s.presets[k-1],lit:l.minute})
      if(k===2||k===3){await frames(25);await capture(`${dir}${String(i+1).padStart(2,'0')}-${k===2?'afternoon':'golden'}.jpg`)}
    }
    const offsets=t.presets.map(p=>p.light.offset.join(','))
    check(new Set(offsets).size>=3,`${id} sun direction changes between presets`,offsets)
    check(t.presets[1].light.sun>t.presets[3].light.sun,`${id} sun dims towards sunset`,t.presets.map(p=>p.light.sun))
    // overview and back keep the time
    await run('document.querySelector(".grid-view-switch button:first-child").click();true');await frames(10)
    const ov=await store()
    await run('document.querySelector(".grid-view-switch button:last-child").click();true');await frames(10)
    check(ov.selected===t.presets[3].selected&&(await store()).selected===ov.selected,`${id} overview/walk keeps time`,ov.selected)
    const minute=600+i*37
    await slider(minute)
    const sl=await store(),ll=await light()
    check(sl.selected===minute&&ll.minute===minute,`${id} slider sets ${minute}`,{selected:sl.selected,lit:ll.minute})
    t.slider=ll
    await key('0','Digit0');await frames(3)
    check((await store()).selected===null,`${id} key 0 returns to clock`)
    await slider(minute)
    carry=minute
    t.shaderErrors=await shaderErrors()
    check(t.shaderErrors===0,`${id} no shader compile errors`,t.shaderErrors)
    out.tiles[id]=t;save()
  }

  // 3. Weather: one request for the whole session despite reopening on every tile.
  out.weather.calls=await run('window.__weatherCalls')
  out.weather.text=await run('document.querySelector(".time-of-day .chart")?.innerText.slice(-160)')
  check(out.weather.calls<=1,'Open-Meteo requested at most once',out.weather.calls)
  await tab.navigate(BASE+FLAGS)
  await enter(CAPE);await slider(700)
  out.weather.afterReload=await run('window.__weatherCalls')
  check(out.weather.afterReload===0,'weather served from session cache after reload',out.weather.afterReload)
}catch(e){out.fatal=String(e.stack??e);console.log(out.fatal)}
finally{
  out.errors=tab.errors.filter(e=>!/eature flag|favicon/.test(e.text??''))
  save();await tab.close()
}

// 4. API failure: blocked request, presets still work.
const blocked=await openTab({width:1280,height:800})
try{
  await blocked.send('Network.setBlockedURLs',{urls:['*open-meteo*']})
  await blocked.navigate(BASE+FLAGS)
  await blocked.run('sessionStorage.removeItem("saunter-weather-v1");true')
  await blocked.run(`app.enterGridById(${JSON.stringify(T11)});true`)
  await blocked.until(`window.__saunterLoad?.status==="ready"&&!!document.querySelector(".time-of-day")`,180000)
  await blocked.run('document.querySelector(".time-of-day .sun-toggle").click();true')
  await blocked.until('document.querySelector(".time-of-day .chart")?.innerText.includes("暫時無法取得")',15000).catch(()=>{})
  out.weather.offline=await blocked.run('document.querySelector(".time-of-day .chart").innerText.slice(-80)')
  await blocked.run('document.querySelector(".time-of-day .periods button:nth-child(4)").click();true');await wait(300)
  const s=await blocked.run('(()=>{const s=document.querySelector("#app").__vue_app__.config.globalProperties.$pinia._s.get("timeOfDay");return [s.selected,s.day.last]})()')
  check(out.weather.offline.includes('暫時無法取得')&&s[0]===s[1],'weather failure leaves presets working',{text:out.weather.offline,s})
  await blocked.capture(dir+'offline-panel.jpg')
}catch(e){out.offlineFatal=String(e.stack??e)}
finally{await blocked.close()}
const failed=out.checks.filter(c=>!c.ok)
out.summary={passed:out.checks.length-failed.length,failed:failed.length}
save()
console.log(JSON.stringify(out.summary),out.fatal?'FATAL':'',out.errors.length,'console errors')
process.exit((failed.length||out.fatal||out.offlineFatal)?1:0)
