import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from './phase04a/cdp.mjs'
import {execFileSync} from 'node:child_process'
assert.equal(process.env.SAUNTER_CDP_PORT,'9254')
const [label,mode='temple']=process.argv.slice(2)
const dir='artifacts/phase04f-runtime/'+label+'/'
assert(/^[\w-]+$/.test(label)&&!fs.existsSync(dir))
const tab=await openTab({width:1440,height:900}),{run,until}=tab
const data={mode,errors:tab.errors,commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
const save=()=>writeJSON(dir+'audit.json',data)
const call=(fn,...args)=>run('('+fn.toString()+')(...'+JSON.stringify(args)+')')
const capture=name=>tab.capture(dir+name+'.jpg')
const path='http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on'+(mode==='base'?'':'&phase04f=v2&visit='+mode)
try{
  if(mode==='failure'){
    await tab.send('Network.enable')
    await tab.send('Network.setBlockedURLs',{urls:['*p04f-lingshan-main-lod1.glb*']})
  }
  await tab.navigate(path)
  await until('!!document.querySelector(".assistance-buttons")',30000)
  await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;app.enterGridById("3826-E186000-N2472000");true')
  await until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',150000)
  await run('document.querySelector(".grid-view-switch button:last-child").click();true')
  await until('!!sc.player&&sc.islandGeneration.detailsReady&&sc.islandGeneration.streaming.progress().settled',150000)
  await wait(1200)
  data.start=await call(()=>{
    window.gen=sc.islandGeneration
    const l=gen.landmarks,r=sc.renderer,gl=r.getContext()
    const original=[701953139,701953140,701953141]
    return {position:sc.player.position.toArray(),yaw:sc.cameraYaw,quality:new URLSearchParams(location.search).get('vegetation-quality')??'balanced',
      gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      size:[r.domElement.width,r.domElement.height],memory:r.info.memory,stream:gen.streaming.stats(),
      ownership:original.map(id=>[id,gen.structure.buildings.some(x=>x.id===id),gen.streaming.index.chunks.some(x=>x.buildings.includes('osm:way:'+id)),gen.collisionBuildings.some(x=>x.id===id)]),
      levels:l?.levels.map(x=>[x.id,x.node.position.toArray(),x.parts.map(s=>s.visible)]),
      probes:l&&[[0,34],[-1.775,23],[-1.775,19],[-1.775,16],[.7,16],[22.7,13],[19.5,-14.5],[24.8,-19.8],[23.9,-33.7],[0,0],[0,-45]].map(p=>{const q=l.world(...p);return [p,l.walk(...q),sc.gridBlockReason(q)]})}
  })
  console.log(JSON.stringify(data.start).slice(-670));save()
  const active=!['base','failure'].includes(mode)
  assert.equal(!!data.start.levels,active)
  assert(data.start.ownership.every(([,b,c,d])=>b===!active&&c===!active&&d))
  if(active){
    data.links=await call(()=>[[23.1,16.5,22.7,13],[19.5,-14.5,24.8,-19.8]].map(([x,f,u,v])=>
      Array.from({length:81},(_,i)=>{
        const p=gen.landmarks.world(x+(u-x)*i/80,f+(v-f)*i/80)
        return [gen.landmarks.walk(...p),sc.gridBlockReason(p)]
      })))
    save()
  }
  await capture('arrival')
  if(active){
    const routes=mode==='rock'?[[205,1046,219,1067,4200]]:[[-1.775,27,-1.775,15,7600],[.7,26,.7,14,6900],[23.1,16.5,19.5,-14.5,18000],[19.5,-14.5,24.8,-19.8,4450],[24.8,-19.8,23.9,-33.7,9300]]
    data.routes=[]
    for(const [i,path] of routes.entries()){
      const placed=await call(([x,n,u,v],rock)=>{
        const point=(a,b)=>rock?[a,b]:gen.landmarks.world(a,b)
        const [e,f]=point(x,n),[a,b]=point(u,v)
        sc.resetMovement()
        sc.cameraYaw=sc.followYaw=Math.atan2(e-a,b-f)
        return sc.debugPlaceGridPlayer(e,f)
      },path,mode==='rock')
      const rec={placed,path};data.routes.push(rec)
      if(placed!=='PLACED')continue
      await wait(800)
      const key=type=>tab.send('Input.dispatchKeyEvent',{type,key:'w',code:'KeyW',windowsVirtualKeyCode:87})
      await key('rawKeyDown')
      try{
        rec.steps=await call(async ms=>{
          const start=performance.now(),a=[]
          let prev=start
          while(prev-start<ms){
            await new Promise(requestAnimationFrame)
            const t=performance.now()
            a.push([t-prev,...sc.player.position.toArray(),sc.animationState,sc.renderer.info.render.calls,sc.renderer.info.render.triangles])
            prev=t
          }
          return a
        },path[4])
      }finally{await key('keyUp')}
      await capture('walk-'+i)
      console.log(i,rec.steps.at(-1))
      save()
    }
    assert(data.routes.every(r=>r.steps?.some(s=>s[4]==='walk')))
    await run('document.querySelector(".grid-view-switch button:first-child").click();true')
    await wait(4200)
    data.far=await run('gen.landmarks.levels.map(l=>l.parts.map(p=>p.visible))')
    assert(data.far.every(([a,b])=>!a&&b))
    await capture('overview')
    await run('document.querySelector(".grid-view-switch button:last-child").click();true')
    await wait(4000)
    await until('gen.streaming.progress().settled',60000)
  }
  if(mode!=='failure'){
    data.views={}
    await run('cancelAnimationFrame(sc.frame);sc.player.visible=false;true')
    for(const view of JSON.parse(fs.readFileSync('scripts/phase04f/preview-views.json'))){
      if(!['temple-plaza','near-steps','temple-air','near-route','rock-shore','rock-east','near-rock','near-lingxiao'].includes(view.name))continue
      if(mode==='rock'&&view.frame||mode==='temple'&&!view.frame)continue
      const {jpg,...stats}=await call(v=>{
        const c=sc.camera,r=sc.renderer
        function pos([x,n,h]){
          const e=v.frame?241.43+x*.7656+n*.6434:x
          return [e,h,-(v.frame?984.35-x*.6434+n*.7656:n)]
        }
        c.position.set(...pos(v.eye));c.lookAt(...pos(v.target));c.fov=v.fov;c.near=.1;c.updateProjectionMatrix();c.updateMatrixWorld()
        sc.sun.target.position.set(225,0,-1010);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.target.updateMatrixWorld()
        gen.update(18,c,false)
        r.render(sc.scene,c)
        return {calls:r.info.render.calls,triangles:r.info.render.triangles,levels:gen.landmarks?.levels.map(l=>l.near),jpg:r.domElement.toDataURL('image/jpeg',.94)}
      },view)
      fs.writeFileSync(dir+view.name+'.jpg',Buffer.from(jpg.split(',')[1],'base64'))
      data.views[view.name]={view,...stats}
    }
    await run('sc.player.visible=true;sc.animate();true')
  }
  data.expected=await call(()=>{
    const l=gen.landmarks
    window.released={}
    if(!l)return {}
    const totals={}
    for(const name of ['materials','textures','geometries']){
      totals[name]=l[name].size;released[name]=0
      for(const o of l[name])o.addEventListener('dispose',()=>released[name]++)
    }
    return totals
  })
  await run('window.gen=null;document.querySelector(".grid-scene-back").click();true')
  await until('!sc.islandGeneration',30000);await wait(2000)
  data.exit=await run('({released,memory:sc.renderer.info.memory})')
  assert.deepEqual(data.expected,data.exit.released)
}finally{save();await tab.close()}
