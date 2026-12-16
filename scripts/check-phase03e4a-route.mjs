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

const tile='3826-E184000-N2469000';
try{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 await until('document.querySelector(".grid-view-switch button:last-child").getAttribute("aria-pressed")==="true"');
 const result=await run('('+(()=> {
  const g=sc.islandGeneration,c=sc.camera,reef=g.root.getObjectByName('Phase 03E-4A reef relief');
  const road=g.structure.segments.find(s=>s.id==='232321618:2');
  const delta=road.b.map((v,i)=>v-road.a[i]);
  const read=[];
  let faces;
  reef.traverse(o=>{if(o.isMesh&&o.name.startsWith('Phase 03E-4A'))o.onAfterRender=()=>faces+=o.geometry.getAttribute('position').count/3});
  cancelAnimationFrame(sc.frame);
  for(let i=0;i<=10;i++){
   const point=road.a.map((v,j)=>v+delta[j]*(.12+.076*i));
   for(const sign of [1,-1]){
    sc.debugPlaceGridPlayer(...point);
    sc.followYaw=sc.cameraYaw=Math.atan2(-delta[0]*sign,delta[1]*sign);
    sc.updateFollowCamera(0);
    c.updateMatrixWorld();g.update(18,c,false);
    faces=0;sc.renderer.render(sc.scene,c);
    read.push({point,sign,submittedReefTriangles:faces,lod:g.reefStats().lod,camera:c.position.toArray()});
   }
  }
  const approach=sc.findBuildingApproachCase();
  sc.debugPlaceGridPlayer(...approach.from);
  sc.followYaw=sc.cameraYaw=Math.atan2(approach.vector[0],-approach.vector[1]);
  sc.updateFollowCamera(0);
  const avoidance={requestedDistance:sc.cameraDistance,actualDistance:sc.followDistance,nearbyBuilding:sc.gridBlockReason(approach.to),
   registeredReefObstacles:sc.cameraObstacles.filter(m=>reef.getObjectById(m.id)).length,
   camera:c.position.toArray(),player:sc.player.position.toArray()};
  return {road:road.id,visible:read.filter(v=>v.submittedReefTriangles>0).length,total:read.length,read,avoidance};
 }).toString()+')()');
 fs.writeFileSync('artifacts/saunter-phase03e4a-route-visibility.json',JSON.stringify({result,errors},null,2)+'\n');
 console.log(result.visible,result.total,result.avoidance);
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}