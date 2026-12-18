import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir='artifacts/phase04c/04c-f/'
const read=file=>JSON.parse(fs.readFileSync(dir+file+'.json'))
const names={official:'正式版',tile:'04B 整格',stream:'串流手繪'}
const mean=values=>+(values.reduce((a,b)=>a+b)/values.length).toFixed(2)
const results={}
const stages=['data','structure','appearances','materials-models','terrain-ocean','architecture','living-ground-bvh']
const keys=['fps','avg','low','p95','p99','calls','triangles','geometries','textures']
for(const name of Object.keys(names)){
  const rows=[1,2,3].map(i=>read('perf/'+i+'-'+name))
  const metrics={}
  for(const a of rows){
    assert(a.complete&&a.errors.length===0&&!a.unload.attached)
    for(const mode of ['cold','warm']){
      assert.equal(a[mode].stream,name==='stream')
      assert.equal(a[mode].quality,'balanced')
      assert.deepEqual(a[mode].resolution,[1440,900])
      assert.match(a[mode].gpu,/880M.*D3D11/)
      assert(a[mode].firstMovement>=a[mode].marks.timeToExplore)
    }
  }
  for(const mode of ['cold','warm']){
    const samples=rows.map(a=>a[mode])
    const times=Object.fromEntries(stages.map(k=>[k,mean(samples.map(s=>s.stages.find(r=>r[0]===k)[2]))]))
    const marked=Object.fromEntries(['coreWorldReady','playerReady','firstSceneFrame','timeToExplore'].map(k=>[k,mean(samples.map(s=>s.marks[k]))]))
    const rest=+(marked.coreWorldReady-Object.values(times).reduce((a,b)=>a+b)).toFixed(2)
    const movement=mean(samples.map(s=>s.firstMovement))
    metrics[mode]={times,rest,...marked,movement}
  }
  for(const mode of name==='stream'?['walk','run']:['walk']){
    const samples=rows.map(a=>a[mode])
    for(const v of samples){
      const elapsed=v.frames.reduce((a,b)=>a+b)
      assert(v.frames.every(d=>d>0&&Number.isFinite(d)))
      assert(elapsed>=60000&&Math.abs(1000*v.frames.length/elapsed-v.fps)<.001)
      assert(v[mode]/v.frames.length>.96&&v.crossings>=6&&v.duplicates===0)
    }
    // One-second state samples can show long frames outside build windows,
    // but cannot time individual GPU commands or establish causality.
    let longWhileUnchanged=0,steadySeconds=0
    for(const v of samples){
      const elapsed=[]
      let total=0
      for(const d of v.frames){total+=d;elapsed.push(total)}
      for(let i=1;i<v.trace.length;i++){
        const a=v.trace[i-1],b=v.trace[i]
        if(!a.stats||!b.stats)continue
        if(a.stats.building||b.stats.building||a.stats.queued||b.stats.queued||
          a.stats.loaded!==b.stats.loaded||a.stats.nearTriangles!==b.stats.nearTriangles||
          a.stats.retiring||b.stats.retiring||a.stats.lastChunkBuildMs!==b.stats.lastChunkBuildMs)continue
        steadySeconds+=(b.ms-a.ms)/1000
        longWhileUnchanged+=v.frames.filter((d,j)=>d>50&&elapsed[j]>a.ms&&elapsed[j]<=b.ms).length
      }
    }
    const stats=samples.flatMap(v=>v.trace.map(x=>x.stats)).filter(Boolean)
    metrics[mode]={...Object.fromEntries(keys.map(k=>[k,mean(samples.map(v=>v[k]))])),
      longWhileUnchanged,steadySeconds:+steadySeconds.toFixed(2),max:Math.max(...samples.map(v=>v.max)),maxCalls:Math.max(...samples.map(v=>v.maxCalls)),
      long:samples.reduce((n,v)=>n+v.long,0),checks:samples.reduce((n,v)=>n+v.checks,0),
      frames:samples.reduce((n,v)=>n+v.frames.length,0),crossings:samples.map(v=>v.crossings),
      distance:samples.map(v=>+v.distance.toFixed(1)),fpsRuns:samples.map(v=>+v.fps.toFixed(2)),
      maxDetail:Math.max(0,...stats.map(v=>v.nearTriangles)),slice:Math.max(0,...stats.map(v=>v.longestSliceMs)),
      moving:Math.max(0,...stats.map(v=>v.longestMovingMs))}
  }
  if(name==='stream'){
    const ready=rows.flatMap(r=>r.chunks.events.filter(e=>e.event==='ready'))
    const jobs=rows.flatMap(r=>r.chunks.worker)
    const index=JSON.parse(fs.readFileSync('public/assets/phase04/chunks/3826-E186000-N2472000.json'))
    const buildings=jobs.reduce((n,j)=>n+index.chunks.find(c=>c.chunkId===j.id).buildings.length,0)
    metrics.work={buildings,chunks:ready.length,unique:new Set(ready.map(x=>x.id)).size,
      maxTriangles:Math.max(...ready.map(x=>x.triangles)),maxCalls:Math.max(...ready.map(x=>x.calls)),
      maxMs:Math.max(...ready.map(x=>x.ms)),maxWorkerMs:Math.max(...jobs.map(x=>x.workerMs)),
      failures:jobs.reduce((n,j)=>n+j.failed,0),
      trianglesPerBuilding:+(ready.reduce((n,e)=>n+e.triangles,0)/buildings).toFixed(1),
      workerMsPerBuilding:+(jobs.reduce((n,j)=>n+j.workerMs,0)/buildings).toFixed(2)}
  }
  metrics.background=mean(rows.map(v=>v.background))
  metrics.gcHeapMB=mean(rows.map(v=>v.heap/1048576))
  metrics.unload=rows.map(v=>v.unload)
  results[name]=metrics
}
console.log(JSON.stringify(results))
fs.writeFileSync(dir+'summary.json',JSON.stringify(results,null,2)+'\n')
const text=(x,y,t,size=16,c='#17384a')=>`<text x="${x}" y="${y}" font-size="${size}" fill="${c}">${t}</text>`
const rect=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`
function svg(file,w,h,body){
  fs.writeFileSync(dir+file+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Microsoft JhengHei, sans-serif">${rect(0,0,w,h,'#f4f6f2')}${body}</svg>\n`)
}
const colors=['#57aca0','#228589','#83b987','#4b80ad','#d89b4e','#c66446','#9f7095','#a4acb1','#2b4763']
const labels=['GIS 與清單','結構','立面資料','材質與模型','地形與海面','建築與廟埕','地坪與 BVH','其餘核心等待','角色至首次移動']
let body=text(32,46,'白沙港埠 ｜ 首次實際移動',26)+text(32,75,'三輪平均 · 秒　／　從進入圖幅至 W 鍵實際改變角色位置',15)
labels.forEach((l,i)=>{const x=32+i%5*208,y=106+Math.floor(i/5)*30;body+=rect(x,y-14,16,16,colors[i])+text(x+22,y,l,14)})
const max=Math.ceil(Math.max(...Object.values(results).flatMap(v=>[v.cold.movement,v.warm.movement]))/5000)*5
for(const [k,mode] of ['cold','warm'].entries()){
  const y=191+k*224
  body+=text(32,y,k?'暖快取':'冷快取',19)
  for(let n=0;n<=max;n+=5)body+=text(150+820*n/max,y,n+' s',13)
  Object.entries(results).forEach(([key,r],i)=>{
    const s=r[mode],yy=y+20+50*i
    let x=150
    body+=text(32,yy+21,names[key])
    for(const [j,v] of [...Object.values(s.times),s.rest,s.movement-s.coreWorldReady].entries()){
      const width=v*820/(max*1000)
      body+=rect(x,yy,width,30,colors[j]);x+=width
    }
    body+=text(x+8,yy+21,(s.movement/1000).toFixed(2))
  })
}
svg('loading',1080,610,body)
const index=JSON.parse(fs.readFileSync('public/assets/phase04/chunks/3826-E186000-N2472000.json'))
if(fs.existsSync(dir+'lifecycle.json')){
  const state=read('lifecycle').samples[0]
  const cells=index.chunks.map(c=>c.cellLocal)
  const x0=Math.min(...cells.map(c=>c[0])),n1=Math.max(...cells.map(c=>c[3]))
  const scale=650/Math.max(Math.max(...cells.map(c=>c[2]))-x0,n1-Math.min(...cells.map(c=>c[1])))
  for(const lod of [false,true]){
    let chart=text(26,39,lod?'城隍廟街廓 ｜ 近景與量體':'白沙港埠 ｜ 建築分區',23)
    chart+=text(26,69,lod?'橘色為已掛載近景，灰色為量體，圓點為玩家':'125 m 網格 · 數字是所屬建物棟數 · 北方朝上',15)
    for(const c of index.chunks){
      const [x,, ,n]=c.cellLocal,X=27+(x-x0)*scale,Y=94+(n1-n)*scale,w=125*scale
      const color=lod?(state.states[c.chunkId]==='ready'?'#e89852':'#c9d6d7'):(c.buildings.length>=20?'#347884':c.buildings.length>=8?'#80b8af':'#d1e3da')
      chart+=rect(X,Y,w-2,w-2,color)+text(X+6,Y+w*.58,c.buildings.length,14,color==='#347884'?'white':'#17384a')
    }
    if(lod)chart+='<circle cx="'+(27+(state.position[0]-x0)*scale)+'" cy="'+(94+(n1+state.position[2])*scale)+'" r="6" fill="#cc3426" stroke="white"/>'
    svg(lod?'lod':'chunks',710,765,chart)
  }
}