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

const saved=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4-baseline.json','utf8')).shots.find(s=>s.name==='entrance-water');
try{
 await run('app.enterGridById('+JSON.stringify(saved.tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(saved.tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 const result=await run(`(async()=>{
  const v=${JSON.stringify(saved)},T=await import('/node_modules/.vite/deps/three.js');
  const g=sc.islandGeneration,c=sc.camera;
  cancelAnimationFrame(sc.frame);
  c.position.fromArray(v.camera);c.quaternion.fromArray(v.quaternion);c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
  g.update(18,c,false);
  sc.renderer.render(sc.scene,c);
  const samples=[];
  const terrain=g.surfaces.filter(m=>m.name.toLowerCase().includes('terrain')||m===g.surfaces[0]);
  for(const screen of [[345,144],[516,150],[751,154],[975,122],[1017,128],[1256,110]]){
   const ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2(screen[0]/720-1,1-screen[1]/450),c);
   const normal=ray.intersectObjects(terrain,false)[0];
   const mats=[...new Set(terrain.flatMap(m=>[m.material]).flat())];
   const sides=mats.map(m=>m.side);
   const any=(()=>{
    try{mats.forEach(m=>m.side=T.DoubleSide);return ray.intersectObjects(terrain,false)[0]}
    finally{mats.forEach((m,i)=>m.side=sides[i])}
   })();
   samples.push({screen,normal:normal?.distance??null,anySide:any?.distance??null,
    hit:any?.point.toArray(),landHeight:any&&g.height(any.point.x,-any.point.z)});
  }
  return {camera:v.camera,gridHeight:g.height(c.position.x,-c.position.z),
   blockReason:sc.gridBlockReason([c.position.x,-c.position.z]),terrain:terrain.map(m=>m.name),samples};
 })()`);
 await capture('phase03e4a-entrance-water-diagnostic');
 fs.writeFileSync('artifacts/saunter-phase03e4a-entrance-water-audit.json',JSON.stringify({result,errors},null,2)+'\n');
 console.log(result);
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}