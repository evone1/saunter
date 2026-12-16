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

const profile=process.argv[3]??'b';
const tile='3826-E184000-N2469000';
const first=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4c-before.json','utf8')).shots.find(s=>s.name==='reef-bed');
try{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 const result=await run(`(async()=>{
  const v=${JSON.stringify(first)},g=sc.islandGeneration,c=sc.camera,r=sc.renderer;
  cancelAnimationFrame(sc.frame);c.position.fromArray(v.camera);c.quaternion.fromArray(v.quaternion);
  c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
  const ocean=g.root.getObjectByName('World-phase ocean and GIS shoreline');
  const gl=r.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),frames=[],ticks=[];
  const raf=()=>new Promise(requestAnimationFrame);
  let query=null,disjoint=false;
  if(ext){
   ocean.onBeforeRender=()=>{if(!query){query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,query)}};
   ocean.onAfterRender=()=>{if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))gl.endQuery(ext.TIME_ELAPSED_EXT)};
  }
  function frame(seconds){
   g.update(seconds,c,false);r.render(sc.scene,c);
   if(query){
    if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjoint=true;
    if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
     ticks.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);gl.deleteQuery(query);query=null;
    }
   }
  }
  let prev=await raf(),warm=prev;
  while(prev-warm<1400){prev=await raf();frame((prev-warm)*.001);}
  let start=prev;
  while(prev-start<8000){const now=await raf();frame(18+(now-start)*.001);frames.push(now-prev);prev=now;}
  ocean.onBeforeRender=()=>{};ocean.onAfterRender=()=>{};
  if(query)gl.deleteQuery(query);
  const T=await import('/node_modules/.vite/deps/three.js');
  const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),.24);
  const base=g.surfaces,marks=new T.Vector3();let count=0;
  for(let iy=0;iy<9;iy++)for(let ix=0;ix<16;ix++){
   ray.setFromCamera(new T.Vector2((ix+.5)/8-1,(iy+.5)/4.5-1),c);
   if(!ray.ray.intersectPlane(plane,marks))continue;
   const distance=marks.distanceTo(c.position);
   ray.far=distance;
   if(!ray.intersectObjects(base,false).length)count++;
  }
  const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
  return {style:g.oceanStats(),gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    estimatedOceanFraction:count/144,method:'16x9 rays against sea plane and indexed ground surfaces; excludes props and foliage',
    fps:1000/avg(frames),frameTimeMs:avg(frames),frames,gpuTimer:{supported:!!ext,disjoint,
     meanMs:ext&&!disjoint&&ticks.length?avg(ticks):null,samples:ext&&!disjoint?ticks.length:0},render:{...r.info.render}};
 })()`);
 fs.writeFileSync('artifacts/saunter-phase03e4c-fixed-'+profile+'.json',JSON.stringify({result,errors},null,2)+'\n');
 console.log(profile,result.fps,result.gpuTimer,result.estimatedOceanFraction,errors.map(x=>x.slice(0,100)));
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}