// Phase 04F: write the asset and provenance records for the landmark models, and the public photo source list.
//   node scripts/phase04f/build-records.mjs      then: node scripts/phase04/validate.mjs data-src/phase04f/records
// The photo list is refreshed only where the private photo index (.data/phase04f) exists. No image is copied into the repository.
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),write=(p,v)=>{fs.mkdirSync(p.replace(/\/[^/]+$/,''),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n')}
const LIST='artifacts/phase04f/photo-sources.json',INDEX='.data/phase04f/photos/index.json'
const USE={vaseRock:['c08','c17','c04','c05'],lingshan:['c28','c14','c21','c26','c09','c10','c11','c27']}
const CHECK=['c01','c07'],LICENCE={'CC BY-SA 4.0':'CC-BY-SA-4.0','CC BY-SA 3.0':'CC-BY-SA-3.0','CC BY 4.0':'CC-BY-4.0','CC0':'CC0-1.0'}
if(fs.existsSync(INDEX))write(LIST,{schemaVersion:1,note:'Wikimedia Commons photos opened for Phase 04F. Files stay outside the repository. "use": model-input (traced outline or measure), check-only (compared, never used to shape a model), viewed.',
  photos:read(INDEX).map(p=>({id:p.id,title:p.title.replace(/^File:/,''),page:p.desc,author:p.artist,licence:p.lic,policyLicence:LICENCE[p.lic]??null,date:p.date,sha256:p.sha256,use:Object.entries(USE).filter(([,v])=>v.includes(p.id)).map(([k])=>'model-input:'+k)[0]??(CHECK.includes(p.id)?'check-only':'viewed')}))})
const photos=Object.fromEntries(read(LIST).photos.map(p=>[p.id,p]))
const image=id=>{const p=photos[id];if(!p.policyLicence)throw Error(`${id}: ${p.licence} is outside the licence policy`);return{kind:'image',id:'commons:'+id,license:p.policyLicence,privacy:id==='c05'?'cropped':'not-applicable',allowsAIProcessing:'yes'}}
const credit=ids=>ids.map(id=>`"${photos[id].title}" by ${photos[id].author} (${photos[id].licence}), ${photos[id].page}`).join('; ')
const tools=[{name:'Blender',version:'5.3.1',license:'GPL-3.0-or-later',outputTerms:'output files belong to the author'},{name:'saunter-phase04f-builders',version:'2',license:'MIT',outputTerms:'project-owned'},
  {name:'Claude Code (AI assistant: read the photos, placed outline points, wrote the parametric model code)',version:'claude-opus-5-5',license:'commercial service terms',outputTerms:'rights in outputs assigned to the user'}]
const provenance=(id,ids,extra,aiFields,attribution)=>{const inputs=[...ids.map(image),{kind:'gis',id:'osm-2026-12-09',license:'ODbL-1.0'},...extra];return{$type:'AssetProvenance',id,inputs,licenseChain:[...new Set([...inputs.map(i=>i.license),'CC-BY-SA-4.0'])],outputLicense:'CC-BY-SA-4.0',
  attribution:`Model by the Saunter project, CC BY-SA 4.0. Based on ${credit(ids)}. Outlines and positions © OpenStreetMap contributors (ODbL).${attribution}`,tools,aiUsed:true,aiFields,createdAt:'2026-12-20',createdBy:'claude-code'}}
const asset=(id,files,boundsM,far,aiEstimatedRegions,provenanceId)=>({$type:'ReconstructionAsset',assetId:id,method:'photo-calibrated',files:{glb:files.lod0.path,lod:[{path:files.lod1.path,maxDistanceM:far,triangles:files.lod1.triangles}]},boundsM,pivot:'bottom-center',forward:'-Z',triangles:files.lod0.triangles,bytes:files.lod0.bytes,aiEstimatedRegions,styleProfileId:'painted-coast-v1',provenanceId,status:'review',lodClass:'landmark'})
const rock=read('artifacts/phase04f/build-vase-rock.json'),temple=read('artifacts/phase04f/build-lingshan.json').assets
const sheets=names=>names.map(n=>({kind:'manual',id:'p04f-v2-'+n,license:'project-owned'})),ownTextures=sheets(['wall','block','pave','brush','tile','tile-normal','atlas','trim','parts-color','parts-normal'])
const R='data-src/phase04f/records/'
write(R+'p04f-vase-rock.json',{$type:'Bundle',records:[provenance('prov-p04f-vase-rock',USE.vaseRock,sheets(['leaves','foliage']),['rear (north) side','surface relief below 0.5 m','reef layout','shrub patches'],' Textures: Saunter project.'),
  asset('p04f-vase-rock',rock.files,rock.boundsM,1500,['north and north-east faces: no photo','relief below about 0.5 m','reef layout away from the foot','plant species and density','absolute size: about 15 % error'],'prov-p04f-vase-rock')]})
const est={'p04f-lingshan-main':['rear and side walls','link building osm:way:701953141 except its roof line','plaza monument details','ridge figures (simplified, not copied)','door leaves and interior','ground levels behind the hall'],'p04f-lingshan-lingxiao':['rear five facets','side towers: six sides assumed','base height: 23 m above the plaza from one photo','platform and court outline'],'p04f-lingshan-grounds':['stair heights, steps and landings (only the plan lines are mapped)','retaining walls, buttresses, coping and rails','court and yard outline and level','everything here is unseen in photos except the front rail line']}
write(R+'p04f-lingshan.json',{$type:'Bundle',records:[provenance('prov-p04f-lingshan',USE.lingshan,ownTextures,Object.values(est).flat(),' Textures: Saunter project.'),...Object.entries(temple).map(([id,a])=>asset(id,a.files,a.boundsM,1500,est[id],'prov-p04f-lingshan'))]})
console.log('records written')
