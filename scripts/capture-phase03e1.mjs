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
await send('Page.navigate',{url:process.env.SAUNTER_DEV_URL??('http://127.0.0.1:5183/?art='+ (process.argv[3]??'b'))});
await until('!!document.querySelector(".assistance-buttons")');
await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true');
const capture=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/saunter-'+name+'.png',Buffer.from(r.data,'base64'))};
const click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true');


const variant=process.argv[3]??'b';
const original=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-after.json','utf8'));
const included=new Set(['walking','entry','street','roots','understory','meadow','cape','hill','coast','cliff','harbor']);
const shots=original.shots.filter(shot=>included.has(shot.name));
const street=shots.find(shot=>shot.name==='street');
shots.push({...street,name:'traveler',pose:null});
const extra=process.argv[4]==='extra';
const clean=process.argv[4]==='clean';
if(clean&&variant!=='a')shots.splice(0,shots.length,shots.at(-1));
if(extra)shots.splice(0,shots.length,
 {...street,name:'balcony',pose:[723,434,2.45,727,439,4.5]},
 {...street,name:'canopy',pose:[714,445,1.75,701,453,3]},
 {...street,name:'distance',pose:[690,461,2.6,656,493,6]},
 JSON.parse(fs.readFileSync('artifacts/saunter-phase03b-after.json','utf8')).shots.find(v=>v.name==='palm'));
const results=[],tiles=[];
// POIs are tested separately. Hold the overlay constant for lighting comparison.
await run('(()=>{const css=document.createElement("style");css.textContent=".poi-markers{visibility:hidden}";document.head.append(css);return true})()');
for(const tile of new Set(shots.map(v=>v.tile))){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');
 if(await run('sc.islandGeneration.profile.renderVariant')!==variant)throw Error('Wrong profile');
 for(const shot of shots.filter(v=>v.tile===tile)){
  await run('sc.debugPlaceGridPlayer(...'+JSON.stringify(tile===street.tile?[714.1,442.4]:await run('sc.islandGeneration.spawn.point'))+');true');
  const settings=await run('('+((v)=>{
   const g=sc.islandGeneration,c=sc.camera,r=sc.renderer;
   cancelAnimationFrame(sc.frame);
   sc.player.rotation.y=1.24;
   sc.playerMixer?.setTime(0);
   if(v.name==='traveler'){
    const p=sc.player.position;
    c.position.set(p.x+2.85,p.y+1.17,p.z+.77);c.lookAt(p.x,p.y+.84,p.z);
   }else if(v.name==='balcony'||v.name==='canopy'||v.name==='distance'){
    const [x,n,y,tx,tn,ty]=v.pose;
    c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+ty,-tn);
   }else{c.position.fromArray(v.camera);c.quaternion.fromArray(v.quaternion);}
   c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
   const focus=v.pose?[v.pose[3],g.height(v.pose[3],v.pose[4])+v.pose[5],-v.pose[4]]:sc.player.position.toArray();
   g.update(18,c,false);sc.sun.target.position.fromArray(focus);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
   sc.sun.shadow.needsUpdate=true;r.render(sc.scene,c);
   const materials=new Set();
   sc.activeTraveler.vrm.scene.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m)});
   return {camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,player:sc.player.position.toArray(),profile:g.profile,
    vrm:[...materials].map(m=>({type:m.type,toneMapped:m.toneMapped,map:m.map?.colorSpace,receiveShadow:m.userData.receiveShadow})),
    draws:r.info.render.calls,triangles:r.info.render.triangles,
    timerQuery:!!r.getContext().getExtension('EXT_disjoint_timer_query_webgl2')};
  }).toString()+')('+JSON.stringify(shot)+')');
  await capture('phase03e1-'+variant+'-'+shot.name);
  results.push({name:shot.name,...settings});
 }
 if(process.argv[4]==='short'){
  const sample=await run('new Promise(done=>{const r=sc.renderer,t0=performance.now(),data=[];let last;function draw(t){if(last!==undefined&&t-t0>1000)data.push(t-last);last=t;r.render(sc.scene,sc.camera);if(t-t0<6500)requestAnimationFrame(draw);else done(data)}requestAnimationFrame(draw)})');
  tiles.push({tile,frameSeriesMs:sample});
 }
 await run('sc.animate();true');
}
if(variant==='b'&&extra){
 await run('app.enterGridById('+JSON.stringify(street.tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(street.tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 await run('sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
 await until('sc.animationState==="walk"');
 await capture('phase03e1-after-walking');
 await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));true');
}
if(variant==='b'&&!extra&&!clean){
 const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
 const loaded=[];
 for(const entry of catalog.manifests){
  const id=JSON.stringify(entry.tileId);
  await run('app.enterGridById('+id+');true');
  await until('sc.islandGeneration?.manifest.tileId==='+id+'&&!!sc.activeTraveler');
  await click('.grid-view-switch button:first-child');
  await click('.grid-view-switch button:last-child');
  loaded.push(await run('({id:sc.islandGeneration.manifest.tileId,blocker:sc.gridBlockReason(sc.islandGeneration.spawn.point),memory:{...sc.renderer.info.memory}})'));
 }
 fs.writeFileSync('artifacts/saunter-phase03e1-browser-qa.json',JSON.stringify({loaded,errors},null,2)+'\n');
}
const output='artifacts/saunter-phase03e1-'+variant+(extra?'-extra':'')+'.json';
const previous=clean?JSON.parse(fs.readFileSync(output,'utf8')):null;
const merged=previous?previous.results.map(view=>results.find(r=>r.name===view.name)??view):results;
fs.writeFileSync(output,JSON.stringify({resolution:[1440,900],results:merged,tiles:previous?.tiles??tiles,errors},null,2)+'\n');
console.log(variant,results.length,errors);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
