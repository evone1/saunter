import fs from 'node:fs';
const prefix='artifacts/saunter-phase03e1-';
const read=(suffix)=>JSON.parse(fs.readFileSync(prefix+suffix+'.json','utf8'));
const write=(suffix,payload)=>fs.writeFileSync(prefix+suffix+'.json',JSON.stringify(payload,null,2)+'\n');
const profiles=['a','b','c'];
function timing(samples){
 const sorted=[...samples].sort((a,b)=>a-b);
 const avg=xs=>xs.reduce((s,v)=>s+v,0)/xs.length;
 const percentile=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
 return {fps:1000/avg(samples),onePercentLow:1000/avg(sorted.slice(-Math.ceil(samples.length*.01))),
  frameMs:avg(samples),p95:percentile(.95),p99:percentile(.99),max:sorted.at(-1)};
}
const settings=Object.fromEntries(profiles.map(v=>[v,{...read(v),extra:read(v+'-extra').results}]));
for(const v of profiles.slice(1)){
 for(const group of ['results','extra']){
  for(const [i,view] of settings[v][group].entries()){
   const reference=settings.a[group][i];
   for(const key of ['camera','quaternion','fov','player']){
    if(JSON.stringify(reference[key])!==JSON.stringify(view[key]))throw Error(v+' '+group+' '+view.name+' '+key);
   }
  }
 }
}
write('render-settings',{...settings,shortSamples:Object.fromEntries(profiles.map(v=>[v,settings[v].tiles.map(({tile,frameSeriesMs})=>({tile,...timing(frameSeriesMs)}))]))});
const manifest=JSON.parse(fs.readFileSync('public/assets/environment/manifest.json','utf8'));
const glb=fs.readFileSync('public/assets/characters/traveler/traveler.vrm');
const vrm=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
write('material-audit',{output:'srgb',toneMapping:'ACES Filmic',baseColor:'srgb',normalAndRoughness:'linear data (NoColorSpace)',
 sky:{path:manifest.sky.path,projection:manifest.sky.projection},phase03Materials:Object.entries(manifest.materials).map(([id,m])=>({id,
 baseColor:m.runtimeBaseColor??m.baseColor,normalEnabled:m.normalEnabled,roughnessEnabled:m.roughnessEnabled,roughnessValue:m.roughnessValue})),
 traveler:{extensions:vrm.extensionsUsed,materialCounts:vrm.materials.reduce((result,m)=>{
 const kind=m.extensions?.VRMC_materials_mtoon?'MToon':'other';result[kind]=(result[kind]??0)+1;return result;
 },{}),observed:settings.b.results[0].vrm}});
const walk={};
const history=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-walk-benchmark.json','utf8')).comparison.aggregate;
for(const variant of ['a','b']){
 const runs=[1,2,3].map(i=>read(variant+'-run'+i+'-walk-benchmark').result).map(r=>({
  ...timing(r.frameSeriesMs),onePercentLow:r.onePercentLow,seconds:r.seconds,drawCalls:r.drawCalls,
  triangles:r.triangles,textures:r.textures,meters:r.coveredMeters,gpu:r.gpu,
 }));
 const stats=Object.fromEntries(Object.keys(runs[0]).filter(k=>typeof runs[0][k]==='number').map(k=>{
  const xs=runs.map(r=>r[k]);return [k,{avg:xs.reduce((a,b)=>a+b,0)/xs.length,min:Math.min(...xs),max:Math.max(...xs)}];
 }));
 walk[variant]={runs,stats};
}
write('walk-benchmark',{...walk,history});
console.log(walk);
