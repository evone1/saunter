// Developer-only CDP tab. Never imported by the game.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
import {POSES} from '../phase04b/poses.mjs'
const [label,mode='views',variant='baseline']=process.argv.slice(2)
assert(/^[a-z0-9_-]+$/i.test(label??'')&&['views','owners','pilot'].includes(mode))
assert(process.env.SAUNTER_CDP_PORT==='9253')
const dir='artifacts/phase04d/'+label+'/'+mode+'/'
assert(!fs.existsSync(dir),'Use a new label to preserve evidence')
assert(['baseline','pilot'].includes(variant))
const url='http://127.0.0.1:5183/?phase04b=tile&phase04c-stream=on&phase04e=on'+(variant==='pilot'?'&phase04d=pilot':'')
const contract=JSON.parse(fs.readFileSync('data-src/phase04d/pilot/cameras.json')).poses
const pilot=mode==='pilot'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const out={label,url,mode,commit:git('rev-parse','HEAD'),runtimeTree:git('rev-parse','HEAD:src'),
  runtimeChanges:git('status','--porcelain','--','src','public','data-src'),records:{}}
const t=await openTab({width:1440,height:900})
const {run,until}=t
out.errors=t.errors
function save(key,value){
  out.records[key]=value
  writeJSON(dir+'review.json',out)
  console.log(key)
}
async function enter(early=false,reef=false){
  await run("app.enterGridById('"+(reef?'3826-E184000-N2469000':'3826-E186000-N2472000')+"');true")
  await until("window.__saunterLoad?.status==='ready'&&!!sc.islandGeneration?.streaming&&!!document.querySelector('.grid-view-switch')",180000)
  await run("document.querySelector('.grid-view-switch button:last-child').click();true")
  if(early){await wait(3500);return}
  await until("!!sc.player&&!!window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled",180000)
}
async function owners(){
  await run('('+function(){
    let sample
    sc.scene.traverse(o=>{if(o.geometry)sample=o.geometry})
    let p=sample
    while(!Object.hasOwn(p,'setAttribute'))p=Object.getPrototypeOf(p)
    const add=p.addEventListener,live=new Map()
    const register=g=>{
      if(live.has(g.id))return
      live.set(g.id,{ref:new WeakRef(g),type:g.type,count:g.attributes.position?.count})
      add.call(g,'dispose',()=>live.delete(g.id))
    }
    p.addEventListener=function(type,fn){
      if(type==='dispose'&&fn.name.includes('onGeometryDispose'))register(this)
      return add.call(this,type,fn)
    }
    window.inventory=()=>{
      sc.scene.traverse(o=>{
        const g=o.geometry
        if(!g)return
        if(g._listeners?.dispose?.some(f=>f.name.includes('onGeometryDispose')))register(g)
        if(!live.has(g.id))return
        const names=[]
        for(let a=o;a;a=a.parent)if(a.name)names.unshift(a.name)
        live.get(g.id).owner=names.join('/')||o.type
      })
      return {memory:{...sc.renderer.info.memory},cache:sc.debugResidency(),
        geometries:[...live].map(([id,{ref,...v}])=>({id,...v,alive:!!ref.deref()}))}
    }
    return true
  }.toString()+')()')
  save('home',await run('inventory()'))
  for(let i=1;i<=3;i++){
    await enter(i===1,i===3)
    if(i===2){
      await run('sc.debugPlaceGridPlayer(639,615);true')
      await wait(1800)
      await until('sc.islandGeneration.streaming.progress().settled',120000)
    }
    save('active'+i,await run('inventory()'))
    if(i===2){
      await run("document.querySelector('.grid-view-switch button:first-child').click();true")
      await wait(4200)
      save('overview',await run('inventory()'))
    }
    await run("document.querySelector('.grid-scene-back').click();true")
    await until('!sc.islandGeneration',20000)
    await wait(3000)
    await t.send('HeapProfiler.collectGarbage')
    save('exit'+i,await run('inventory()'))
  }
  await run('sc.debugResidency(true)')
  await wait(3000)
  await t.send('HeapProfiler.collectGarbage')
  save('purge',await run('inventory()'))
}
try{
  await t.navigate(url)
  await wait(2000)
  if(mode==='owners')await owners()
  else await views()
  if(t.errors.length){console.error(t.errors.length,'browser errors recorded');process.exitCode=1}
}finally{writeJSON(dir+'review.json',out);await t.close()}
async function views(){
  await enter()
  if(pilot){
    if(out.runtimeChanges)console.warn('Diagnostic only: uncommitted runtime')
    const placement=await run('('+function(p){
      sc.resetMovement()
      const angle=p.facingBearingDeg*Math.PI/180
      sc.cameraYaw=sc.followYaw=-angle
      sc.player.rotation.y=sc.targetPlayerYaw=Math.PI-angle
      sc.cameraDistance=p.cameraDistanceM
      sc.camera.fov=p.fovDeg
      sc.camera.updateProjectionMatrix()
      return {original:sc.debugPlaceGridPlayer(...p.positionLocal),actual:p.positionLocal}
    }.toString()+')('+JSON.stringify(contract.C1)+')')
    save('placement',placement)
    assert.equal(placement.original,'PLACED')
  }else await run('sc.resetMovement();sc.debugPlaceGridPlayer(639,615);true')
  await wait(2000)
  await until('sc.islandGeneration.streaming.progress().settled',120000)
  if(pilot)await until('Math.abs(sc.followYaw-sc.cameraYaw)<1e-7',10000)
  const setup=await run('('+function(isPilot){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,r=sc.renderer,c=sc.camera
    if(isPilot)sc.updateFollowCamera(0)
    sc.player.visible=false
    const lights=[],materials={},groups=g.root.getObjectByName('SceneChunk detail')
    let Standard
    sc.scene.traverse(o=>{
      if(o.isLight)lights.push({name:o.type,rgb:o.color.getHexString(),power:o.intensity,
        pos:o.position.toArray(),ground:o.groundColor?.getHexString(),target:o.target?.position.toArray(),
        shadow:o.castShadow,size:o.shadow?.mapSize.toArray(),bias:o.shadow?.bias})
      if(o.material?.type==='MeshStandardMaterial')Standard=o.material.constructor
    })
    const debug=(mode,o)=>{
      const name=o.name||'',p=o.parent?.name
      const detail=p?.startsWith('Detail '),mass=p==='SceneChunk massing'
      if(mode==='layers'){
        if(name.startsWith('DEM surface'))return '#a7c578'
        if(name.startsWith('Joined GIS road'))return '#e2813d'
        if(name.startsWith('Living surfaces'))return '#b39aea'
        if(name.startsWith('Inferred'))return '#ffda47'
        if(/grass|meadow|palm|tree|shrub|vine|plant/i.test(name))return '#00eab1'
      }
      if(mode==='lod'){
        if(mass)return '#fd735d'
        if(detail)return o.parent.userData.lod.mid===0?'#00cfa6':o.parent.userData.lod.near===0?'#619dff':'#ffc440'
      }
      if(mode==='batches'&&detail){
        const key=name||'unnamed'
        let hash=0
        for(const ch of key)hash=(hash*31+ch.charCodeAt(0))>>>0
        return materials[key]='#'+((hash*2654435761>>>0)&0xffffff).toString(16).padStart(6,'0')
      }
    }
    const gl=r.getContext(),gpu=gl.getExtension('WEBGL_debug_renderer_info')
    window.captureReview=({cam,tgt,fov,overview=false,absolute=false,live=false,ortho=false,actor=false},mode)=>{
      const camera=ortho?sc.scene.children.find(o=>o.isDirectionalLight).shadow.camera.clone():c
      const oldSize=[r.domElement.width,r.domElement.height],oldDpr=r.getPixelRatio()
      const hidden=[]
      const block=g.pilotBlock
      const pass={classes:1,evidence:2,ids:3,visible:4}[mode]
      if(pass){
        if(!block)throw Error('No active 04D surface')
        block.mode.value=pass
        block.mesh.material.depthTest=pass===4
        block.mesh.renderOrder=9999
      }
      sc.player.visible=actor
      if(ortho){
        Object.assign(camera,{left:-50,right:50,bottom:-50,top:50,near:.1,far:500,zoom:1})
        camera.up.set(0,0,-1)
        r.setDrawingBufferSize(1000,1000,1)
        g.root.traverseVisible(o=>{
          if(o.isMesh&&o!==block?.mesh&&!/^(DEM surface|Joined GIS road|Living surfaces|Inferred low entry|Phase 03D road wear)/.test(o.name)){
            hidden.push(o);o.visible=false
          }
        })
      }
      const pos=([x,n,y])=>[x,(absolute?0:g.height(x,n))+y,-n]
      if(!live){
        camera.position.fromArray(pos(cam));camera.lookAt(...pos(tgt))
        if(!ortho)camera.fov=fov
      }
      camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
      if(!ortho)g.update(18,camera,overview)
      const swapped=[],counts={}
      try{
        if(pass===4)g.root.traverseVisible(o=>{
          if(!o.isMesh||o===block.mesh)return
          const id=o.name.startsWith('DEM surface')?254:o.name.startsWith('Joined GIS road')?3:253
          const m=new Standard({side:o.material.side})
          const original=o.material
          m.customProgramCacheKey=()=>String(id)+original.customProgramCacheKey()
          m.onBeforeCompile=(s,renderer)=>{
            if(o.name.startsWith('Living surfaces / '))original.onBeforeCompile(s,renderer)
            s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',
              'gl_FragColor=vec4('+id+'.0/255.,0.,0.,1.);return;')
          }
          swapped.push([o,o.material])
          o.material=m
        })
        if(mode&&!pass)g.root.traverseVisible(o=>{
          if(!o.isMesh||Array.isArray(o.material))return
          const color=debug(mode,o)
          if(!color)return
          counts[color]=(counts[color]||0)+1
          swapped.push([o,o.material])
          o.material=new Standard({color:0,emissive:color,toneMapped:false,fog:false,side:o.material.side})
        })
        r.render(sc.scene,camera)
        return {jpg:r.domElement.toDataURL((mode==='ids'||mode==='visible')?'image/png':'image/jpeg',.94),position:camera.position.toArray(),
          resolution:[r.domElement.width,r.domElement.height],projection:camera.projectionMatrix.toArray(),
          actor:actor?sc.player.position.toArray():null,angle:actor?sc.cameraYaw:null,distance:actor?sc.cameraDistance:null,
          quaternion:camera.quaternion.toArray(),fov:camera.fov??null,near:camera.near,far:camera.far,calls:r.info.render.calls,
          triangles:r.info.render.triangles,counts,materials,overview,phase:18,
          lod:groups.children.filter(o=>o.visible).map(o=>[o.name,o.userData.lod?.near,o.userData.lod?.mid])}
      }finally{
        if(pass){block.mode.value=0;block.mesh.material.depthTest=true;block.mesh.renderOrder=0}
        for(const [o,m] of swapped){o.material.dispose();o.material=m}
        for(const o of hidden)o.visible=true
        if(ortho)r.setDrawingBufferSize(oldSize[0]/oldDpr,oldSize[1]/oldDpr,oldDpr)
        sc.player.visible=false
      }
    }
    const block=g.pilotBlock
    const props=[]
    g.root.traverse(o=>{if(o.userData.placementProvenance?.some(x=>x.sourceId?.startsWith('04d/')))props.push([o.name,o.count])})
    return {pilot:block&&{modules:block.modules,usage:block.usage,life:block.life,context:block.context,extras:block.extras,props,
      overlay:block.mesh.geometry.attributes.position.count/3,strips:block.track.geometry.attributes.position.count/3},
      gpu:gpu&&gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL),dpr:devicePixelRatio,
      rendererDpr:r.getPixelRatio(),timeSeconds:18,lights,quality:g.oceanStats().quality,exposure:r.toneMappingExposure,tone:r.toneMapping,
      space:r.outputColorSpace,shadows:r.shadowMap.enabled,resolution:[r.domElement.width,r.domElement.height],
      fog:sc.scene.fog?.toJSON(),terrain:g.surfaceAudit.terrain}
  }.toString()+')('+pilot+')')
  save('setup',setup)
  assert.equal(setup.quality,'balanced')
  assert.deepEqual(setup.resolution,[1440,900])
  const poses=pilot?await pilotViews():{
    pavilion:{cam:[647,626,5],tgt:[632,596,3.8],fov:50},
    front:{cam:[638,605,3],tgt:[632,596,4],fov:58},
    side:POSES['temple-side'],street:POSES['street-third'],row:POSES['row-variants'],
    residential:POSES['street-edge'],distance:POSES.roofline,
    port:{cam:[592,809,11.24],tgt:[570,820,0],fov:52,absolute:true},
    coast:{cam:[778,812,24],tgt:[595,837,0],fov:48,absolute:true},
    overview:{cam:[900,100,1080],tgt:[500,500,0],fov:55,absolute:true,overview:true}
  }
  async function supplements(){
    const {life}=setup.pilot
    const close=life.find(p=>p.id==='plastic-stool-v2')??life[0]
    const extra={entrance:{cam:[638,605,2.4],tgt:[632,596,2],fov:62},
      residence:{cam:[652,544,1.75],tgt:[657,539.5,4.2],fov:66}}
    if(close){
      const {x,n,y}=close
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2
        extra['object'+i]={cam:[x+.85*Math.sin(a),n+.85*Math.cos(a),y+.87],tgt:[x,n,y+.25],absolute:true,fov:53}
      }
    }
    for(const [name,pose] of Object.entries(extra)){
      const {jpg,...info}=await run('captureReview('+JSON.stringify(pose)+',"")')
      fs.writeFileSync(dir+name+'.jpg',Buffer.from(jpg.split(',').pop(),'base64'))
      writeJSON(dir+name+'.json',{pose,...info})
    }
  }
  for(const [id,pose] of Object.entries(poses)){
    const modes=id==='C6'?(variant==='pilot'?['','layers','classes','evidence','ids','visible']:['','layers']):id==='distance'?['','layers','lod','batches']:id==='overview'?['','layers','lod']:['']
    for(const view of modes){
      if((id==='overview'||id==='C5')&&!view){
        await run("document.querySelector('.grid-view-switch button:first-child').click();true")
        await wait(150)
        await run('sc.animate();true')
        await wait(3800)
        await until('sc.islandGeneration.streaming.progress().settled',120000)
        save('overviewSettings',await run('('+function(){
          cancelAnimationFrame(sc.frame)
          const lights=[]
          sc.scene.traverse(o=>{if(o.isLight)lights.push([o.type,o.position.toArray(),o.intensity,o.target?.position.toArray()])})
          return {fog:sc.scene.fog?.toJSON(),lights,autoPosition:sc.camera.position.toArray(),exposure:sc.renderer.toneMappingExposure}
        }.toString()+')()'))
      }
      const name=id+(view?'-'+view:'')
      const {jpg,...info}=await run('captureReview('+JSON.stringify(pose)+','+JSON.stringify(view)+')')
      fs.writeFileSync(dir+name+((view==='ids'||view==='visible')?'.png':'.jpg'),Buffer.from(jpg.split(',')[1],'base64'))
      save(name,{pose,...info})
      if(id==='C1'&&variant==='pilot')await supplements()
    }
  }
}

async function pilotViews(){
  const {C2,C3,C4,C6,C7}=contract
  const bounds=C6.boundsEPSG3826
  const [w,s,e,n]=bounds
  assert.equal(e-w,100);assert.equal(n-s,100);assert.equal(C6.pixelM,.1)
  const x=(w+e)/2-186000,z=(s+n)/2-2472000
  const local=([E,N])=>[E-186000,N-2472000]
  const at=async p=>{
    const eye=local(p.eyeEPSG3826),target=local(p.targetEPSG3826)
    const h=await run('sc.islandGeneration.height('+eye.join(',')+')')
    return {cam:[...eye,h+p.eyeM],tgt:[...target,h+(p.targetHeightM??p.eyeM)],absolute:true,fov:p.fovDeg,
      featureId:p.featureId,edge:p.edge,referenceOnly:p.referenceOnly}
  }
  return {C1:{live:true,actor:true},C2:await at(C2),C3:await at(C3),C4:await at(C4),C7:await at(C7),
    C6:{cam:[x,z,200],tgt:[x,z,0],bounds,ortho:true,absolute:true},C5:{live:true,overview:true}}
}
