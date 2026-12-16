import fs from 'node:fs'; const port=process.argv[2]??'9253';
const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
const pending=new Map();let id=0;const errors=[];
ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(m.error):r(m.result)}else if(m.method==='Runtime.exceptionThrown'||m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))errors.push(m.params.exceptionDetails?.exception?.description??m.params.args?.map(a=>a.value??a.description).join(' '));}
const send=(method,params={})=>new Promise((r,j)=>{pending.set(++id,[r,j]);ws.send(JSON.stringify({id,method,params}))});
const run=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async (expr)=>{for(let i=0;i<120;i++){let v=await run(expr);if(v)return v;await wait(300)}throw Error('Timeout '+expr)};
await send('Runtime.enable');await send('Page.enable');await send('Page.bringToFront');
const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
await size(1440,900);
await send('Page.navigate',{url:process.env.SAUNTER_DEV_URL??'http://127.0.0.1:5183/'});
await until('!!document.querySelector(".assistance-buttons")');
await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true');
const capture=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/saunter-'+name+'.png',Buffer.from(r.data,'base64'))};
const click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true');

if(process.argv[3]==='globe'){
 await until('!!sc.homeGlobe && !!document.querySelector("canvas")');
 const before=await run('sc.homeGlobe.rotation.quaternion.toArray()');
 await run('sc.adjustView("right");true');
 await until(`JSON.stringify(sc.homeGlobe.rotation.quaternion.toArray())!==JSON.stringify(${JSON.stringify(before)})`);
 const after=await run('sc.homeGlobe.rotation.quaternion.toArray()');
 const rotated=JSON.stringify(before)!==JSON.stringify(after);
 if(!rotated)throw Error('Home globe did not rotate');
 fs.writeFileSync('artifacts/saunter-phase03d-globe-qa.json',JSON.stringify({rotated,errors},null,2)+'\n');
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}

