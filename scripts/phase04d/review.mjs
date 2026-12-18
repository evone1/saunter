// Developer-only CDP tab. Never imported by the game.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
import {POSES} from '../phase04b/poses.mjs'
const [label,mode='views']=process.argv.slice(2)
assert(/^[a-z0-9_-]+$/i.test(label??'')&&['views','owners'].includes(mode))
assert(process.env.SAUNTER_CDP_PORT==='9253')
const dir='artifacts/phase04d/'+label+'/'+mode+'/'
assert(!fs.existsSync(dir),'Use a new label to preserve evidence')
const url='http://127.0.0.1:5183/?phase04b=tile&phase04c-stream=on&phase04e=on'
const t=await openTab({width:1440,height:900})
const {run,until}=t
const out={label,url,mode,errors:t.errors,records:{}}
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
  await run('sc.resetMovement();sc.debugPlaceGridPlayer(639,615);true')
  await wait(2000)
  await until('sc.islandGeneration.streaming.progress().settled',120000)
  const setup=await run('('+function(){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,r=sc.renderer,c=sc.camera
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
    window.captureReview=({cam,tgt,fov,overview=false,absolute=false},mode)=>{
      const pos=([x,n,y])=>[x,(absolute?0:g.height(x,n))+y,-n]
      c.position.fromArray(pos(cam));c.lookAt(...pos(tgt));c.fov=fov
      c.updateProjectionMatrix();c.updateMatrixWorld(true)
      g.update(18,c,overview)
      const swapped=[],counts={}
      try{
        if(mode)g.root.traverseVisible(o=>{
          if(!o.isMesh||Array.isArray(o.material))return
          const color=debug(mode,o)
          if(!color)return
          counts[color]=(counts[color]||0)+1
          swapped.push([o,o.material])
          o.material=new Standard({color:0,emissive:color,toneMapped:false,fog:false,side:o.material.side})
        })
        r.render(sc.scene,c)
        return {jpg:r.domElement.toDataURL('image/jpeg',.94),position:c.position.toArray(),
          quaternion:c.quaternion.toArray(),fov:c.fov,near:c.near,far:c.far,calls:r.info.render.calls,
          triangles:r.info.render.triangles,counts,materials,overview,phase:18,
          lod:groups.children.filter(o=>o.visible).map(o=>[o.name,o.userData.lod?.near,o.userData.lod?.mid])}
      }finally{for(const [o,m] of swapped){o.material.dispose();o.material=m}}
    }
    return {lights,quality:g.oceanStats().quality,exposure:r.toneMappingExposure,tone:r.toneMapping,
      space:r.outputColorSpace,shadows:r.shadowMap.enabled,resolution:[r.domElement.width,r.domElement.height],
      fog:sc.scene.fog?.toJSON(),terrain:g.surfaceAudit.terrain}
  }.toString()+')()')
  save('setup',setup)
  assert.equal(setup.quality,'balanced')
  assert.deepEqual(setup.resolution,[1440,900])
  const poses={
    pavilion:{cam:[647,626,5],tgt:[632,596,3.8],fov:50},
    front:{cam:[638,605,3],tgt:[632,596,4],fov:58},
    side:POSES['temple-side'],street:POSES['street-third'],row:POSES['row-variants'],
    residential:POSES['street-edge'],distance:POSES.roofline,
    port:{cam:[592,809,11.24],tgt:[570,820,0],fov:52,absolute:true},
    coast:{cam:[778,812,24],tgt:[595,837,0],fov:48,absolute:true},
    overview:{cam:[900,100,1080],tgt:[500,500,0],fov:55,absolute:true,overview:true}
  }
  for(const [id,pose] of Object.entries(poses)){
    const modes=id==='distance'?['','layers','lod','batches']:id==='overview'?['','layers','lod']:['']
    for(const view of modes){
      if(id==='overview'&&!view){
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
      fs.writeFileSync(dir+name+'.jpg',Buffer.from(jpg.split(',')[1],'base64'))
      save(name,{pose,...info})
    }
  }
}
