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


const portTile='3826-E186000-N2472000',cape='3826-E183000-N2469000',reef='3826-E184000-N2469000';
const other='3826-E185000-N2470000';
const previous=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-after.json','utf8'));
const coast=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-supplemental.json','utf8'));
const common={};
const list={
 [portTile]:[
  ['port-approach',[517,17,-724],[497,1,-777]],
  ['entrance-water',[497,3,-702],[504,1,-759]],
  ['harbor-panorama','harbor'],
  ['quay-wall',coast.quay],
  ['quay-waterline','waterline'],
  ['breakwater-profile',[568,3.2,-839],[546,1,-799]],
  ['harbor-aerial',[650,100,-927],[573,1,-781]],
  ['harbor-exit-horizon',[524,8,-838],[380,.3,-927]]],
 [reef]:[
  ['reef-shelf','shelf'],
  ['reef-side',coast.cliff],
  ['reef-edge','cliff'],
  ['reef-high','coast'],
  ['reef-coastal-walk',null],
  ['reef-shallow',[704,4.8,-742],[690,0,-737]],
  ['coast-seam-east',[-26,6,-329],[0,0,-322.7891388354]]],
 [cape]:[
  ['cape-road','cape'],
  ['cape-vegetation','meadow'],
  ['cape-distant','hill'],
  ['coast-seam-west',[974,6,-329],[1000,0,-322.7891388354]]],
 [other]:[
  ['eastern-coast',null],
 ]
};
const shots=[], tiles=[];
for(const [id,views] of Object.entries(list)){
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.player || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');
 await wait(250);
 const tile=await run('('+(()=>{
  const g=sc.islandGeneration;
  const geometry=[];const assets=[];
  g.root.traverse(n=>{
   if(n.isMesh&&/reef shelf|quay face|world-phase ocean/i.test(n.name))
    geometry.push({name:n.name,vertices:n.geometry.attributes.position.count,triangles:(n.geometry.index?.count??n.geometry.attributes.position.count)/3,material:n.material.name,provenance:n.userData.provenance});
   if(n.isMesh&&/shore-boulder|fishing-boat|port-fixture|coastal-shrub|palm/i.test(n.name))assets.push({name:n.name,instances:n.count??1});
  });
  const route=g.structure.segments.map(s=>{
   const [a,b]=[s.a,s.b],middle=[(a[0]+b[0])/2,(a[1]+b[1])/2];
   return {id:s.id,a,b,length:s.length,shore:g.structure.coastDistance(middle),
    harbor:g.structure.harborDistance(middle),walkable:!sc.gridBlockReason(middle)};
  }).filter(r=>r.walkable&&Math.min(r.shore,r.harbor)<35);
  return {id:g.manifest.tileId,origin:g.manifest.sceneOrigin,profile:g.profile,geometry,assets,spawn:g.spawn,route,
    placements:g.living.placements.filter(p=>/boat|port-fixture/.test(p.assetId))};
 }).toString()+')()');
 tiles.push(tile);
 for(const [name,view,target] of views){
  const pose=typeof view==='string'?previous.shots.find(p=>p.name===view):Array.isArray(view)?{camera:view,target}:view;
  const snap=await run('('+((input)=>{
   const [name,pose]=input,g=sc.islandGeneration,c=sc.camera,r=sc.renderer;
   cancelAnimationFrame(sc.frame);
   if(pose){
    c.position.fromArray(pose.camera);
    if(pose.quaternion)c.quaternion.fromArray(pose.quaternion);else c.lookAt(...pose.target);
   }
   c.fov=pose?.fov??36;c.updateProjectionMatrix();c.updateMatrixWorld();
   const focus=pose?.target??sc.player.position.toArray();
   g.update(18,c,false);sc.sun.target.position.fromArray(focus);
   sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.shadow.needsUpdate=true;
   r.render(sc.scene,c);
   return {name,tile:g.manifest.tileId,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),player:sc.player.position.toArray(),
    fov:c.fov,near:c.near,far:c.far,waterClock:18,shadowFocus:focus,render:{...r.info.render},gpuMemory:{...r.info.memory}};
  }).toString()+')('+JSON.stringify([name,pose])+')');
  shots.push(snap);await capture('phase03e4-baseline-'+name);
 }
 await run('sc.animate();true');
}
const resources=await run("performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/environment/')).map(r=>[new URL(r.name).pathname,r.responseStatus])");
fs.writeFileSync('artifacts/saunter-phase03e4-baseline.json',JSON.stringify({resolution:[1440,900],shots,tiles,resources:[...new Map(resources)],errors},null,2)+'\n');
console.log(shots.length,errors);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();