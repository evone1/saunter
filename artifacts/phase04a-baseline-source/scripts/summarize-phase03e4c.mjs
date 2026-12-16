import fs from 'node:fs'

const dir='artifacts'
const paths=fs.readdirSync(dir).filter(path=>/^saunter-phase03e4c-(reef|port|street)-(on|off)-run\d+-walk-(benchmark|interrupted)\.json$/.test(path))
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
    valid:!path.includes('-interrupted.')&&r.seconds>=60&&r.seconds<=61&&r.coveredMeters>100&&frames.length===r.samples&&r.gpu.includes('880M')&&r.gpu.includes('D3D11')&&r.resolution.join('x')==='1440x900'&&!badFrame&&Math.abs(elapsed-r.seconds*1000)<.1&&r.walkFrames>=.97*r.samples&&(variant==='off'?r.ocean?.style==='a':r.ocean?.style==='b'),
    course:r.route,walkFrames:r.walkFrames,variantInfo:r.ocean,errors,
    longFrameIndices: r.frameSeriesMs?.flatMap((ms,i)=>ms>=50?[i]:[]),
    oceanCoverage: {method:"6×4 view rays to unoccluded sea plane every 120 frames; upper bound",upperBoundMean:p.length?p.reduce((sum,x)=>sum+(x.oceanCoverageUpperBound??0),0)/p.length:null},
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
fs.writeFileSync(dir+'/saunter-phase03e4c-walk-benchmark.json',JSON.stringify({complete,protocol:{warmupSeconds:3.2,sampleSeconds:60,resolution:[1440,900],gpu:'AMD Radeon 880M / ANGLE D3D11',profile:'Existing default lighting and vegetation',switch:'phase03e4c query parameter; route and sample identity encoded in filenames'},groups,samples},null,2)+'\n')
console.log(Object.fromEntries(routes.map(r=>[r,Object.fromEntries(Object.entries(groups[r]).map(([k,v])=>[k,[v.count,v.statistics.fps?.mean,v.statistics.onePercentLow?.mean]]))])))

if(complete&&process.argv.includes('--report')){
  const labels={reef:'厚石礁岸',port:'白沙港邊',street:'三民路'}
  const table=[
    '| 路線 | 版本 | 次數 | 平均 FPS | 1% Low FPS | 平均 ms | P95／P99 ms | 最慢幀 ms | 幀時間 SD ms | Draw calls | Triangles | Geometry | Textures | 行走 m |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ]
  for(const route of routes)for(const variant of ['off','on']){
    const {count,statistics:s}=groups[route][variant]
    const f=(k,n=2)=>s[k].mean.toFixed(n)
    const cells=[labels[route],variant,count,f('fps'),f('onePercentLow'),f('frameTimeMs'),
      f('p95')+'／'+f('p99'),s.longestFrameMs.max.toFixed(2),f('frameTimeStdDevMs'),
      f('drawCalls'),f('triangles',0),f('geometries'),f('textures'),f('coveredMeters')]
    table.push('| '+cells.join(' | ')+' |')
  }
  const file='docs/phase-03e4c-ocean-rendering.md'
  const old=fs.readFileSync(file,'utf8').replace(/\n<!-- performance:start -->[\s\S]*?<!-- performance:end -->\n/,'\n')
  const block=['<!-- performance:start -->','## 60 秒實走','',
    'Radeon 880M／ANGLE D3D11、1440 × 900、3.2 秒暖機，三條路線各做三組 On／Off。','',
    ...table,'','最慢幀取組內最大值，其他欄位為各次統計再取平均。海面覆蓋上限按沿途 6 × 4 相機射線與海平面相交估算，未扣除場景遮蔽。','',
    '[各次、逐幀、海面覆蓋及 LOD](../artifacts/saunter-phase03e4c-walk-benchmark.json)','<!-- performance:end -->',''].join('\n')
  fs.writeFileSync(file,old.replace('## 限制與下一階段',block+'\n## 限制與下一階段'))
}
