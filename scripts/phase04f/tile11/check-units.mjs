// Phase 04F tile 11: checks every unit folder against the shared rules. Run it before each push.
//   node scripts/phase04f/tile11/check-units.mjs
// The Asset Gate runs separately: node scripts/phase04/validate.mjs data-src/phase04f/tile11/records
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),DIR='data-src/phase04f/tile11/',inv=read('artifacts/phase04f/tile11/inventory.json'),photos=Object.fromEntries(read(DIR+'photos.v1.json').photos.map(p=>[p.id,p]))
const BUDGET={temple:[20000,2000,3145728],harbour:[20000,2500,3145728],building:[6000,600,1572864],storefront:[3000,300,1048576],vessel:[4000,400,1048576]}
const bad=[],taken=new Map(),list=fs.existsSync(DIR+'units')?fs.readdirSync(DIR+'units').filter(n=>fs.existsSync(`${DIR}units/${n}/unit.json`)):[]
for(const n of list){
  const u=read(`${DIR}units/${n}/unit.json`),row=inv.units.find(x=>x.unit===n),no=(c,m)=>{if(!c)bad.push(`${n}: ${m}`)}
  no(row,'not in the inventory');if(!row)continue
  no(row.status!=='accepted','already accepted, must not be rebuilt');no(u.unit===n,'unit id differs from the folder')
  no(['building','review'].includes(u.status),'status must be building or review');no(u.owner===row.owner,`owner is ${row.owner} in the plan`)
  no(Array.isArray(u.photos)&&(u.level==='C'?!u.photos.length:u.photos.length),u.level==='C'?'level C must not list photos':'needs at least one photo (or level C)');no(!u.level||['A','B','C'].includes(u.level),'level must be A, B or C');for(const id of u.photos??[])no(photos[id]?.use==='model-input',`photo ${id} is not cleared as model-input`)
  for(const k of ['confirmed','estimated','unknown'])no(Array.isArray(u[k]),`missing list "${k}"`);no(u.estimated?.length,'estimated parts must be listed')
  no(u.level!=='C'||row.basicAllowed,'photos are available, do not use level C');const f=u.frame??{};no(f.position?.length===2&&Number.isFinite(f.heightM)&&Number.isFinite(f.bearingDeg),'frame needs position, heightM and bearingDeg')
  for(const b of u.replacesBuildings??[]){no(!taken.has(b),`building ${b} is already replaced by ${taken.get(b)}`);taken.set(b,n)}
  no(u.agent?.name&&u.agent?.model,'agent name and model are required')
  if(u.status!=='review')continue
  const rep=`artifacts/phase04f/tile11/${n}/build.json`;if(!fs.existsSync(rep)){no(false,'build report missing');continue}
  const r=read(rep),sum=k=>r.assets.reduce((s,a)=>s+a.files[k].triangles,0),[a,b,c]=BUDGET[row.method]
  no(sum('lod0')<=a,`LOD0 ${sum('lod0')} > ${a}`);no(sum('lod1')<=b,`LOD1 ${sum('lod1')} > ${b}`)
  for(const x of r.assets){no(x.files.lod0.bytes<=c,`${x.id}: ${x.files.lod0.bytes} bytes > ${c}`);for(const l of ['lod0','lod1'])no(fs.existsSync(x.files[l].path)&&fs.statSync(x.files[l].path).size===x.files[l].bytes,`${x.id} ${l}: file differs from the report`)}
  no(fs.existsSync(`${DIR}records/${n}.json`),'record missing');no(JSON.stringify(u.assets)===JSON.stringify(r.assets.map(x=>x.id)),'assets differ from the build report')
}
for(const m of bad)console.log('FAIL',m)
console.log(`${list.length} unit(s), ${bad.length} problem(s)`);process.exitCode=bad.length?1:0
