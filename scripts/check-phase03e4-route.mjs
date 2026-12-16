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


const tileId='3826-E186000-N2472000';
await run('app.enterGridById('+JSON.stringify(tileId)+');true');
await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tileId)+'&&!!sc.player');
await click('.grid-view-switch button:last-child');
const route=await run('('+(()=>{
 const g=sc.islandGeneration,s=g.structure.segments.find(s=>s.id==='232294157:5');
 const dir=s.b.map((v,i)=>(v-s.a[i])/s.length);
 const point=d=>s.a.map((v,i)=>v+dir[i]*d);
 const intervals=[];let start=null;
 for(let d=1;d<=s.length-1;d+=.5){
  if(sc.gridBlockReason(point(d))){if(start!==null)intervals.push([start,d-.5]);start=null;}
  else start??=d;
 }
 if(start!==null)intervals.push([start,Math.floor((s.length-1)*2)/2]);
 const best=intervals.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
 if(best[1]-best[0]<117)throw Error('No long safe interval');
 const begin=best[0]+4,end=begin+112;
 const yaw=Math.atan2(-dir[0],dir[1]);
 sc.debugPlaceGridPlayer(...point(begin));sc.cameraYaw=yaw;
 return {tile:g.manifest.tileId,origin:g.manifest.sceneOrigin,segment:s.id,interval:best,start:point(begin),end:point(end),
  stepMeters:.5,usableEnd:end,heading:yaw,validation:'All centerline probes pass gridBlockReason in the saved interval'};
}).toString()+')()');
const trace=await run(`(async()=>{
 const prior=sc.player.position.clone(),start=performance.now();
 window.dispatchEvent(new KeyboardEvent('keydown',{key:'w',code:'KeyW',bubbles:true,cancelable:true}));
 await new Promise(done=>setTimeout(done,2800));
 return {meters:sc.player.position.distanceTo(prior),elapsedMs:performance.now()-start,state:sc.animationState,
  end:sc.player.position.toArray(),camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov}
})()`);
if(trace.state!=='walk'||trace.meters<2)throw Error('Route movement smoke test did not advance');
await capture('phase03e4-baseline-harbor-walking');
await run("window.dispatchEvent(new KeyboardEvent('keyup',{key:'w',code:'KeyW',bubbles:true}));true");
fs.writeFileSync('artifacts/saunter-phase03e4-route.json',JSON.stringify({route,trace,errors},null,2)+'\n');
console.log(route,trace);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
