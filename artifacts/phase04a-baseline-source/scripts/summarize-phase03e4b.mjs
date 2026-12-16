import fs from 'node:fs'

const dir='artifacts'
const paths=fs.readdirSync(dir).filter(path=>/^saunter-phase03e4b-(reef|port|street)-(on|off)-run\d+-walk-(benchmark|interrupted)\.json$/.test(path))
const values=['fps','onePercentLow','frameTimeMs','p95','p99','longestFrameMs','drawCalls','triangles','textures','geometries','frameTimeStdDevMs','coveredMeters']
const routes=['reef','port','street']
const samples=paths.map(path=>{
  const {result:r,errors}=JSON.parse(fs.readFileSync(dir+'/'+path,'utf8'))
  const [,route,variant,round]=path.match(/-(reef|port|street)-(on|off)-run(\d+)/)
  const frames=[...(r.frameSeriesMs??[])].sort((a,b)=>a-b)
  const pct=q=>frames[Math.ceil(frames.length*q)-1]
  const p=r.renderSamples??[]
  const geoms=p.map(s=>s.geometry).filter(Number.isFinite)
  const geometries=geoms.length?geoms.reduce((a,b)=>a+b,0)/geoms.length:null
  const elapsed=frames.reduce((a,b)=>a+b,0)
  const badFrame=frames.some(v=>!Number.isFinite(v)||v<=0||v>1000)
  return {path,route,variant,round:Number(round),gpu:r.gpu,resolution:r.resolution,seconds:r.seconds,
    valid:!path.includes('-interrupted.')&&r.seconds>=60&&r.seconds<=61&&r.coveredMeters>100&&frames.length===r.samples&&r.gpu.includes('880M')&&r.gpu.includes('D3D11')&&r.resolution.join('x')==='1440x900'&&!badFrame&&Math.abs(elapsed-r.seconds*1000)<.1&&r.walkFrames>=.97*r.samples&&(variant==='off'||route!=='port'||r.visibleFrames>0),
    course:r.route,walkFrames:r.walkFrames,errors,
    metrics:Object.fromEntries(values.map(k=>[k,k==='p95'?pct(.95):k==='p99'?pct(.99):k==='geometries'?geometries:r[k]])),
    visibleReefLOD:[...new Set(p.flatMap(s=>s.reef?[s.reef.lod]:[]))],
    portVisibleFrames:r.visibleFrames,portSubmittedTriangles:r.portTriangles,portTimeline:p.map(s=>({seconds:s.seconds,lod:s.portLod,switches:s.portSwitches,triangles:s.submitted})),reefSwitches:p.at(-1)?.reef?.switches,reefTimeline:p.filter(s=>s.reef).map(s=>({seconds:s.seconds,lod:s.reef.lod,switches:s.reef.switches}))}
})
const groups=Object.fromEntries(routes.map(route=>[route,Object.fromEntries(['off','on'].map(variant=>{
  const reference=samples.find(s=>s.route===route&&s.variant==='off')
  const accepted=samples.filter(s=>s.valid&&s.route===route&&s.variant===variant&&JSON.stringify(s.course)===JSON.stringify(reference?.course))
  const statistics=Object.fromEntries(values.map(k=>{
    const xs=accepted.map(s=>s.metrics[k]).filter(Number.isFinite)
    return [k,xs.length?{mean:xs.reduce((a,b)=>a+b,0)/xs.length,min:Math.min(...xs),max:Math.max(...xs)}:null]
  }))
  return [variant,{count:accepted.length,statistics}]
}))]))
const complete=routes.every(route=>{const required=route==='reef'?1:3;return groups[route].on.count>=required&&groups[route].off.count>=required})
fs.writeFileSync(dir+'/saunter-phase03e4b-walk-benchmark.json',JSON.stringify({complete,protocol:{warmupSeconds:3.2,sampleSeconds:60,resolution:[1440,900],gpu:'AMD Radeon 880M / ANGLE D3D11',profile:'Existing default lighting and vegetation',switch:'phase03e4b query parameter; route and sample identity encoded in filenames'},groups,samples},null,2)+'\n')
console.log(Object.fromEntries(routes.map(r=>[r,Object.fromEntries(Object.entries(groups[r]).map(([k,v])=>[k,[v.count,v.statistics.fps?.mean,v.statistics.onePercentLow?.mean]]))])))

if(complete&&process.argv.includes('--report')){
  const names={port:'白沙港邊',street:'三民路',reef:'厚石礁岸'}
  const rows=[
    '| 路線 | 版本 | 次數 | 平均 FPS | 1% Low FPS | 平均 ms | P95／P99 ms | 最慢幀 ms | 幀時間 SD ms | Draw calls | Tris | Geometry | GPU Texture | 行走 m |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ]
  for(const id of ['port','street','reef'])for(const variant of ['off','on']){
    const {count,statistics:s}=groups[id][variant]
    const f=(key,digits=2)=>s[key].mean.toFixed(digits)
    const cells=[names[id],variant,count,f('fps'),f('onePercentLow'),f('frameTimeMs'),
      f('p95')+'／'+f('p99'),s.longestFrameMs.max.toFixed(2),f('frameTimeStdDevMs'),
      f('drawCalls'),f('triangles',0),f('geometries'),f('textures'),f('coveredMeters')]
    rows.push('| '+cells.join(' | ')+' |')
  }
  const file='docs/phase-03e4b-port-geometry.md'
  const old=fs.readFileSync(file,'utf8')
  const start=old.indexOf('<!-- performance:start -->')
  const end=old.indexOf('<!-- performance:end -->')
  const bare=start<0?old:old.slice(0,start)+old.slice(end+'<!-- performance:end -->'.length)
  const visible=samples.filter(s=>s.route==='port'&&s.variant==='on'&&s.valid).map(s=>s.portVisibleFrames.toLocaleString('en-US')).join('／')
  const result=['<!-- performance:start -->','## 實體 GPU 實走','',
    'Radeon 880M／ANGLE D3D11、1440 × 900，3.2 秒暖機及 60 秒實走。建置、截圖、軟體渲染回歸分開執行。','',
    ...rows,'','除最慢幀取各組最大值，其他欄位為單次統計再取平均。港邊開啟版三次分別有 '+visible+' 幀送繪港區。','<!-- performance:end -->',''].join('\n')
  fs.writeFileSync(file,bare.replace('## 回歸結果',result+'\n## 回歸結果'))
}
