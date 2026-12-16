import fs from 'node:fs';
const prefix='artifacts/saunter-phase03e2-';
const read=(name)=>JSON.parse(fs.readFileSync(prefix+name+'.json','utf8'));
const write=(name,value)=>fs.writeFileSync(prefix+name+'.json',JSON.stringify(value,null,2)+'\n');
const after=read('after'),before=read('before');
const stats=(runs)=>Object.fromEntries(Object.keys(runs[0]).filter(key=>typeof runs[0][key]==='number').map(key=>{
 const v=runs.map(row=>row[key]);return [key,{avg:v.reduce((n,x)=>n+x,0)/v.length,min:Math.min(...v),max:Math.max(...v)}];
}));
write('building-audit',after.audit.map(({tile,list,lod,thresholds})=>({tile,list,lod,thresholds})));
write('placement-audit',after.audit.map(({tile,placements,thresholds})=>{
 const previous=before.audit.find(a=>a.tile===tile);
 return {tile,thresholds,priorThresholds:previous.thresholds,placements,before:previous.placements};
}));
const summary={};
for(const variant of ['off','on']){
 const runs=[1,2,3].map(i=>read(variant+'-run'+i+'-walk-benchmark').result).map(r=>{
  const series=[...r.frameSeriesMs].sort((a,b)=>a-b);
  const rank=p=>series[Math.ceil(series.length*p)-1];
  return {fps:r.fps,low:r.onePercentLow,mean:r.frameTimeMs,p95:rank(.95),p99:rank(.99),
   max:r.longestFrameMs,draw:r.drawCalls,triangles:r.triangles,textures:r.textures,
   distance:r.coveredMeters,seconds:r.seconds,lod:r.renderSamples.map(x=>x.buildingLod),gpu:r.gpu};
 });
 summary[variant]={runs,stats:stats(runs)};
}
write('walk-benchmark',summary);
for(const variant of ['off','on']){
 const s=summary[variant];
 for(const [i,row] of s.runs.entries()){
  const fields=['fps','low','mean','p95','p99','max','draw','triangles','textures','distance'];
  console.log('| '+variant+' '+(i+1)+' | '+fields.map(k=>row[k].toFixed(k==='triangles'?0:2)).join(' | ')+' |');
 }
}
