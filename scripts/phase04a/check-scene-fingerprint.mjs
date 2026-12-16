// Builds tiles with the pre-04A source (artifacts/phase04a-baseline-source) and
// the current source in the same page, then compares a geometric fingerprint of
// the final scene: every mesh's vertex data, instance matrices, spawn and
// collision inputs. Usage: node scripts/phase04a/check-scene-fingerprint.mjs [tileId...]
import { openTab, BASE, writeJSON } from './cdp.mjs'
const all=['3826-E186000-N2472000','3826-E184000-N2469000','3826-E183000-N2469000','3826-E183000-N2470000','3826-E184000-N2470000','3826-E184000-N2471000','3826-E184000-N2472000','3826-E185000-N2470000','3826-E185000-N2471000','3826-E185000-N2472000','3826-E186000-N2471000']
const tiles=process.argv.slice(2).length?process.argv.slice(2):all
const t=await openTab()
await t.navigate(BASE)
const rows=[]
for(const id of tiles){
  const r=await t.run(`(async()=>{
    const models=app.sceneCanvas.$.setupState.sceneModels
    const fingerprint=async (url,hooks)=>{
      const mod=await import(url)
      const t0=performance.now()
      const s=await mod.loadIslandScene('${id}',models,'liu-qiu',hooks)
      if(s.finishDetails)await s.finishDetails()
      const ms=Math.round(performance.now()-t0)
      s.root.updateMatrixWorld(true)
      const groups=new Map()
      const sum=a=>{let x=0;for(let i=0;i<a.length;i++)x+=a[i]*((i%7)+1);return x}
      s.root.traverse(o=>{
        if(!o.isMesh&&!o.isLine&&!o.isPoints)return
        const p=o.geometry?.getAttribute?.('position')
        const parts=[o.type,p?.count??0,p?Math.round(sum(p.array)*100)/100:0,o.isInstancedMesh?o.count:1,o.isInstancedMesh?Math.round(sum(o.instanceMatrix.array.subarray(0,o.count*16))*100)/100:Math.round(sum(o.matrixWorld.elements)*1000)/1000]
        const k=o.name||'(unnamed)'
        if(!groups.has(k))groups.set(k,[])
        groups.get(k).push(parts.join('|'))
      })
      const meshes=Object.fromEntries([...groups].map(([k,v])=>[k,v.sort().join(';')]).sort())
      const out={ms,meshes,spawn:s.spawn.point.map(n=>+n.toFixed(6)),yaw:+s.spawn.yaw.toFixed(6),buildings:s.structure.buildings.length,
        collision:Math.round(sum(s.structure.buildings.flatMap(b=>b.collision.flat()))*1000)/1000,segments:s.structure.segments.length,
        surfaces:s.surfaces.length,obstacles:s.cameraObstacles.length,veg:JSON.stringify(s.vegetationStats?.()??s.vegetationStats??null).length}
      s.dispose()
      return out
    }
    const a=await fingerprint('/artifacts/phase04a-baseline-source/src/scene/islandScene.ts')
    const b=await fingerprint('/src/scene/islandScene.ts')
    const c=await fingerprint('/src/scene/islandScene.ts',{deferDetails:true,stage(){}})
    const keys=new Set([...Object.keys(a.meshes),...Object.keys(b.meshes)])
    const diff=[...keys].filter(k=>a.meshes[k]!==b.meshes[k]).map(k=>({name:k,before:(a.meshes[k]??'').slice(0,160),after:(b.meshes[k]??'').slice(0,160)}))
    const scalar=['spawn','yaw','buildings','collision','segments','surfaces','obstacles','veg'].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k])).map(k=>({k,before:a[k],after:b[k]}))
    const diffC=[...new Set([...Object.keys(a.meshes),...Object.keys(c.meshes)])].filter(k=>a.meshes[k]!==c.meshes[k]).map(k=>({name:k,before:(a.meshes[k]??'').slice(0,160),after:(c.meshes[k]??'').slice(0,160)}))
    return {tile:'${id}',meshGroups:keys.size,meshDiff:diff.length+diffC.length,diff:diff.slice(0,6),diffDeferred:diffC.slice(0,6),scalar,beforeMs:a.ms,afterMs:b.ms,deferredMs:c.ms}
  })()`)
  rows.push(r)
  console.log(r.tile,'groups',r.meshGroups,'meshDiff(inline+deferred)',r.meshDiff,'scalarDiff',r.scalar.length,'build ms',r.beforeMs,'->',r.afterMs,'deferred total',r.deferredMs)
  if(r.meshDiff||r.scalar.length)console.log(JSON.stringify({diff:r.diff,diffDeferred:r.diffDeferred,scalar:r.scalar},null,1).slice(0,2500))
}
writeJSON('artifacts/phase04a/scene-fingerprint.json',{date:new Date().toISOString(),rows,errors:t.errors})
await t.close()
process.exitCode=rows.some(r=>r.meshDiff||r.scalar.length)?1:0
