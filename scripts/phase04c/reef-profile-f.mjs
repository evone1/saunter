import {enter} from './benchmark-f.mjs'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
const t=await openTab()
try{
  const load=await enter(t,true,'?phase04b=tile&phase04c-stream=on&phase04e=on','3826-E184000-N2469000')
  await t.run('sc.debugPlaceGridPlayer(657.6840784,745.115947);sc.resetMovement();true')
  await wait(1500)
  await t.until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
  const result=await t.run('('+async function(){
    cancelAnimationFrame(sc.frame)
    const g=sc.islandGeneration,r=sc.renderer,c=sc.camera,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const names={ocean:/^World-phase ocean/,reef:/^Phase 03E-4A reef relief|^Inferred reef shelf|^Phase 03D inferred reef shelf/,paving:/^Phase 04A paving/,trees:/^Phase 04A nearby-planting/,grass:/^Phase 04A meadow/}
    const groups={all:[]}
    for(const [key,re] of Object.entries(names)){
      groups[key]=[]
      g.root.traverse(o=>{if(re.test(o.name))groups[key].push(o)})
    }
    c.position.set(658,g.height(658,745)+4,-745);c.lookAt(686,0,-730);c.updateMatrixWorld(true)
    g.update(18,c,false)
    const rows=[]
    for(let round=0;round<3;round++){
      const keys=Object.keys(groups)
      if(round===1)keys.reverse()
      for(const omit of keys){
        const hidden=groups[omit].filter(x=>x.visible)
        for(const o of hidden)o.visible=false
        for(let i=0;i<5;i++)r.render(sc.scene,c)
        const q=gl.createQuery()
        gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
        const start=performance.now()
        for(let i=0;i<12;i++)r.render(sc.scene,c)
        const cpu=(performance.now()-start)/12
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await new Promise(requestAnimationFrame)
        rows.push({round,omit,hidden:hidden.map(o=>o.name),gpu:gl.getQueryParameter(q,gl.QUERY_RESULT)/12e6,
          disjoint:gl.getParameter(ext.GPU_DISJOINT_EXT),cpu,calls:r.info.render.calls,triangles:r.info.render.triangles})
        gl.deleteQuery(q)
        for(const o of hidden)o.visible=true
      }
    }
    r.render(sc.scene,c)
    return {rows,eye:c.position.toArray(),q:c.quaternion.toArray(),fov:c.fov,time:18}
  }.toString()+')()')
  writeJSON('artifacts/phase04c/04c-f-final/g3/reef-profile.json',{load,result,errors:t.errors})
  await t.capture('artifacts/phase04c/04c-f-final/g3/reef-profile.jpg')
}finally{await t.close()}
