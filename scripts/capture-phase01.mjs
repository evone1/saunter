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
const phase=process.argv[3]??"D";
const views=[
 ['01-road','3826-E183000-N2469000',[820,591,2.2,835,600,1]],
 ['01-entry','3826-E183000-N2469000',[818,590,1.75,829,595,1.2]],
 ['03-land','3826-E184000-N2469000',[673,750,2.5,664,757,2.1]],
 ['03-shore','3826-E184000-N2469000',[673,750,2.4,686,730,.5]],
 ['11-street','3826-E186000-N2472000',[719,438,1.7,727,435,1.1]],
 ['11-harbor','3826-E186000-N2472000',[592,809,10,533,788,0]],
];
const out=[];
for(const [name,tile,p] of views){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError'); if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');await wait(350);
 const data=await run(`(()=>{const [x,n,y,tx,tn,dy]=${JSON.stringify(p)},g=sc.islandGeneration,c=sc.camera;cancelAnimationFrame(sc.frame);c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+dy,-tn);c.updateMatrixWorld();g.update(12,c,false);sc.renderer.render(sc.scene,c);return {placements:g.living?.placements?.map(v=>({asset:v.assetId,position:v.position,source:v.provenance,paved:g.living.isPaved(v.position)})),patches:g.living?.patchCount,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,resolution:[1440,900],lighting:{sun:g.profile.sunIntensity,fill:g.profile.fillIntensity,offset:g.profile.sunOffset,shadowSize:g.profile.shadowSize,shadowExtent:g.profile.shadowExtent,toneMapping:g.profile.toneMapping},exposure:sc.renderer.toneMappingExposure,calls:sc.renderer.info.render.calls,triangles:sc.renderer.info.render.triangles,textures:sc.renderer.info.memory.textures}})()`);
 await capture('phase01-'+phase+'-'+name);
 if(name==='01-road'&&(phase==='before'||phase==='D')){
  data.bench=await run(`(async()=>{const tick=()=>new Promise(requestAnimationFrame),draw=()=>sc.renderer.render(sc.scene,sc.camera);let t=await tick();for(const start=t;t-start<3500;){draw();t=await tick()}const samples=[];for(const start=t;t-start<10000;){draw();const now=await tick();samples.push(now-t);t=now}const ms=samples.reduce((a,b)=>a+b,0)/samples.length;const slow=[...samples].sort((a,b)=>b-a).slice(0,Math.ceil(samples.length*.01));return {ms,fps:1000/ms,low:1000*slow.length/slow.reduce((a,b)=>a+b,0),samples:samples.length}})()`);
 }
 out.push({name,tile,...data});await run('sc.animate();true');
}
fs.writeFileSync('artifacts/saunter-phase01-'+phase+'.json',JSON.stringify(out,null,2)+'\n');console.log(out,errors);ws.close();await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);