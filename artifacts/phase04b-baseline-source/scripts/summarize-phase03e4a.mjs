import fs from 'node:fs'

const dir='artifacts'
const paths=fs.readdirSync(dir).filter(path=>/^saunter-phase03e4a-(reef|port|street)-(on|off)-run\d+-walk-(benchmark|interrupted)\.json$/.test(path))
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
    valid:!path.includes('-interrupted.')&&r.seconds>=60&&r.seconds<=61&&r.coveredMeters>100&&frames.length===r.samples&&r.gpu.includes('880M')&&r.gpu.includes('D3D11')&&r.resolution.join('x')==='1440x900'&&!badFrame&&Math.abs(elapsed-r.seconds*1000)<.1&&r.walkFrames>=.97*r.samples,
    course:r.route,walkFrames:r.walkFrames,errors,
    metrics:Object.fromEntries(values.map(k=>[k,k==='p95'?pct(.95):k==='p99'?pct(.99):k==='geometries'?geometries:r[k]])),
    visibleReefLOD:[...new Set(p.flatMap(s=>s.reef?[s.reef.lod]:[]))],
    reefSwitches:p.at(-1)?.reef?.switches,reefTimeline:p.filter(s=>s.reef).map(s=>({seconds:s.seconds,lod:s.reef.lod,switches:s.reef.switches}))}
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
const complete=Object.values(groups).every(group=>group.on.count>=3&&group.off.count>=3)
fs.writeFileSync(dir+'/saunter-phase03e4a-walk-benchmark.json',JSON.stringify({complete,protocol:{warmupSeconds:3.2,sampleSeconds:60,resolution:[1440,900],gpu:'AMD Radeon 880M / ANGLE D3D11',profile:'Existing default lighting and vegetation',switch:'phase03e4a query parameter; route and sample identity encoded in filenames'},groups,samples},null,2)+'\n')
console.log(Object.fromEntries(routes.map(r=>[r,Object.fromEntries(Object.entries(groups[r]).map(([k,v])=>[k,[v.count,v.statistics.fps?.mean,v.statistics.onePercentLow?.mean]]))])))
if(complete&&process.argv.includes('--report')){
  const report='docs/phase-03e4a-reef-geometry.md'
  const labels={reef:'厚石礁岸',port:'白沙港邊',street:'三民路'}
  const mean=(s,key,digits=2)=>s[key].mean.toFixed(digits)
  const rows=[
    '| 路線 | 版本 | 次數 | FPS 平均（範圍） | 1% Low | 平均幀 ms | P95／P99 ms | 最慢單幀 ms | 幀時間 SD ms | Draws | Tris | Textures | Geometries | 距離 m |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ]
  for(const route of routes)for(const variant of ['off','on']){
    const group=groups[route][variant],s=group.statistics
    const fps=mean(s,'fps')+'（'+s.fps.min.toFixed(2)+'–'+s.fps.max.toFixed(2)+'）'
    const row=[labels[route],variant,group.count,fps,mean(s,'onePercentLow'),mean(s,'frameTimeMs'),
      mean(s,'p95')+'／'+mean(s,'p99'),s.longestFrameMs.max.toFixed(2),mean(s,'frameTimeStdDevMs'),
      mean(s,'drawCalls'),mean(s,'triangles',0),mean(s,'textures'),mean(s,'geometries'),mean(s,'coveredMeters')]
    rows.push('| '+row.join(' | ')+' |')
  }
  const reef=groups.reef
  const delta=(key)=>(reef.on.statistics[key].mean-reef.off.statistics[key].mean).toFixed(2)
  const summary=[
    '表中除最慢單幀採三次中的最大值、FPS 另列樣本範圍外，皆為各次統計平均。',
    '礁岸開啟後平均 FPS 差 '+delta('fps')+'，1% Low 差 '+delta('onePercentLow')+' FPS，P99 差 '+delta('p99')+' ms，平均三角面差 '+delta('triangles')+'。白沙港邊與三民路沒有礁棚變體，其波動可作背景參考。第一輪後半及第二輪前段曾並行本機建置或軟體瀏覽器驗收，單次 FPS 差異包含主機負載波動。'
  ]
  const marker='[逐幀結果、LOD 時間線及各次統計](../artifacts/saunter-phase03e4a-walk-benchmark.json)'
  const old=fs.readFileSync(report,'utf8').replace(/\n<!-- benchmark:start -->[\s\S]*?<!-- benchmark:end -->\n/,'\n')
  fs.writeFileSync(report,old.replace(marker,['<!-- benchmark:start -->',...rows,'',...summary,'<!-- benchmark:end -->','',marker].join('\n')))
}
