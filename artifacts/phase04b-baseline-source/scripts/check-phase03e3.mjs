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
 fs.writeFileSync('artifacts/saunter-phase03e3-globe-qa.json',JSON.stringify({rotated,errors},null,2)+'\n');
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}


if(process.argv[3]!=='globe'){
const prefix='artifacts/saunter-phase03e3-';
const data=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const initial=data.manifests.map(x=>x.tileId);
const selected=['3826-E186000-N2472000','3826-E183000-N2469000','3826-E184000-N2469000'];
const cycle=process.argv.includes('cycle');
const itinerary=cycle?Array.from({length:12},(_,i)=>selected[i%3]):
 process.argv.includes('all')?[...initial,...Array.from({length:11},(_,i)=>selected[i%3])]:selected;
const audit=prefix+(cycle?'rendered-resource-audit':'resource-audit')+'.json';
const readings=[];
for(const id of itinerary){
 const previous=readings.at(-1);
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.player || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:first-child');await click('.grid-view-switch button:last-child');
 await wait(150);
 const sample=await run('('+((cycle)=>{
  const g=sc.islandGeneration,actual=sc.renderer.info,old=window.meadowDispose;
  if(cycle){
   const c=sc.camera,[x,n]=g.spawn.point;
   const point=g.meadowStats?.().samples?.['grass-blade-atlas']?.at(0)??[x,g.height(x,n),-n];
   cancelAnimationFrame(sc.frame);
   c.position.set(point[0]+4,point[1]+2,point[2]+3);c.lookAt(...point);c.updateMatrixWorld();
   g.update(18,c,false);
   sc.renderer.render(sc.scene,c);
  }
  const observed={geometries:new Set(),materials:new Set(),textures:new Set()};
  g.root.traverse(o=>{
   if(!o.isMesh||!o.name.startsWith('Phase 03E-3'))return;
   observed.geometries.add(o.geometry);observed.materials.add(o.material);if(o.material.map)observed.textures.add(o.material.map);
  });
  window.meadowDispose={};
  for(const [key,set] of Object.entries(observed)){
   const record=window.meadowDispose[key]={expected:set.size,seen:0};
   for(const obj of set){
    const listener=()=>{record.seen++;obj.removeEventListener('dispose',listener)};
    obj.addEventListener('dispose',listener);
   }
  }
  const raw=g.meadowStats?.();
  const checks=Object.values(raw?.samples??{}).flat().map(([x,,z])=>sc.gridBlockReason([x,-z]));
  return {id:g.manifest.tileId,blocker:sc.gridBlockReason(g.spawn.point),vrm:!!sc.activeTraveler,
   tally:g.meadowStats?.(false),snapshot:{...actual.memory},previousDisposed:old,
   samplesTested:checks.length,sampleBlockers:checks.filter(Boolean)};
 }).toString()+')('+cycle+')');
 readings.push(sample);
 fs.writeFileSync(audit,JSON.stringify({readings,errors},null,2)+'\n');
 if(sample.blocker||!sample.vrm||previous&&Object.values(sample.previousDisposed??{}).some(c=>c.seen!==c.expected))
  throw Error('Regression or resource mismatch '+id);
 console.log(id,sample.tally?.totals);
}
const camera=await run('('+(()=>{
 const hit=sc.findBuildingApproachCase();if(!hit)return null;
 sc.debugPlaceGridPlayer(...hit.from);sc.cameraYaw=Math.atan2(hit.vector[0],-hit.vector[1]);sc.followYaw=sc.cameraYaw;
 sc.updateFollowCamera(0);return {wanted:sc.cameraDistance,actual:sc.followDistance};
}).toString()+')()');
if(!cycle)fs.writeFileSync(prefix+'browser-qa.json',JSON.stringify({readings:readings.slice(0,initial.length),camera,errors},null,2)+'\n');
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}
