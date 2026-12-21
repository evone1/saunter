import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(process.env.SAUNTER_CDP_PORT,'9256')
const dir='artifacts/time-of-day/regress/'+process.argv[2]+'/'
assert(!fs.existsSync(dir)&&/^[\w-]+$/.test(process.argv[2]))
const tab=await openTab(),{run,until}=tab
const out={errors:tab.errors}
const save=()=>writeJSON(dir+'audit.json',out)
const snap=async name=>{await wait(350);await tab.capture(dir+name+'.jpg')}
try{
 await tab.navigate('http://127.0.0.1:5186/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal&phase05a=on&phase05c=on')
 await run('app.enterGridById("3826-E186000-N2472000");true')
 await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
 await run('document.querySelector(".grid-view-switch button:last-child").click();true')
 await until('sc.fleet?.bikes.some(b=>b.lod===0)',30000)
 await wait(2000)
 const results=[]
 for(const [w,h] of [[390,844],[360,800],[1440,900]]){
  await tab.size(w,h,false,true);await wait(600)
  await run('document.querySelector(".sun-toggle").click();true');await wait(800)
  const check=await run(`(()=>{
   const box=e=>e.getBoundingClientRect(),hud=box([...document.body.children].find(x=>x.style.zIndex==='12'&&!x.hidden)),chart=box(document.querySelector('.time-of-day .chart')),b=box(document.querySelector('.grid-scene-back'))
   const separate=a=>chart.top>=a.bottom||a.right<=chart.left||chart.right<=a.left
   const slider=document.querySelector('.time-of-day input');slider.value=900;slider.dispatchEvent(new Event('input',{bubbles:true}))
   return {hud:hud.bottom,top:chart.top,inside:chart.left>=0&&chart.right<=innerWidth&&chart.bottom<=innerHeight,clear:separate(hud)&&separate(b)}
  })()`)
  await wait(300);await snap('open-'+w)
  await run('document.querySelector(".sun-toggle").click();true');await wait(200)
  results.push({w,h,...check,closed:await run('!document.querySelector(".time-of-day .chart")&&document.querySelector(".sun-toggle").innerText.includes("15:00")')})
  out.results=results;save()
 }
 assert(results.every(r=>r.clear&&r.closed&&r.inside))
}finally{save();await tab.close()}
