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

const route=process.argv[3]??'port';
const tile=route==='reef'?'3826-E184000-N2469000':'3826-E186000-N2472000';
const key=(type,code,key,virtualKey)=>send('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode:virtualKey});
try{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 await until('sc.$props?.gridView==="walk" || document.querySelector(".grid-view-switch button:last-child").getAttribute("aria-pressed")==="true"');
 await key('rawKeyDown','Escape','Escape',27);await key('keyUp','Escape','Escape',27);
 const start=await run(`(()=>{
  const [a,b]=${JSON.stringify(route==="reef"?[[657.6840784067884,745.1159470232343],[680.111356857642,759.122957819828]]:[[785.4813019646713,651.9838885444558],[693.7967766864382,716.3107711403429]])};
  const start=a;
  const placement=sc.debugPlaceGridPlayer(...start);
  if(placement!=='PLACED')throw Error(placement);
  sc.resetMovement();sc.cameraYaw=Math.atan2(a[0]-b[0],b[1]-a[1]);
  return sc.player.position.toArray();
 })()`);
 await key('rawKeyDown','KeyW','w',87);
 await until('sc.animationState==="walk"&&Math.hypot(sc.player.position.x-'+start[0]+',sc.player.position.z-('+start[2]+'))>1.3');
 const result=await run(`(()=>{
  cancelAnimationFrame(sc.frame);
  return {state:sc.animationState,start:${JSON.stringify(start)},pose:sc.player.position.toArray(),
   camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray()};
 })()`);
 await capture('phase03e4c-after-'+route+'-walking');
 result.distance=Math.hypot(result.pose[0]-start[0],result.pose[2]-start[2]);
 fs.writeFileSync('artifacts/saunter-phase03e4c-'+route+'-walking-capture.json',JSON.stringify(result,null,2)+'\n');
 console.log(result);
}finally{
 await key('keyUp','KeyW','w',87).catch(()=>{});
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}