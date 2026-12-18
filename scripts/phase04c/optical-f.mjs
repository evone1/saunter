import {enter} from './benchmark-f.mjs'
import {openTab,writeJSON} from '../phase04a/cdp.mjs'
import fs from 'node:fs'
const root='artifacts/phase04c/04c-f-final/release/optical/'
fs.mkdirSync(root,{recursive:true})
const cells=JSON.parse(fs.readFileSync('data-src/phase04/textures/lod-trim-contract-v3.json')).atlases.window.cells
const t=await openTab()
try{
  await enter(t,true,'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run('sc.debugPlaceGridPlayer(639,615);sc.resetMovement();true')
  await t.until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
  const setup=await t.run('('+function(cells){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,c=sc.camera,r=sc.renderer,gl=r.getContext()
    sc.player.visible=false
    c.fov=20;c.updateProjectionMatrix()
    const groups=g.root.getObjectByName('SceneChunk detail').children.filter(o=>o.visible&&o.userData.setLod)
    const mats=new Set(),usage={}
    for(const o of groups)o.traverse(x=>{
      if(x.name==='window'||x.name==='window-framed')mats.add(x.material)
      if(x.name!=='window-framed')return
      const uv=x.geometry.attributes.uv
      for(let i=0;i<uv.count;i++){
        const u=uv.getX(i),v=uv.getY(i)
        const id=cells.find(({uv:[l,b,h,t]})=>l<=u+1e-6&&u<=h+1e-6&&b<=v+1e-6&&v<=t+1e-6)?.id??'unknown'
        usage[id]=(usage[id]||0)+1
      }
    })
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d')
    function take(){
      r.render(sc.scene,c)
      ctx.drawImage(r.domElement,0,0)
      return ctx.getImageData(0,0,w,h)
    }
    window.optical=(d,mid)=>{
      c.position.set(600+.8*d,g.height(600,624)+6+.2*d,-624-.6*d)
      c.lookAt(600,g.height(600,624)+6,-624);c.updateMatrixWorld(true)
      g.update(18,c,false)
      for(const o of groups)o.userData.setLod(...(mid?[1e6,1e6]:[600,624]))
      const a=take(),png=canvas.toDataURL()
      const colors=[...mats].map(m=>m.color.clone())
      for(const m of mats)m.color.setScalar(0)
      const b=take()
      ;[...mats].forEach((m,i)=>m.color.copy(colors[i]))
      const ids=[]
      for(let j=0;j<a.data.length;j+=4){
        const delta=a.data[j]+a.data[j+1]+a.data[j+2]-b.data[j]-b.data[j+1]-b.data[j+2]
        if(delta>18)ids.push(j)
        b.data[j]=b.data[j+1]=b.data[j+2]=delta>18?255:0
      }
      ctx.putImageData(b,0,0)
      const mask=canvas.toDataURL(),luma=[]
      for(let i=0;i<16;i++){
        c.setViewOffset(w,h,(i%4)*.25,Math.floor(i/4)*.25,w,h)
        const {data}=take()
        let total=0
        for(const j of ids)total+=.2126*data[j]+.7152*data[j+1]+.0722*data[j+2]
        luma.push(total/ids.length)
      }
      c.clearViewOffset()
      return {png,mask,luma,pixels:ids.length}
    }
    return {w,h,usage,materials:mats.size}
  }.toString()+')('+JSON.stringify(cells)+')')
  const stats={}
  for(const d of [40,60,80,120])for(const label of ['near','mid']){
    const key=label+d
    const {png,mask,...meta}=await t.run('optical('+d+','+(label==='mid')+')')
    for(const [suffix,url] of Object.entries({png,mask}))fs.writeFileSync(root+key+'-'+suffix+'.png',Buffer.from(url.split(',')[1],'base64'))
    stats[key]=meta
    writeJSON(root+'stats.json',{setup,stats,errors:t.errors})
  }
}finally{await t.close()}
