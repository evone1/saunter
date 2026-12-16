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
 fs.writeFileSync('artifacts/saunter-phase03e2-globe-qa.json',JSON.stringify({rotated,errors},null,2)+'\n');
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}


if(process.argv[3]!=='globe'){
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const results=[];
const disposed=[];
for(const tile of catalog.manifests){
 const id=JSON.stringify(tile.tileId);
 await run('app.enterGridById('+id+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+id+'&&!!sc.activeTraveler&&!!sc.player');
 await click('.grid-view-switch button:first-child');
 await click('.grid-view-switch button:last-child');
 results.push(await run('('+(()=>{
  const g=sc.islandGeneration;
  return {id:g.manifest.tileId,blocker:sc.gridBlockReason(g.spawn.point),vrm:!!sc.activeTraveler,resources:{...sc.renderer.info.memory},selected:g.residential.size};
 }).toString()+')()'));
 const last=await run('window.phase03e2Dispose??null');
 if(last){disposed.push(last);await run('delete window.phase03e2Dispose');}
 if(results.length===1){
  await run('('+(()=>{
   const building=sc.islandGeneration.root.getObjectByName('OSM visual structures');
   const sets={geometry:new Set(),material:new Set(),texture:new Set()};
   building.traverse(n=>{if(n.isInstancedMesh&&!n.userData.sharedGeometry){
    sets.geometry.add(n.geometry);
    if(!n.userData.sharedMaterial){sets.material.add(n.material);if(n.material.map)sets.texture.add(n.material.map);}
   }});
   window.phase03e2Dispose={};
   for(const [key,set] of Object.entries(sets)){
    const record=window.phase03e2Dispose[key]={expected:set.size,seen:0};
    for(const item of set){
     const listener=()=>{record.seen++;item.removeEventListener('dispose',listener)};
     item.addEventListener('dispose',listener);
    }
   }return true;
  }).toString()+')()');
 }
}
const camera=await run('('+(()=>{
 const hit=sc.findBuildingApproachCase();if(!hit)return null;
 sc.debugPlaceGridPlayer(...hit.from);sc.cameraYaw=Math.atan2(hit.vector[0],-hit.vector[1]);sc.followYaw=sc.cameraYaw;
 sc.updateFollowCamera(0);return {desired:sc.cameraDistance,actual:sc.followDistance};
}).toString()+')()');
fs.writeFileSync('artifacts/saunter-phase03e2-browser-qa.json',JSON.stringify({results,disposed,camera,errors},null,2)+'\n');
console.log(results.length,disposed,camera);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}
