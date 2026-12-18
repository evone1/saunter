import {openTab,BASE,writeJSON} from '../phase04a/cdp.mjs'
const tab=await openTab({width:1440,height:900})
try{
  await tab.navigate(BASE+(process.argv[2]??''))
  await tab.send('Profiler.enable')
  await tab.send('Profiler.start')
  await tab.run("performance.clearMeasures();app.enterGridById('3826-E186000-N2472000');true")
  await tab.until('!!window.__saunterLoad?.marks.timeToExplore',120000)
  const {profile}=await tab.send('Profiler.stop')
  const rows=new Map()
  for(const {callFrame:f,hitCount:n} of profile.nodes){
    const k=f.functionName+' '+f.url.split('?')[0].split('/').pop()
    rows.set(k,(rows.get(k)??0)+n)
  }
  const data=await tab.run("({marks:window.__saunterLoad.marks,stages:performance.getEntriesByType('measure').map(m=>[m.name,m.duration]),stream:!!sc.islandGeneration.streaming})")
  writeJSON('artifacts/phase04c/04c-f/profile-'+(process.argv[3]??'baseline')+'.json',{...data,hot:[...rows].sort((a,b)=>b[1]-a[1]).slice(0,50)})
}finally{await tab.close()}
