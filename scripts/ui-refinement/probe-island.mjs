import { openTab, wait } from '../phase04a/cdp.mjs'
const t=await openTab({width:1440,height:900})
await t.navigate()
const log=[]
await t.run(`window.__tlog=[];const start=performance.now();new MutationObserver(()=>{const el=document.querySelector('.scene-loading');window.__tlog.push({t:Math.round(performance.now()-start),on:!!el,cls:el?.className||'',stage:el?.querySelector('.scene-loading-stage')?.textContent||''})}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});true`)
const t0=Date.now()
await t.run('app.enterIsland();true')
await t.until('sc.islandLoad.status==="ready"',30000,50)
log.push({islandReadyMs:Date.now()-t0})
await t.capture('artifacts/ui-refinement/probe/island-after.png')
const tl=await t.run('window.__tlog')
const uniq=[];for(const e of tl){const k=e.on+e.cls+e.stage;if(uniq.at(-1)?.k!==k)uniq.push({...e,k})}
console.log(JSON.stringify(log),JSON.stringify(uniq.map(({k,...r})=>r)))
console.log('errors',JSON.stringify(t.errors.slice(0,5)))
await t.close()
