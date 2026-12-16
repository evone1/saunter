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
const portTile='3826-E186000-N2472000';
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const ids=catalog.manifests.map(t=>t.tileId);
const shots=[],tiles=[];
const fixtures=[
 ['street',[717,440,2.05,734,429,1.15]],['entry',[721,437,1.72,726,442,1.35]],
 ['wall',[720,439,2.75,723.7,443,1.65]],['awning',[728,429.8,2.1,725.9,434,2.35]],
 ['roofs',[760,404,19,702,446,5.4]],['walking',null],
];
const previous=phase==='after'?JSON.parse(fs.readFileSync('artifacts/saunter-phase03c-before.json','utf8')):null;
async function enter(tile){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
}
await enter(portTile);
await click('.grid-view-switch button:last-child');await wait(550);
for(const [name,p] of fixtures){
 if(p){
   await run('('+((v)=>{
     const [x,n,y,tx,tn,h]=v,g=sc.islandGeneration,c=sc.camera;
     cancelAnimationFrame(sc.frame);c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+h,-tn);c.updateMatrixWorld();
     g.update(18,c,false);sc.sun.target.position.set(tx,g.height(tx,tn),-tn);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
     sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);return true;
   }).toString()+')('+JSON.stringify(p)+')');
 }else{
   await run('sc.animate();sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
   await wait(900);
   if(previous){
     const pose=previous.shots.find(x=>x.name===name);
     await run('cancelAnimationFrame(sc.frame);sc.camera.position.fromArray('+JSON.stringify(pose.camera)+');sc.camera.quaternion.fromArray('+JSON.stringify(pose.quaternion)+');sc.camera.updateMatrixWorld();sc.renderer.render(sc.scene,sc.camera);true');
   }
 }
 shots.push({name,...await run('({camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov})')});
 await capture('phase03c-'+phase+'-'+name);
}
await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));sc.animate();true');
if(phase==='after'){
 for(const tile of [portTile,'3826-E183000-N2469000','3826-E184000-N2469000',...ids.filter(id=>!['3826-E186000-N2472000','3826-E183000-N2469000','3826-E184000-N2469000'].includes(id))]){
   await enter(tile);await click('.grid-view-switch button:first-child');await wait(140);
   await click('.grid-view-switch button:last-child');await wait(140);
   const info=await run('(()=>{const g=sc.islandGeneration;return {id:g.manifest.tileId,traveler:!!sc.activeTraveler,spawnBlocker:sc.gridBlockReason(g.spawn.point),textures:sc.renderer.info.memory.textures,details:g.facadeFinishes}})()');
   if(info.id!==tile||!info.traveler||info.spawnBlocker)throw Error('Invalid tile '+tile+' '+info.spawnBlocker);
   tiles.push(info);
   if([portTile,'3826-E183000-N2469000','3826-E184000-N2469000'].includes(tile)){
     const details=await run('('+(()=>{
       const g=sc.islandGeneration;
       const list=g.facadeFinishes??[];
       const result=[];
       for(const kind of ['weathering','awning-fabric','roof-red-tile','roof-corrugated-metal']){
         const eligible=list.filter(x=>x.kind===kind).sort((a,b)=>{
           const [x,z]=g.slice?[715,-442]:[g.spawn.point[0],-g.spawn.point[1]];
           const priority=p=>Math.hypot(p.position[0]-x,p.position[2]-z)-(p.variant==='rain-streak'?8:0);
           return priority(a)-priority(b);
         });
         for(const item of eligible.slice(0,30)){
           const [x,y,z]=item.position;
           for(const sign of [1,-1]){
             const [nx,nz]=item.outward??[.73,.68];
             const roof=kind.startsWith('roof-'),d=roof?11:kind==='weathering'?3.8:4.8;
             const offset=roof?5:kind==='awning-fabric'?.92:.25;
             const from=[x+nx*d+nz*offset*sign,y+(roof?8:kind==='awning-fabric'?.72:.42),z+nz*d-nx*offset*sign];
             if(!roof&&sc.gridBlockReason([from[0],-from[2]]))continue;
             const ray=sc.followRay, delta=sc.camera.position.clone().fromArray(item.position).sub(sc.camera.position.clone().fromArray(from));
             ray.ray.origin.fromArray(from);ray.ray.direction.copy(delta).normalize();ray.near=.05;ray.far=delta.length()-.3;
             if(ray.intersectObjects(g.cameraObstacles,false).length)continue;
             result.push({...item,from});break;
           }
           if(result.at(-1)?.kind===kind)break;
         }
       }
       return result;
     }).toString()+')()');
     for(const detail of details){
       await run('('+((item)=>{
         const g=sc.islandGeneration,c=sc.camera;cancelAnimationFrame(sc.frame);
         c.position.fromArray(item.from);c.lookAt(...item.position);c.updateMatrixWorld();g.update(18,c,false);
         sc.sun.target.position.fromArray(item.position);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
         sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);return true;
       }).toString()+')('+JSON.stringify(detail)+')');
       await capture('phase03c-detail-'+ids.indexOf(tile)+'-'+detail.kind);
     }
     info.captured=details;
     await run('sc.animate();true');
   }
 }
}
const requests=await run("performance.getEntriesByType('resource').filter(r=>r.name.includes('phase03c-runtime')).map(r=>[r.name,r.responseStatus])");
fs.writeFileSync('artifacts/saunter-phase03c-'+phase+'.json',JSON.stringify({resolution:[1440,900],shots,tiles,requests,errors},null,2)+'\n');
console.log({shots:shots.length,tiles:tiles.length,requests,errors});
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
