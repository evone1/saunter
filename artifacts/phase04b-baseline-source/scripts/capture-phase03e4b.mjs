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

const phase=process.argv[3]??'before';
const tile='3826-E186000-N2472000';
const baseline=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4-baseline.json','utf8'));
const names=['port-approach','harbor-panorama','quay-wall','quay-waterline','breakwater-profile','harbor-aerial','harbor-exit-horizon'];
const views=baseline.shots.filter(s=>names.includes(s.name));
views.push(...[
 ['entrance-water',[540,2.65,-744],[518,2.5,-745]],
 ['quay-corner',[604,5,-744],[614,3,-732]],
 ['quay-cap',[612,6,-731],[617,2.6,-730]],
 ['quay-joint',[639,3,-724],[639,1.9,-714]],
 ['pier-end',[499,4,-801],[510,2.25,-794]],
 ['land-connection',[749,8,-635],[749,2,-666]],
 ['harbor-walking',[783,5,-651],[761,2,-669]],
 ['port-far',[749,80,-908],[602,2,-703]],
].map(([name,camera,target])=>({name,tile,camera,target,fov:36})));
await run('app.enterGridById('+JSON.stringify(tile)+');true');
await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
await click('.grid-view-switch button:last-child');
await wait(800);
const filename='artifacts/saunter-phase03e4b-'+phase+'.json';
const only=process.env.SAUNTER_CAPTURE_VIEW;
const shots=only&&fs.existsSync(filename)?JSON.parse(fs.readFileSync(filename)).shots.filter(v=>v.name!==only):[];
for(const v of (only?views.filter(v=>v.name===only):['before','after'].includes(phase)?views:views.filter(v=>v.name==='quay-corner'))){
 const pose=await run('('+((v)=>{
   cancelAnimationFrame(sc.frame);
   const c=sc.camera,g=sc.islandGeneration;
   sc.debugPlaceGridPlayer(785.4813019646713,651.9838885444558);
   c.position.fromArray(v.camera);
   if(v.quaternion)c.quaternion.fromArray(v.quaternion);else c.lookAt(...v.target);
   c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(18,c,v.name==='harbor-aerial');
   sc.sun.target.position.fromArray(v.shadowFocus??v.target);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
   sc.sun.shadow.needsUpdate=true;
   sc.renderer.render(sc.scene,c);
   const old=g.root.getObjectByName('Inferred quay face on mapped water boundary');
   return {name:v.name,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,player:sc.player.position.toArray(),
     waterTime:18,ground:g.height(c.position.x,-c.position.z),blocked:sc.gridBlockReason([c.position.x,-c.position.z]),
     oldWallTriangles:old?.geometry.getAttribute('position').count/3||0,port:g.portStats?.(),render:{...sc.renderer.info.render}};
 }).toString()+')('+JSON.stringify(v)+')');
 shots.push(pose);
 await capture('phase03e4b-'+phase+'-'+v.name);
 fs.writeFileSync(filename,JSON.stringify({resolution:[1440,900],shots,errors},null,2)+'\n');
}
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();