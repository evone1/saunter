import {enter} from './benchmark-f.mjs'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
const root='artifacts/phase04c/04c-f-final/g3/lod/'
const t=await openTab()
try{
  const load=await enter(t,true,'?phase04b=tile&phase04c-stream=on&phase04e=on')
  await t.run('sc.debugPlaceGridPlayer(639,615);sc.resetMovement();true')
  await wait(1500)
  await t.until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
  const series=await t.run('('+function(){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,c=sc.camera,r=sc.renderer
    sc.player.visible=false
    c.fov=20;c.updateProjectionMatrix()
    const groups=g.root.getObjectByName('SceneChunk detail').children.filter(o=>o.visible&&o.userData.setLod)
    const frame=(d,forced)=>{
      c.position.set(600+.8*d,g.height(600,624)+6+.2*d,-624-.6*d)
      c.lookAt(600,g.height(600,624)+6,-624);c.updateMatrixWorld(true)
      g.update(18,c,false)
      if(forced)for(const o of groups)o.userData.setLod(...forced)
      r.render(sc.scene,c)
      return {d,position:c.position.toArray(),q:c.quaternion.toArray(),calls:r.info.render.calls,
        groups:groups.map(o=>[o.name,o.userData.lod.near,o.userData.lod.mid,o.userData.lod.switches])}
    }
    window.lodFrame=frame
    const series=[]
    for(const d of [35,38,39,40,41,42,44,46,48,49,50,52,54,56,60,70,80,79,70,60,50,48,46,44,42,40,38,35])series.push(frame(d))
    return series
  }.toString()+')()')
  const paired={}
  for(const d of [40,60,80]){
    for(const [label,viewer] of Object.entries({near:[600,624],mid:[1e6,1e6]})){
      const key=label+d
      paired[key]=await t.run('lodFrame('+d+','+JSON.stringify(viewer)+')')
      await t.capture(root+key+'.jpg')
    }
  }
  writeJSON(root+'poses.json',{load,series,paired,errors:t.errors})
}finally{await t.close()}
