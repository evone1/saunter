import fs from 'node:fs'
import crypto from 'node:crypto'
const out='artifacts/saunter-phase03e4c-'
const write=(name,value)=>fs.writeFileSync(out+name+'.json',JSON.stringify(value,null,2)+'\n')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const hash=path=>crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex')
const manifest='public/assets/environment/manifest.json'
const m=read(manifest)
const ids=['sand','ground-gravel','rock','reef-cliff']
write('material-audit',{unchangedManifest:hash(manifest)===hash('artifacts/phase03e4c-baseline-source/manifest.json'),
 assets:ids.map(id=>{
   const item=m.materials[id]
   return {id,usedInBed:id==='sand'||id==='ground-gravel',source:item.source,license:item.license,
     mapFiles:Object.fromEntries(['baseColor','runtimeBaseColor','fallback'].map(key=>{
       const url=item[key]
       const local=typeof url==='string'?'public'+url:null
       return [key,{url,exists:!!local&&fs.existsSync(local),bytes:local&&fs.existsSync(local)?fs.statSync(local).size:null}]
     })),coverage:item.coverageMeters}
 })})
const fixed=Object.fromEntries(['a','b','c','performance','high'].flatMap(k=>{
 const path=out+'fixed-'+k+'.json'
 if(!fs.existsSync(path))return []
 const {result:r,errors}=read(path)
 return [[k,{fps:r.fps,meanFrameMs:r.frameTimeMs,gpuTime:r.gpuTimer,oceanCoverage:r.estimatedOceanFraction,method:r.method,errors}]]
}))
write('shader-audit',{fallback:'A is the 03E-4B RG 192x192 path. Modern controls only affect visual water.',
  waterLevel:-.24,soilProvenance:'regional-inference',
  gpuPasses:1,transparent:false,wavePhase:'common EPSG:3826-relative origin and animation timestamp',
  modernShore:{channels:['distance','harborBlend','sandWeight','contactDistance'],spacingMeters:8},
  regionalReef:{spacingMeters:.32,method:'Water-plane cross-section of near reef and transformed attached rock geometry'},
  samplers:{far:1,nearBalancedMax:4,seaBed:{sandMeters:6,rubbleMeters:4}},
  colorSpace:'Linear-sRGB computations with renderer output colorspace_fragment. Sea and sky preserve the established no tone-mapping shader convention.',
  versions:{shader:hash('src/scene/oceanDetail.ts'),environment:hash('src/scene/environment.ts')},fixed})
