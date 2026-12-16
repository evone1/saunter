import fs from 'node:fs';
const out='artifacts/saunter-phase03e3-';
const read=name=>JSON.parse(fs.readFileSync(out+name+'.json','utf8'));
const write=(name,data)=>fs.writeFileSync(out+name+'.json',JSON.stringify(data,null,2)+'\n');
function stats(rows){
 return Object.fromEntries(Object.keys(rows[0]).filter(key=>typeof rows[0][key]==='number').map(key=>{
   const values=rows.map(r=>r[key]);
   return [key,{avg:values.reduce((a,b)=>a+b,0)/values.length,min:Math.min(...values),max:Math.max(...values)}];
 }));
}
let route;
function sample(name,seconds){
 const {result:r}=read(name+'-walk-benchmark');
 if(!r.gpu.includes('880M')||!r.gpu.includes('D3D11')||JSON.stringify(r.resolution)!=='[1440,900]'||
   Math.abs(r.seconds-seconds)>.20||Math.abs(r.coveredMeters-1.8*seconds)>1||
   r.frameSeriesMs?.length!==r.samples||r.walkFrames<r.samples*.98)throw Error('Invalid sample '+name);
 route??=r.route;
 if(JSON.stringify(route)!==JSON.stringify(r.route))throw Error('Unexpected route '+name);
 const sorted=[...r.frameSeriesMs].sort((a,b)=>a-b), percentile=p=>sorted[Math.ceil(sorted.length*p)-1];
 const arr=r.renderSamples;
 const avg=key=>arr.reduce((a,v)=>a+(v[key]??0),0)/arr.length;
 const longFrames=r.frameSeriesMs.map((ms,i)=>({ms,frame:i})).filter(x=>x.ms>=45);
 return {file:out+name+'-walk-benchmark.json',fps:r.fps,low:r.onePercentLow,frame:r.frameTimeMs,
  p95:percentile(.95),p99:percentile(.99),max:r.longestFrameMs,draw:r.drawCalls,triangles:r.triangles,
  textures:r.textures,geometry:avg('geometry'),meters:r.coveredMeters,seconds:r.seconds,gpu:r.gpu,longFrames,
  phase:arr.map(x=>({seconds:x.seconds,draw:x.calls,canopy:x.lod,geometry:x.geometry,meadow:x.meadow}))};
}
const comparison={};
for(const variant of ['off','on']){
 const runs=[1,2,3].map(i=>sample(variant+'-run'+i,60));
 comparison[variant]={runs,stats:stats(runs)};
}
comparison.quality=Object.fromEntries(['performance','balanced','high'].map(v=>[v,sample('short-'+v,15)]));
const {createHash}=await import('node:crypto');
comparison.version=Object.fromEntries([
 'src/scene/meadowVegetation.ts','src/scene/canopyVegetation.ts','src/scene/landscape.ts','src/scene/islandScene.ts',
 'src/scene/artProfile.ts','public/assets/environment/manifest.json','scripts/capture-phase02.mjs',
].map(path=>[path,{sha256:createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
 modified:fs.statSync(path).mtime.toISOString()}]));
write('walk-benchmark',comparison);
for(const variant of ['off','on']){
 for(const r of [...comparison[variant].runs,Object.fromEntries(Object.entries(comparison[variant].stats).map(([key,v])=>[key,v.avg]))])
 console.log(variant,['fps','low','frame','p95','p99','max','draw','triangles','textures','geometry','meters'].map(key=>r[key].toFixed(2)).join(' | '));
}
const before=read('before'),after=read('after');
const paired=[];
for(const shot of after.shots){
 const old=before.shots.find(v=>v.name===shot.name);
 if(!old)throw Error('Missing before '+shot.name);
 for(const field of ['camera','quaternion','fov','player'])
  if(JSON.stringify(shot[field])!==JSON.stringify(old[field]))throw Error('Camera mismatch '+shot.name+' '+field);
 paired.push(shot.name);
}
write('plant-placement-audit',{paired,resolution:after.resolution,tiles:after.audit,errors:after.errors});
console.log('Paired camera views',paired.length);
