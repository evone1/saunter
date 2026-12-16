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


const phase=process.argv[3]??'after';
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const ids=catalog.manifests.map(tile=>tile.tileId);
const baseline=phase==='after'?JSON.parse(fs.readFileSync('artifacts/saunter-phase03b-before.json','utf8')):null;
const shots=[],tiles=[],disposals=[];
async function enter(id){
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');
}
for(const [index,id] of ids.entries()){
 if(phase==='before'&&![0,2,10].includes(index))continue;
 await enter(id);
 const info=await run('('+(()=>{
   const scene=sc.islandGeneration;
   const mesh=scene.root.children.filter(n=>n.isInstancedMesh&&n.userData.placementOrigins);
   const points=prefix=>[...new Map(mesh.filter(n=>n.name.startsWith(prefix)).flatMap(n=>n.userData.placementOrigins.map(p=>[p.join(),p]))).values()];
   return {spawn:scene.spawn,spawnBlocker:sc.gridBlockReason(scene.spawn.point), traveler:!!sc.activeTraveler,
     trees:points('island-tree /'), palms:[...points('palm /'),...points('palm-slice /')],
     grove:scene.groves.filter(p=>p.kind==='tree'),resources:{...sc.renderer.info.memory},vegetation:scene.vegetationStats?.()};
 }).toString()+')()');
 if(info.spawnBlocker||!info.traveler)throw Error('Grid spawn '+id+' '+info.spawnBlocker);
 if(phase==='after'){
   if(index>0)disposals.push(await run('window.vegetationDisposal'));
   if(index<ids.length-1)await run('('+((tile)=>{
     const objects={geometry:new Set(),material:new Set(),texture:new Set()};
     sc.islandGeneration.root.traverse(node=>{
       if(!node.name.startsWith('Phase 03B ')||!node.isInstancedMesh)return;
       objects.geometry.add(node.geometry);objects.material.add(node.material);objects.material.add(node.customDepthMaterial);
       objects.texture.add(node.material.map);
     });
     const record=window.vegetationDisposal={tile};
     for(const [key,values] of Object.entries(objects)){
       record[key]={expected:values.size,disposed:0};
       for(const value of values)value?.addEventListener('dispose',()=>record[key].disposed++);
     }
     return true;
   }).toString()+')('+JSON.stringify(id)+')');
   await click('.grid-view-switch button:first-child');await wait(120);
   await click('.grid-view-switch button:last-child');
 }
 if([0,2,10].includes(index)){
   let views=baseline?.shots.filter(s=>s.tile===id);
   if(!views){
     const main=index===10,spawn=info.spawn.point;
     const nearest=(pts,target)=>[...pts].sort((a,b)=>Math.hypot(a[0]-target[0],a[1]-target[1])-Math.hypot(b[0]-target[0],b[1]-target[1]))[0]??spawn;
     const broad=nearest(info.grove.map(p=>[p.x,p.n]),[714,443]), palm=nearest(info.palms,spawn);
     const around=(p,d,y,h)=>[p[0]+d*.82,p[1]-d*.58,y,p[0],p[1],h];
     const data=main?[
       ['port-street',[717,440,2.05,734,429,1.15]],['shade',[714,445,1.75,701,453,.1]],
       ['hill',[806,419,24,745,535,4.2]],['branch',around(broad,6,5.5,5.9)],['tree-near',around(broad,13,2.5,4.2)],
       ['tree-mid',around(broad,74,19,4.2)],['tree-far',around(broad,140,36,4.2)],
       ['entry',[721,437,1.72,726,442,1.35]],['vine',[720,439,2.9,723.7,443,3.3]],
       ['understory',around(broad,5,1.45,.4)],['walking',null]]:
       index===2?[['coast',around(palm,36,7,3)],['palm',around(palm,14,3.5,3.8)],['frond',around(palm,5.5,6,5.2)]]:
       [['cape',[spawn[0]+3,spawn[1]-4,2,spawn[0]-12,spawn[1]+11,2]]];
     views=data.map(([name,pose])=>({name,pose}));
   }
   if(phase==='after'&&index===2)views.push({name:'reef-edge',pose:[673,750,2.4,686,730,.5]});
   if(phase==='after'&&index===0)views.push({name:'cape-canopy',
     camera:[761.1946872773284,21.47096389238405,-583.9472868307033],
     quaternion:[-.002270767339711195,.7071031350628343,.0022707673397111944,.7071031350628343]});
   for(const {name,pose,camera,quaternion} of views){
     if(pose)await run('('+((p)=>{
       const [x,n,y,tx,tn,h]=p,g=sc.islandGeneration,c=sc.camera;
       cancelAnimationFrame(sc.frame);c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+h,-tn);c.updateMatrixWorld();
       g.update(18,c,false);sc.sun.target.position.set(tx,g.height(tx,tn),-tn);
       sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);return true;
     }).toString()+')('+JSON.stringify(pose)+')');
     else if(name!=='walking'&&camera)await run('('+((values)=>{
       const g=sc.islandGeneration,c=sc.camera;cancelAnimationFrame(sc.frame);
       c.position.fromArray(values[0]);c.quaternion.fromArray(values[1]);c.updateMatrixWorld();
       const target=c.getWorldDirection(c.position.clone()).multiplyScalar(13).add(c.position);
       g.update(18,c,false);sc.sun.target.position.copy(target);sc.sun.position.copy(target).add(sc.sunOffset);sc.sun.shadow.needsUpdate=true;
       sc.renderer.render(sc.scene,c);return true;
     }).toString()+')('+JSON.stringify([camera,quaternion])+')');
     else {
       await run('sc.animate();sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
       await wait(900);
       if(camera)await run('cancelAnimationFrame(sc.frame);sc.camera.position.fromArray('+JSON.stringify(camera)+');sc.camera.quaternion.fromArray('+JSON.stringify(quaternion)+');sc.camera.updateMatrixWorld();sc.renderer.render(sc.scene,sc.camera);true');
     }
     const state=await run('({camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov,render:{...sc.renderer.info.render},vegetation:sc.islandGeneration.vegetationStats?.(sc.camera)})');
     shots.push({name,pose,tile:id,...state});await capture('phase03b-'+phase+'-'+name);
   }
   await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));sc.animate();true');
 }
 tiles.push({id,...info});
}
if(phase==='after'){
 const details=await run('('+(()=>{
   const g=sc.islandGeneration,items=g.vegetationStats().samples,center=[714,442];
   const dist=p=>Math.hypot(p[0]-center[0],p[2]+center[1]);
   const result=[];
   for(const kind of ['vine-decal','bougainvillea-cards','fern-cards']){
     const choice=items.filter(p=>p.kind===kind).sort((a,b)=>dist(a.point)-dist(b.point))[0];
     if(!choice)continue;
     const [x,y,z]=choice.point, id=Number(choice.owner.split(':')[1]);
     const b=g.structure.buildings.find(p=>p.id===id);
     let normal=[.75,.66];
     if(b?.front){
       const a=b.ring[b.front.index],c=b.ring[(b.front.index+1)%b.ring.length],len=Math.hypot(c[0]-a[0],c[1]-a[1]);
       normal=[(c[1]-a[1])/len,(c[0]-a[0])/len];
     }
     const d=kind==='vine-decal'?3.7:2.8;
     result.push({name:kind,camera:[x+normal[0]*d,y+(kind==='vine-decal'?-.18:1.17),z+normal[1]*d],
       target:[x,y+(kind==='vine-decal'?-.47:.4),z],owner:choice.owner});
   }
   const noise=(s)=>{let x=(Math.imul(s^81,0x45d9f3b)+0x9e3779b9)|0;x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967295};
   for(let form=0;form<3;form++){
     const t=g.groves.filter(p=>p.kind==='tree'&&Math.floor(noise(Math.imul(Math.round(p.x*31),73856093)^Math.imul(Math.round(p.n*31),19349663))*3)===form)
       .sort((a,b)=>dist([a.x,0,-a.n])-dist([b.x,0,-b.n]))[0];
     if(!t)continue;
     const y=g.height(t.x,t.n);
     result.push({name:'shape-'+form,camera:[t.x+8,y+3,-t.n+8],target:[t.x,y+t.height*.59,-t.n],owner:[t.x,t.n]});
   }
   return result;
 }).toString()+')()');
 for(const detail of details){
   await run('('+((item)=>{
     cancelAnimationFrame(sc.frame);
     const g=sc.islandGeneration,c=sc.camera;
     c.position.fromArray(item.camera);c.lookAt(...item.target);c.updateMatrixWorld();
     g.update(18,c,false);sc.sun.target.position.fromArray(item.target);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
     sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);return true;
   }).toString()+')('+JSON.stringify(detail)+')');
   await capture('phase03b-detail-'+detail.name);
 }
 fs.writeFileSync('artifacts/saunter-phase03b-details.json',JSON.stringify(details,null,2)+'\n');
}

const resources=await run("performance.getEntriesByType('resource').filter(r=>r.name.includes('-phase03b-runtime.webp')).map(r=>[r.name,r.responseStatus])");
fs.writeFileSync('artifacts/saunter-phase03b-'+phase+'.json',JSON.stringify({resolution:[1440,900],shots,tiles,disposals,resources,errors},null,2)+'\n');
console.log({shots:shots.length,tiles:tiles.length,errors});await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();

