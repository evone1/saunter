// Phase 04F tile 11: asset and provenance record for one or more units, from unit.json and the build report.
//   node scripts/phase04f/tile11/make-record.mjs <unit> [<unit> ...]
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),DIR='data-src/phase04f/tile11/',photos=Object.fromEntries(read(DIR+'photos.v1.json').photos.map(p=>[p.id,p]))
for(const unit of process.argv.slice(2)){
  const u=read(`${DIR}units/${unit}/unit.json`),build=read(`artifacts/phase04f/tile11/${unit}/build.json`),ids=u.photos,estimated=u.level==='C'
  if(estimated&&ids.length)throw Error(`${unit}: level C must not list photos`)
  for(const id of ids)if(photos[id]?.use!=='model-input')throw Error(`${unit}: photo ${id} is not cleared as model-input`)
  const inputs=[...ids.map(id=>({kind:'image',id:'tile11:'+id,license:photos[id].licence,privacy:photos[id].privacy,allowsAIProcessing:'yes'})),{kind:'gis',id:'osm-2026-12-09',license:'ODbL-1.0'},...u.textures.map(t=>({kind:'manual',id:'p04f-v2-'+t,license:'project-owned'}))]
  const credit=ids.map(id=>{const p=photos[id];return `"${p.title}" by ${p.author} (${p.licence}), ${p.page}`}).join('; '),prov='prov-p04f-t11-'+unit
  const records=[{$type:'AssetProvenance',id:prov,inputs,licenseChain:[...new Set([...inputs.map(i=>i.license),'CC-BY-SA-4.0'])],outputLicense:'CC-BY-SA-4.0',
    attribution:`Model by the Saunter project, CC BY-SA 4.0. ${estimated?'Estimated appearance; no photo of the place was used':'Based on '+credit}. Outlines and positions © OpenStreetMap contributors (ODbL). Textures: Saunter project.`,
    tools:[{name:'Blender',version:build.blender,license:'GPL-3.0-or-later',outputTerms:'output files belong to the author'},{name:'saunter-phase04f-builders',version:'2',license:'MIT',outputTerms:'project-owned'},{name:`${u.agent.name} (AI assistant: ${estimated?'':'read the photos, '}wrote the parametric model code)`,version:u.agent.model,license:'commercial service terms',outputTerms:'rights in outputs assigned to the user'}],
    aiUsed:true,aiFields:u.estimated,createdAt:u.date,createdBy:u.agent.name.toLowerCase().replace(/\s+/g,'-')}]
  for(const a of build.assets)records.push({$type:'ReconstructionAsset',assetId:a.id,method:estimated?'procedural':'photo-calibrated',files:{glb:a.files.lod0.path,lod:[{path:a.files.lod1.path,maxDistanceM:1500,triangles:a.files.lod1.triangles}]},boundsM:a.boundsM,pivot:'bottom-center',forward:'-Z',triangles:a.files.lod0.triangles,bytes:a.files.lod0.bytes,aiEstimatedRegions:u.estimated,styleProfileId:'painted-coast-v1',provenanceId:prov,status:'review',lodClass:u.lodClass})
  fs.mkdirSync(DIR+'records',{recursive:true});fs.writeFileSync(`${DIR}records/${unit}.json`,JSON.stringify({$type:'Bundle',records},null,2)+'\n');console.log(unit,build.assets.length,'asset(s)')
}
