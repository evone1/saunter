import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import {execSync} from 'node:child_process'
assert.equal(process.env.SAUNTER_CDP_PORT,'9254')
const [label,mode='tour']=process.argv.slice(2)
const dir=(process.env.T11_FINAL?'artifacts/phase04f-t11-final/':'artifacts/phase04f-t11-runtime/')+label+'/'
assert(/^[\w-]+$/.test(label)&&!fs.existsSync(dir))
const tab=await openTab(),{run,until}=tab
const data={errors:tab.errors,commit:execSync('git rev-parse HEAD').toString().trim(),mode,shots:[],samples:[],memory:[]}
const save=()=>writeJSON(dir+'audit.json',data)
const call=(fn,...args)=>run('('+fn.toString()+')(...'+JSON.stringify(args)+')')
const capture=name=>tab.capture(dir+name+'.jpg')
const url='http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f='+(mode==='base'?'v2':'tile11')+'&visit=harbour-terminal'+(mode==='legacy'?'&t11-batch=legacy':'')
try{
  await tab.send('Network.setCacheDisabled',{cacheDisabled:true})
  await tab.navigate(url)
  await run('performance.setResourceTimingBufferSize(6000);window.t0=performance.now();app.enterGridById("3826-E186000-N2472000");true')
  await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await until('!!sc.player&&!!sc.islandGeneration',30000)
  data.first=await run('performance.now()-t0')
  await run('window.gen=sc.islandGeneration;window.T11=gen.tile11;true')
  if(mode!=='base')assert(await run('!!T11'))
  const settle=async()=>{await wait(450);await until('gen.detailsReady&&gen.streaming.progress().settled&&(!T11||(!T11.stats().dirty&&!T11.stats().active&&!T11.stats().queued&&!T11.stats().missing))',120000);await wait(400)}
  await settle()
  const snapshot=()=>call(()=>{
    const r=sc.renderer,g=r.getContext()
    return {position:sc.player.position.toArray(),gpu:g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      size:[r.domElement.width,r.domElement.height],calls:r.info.render.calls,triangles:r.info.render.triangles,
      memory:r.info.memory,programs:r.info.programs.length,tile:T11?.stats(),paving:T11?.pavingAudit,stream:gen.streaming.stats(),
      network:['/.data/tile11/','/data-src/phase04f/','/'].map(k=>{
        const a=performance.getEntriesByType('resource').filter(r=>r.name.startsWith(location.origin+k)&&r.startTime>t0)
        return [k,a.length,a.reduce((n,r)=>n+r.transferSize,0),a.reduce((n,r)=>n+r.encodedBodySize,0)]
      })}
  })
  data.costs=[]
  const costs=async()=>{if(mode!=='base')data.costs.push(await run('({cells:T11.costs(),stats:T11.stats()})'))}
  await costs()
  data.start=await snapshot();save();await capture('arrival')
  console.log(JSON.stringify(data.start))
  if(T11Mode()){
    data.ownership=await call(()=>{
      const entries=sc.poiInteraction.entries.filter(e=>e.poi.tileId===gen.cell.id)
      return {pois:entries.map(e=>[e.poi.id,e.reachable,e.approach.toArray(),e.anchor.toArray()]),
        chunks:T11.chunks.size,sites:T11.sites.map(a=>({
          id:a.u.id,level:a.u.level,chunk:a.chunk,ring:a.ring,base:a.bottom,heights:a.ring.map(p=>gen.height(...p)),
          removed:a.u.replace.map(id=>[id,gen.structure.buildings.some(b=>b.id===id),
            gen.streaming.index.chunks.some(c=>c.buildings.includes('osm:way:'+id)),gen.collisionBuildings.some(b=>b.id===id)]),
          approach:T11.approach(a,p=>!sc.gridBlockReason(p),10),
          center:sc.gridBlockReason([a.E,a.N])
        })),roads:gen.structure.segments.map(({a,b,width,id})=>({a,b,width,id}))}
    })
    data.envelopes=await run("gen.collisionBuildings.map(({id,base,height,ring,foundation})=>({id,base,height,ring,foundation}))")
    save()
  }
  function T11Mode(){return mode!=='base'}
  const move=async id=>call(id=>{
    const a=T11.sites.find(s=>s.u.id===id),p=T11.approach(a,p=>!sc.gridBlockReason(p),10)
    if(!p)return false
    sc.resetMovement()
    sc.cameraYaw=sc.followYaw=Math.atan2(p[0]-a.E,a.N-p[1])
    return sc.debugPlaceGridPlayer(...p)
  },id)
  const views=mode==='street'?[...new Set(JSON.parse(fs.readFileSync('artifacts/phase04f-t11-runtime/final-tour/bounds.json')).map(x=>x[0])),'harbour-terminal','bailonggong-hotel']:mode==='terminal'?['harbour-terminal','ferry-pier']:['harbour-terminal','ferry-pier','chenghuang-temple','blue-whale-boat','fuquan-temple','node-6824090558','chilong-temple','shuixian-temple','bailonggong-hotel']
  if(mode==='tour'||mode==='base'||mode==='terminal'||mode==='street'){
    const manifest=await run("fetch('/.data/tile11/catalog.json').then(r=>r.json())")
    for(const id of views){
      const u=manifest.units.find(u=>u.id===id)
      const b=u.frame.bearingDeg*Math.PI/180,[e,n]=u.frame.position
      if(mode==='tour'||mode==='terminal'||mode==='street'){
        const placed=await move(id)
        console.log(id,placed)
      }else await call((e,n)=>sc.debugPlaceGridPlayer(e,n),e+Math.sin(b)*10,n+Math.cos(b)*10)
      await settle()
      await costs()
      if(mode==='tour'||mode==='terminal')await capture(id+'-walk')
      const {jpg,...view}=await call(u=>{
        const b=u.frame.bearingDeg*Math.PI/180,[e,n]=u.frame.position
        const pt=(x,f,h)=>[e+Math.cos(b)*x+Math.sin(b)*f,h+u.frame.heightM,-n+Math.sin(b)*x-Math.cos(b)*f]
        const c=sc.camera.clone(),r=sc.renderer
        const radius=Math.max(11,u.bounds[0]*.9,u.bounds[1]*1.5)
        if(u.street){c.position.set(...pt(radius*.32,radius*.79,Math.max(9,radius*.72)));c.lookAt(...pt(0,1.3,1.2))}
        else c.position.set(...pt(radius*.48,radius,Math.max(5,u.bounds[1]*.79)))
        if(!u.street)c.lookAt(...pt(u.origin[0],u.origin[1],u.bounds[1]*.35));c.fov=48;c.updateProjectionMatrix()
        const was=sc.player.visible
        sc.player.visible=false
        r.render(sc.scene,c);sc.player.visible=was
        return {id:u.id,pos:c.position.toArray(),rot:c.quaternion.toArray(),lod:T11?.sites.find(s=>s.u.id===u.id)?.current?.lod,
          jpg:r.domElement.toDataURL('image/jpeg',.95)}
      },{...u,street:mode==='street'})
      fs.writeFileSync(dir+id+'.jpg',Buffer.from(jpg.split(',')[1],'base64'))
      data.shots.push(view);save()
    }
  }
  if(mode==='tour'||mode==='coverage'){
    for(let i=0;i<80;i++){
      const missing=await run('T11.sites.filter(a=>!T11.seen.has(a.u.id)).map(a=>a.u.id)')
      if(!missing.length)break
      const id=missing[0]
      if(!await move(id))break
      await settle()
      await costs()
      console.log('next',id,missing.length)
    }
    data.history=await run('T11.history')
    data.remaining=await run('T11.sites.filter(a=>!T11.seen.has(a.u.id)).map(a=>a.u.id)')
    save()
    assert.deepEqual(data.remaining,[])
    assert.equal(data.ownership.pois.length,88)
    assert(data.ownership.pois.every(p=>p[1]))
    assert(data.ownership.sites.every(s=>s.removed.every(([,a,b,c])=>!a&&!b&&c)))
    assert(data.costs.every(s=>s.cells.every(c=>c.calls<=16)&&!s.stats.duplicates))
  }
  await tab.send('Network.setCacheDisabled',{cacheDisabled:false})
  const gc=async label=>{
    await tab.send('HeapProfiler.collectGarbage')
    await wait(250)
    await tab.send('HeapProfiler.collectGarbage')
    const heap=await tab.send('Runtime.getHeapUsage')
    data.memory.push({label,heap,...await snapshot()})
    save()
  }
  const overview=async()=>{
    await run('document.querySelector(".grid-view-switch button:first-child").click();true')
    await wait(2200)
    await until('T11.stats().active===0&&T11.stats().resident===0',12000)
  }
  const walk=async()=>{
    await run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await wait(2100)
    await settle()
  }
  if(['legacy','split'].includes(mode)){
    for(let i=0;i<2;i++)for(const id of ['chilong-temple','node-6824090558','harbour-terminal']){
      await move(id)
      await settle()
      await costs()
      data.samples.push(await snapshot());save()
    }
  }
  const diagnostic=process.env.T11_DIAG==='1'
  if(mode==='bench'){
    const key=type=>tab.send('Input.dispatchKeyEvent',{type,key:'w',code:'KeyW',windowsVirtualKeyCode:87})
    const routes=['232294168:11','232294171:5','232300657:0']
    for(let round=0;round<(diagnostic?1:3);round++)for(const route of routes){
      const points=await call(id=>{
        const r=gen.structure.segments.find(r=>r.id===id)
        const p=i=>r.a.map((x,j)=>x+(r.b[j]-x)*i/100)
        let lo=0,hi=0,n=0
        for(let i=0;i<=100;i++){
          if(sc.gridBlockReason(p(i)))n=i+1
          else if(i-n>hi-lo){lo=n;hi=i}
        }
        const [a,b]=[p(lo+3),p(hi-3)]
        sc.resetMovement()
        sc.cameraYaw=sc.followYaw=Math.atan2(a[0]-b[0],b[1]-a[1])
        return [a,b,sc.debugPlaceGridPlayer(...a)]
      },route)
      assert.equal(points[2],'PLACED')
      await settle()
      const before=await snapshot()
      if(diagnostic)await run(`(()=>{
        window.slow=[]
        window.obs=new PerformanceObserver(list=>slow.push(...list.getEntries().map(f=>({
          duration:f.duration,blocking:f.blockingDuration,scripts:f.scripts.map(s=>[
            s.duration,s.invoker,s.sourceFunctionName,s.sourceURL.split('?')[0].split('/').pop()
          ])
        }))))
        obs.observe({type:'long-animation-frame'})
        return true
      })()`)
      let frames
      await key('rawKeyDown')
      try{
        frames=await call(async ([a,b])=>{
          const f=[],start=performance.now()
          let prev=start,dest=b,stuck=0,px=sc.player.position.x,pz=sc.player.position.z
          while(prev-start<60000){
            await new Promise(requestAnimationFrame)
            const now=performance.now(),{x,y,z}=sc.player.position,r=sc.renderer.info.render
            const dist=Math.hypot(x-px,z-pz)
            stuck=dist<.0001?stuck+1:0
            f.push([+(now-prev).toFixed(3),+x.toFixed(3),+y.toFixed(3),+z.toFixed(3),sc.animationState,r.calls,r.triangles])
            if(Math.hypot(dest[0]-x,dest[1]+z)<.6||stuck>20){
              dest=dest===b?a:b
              sc.cameraYaw=sc.followYaw=Math.atan2(x-dest[0],dest[1]+z)
              stuck=0
            }
            prev=now;px=x;pz=z
          }
          return f
        },points)
      }finally{await key('keyUp')}
      const file=route.replace(':','-')+'-'+round+'.json'
      fs.writeFileSync(dir+file,JSON.stringify(frames))
      const times=frames.map(f=>f[0]).sort((a,b)=>a-b)
      const q=p=>times[Math.ceil(times.length*p)-1],avg=a=>a.reduce((s,n)=>s+n,0)/a.length
      const result={file,before,after:await snapshot(),points,seconds:times.length*avg(times)/1000,
        fps:1000/avg(times),low:1000/avg(times.slice(-Math.ceil(times.length*.01))),mean:avg(times),
        p95:q(.95),p99:q(.99),max:q(1),calls:avg(frames.map(f=>f[5])),triangles:avg(frames.map(f=>f[6])),
        walkFrames:frames.filter(f=>f[4]==='walk').length,count:times.length}
      if(diagnostic)result.longFrames=await run('obs.disconnect();slow')
      data.samples.push(result);save()
      console.log(file,result.fps,result.low,result.p99,result.walkFrames)
      await capture(file.slice(0,-5))
    }
  }
  if(mode==='memory'){
    for(let i=0;i<(diagnostic?6:16);i++){
      for(const id of ['chilong-temple','node-6824090558','harbour-terminal']){
        assert.equal(await move(id),'PLACED')
        if(i%2===0&&id!=='harbour-terminal')await wait(85)
        else await settle()
      }
      await gc('port-'+i)
      await overview()
      await gc('far-'+i)
      if(diagnostic&&i===1)await tab.send('HeapProfiler.startSampling',{samplingInterval:8192})
      if(diagnostic&&i>=3){
        const {profile}=await tab.send(i===5?'HeapProfiler.stopSampling':'HeapProfiler.getSamplingProfile')
        const retained=[]
        function visit(n,path){
          const f=n.callFrame
          const next=[...path,[f.functionName,f.url.split('?')[0].split('/').pop()?.slice(0,70),f.lineNumber+1]]
          if(n.selfSize)retained.push([n.selfSize,next.slice(-6)])
          n.children.forEach(c=>visit(c,next))
        }
        visit(profile.head,[])
        writeJSON(dir+'retained-'+i+'.json',retained.sort((a,b)=>b[0]-a[0]))
      }
      if(i===0)await capture('overview')
      console.log(i,data.memory.at(-1).tile)
      assert.equal(data.memory.at(-1).tile.textures,0)
      assert.equal(data.memory.at(-1).tile.duplicates,0)
      await walk()
    }
  }
  data.end=await snapshot()
  await run('window.gen=null;window.T11=null;document.querySelector(".grid-scene-back").click();true')
  await until('!sc.islandGeneration',30000)
  await wait(1300)
  data.exit=await run('({...sc.renderer.info.memory,programs:sc.renderer.info.programs.length})')
}finally{save();await tab.close()}
