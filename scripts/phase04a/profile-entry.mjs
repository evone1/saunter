// CPU profile of one 3D tile entry; prints top self/total time by function.
// Usage: node scripts/phase04a/profile-entry.mjs <tileId> [out.json]
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'
const id=process.argv[2]??'3826-E186000-N2472000'
const t=await openTab()
await t.navigate(BASE);await wait(1500)
await t.send('Profiler.enable');await t.send('Profiler.setSamplingInterval',{interval:500})
await t.send('Profiler.start')
await t.run(`app.enterGridById('${id}');true`)
await t.until(`(()=>{const L=window.__saunterLoad;const sc=app.sceneCanvas?.$?.setupState;return L?L.marks.backgroundComplete:!!sc?.gridDiagnostics})()`,180000,200)
await wait(2500)
const {profile}=await t.send('Profiler.stop')
const nodes=new Map(profile.nodes.map(n=>[n.id,n]))
const dt=profile.timeDeltas,samples=profile.samples
const self=new Map()
for(let i=0;i<samples.length;i++){const n=nodes.get(samples[i]);const key=`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber+1}`;self.set(key,(self.get(key)||0)+(dt[i]||0)/1000)}
// inclusive time per function: walk parents
const parent=new Map();for(const n of profile.nodes)for(const c of n.children||[])parent.set(c,n.id)
const total=new Map()
for(let i=0;i<samples.length;i++){const seen=new Set();let cur=samples[i];while(cur!==undefined){const n=nodes.get(cur);const key=`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber+1}`;if(!seen.has(key)){seen.add(key);total.set(key,(total.get(key)||0)+(dt[i]||0)/1000)}cur=parent.get(cur)}}
const top=(m,k=40)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,k).map(([f,ms])=>`${Math.round(ms).toString().padStart(7)} ms  ${f}`)
console.log('--- self');console.log(top(self,30).join('\n'))
console.log('--- total (scene files)');console.log(top(new Map([...total].filter(([k])=>/\.(ts|vue)(\?t=\d+)?:/.test(k))),45).join('\n'))
if(process.argv[3])writeJSON(process.argv[3],{tile:id,self:top(self,80),total:top(total,120)})
await t.close()
