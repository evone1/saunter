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
const portTile='3826-E186000-N2472000',cape='3826-E183000-N2469000',reef='3826-E184000-N2469000';
const views={
 [portTile]:[
 ['street',[717,440,2.05,734,429,1.15]],['junction',[718,439,1.58,724,435,0]],
 ['asphalt',[724,438,1.21,729,439,0]],['wear',[725,438,1.6,729,437,0]],
 ['shoulder',[714,445,1.45,710,450,.08]],['entry',[721,437,1.72,726,442,1.35]],
 ['grass-border',[713,443,1.25,706,446,.08]],['roots',[703.8,444.5,1.5,699.68,447.36,.28]],
 ['understory',[704.8,443.5,1.75,699.68,447.36,.5]],
 ['quay',[592,809,8,536,788,.35]],['waterline',[590,788,4.7,542,789,.12]],
 ['harbor',[592,809,10,533,788,0]],['walking',null]],
 [cape]:[
 ['cape',[761,584,3,735,582,1.2]],['meadow',[754,583,1.2,748,580,.1]],
 ['hill',[784,597,20,730,585,3]]],
 [reef]:[
 ['shelf',[673,750,2.4,686,730,.5]],['cliff',[687,722,2.1,684,733,.01]],
 ['coast',[673,750,7.5,685,722,.9]]],
};
const old=phase==='after'?JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-before.json','utf8')):null;
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const tiles=[],shots=[];
for(const tile of [...Object.keys(views),...(old?catalog.manifests.map(t=>t.tileId).filter(t=>!views[t]):[])]){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 if(old){await click('.grid-view-switch button:first-child');await wait(140)}
 await click('.grid-view-switch button:last-child');await wait(180);
 const audit=await run('(()=>{const g=sc.islandGeneration;return {id:g.manifest.tileId,spawnBlocker:sc.gridBlockReason(g.spawn.point),traveler:!!sc.activeTraveler,resources:{...sc.renderer.info.memory},surface:g.surfaceAudit}})()');
 if(audit.spawnBlocker||!audit.traveler)throw Error('Bad spawn '+tile);
 tiles.push(audit);
 for(const [name,pose] of views[tile]??[]){
  const saved=old?.shots.find(shot=>shot.name===name);
  if(pose)await run('('+((v,saved)=>{
    const [x,n,y,tx,tn,h]=v,g=sc.islandGeneration,c=sc.camera;
    cancelAnimationFrame(sc.frame);
    if(saved){c.position.fromArray(saved.camera);c.quaternion.fromArray(saved.quaternion);c.fov=saved.fov;c.updateProjectionMatrix();}
    else{c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+h,-tn);}
    c.updateMatrixWorld();
    g.update(18,c,false);sc.sun.target.position.set(tx,g.height(tx,tn),-tn);
    sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
  }).toString()+')('+JSON.stringify(pose)+','+JSON.stringify(saved??null)+')');
  else{
    await run('sc.animate();sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
    await wait(850);
    const v=old?.shots.find(v=>v.name===name);
    if(v)await run('cancelAnimationFrame(sc.frame);sc.camera.position.fromArray('+JSON.stringify(v.camera)+');sc.camera.quaternion.fromArray('+JSON.stringify(v.quaternion)+');sc.camera.updateMatrixWorld();sc.renderer.render(sc.scene,sc.camera);true');
  }
  shots.push({name,tile,pose,...await run('({camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov,lighting:sc.islandGeneration.profile})')});
  await capture('phase03d-'+phase+'-'+name);
 }
 await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));sc.animate();true');
}
const requests=await run("performance.getEntriesByType('resource').filter(r=>r.name.includes('-phase03d-runtime')).map(r=>[r.name,r.responseStatus])");
fs.writeFileSync('artifacts/saunter-phase03d-'+phase+'.json',JSON.stringify({resolution:[1440,900],shots,tiles,requests,errors},null,2)+'\n');
console.log({shots:shots.length,tiles:tiles.length,requests:[...new Set(requests.map(r=>r.join(' ')))],errors});
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
