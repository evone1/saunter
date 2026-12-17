import {enter} from './benchmark-f.mjs'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const root='artifacts/phase04c/04c-f-final/release/'+(process.argv[2]?process.argv[2]+'/':'')
const mask=JSON.parse(fs.readFileSync('data-src/phase04/textures/lod-trim-contract-v3.json')).atlases.mask
const t=await openTab()
try{
  const load=await enter(t,true,'?phase04b=tile&phase04c-stream=on&phase04e=on'+(process.argv[2]?.startsWith('image')?'&g3-buffer=off':''))
  await t.run('sc.debugPlaceGridPlayer(639,615);sc.resetMovement();true')
  await wait(1500)
  await t.until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
  const info=await t.run('('+function setup(mask){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,r=sc.renderer,gl=r.getContext()
    const cards=g.root.getObjectByName('SceneChunk detail').children.flatMap(o=>o.children.filter(m=>m.name==='ironwork'))
    const maps=[...new Set(g.root.getObjectByName('SceneChunk detail').children.flatMap(o=>o.children.map(m=>m.material.map?.name).filter(n=>n?.startsWith('p04-'))))]
    const mat=cards[0].material,map=mat.map
    if(map.name!==mask.assetId)throw Error(map.name)
    const tex=r.properties.get(map).__webglTexture
    const fb=gl.createFramebuffer(),levels=[]
    gl.bindTexture(gl.TEXTURE_2D,tex)
    const immutable=gl.getTexParameter(gl.TEXTURE_2D,gl.TEXTURE_IMMUTABLE_LEVELS)
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    for(let i=0;i<=6;i++){
      const w=2048>>i,data=new Uint8Array(w*w*4)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,i)
      const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
      gl.readPixels(0,0,w,w,gl.RGBA,gl.UNSIGNED_BYTE,data)
      const coverage={},alphaStd={}
      for(const cell of mask.cells){
        const [x,y,width,height]=cell.contentPx.map(v=>Math.round(v/(1<<i)))
        let n=0,total=0,sq=0
        for(let j=y;j<y+height;j++)for(let k=x;k<x+width;k++){
          const v=data[((w-j-1)*w+k)*4+3]/255
          total+=v;sq+=v*v
          if(v>=mat.alphaTest)n++
        }
        alphaStd[cell.id]=Math.sqrt(Math.max(0,sq/(width*height)-(total/(width*height))**2))
        coverage[cell.id]=n/(width*height)
      }
      levels.push({i,complete,coverage,alphaStd,error:gl.getError()})
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);r.resetState()
    const c=sc.camera
    c.position.set(0,0,0);c.lookAt(0,0,-1);c.fov=35;c.updateProjectionMatrix()
    c.layers.set(28);sc.scene.fog=null
    sc.scene.children.filter(o=>o.isLight).forEach(o=>o.layers.enable(28))
    const material=mat.clone(),mesh=cards[0].clone(false)
    mesh.layers.set(28);mesh.material=material;mesh.castShadow=false;mesh.receiveShadow=false
    mesh.geometry=mesh.geometry.clone();mesh.geometry.setIndex(null);mesh.geometry.setDrawRange(0,6)
    sc.scene.add(mesh)
    window.drawPanel=(id,depth,cut=true)=>{
      const [u,v,U,V]=mask.cells.find(x=>x.id===id).uv
      const geo=mesh.geometry,h=.7,w=h*(U-u)/(V-v)
      const a=geo.attributes
      const corners=[[-w,-h,u,v],[w,-h,U,v],[w,h,U,V],[-w,h,u,V]]
      ;[0,1,2,0,2,3].forEach((p,i)=>{
        const [x,y,l,b]=corners[p]
        a.position.setXYZ(i,x,y,-depth);a.normal.setXYZ(i,0,0,1)
        a.color.setXYZ(i,1,1,1);a.uv.setXY(i,l,b)
      })
      for(const attr of Object.values(a))attr.needsUpdate=true
      mesh.frustumCulled=false
      material.alphaTest=cut?mat.alphaTest:0
      r.render(sc.scene,c)
    }
    window.renderPanel=()=>r.render(sc.scene,c)
    return {maps,slices:cards[0].parent.children.map(x=>x.material.map?.userData.uploadSlices).filter(Boolean),uploads:performance.getEntriesByType('measure').filter(x=>x.name.startsWith('saunter:upload:')).map(x=>[x.name,x.duration]),levels,immutable,aa:gl.getContextAttributes().antialias,cut:mat.alphaTest,cards:cards.length,materials:new Set(cards.map(m=>m.material)).size,
      requests:performance.getEntriesByType('resource').filter(x=>x.name.includes(mask.assetId)).length}
  }.toString()+')('+JSON.stringify(mask)+')')
  writeJSON(root+'mask.json',{load,info,errors:t.errors})
  assert(info.levels.every(x=>x.complete&&!x.error)&&info.materials===1&&info.requests===1)
  for(const id of ['grille-hbar','grille-floral','beam-painted','ridge-swallowtail']){
    await t.run("drawPanel('"+id+"',"+(id==='ridge-swallowtail'?6:4)+");true")
    await t.capture(root+id+'.jpg')
  }
  const timings=await t.run('('+async function(){
    const gl=sc.renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if(!ext)return null
    const rows=[]
    for(const cut of [false,true,true,false,false,true]){
      drawPanel('beam-painted',4,cut)
      for(let i=0;i<8;i++)renderPanel()
      const q=gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      for(let i=0;i<40;i++)renderPanel()
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await new Promise(requestAnimationFrame)
      rows.push({cut,ms:gl.getQueryParameter(q,gl.QUERY_RESULT)/4e7,disjoint:gl.getParameter(ext.GPU_DISJOINT_EXT)})
      gl.deleteQuery(q)
    }
    return rows
  }.toString()+')()')
  writeJSON(root+'mask.json',{load,info,timings,errors:t.errors})
  console.log(info.immutable,info.aa,info.cards,timings)
}finally{await t.close()}
