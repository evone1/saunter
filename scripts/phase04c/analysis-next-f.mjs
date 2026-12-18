import fs from 'node:fs'
import assert from 'node:assert/strict'
const root=process.env.F_FINAL?(['close','release'].includes(process.env.F_FINAL)?'artifacts/phase04c/04c-f-final/'+process.env.F_FINAL+'/':process.env.F_FINAL==='g3'?'artifacts/phase04c/04c-f-final/g3/':'artifacts/phase04c/04c-f-final/')+'':'artifacts/phase04c/04c-f-next/'
const read=p=>JSON.parse(fs.readFileSync(root+p+'.json','utf8'))
const save=(p,data)=>fs.writeFileSync(root+p+'.json',JSON.stringify(data,null,2)+'\n')
const round=x=>+x.toFixed(2)
const mean=a=>round(a.reduce((x,y)=>x+y,0)/a.length)
const sum=a=>round(a.reduce((x,y)=>x+y,0))
const max=a=>round(Math.max(0,...a))
const text=(x,y,s,size=15)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="#213b49">'+s+'</text>'
const rect=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>'
const chart=(name,w,h,s)=>fs.writeFileSync(root+name+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" font-family="Microsoft JhengHei,sans-serif">'+rect(0,0,w,h,'#f6f7f3')+s+'</svg>\n')
const summary={}
const retained=read('retained'),exits=retained.samples.filter(x=>x.label.startsWith('exit'))
assert.equal(exits.length,process.env.F_FINAL?21:16)
let plot=text(28,39,'白沙港埠 ｜ 退出後兩次 GC 的 JS heap',22)+text(28,69,'MiB　·　第 0 趟暖機　·　縱軸自 23 MiB 起',14)
for(let v=23;v<=30;v++){
  const y=349-(v-23)*34
  plot+=text(25,y+4,v)+rect(60,y,750,1,'#dce4e3')
}
const points=exits.map((s,i)=>{
  const x=74+i*720/(exits.length-1),y=349-(s.heap/1048576-23)*34
  plot+=text(x-5,377,i)+'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#216b70"/>'
  return x+','+y
})
chart('heap',845,405,plot+'<polyline points="'+points.join(' ')+'" stroke="#216b70" stroke-width="2" fill="none"/>')
summary.memory={exitMiB:exits.map(s=>round(s.heap/1048576)),maxLive:max(exits.map(x=>x.retained.flat().length)),backingRange: max(exits.map(s=>s.usage.backingStorageSize))-Math.min(...exits.map(s=>s.usage.backingStorageSize)),exitCounts:[...new Set(exits.map(x=>[x.geometries,x.textures,x.programs,x.workers].join('/')))]}
const trace=read('slices')
const tasks=trace.trace.filter(([name,t,d])=>name==='RunTask'&&d>50)
const blockers=tasks.map(([,t,d])=>{
  const within=trace.trace.filter(([,at])=>at>=t&&at<t+d)
  const gl=trace.ops.filter(([,at])=>at-trace.enterAt>=t&&at-trace.enterAt<t+d)
  const stages=trace.stages.filter(([,at,ms])=>at<t+d&&at+ms>t).map(x=>x[0])
  return {t:round(t),duration:round(d),stages,maxCmdWait:max(within.filter(([n])=>n.startsWith('CommandBufferProxyImpl::Wait')).map(x=>x[2])),
    gc:max(within.filter(([n])=>/^(MajorGC|MinorGC)$/.test(n)).map(x=>x[2])),
    decode:max(within.filter(([n])=>n==='Decode Image').map(x=>x[2])),maxGL:gl.sort((a,b)=>b[2]-a[2])[0]?.filter((_,i)=>i!==1)}
})
save('blocking',blockers)
summary.trace={tasks:tasks.length,afterMovement:blockers.filter(t=>t.t>trace.load.firstMovement).length,
  maxWait:max(blockers.map(t=>t.maxCmdWait)),maxGC:max(blockers.map(t=>t.gc)),maxDecode:max(blockers.map(t=>t.decode))}
const perf=fs.readdirSync(root+'perf').filter(n=>n.endsWith('.json'))
summary.load={}
for(const region of ['harbor','reef']){
  const rows=perf.filter(n=>n.includes('-load-'+region)).map(n=>read('perf/'+n.slice(0,-5))).filter(x=>x.warm)
  if(!rows.length)continue
  const times={}
  for(const type of ['cold','warm']){
    const group=rows.map(x=>x[type])
    for(const x of group){
      assert(x.gpu.includes('880M')&&x.gpu.includes('D3D11')&&x.quality==='balanced'&&x.stream)
      assert.deepEqual(x.resolution,[1440,900])
    }
    const stages=['data','structure','road-collision','terrain-grid','appearances','materials-models','vrm-models','vrm-animation','ocean-sky','terrain-ocean','massing','architecture','living','grove-planning','bvh','prepare-compile:']
    times[type]={runs:group.map(s=>round(s.firstMovement)),movement:mean(group.map(s=>s.firstMovement)),
      marks:Object.fromEntries(Object.keys(group[0].marks).map(k=>[k,mean(group.map(s=>s.marks[k]))])),
      stages:Object.fromEntries(stages.map(n=>[n,mean(group.map(x=>x.stages.find(y=>y[0]===n)?.[2]??0))]))}
  }
  summary.load[region]=times
  if(region==='harbor'){
    let body=text(25,37,'白沙港埠 ｜ 首次鍵盤移動前的工作',22)+text(25,64,'第 1 輪冷快取，單位為秒。橫向重疊表示同一時段，包含等待。',14)
    const first=rows[0].cold
    const names={'data':'GIS','structure':'路網與地形','vrm-models':'VRM 與動作來源','vrm-animation':'動作重定向','materials-models':'材質與模型','terrain-ocean':'海面與地形上色','architecture':'建築與地坪','living':'生活地表','grove-planning':'行道樹','bvh':'碰撞 BVH','prepare-compile:':'Shader 編譯'}
    const scale=720/first.firstMovement
    const bars=[...Object.entries(names).filter(([key])=>first.stages.some(x=>x[0]===key)).map(([key,label])=>[label,...first.stages.find(x=>x[0]===key).slice(1)]),['角色就緒至畫面',first.marks.playerReady,first.marks.firstSceneFrame-first.marks.playerReady],['畫面至首次位移',first.marks.firstSceneFrame,first.firstMovement-first.marks.firstSceneFrame]]
    for(let i=0;i<=first.firstMovement/1000;i++)body+=text(185+i*1000*scale,98,i)+rect(185+i*1000*scale,104,1,428,'#dce4e3')
    bars.forEach(([n,start,dt],i)=>{
      const y=112+33*i
      body+=text(24,y+14,n)+rect(185+start*scale,y,Math.max(1,dt*scale),18,i===2||i===3?'#b36e4b':'#247579')+text(925,y+14,(dt/1000).toFixed(3))
    })
    chart('loading',1020,565,body)
  }
}
// Reconcile floating-point accumulation only with the original rAF clock.
function completeRun(x){
  if(x.errors.length)return false
  if(x.complete)return true
  const r=x.result
  let ms=0,carry=0
  for(const dt of r.frames){
    const y=dt-carry,next=ms+y
    carry=(next-ms)-y
    ms=next
  }
  return ms>=60000&&r.frames.length*1000/r.fps>=60000&&
    (x.mode==='overview'||(r.distance>95&&r.duplicates===0&&r[x.mode==='run'?'run':'walk']>.96*r.frames.length))
}
summary.routes={}
for(const mode of ['walk','run','sanmin','overview','reef']){
  const rows=perf.filter(n=>n.endsWith('-'+mode+'.json')&&!n.includes('-load-')).map(n=>read('perf/'+n.slice(0,-5)))
  if(!rows.length)continue
  const all=rows.map(a=>a.result)
  const s=summary.routes[mode]={runs:rows.length,valid:rows.every(completeRun),fpsRuns:all.map(x=>round(x.fps)),
    ...Object.fromEntries(['fps','avg','p95','p99','low','triangles','calls'].map(k=>[k,mean(all.map(x=>x[k]))])),
    max:max(all.map(x=>x.max)),long:sum(all.map(x=>x.long)),checks:sum(all.map(x=>x.checks??0)),duplicates:sum(all.map(x=>x.duplicates??0)),
    crossings:all.map(x=>x.crossings??0),slice:max(rows.map(x=>x.chunk.stats.longestSliceMs)),moving:max(rows.map(x=>x.chunk.stats.longestMovingMs))}
  s.pass=(!process.env.F_FINAL||all.every(x=>x.low>=45&&x.p99<=25&&!x.long))&&s.runs===3&&s.valid&&all.every(x=>x.fps>=60&&x.p99<=33.33&&x.low>=30)&&s.slice<=8&&s.moving<=5
}
if(fs.existsSync(root+'cost')){
  const all=fs.readdirSync(root+'cost').filter(n=>n.endsWith('.json')).map(n=>read('cost/'+n.slice(0,-5)))
  const rows=all.flatMap(x=>x.rows)
  if(all.length===11&&all.every(t=>t.complete)){
    const index=[]
    for(const tile of all){
      const filename=tile.tile+'.json'
      const source=JSON.parse(fs.readFileSync('public/assets/phase04/chunks/'+filename))
      for(const ch of source.chunks){
        const row=tile.rows.findIndex(x=>x.id===ch.chunkId)
        const runtimeBuildings=row<0?0:tile.rows[row].buildings
        const excluded=ch.buildings.filter(id=>['osm:way:1223121331','osm:way:1444317867'].includes(id)&&runtimeBuildings<ch.buildings.length)
        assert.equal(runtimeBuildings+excluded.length,ch.buildings.length)
        index.push({tile:tile.tile,id:ch.chunkId,file:'cost/'+filename,row:row<0?null:row,
          status:row<0?'empty-after-footprint-filter':'measured',runtimeBuildings,excluded})
      }
    }
    assert.equal(index.length,310)
    save('chunk-index',{runtime:['close','release','g3'].includes(process.env.F_FINAL)?process.env.RUNTIME_SHA:process.env.F_FINAL?'f66e7d9':'96a3309',key:['tile','id'],index})
  }
  summary.cost={tiles:all.filter(x=>x.complete).length,rows:rows.length,buildings:sum(rows.map(x=>x.buildings)),failed:sum(rows.map(x=>x.failed)),
    over:Object.fromEntries(['triangles','drawCalls','workerBuild','wall'].map(k=>[k,rows.filter(x=>x.over[k]).length])),
    maxUpload:max(rows.map(x=>x.near.bufferUploadCpuMs)),maxPrep:max(rows.map(x=>x.prep.maxCall)),maxWorker:max(rows.map(x=>x.workerMs))}
}
save('summary',summary)
console.log(summary.trace,summary.cost)