if(process.argv[3]!=='globe'){
const debug=process.argv[3]==='weights';
const portTile='3826-E186000-N2472000',cape='3826-E183000-N2469000',reef='3826-E184000-N2469000',south='3826-E186000-N2471000';
async function enter(tile){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');
}
async function take(name,view){
 const pose=await run('('+((v)=>{
  const g=sc.islandGeneration,c=sc.camera;
  cancelAnimationFrame(sc.frame);c.position.fromArray(v.camera);c.lookAt(...v.target);c.updateMatrixWorld();
  g.update(18,c,false);sc.sun.target.position.fromArray(v.target);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
  sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
  return {camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov};
 }).toString()+')('+JSON.stringify(view)+')');
 await capture('phase03d-'+name);return pose;
}
await enter(portTile);
if(debug){
 const pose=await run('(()=>{const g=sc.islandGeneration,x=717,n=440,tx=701,tn=450;return {camera:[x,g.height(x,n)+7,-n],target:[tx,g.height(tx,tn),-tn]}})()');
 await take('weights',pose);
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();process.exit(0);
}
const points=await run('('+(()=>{
 const g=sc.islandGeneration;
 const kinds=['hairline-cracks','asphalt-patch','worn-edge','surface-specks'];
 return kinds.flatMap(kind=>{
  const p=g.surfaceAudit.decals.filter(v=>v.kind===kind).sort((a,b)=>Math.hypot(a.point[0]-722,a.point[1]-434)-Math.hypot(b.point[0]-722,b.point[1]-434))[0];
  if(!p)return [];
  const [x,n]=p.point,h=g.height(x,n);
  return [{name:kind,target:[x,h+.08,-n],camera:[x+1.02,h+1.64,-n+1.08],...p}];
 });
}).toString()+')()');
for(const p of points)await take('detail-'+p.name,p);
const quay=await run('('+(()=>{
 const g=sc.islandGeneration;
 const mesh=g.root.getObjectByName('Inferred quay face on mapped water boundary'),a=mesh?.geometry.attributes.position;
 if(!a)return null;
 const gl=sc.followRay;
 for(let i=0;i<a.count-2;i+=3){
  const x=(a.getX(i)+a.getX(i+1)+a.getX(i+2))/3,z=(a.getZ(i)+a.getZ(i+1)+a.getZ(i+2))/3;
  const h=Math.max(a.getY(i),a.getY(i+1),a.getY(i+2));
  if(h<.6||x<470||z>-690)continue;
  for(const sign of [1,-1]){
   const cx=x+9*sign,cz=z+7*sign;
   if(sc.gridBlockReason([cx,-cz])!=='WATER_COLLISION')continue;
   const from=sc.camera.position.clone().set(cx,h+1.15,cz);
   const to=from.clone().set(x,(h-.24)*.5,z);
   gl.ray.origin.copy(from);gl.ray.direction.copy(to).sub(from).normalize();gl.near=.01;gl.far=from.distanceTo(to)-.45;
   if(gl.intersectObjects(g.cameraObstacles,false).length)continue;
   return {camera:from.toArray(),target:to.toArray()};
  }
 }return null;
}).toString()+')()');
if(quay)await take('detail-quay',quay);
const seams=[],disposal=[];
for(const [id,localN,sgn] of [[portTile,0,1],[south,1000,-1]]){
 await enter(id);
 const info=await run('('+((p)=>{
   const g=sc.islandGeneration,ray=sc.followRay,c=sc.camera;
   const [n,sgn]=p,x=882.0704541424348, height=g.height(x,n);
   const road=g.root.getObjectByName('Joined GIS road network: pavers');
   const sampleN=n+.025*sgn;
   ray.ray.origin.set(x,height+2,-sampleN);ray.ray.direction.set(0,-1,0);ray.near=0;ray.far=5;
   const hit=ray.intersectObject(road,false)[0];
   return {uv:hit?.uv.toArray(),worldHeight:hit?.point.y,dem:height,texture:road.material.name,sampleN,
    camera:[x+4,height+4,-n-6*sgn],target:[x,height,-n]};
 }).toString()+')('+JSON.stringify([localN,sgn])+')');
 seams.push({tile:id,...info});
 await take('seam-'+(sgn>0?'north':'south'),info);
 await run('sc.animate();true');
}
await enter(portTile);
await run('('+(()=>{
 const g=sc.islandGeneration,sets={geometries:new Set(),materials:new Set(),textures:new Set()};
 for(const n of g.root.children){
   if(!n.isMesh||(!n.name.startsWith('Phase 03D')&&!n.name.includes('quay face')&&n.material?.name!=='ground-gravel'))continue;
   sets.geometries.add(n.geometry);sets.materials.add(n.material);
   if(n.material.map)sets.textures.add(n.material.map);
 }
 window.phase03dDispose={};for(const [k,set] of Object.entries(sets)){
   const record=window.phase03dDispose[k]={expected:set.size,seen:0};
   for(const item of set){
    const onDispose=()=>{record.seen++;item.removeEventListener('dispose',onDispose);};
    item.addEventListener('dispose',onDispose);
   }
 }return true;
}).toString()+')()');
await enter(reef);
disposal.push(await run('window.phase03dDispose'));
const cliff=await run('('+(()=>{
 const g=sc.islandGeneration,a=g.root.getObjectByName('Phase 03D inferred reef shelf / vertical edge')?.geometry.attributes.position;
 if(!a)return null;
 const ray=sc.followRay;
 for(let i=0;i<a.count-2;i+=6){
  const x=(a.getX(i)+a.getX(i+1))*.5,z=(a.getZ(i)+a.getZ(i+1))*.5;
  const h=Math.max(a.getY(i),a.getY(i+1));if(h<.07||Math.hypot(x-686,-z-730)>31)continue;
  for(let j=0;j<8;j++){
   const cx=x+3.5*Math.cos(j*Math.PI/4),cz=z+3.5*Math.sin(j*Math.PI/4);
   if(sc.gridBlockReason([cx,-cz])!=='WATER_COLLISION')continue;
   const from=sc.camera.position.clone().set(cx,1.26,cz),to=from.clone().set(x,h-.04,z);
   ray.ray.origin.copy(from);ray.ray.direction.copy(to).sub(from).normalize();ray.near=0;ray.far=from.distanceTo(to)-.32;
   if(ray.intersectObjects(g.cameraObstacles,false).length)continue;
   return {camera:from.toArray(),target:to.toArray()};
  }
 }return null;
}).toString()+')()');
if(cliff)await take('detail-reef',cliff);
await run('sc.animate();true');
await enter(cape);
const gravel=await run('('+(()=>{
 const g=sc.islandGeneration,a=g.root.getObjectByName('Joined GIS road network: gravel')?.geometry.attributes.position;
 if(!a)return null;
 const spawn=g.spawn.point;
 let sample=null,dist=Infinity;
 for(let i=0;i<a.count;i++){
   const x=a.getX(i),z=a.getZ(i),h=a.getY(i),d=Math.hypot(x-spawn[0],z+spawn[1]);
   if(d<dist){sample={camera:[x+2,h+1.5,z+2],target:[x,h,z]};dist=d}
 }
 return sample;
}).toString()+')()');
if(gravel)await take('detail-gravel',gravel);
fs.writeFileSync('artifacts/saunter-phase03d-supplemental.json',JSON.stringify({points,quay,seams,disposal,cliff,gravel,errors},null,2)+'\n');
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}
