import fs from 'node:fs'
import path from 'node:path'
const manifest=JSON.parse(fs.readFileSync('public/assets/environment/manifest.json','utf8'));
const base='artifacts/saunter-phase03e4-';
const baseline=JSON.parse(fs.readFileSync(base+'baseline.json','utf8'));
const requested=new Map(baseline.resources);
const list=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
 const name=path.join(dir,entry.name);return entry.isDirectory()?list(name):[name.replaceAll('\\','/')];
});
const files=list('public/assets/environment');
function describeModel(file){
 const bytes=fs.readFileSync(file);
 const model=file.endsWith('.glb')?JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString()):JSON.parse(bytes.toString());
 let tris=0,verts=0,primitives=0;
 for(const mesh of model.meshes??[])for(const p of mesh.primitives){
  const vertex=model.accessors[p.attributes.POSITION].count;
  const points=p.indices===undefined?vertex:model.accessors[p.indices].count;
  verts+=vertex;primitives++;
  if(p.mode===undefined||p.mode===4)tris+=Math.floor(points/3);
  else if(p.mode===5||p.mode===6)tris+=Math.max(0,points-2);
 }
 return {bytes:bytes.length,triangles:tris,verticesInPrimitives:verts,primitives,materials:model.materials?.length??0,
  embeddedImages:model.images?.map(im=>im.mimeType??im.uri)??[]};
}
const groups={};
for(const group of ['materials','cards','vegetationAtlases','models','atlases']){
 groups[group]=Object.entries(manifest[group]??{}).map(([id,r])=>{
  const entries=Object.fromEntries(['baseColor','runtimeBaseColor','normal','roughness','path','runtimePath','fallback','original'].filter(k=>typeof r[k]==='string'&&r[k].startsWith('/assets/')).map(k=>{
   const url=r[k],file='public'+url,exists=fs.existsSync(file);
   return [k,{url,exists,http:requested.get(url)??null,bytes:exists?fs.statSync(file).size:null,
    model:exists&&/\.(glb|gltf)$/i.test(file)?describeModel(file):undefined}];
  }));
  return {id,status:r.status,source:r.source,license:r.license,coverage:r.coverageMeters,material:r.material,collision:r.collision,nominalHeightMeters:r.nominalHeightMeters,entries};
 });
}
groups.decals=['wallWeathering','roadDetail'].flatMap(id=>{
 const record=manifest[id];
 return record?[{id,status:record.status,source:record.source,license:record.license,
  paths:[record.path,record.runtimePath].filter(Boolean).map(url=>({url,exists:fs.existsSync('public'+url),http:requested.get(url)??null}))}]:[];
});
const osm=JSON.parse(fs.readFileSync('src/data/geography/liuqiu-osm.json','utf8')).elements;
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const piers=osm.filter(x=>/^(pier|breakwater|groyne)$/.test(x.tags?.man_made??'')).map(x=>({type:x.type,id:x.id,tags:x.tags}));
const data={runtimeObservation:'Requests are successful downloads, not proof of a rendered instance. Mesh evidence appears by tile in baseline JSON.',
 files:files.map(f=>({path:f,bytes:fs.statSync(f).size})),groups,
 geography:{coastlineRings:catalog.coastline.length,landUse:catalog.landUse.reduce((counts,x)=>(counts[x.kind]=(counts[x.kind]??0)+1,counts),{}),
 basinWays:catalog.harborWater.map(w=>({id:w.id,points:w.ring.length,name:osm.find(x=>x.id===Number(w.id.split(':').at(-1)))?.tags?.name})),piers,
 tiles:catalog.manifests.map(({tileId,geographyAsset})=>{
  const c=JSON.parse(fs.readFileSync('public'+geographyAsset,'utf8'));
  return {tileId,spacing:c.terrain.sampleSpacingMeters,source:c.terrain.source,columns:c.terrain.width,rows:c.terrain.heightsMeters.length,
   nullSamples:c.terrain.heightsMeters.flat().filter(x=>x===null).length,landPolygons:c.land.length,holeCount:c.land.reduce((n,polygon)=>n+polygon.length-1,0)};
 })}};
fs.writeFileSync(base+'asset-audit.json',JSON.stringify(data,null,2)+'\n')
