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

const tag=process.argv[3]??'before';
const read=name=>JSON.parse(fs.readFileSync('artifacts/saunter-'+name+'.json','utf8'));
const portTile='3826-E186000-N2472000',reef='3826-E184000-N2469000',cape='3826-E183000-N2469000',dafu='3826-E185000-N2470000';
const world=read('phase03e4-baseline');
const views=[
 ...read('phase03e4b-after').shots.filter(s=>['harbor-panorama','entrance-water','port-approach','quay-waterline','quay-corner','breakwater-profile','harbor-aerial','harbor-exit-horizon','harbor-walking'].includes(s.name)).map(s=>({...s,tile:portTile})),
 ...read('phase03e4a-on').shots.filter(s=>['reef-side','reef-shallow','reef-edge','reef-high','reef-coastal-walk','waterline','angle','coast-seam-east','coast-seam-west','middle'].includes(s.name)),
 ...world.shots.filter(s=>['cape-road','cape-distant','cape-vegetation'].includes(s.name)),
 ...[
  ['dafu-basin',dafu,[335,22,-492],[352,0,-528]],
  ['dafu-waterline',dafu,[335,7,-498],[341,1,-514]],
  ['dafu-approach',dafu,[296,14,-488],[358,0,-513]],
  ['reef-bed',reef,[726,24,-728],[706,0,-729]],
  ['cape-shallow',cape,[851,17,-450],[840,0,-467]],
 ].map(([name,tile,camera,target])=>({name,tile,camera,target,fov:36})),
];
const only=process.env.SAUNTER_OCEAN_VIEW;
const selected=only?views.filter(v=>v.name===only):tag==='before'||tag==='after'?views:views.filter(s=>['harbor-panorama','reef-bed','reef-shallow','harbor-exit-horizon'].includes(s.name));
const shots=[];
for(const tile of [...new Set(selected.map(s=>s.tile))]){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 await wait(300);
 for(const v of selected.filter(s=>s.tile===tile)){
  const pose=await run('('+((v,t)=>{
   cancelAnimationFrame(sc.frame);
   const g=sc.islandGeneration,c=sc.camera;
   const p=v.player??[g.spawn.point[0],0,-g.spawn.point[1]];
   sc.debugPlaceGridPlayer(p[0],-p[2]);
   c.position.fromArray(v.camera);
   if(v.quaternion)c.quaternion.fromArray(v.quaternion);else c.lookAt(...v.target);
   c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(t,c,v.name==='harbor-aerial');
   sc.sun.target.position.fromArray(v.shadowFocus??v.target??p);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
   sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
   return {name:v.name,tile:v.tile,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),
    p:sc.player.position.toArray(),fov:c.fov,time:t,ground:g.height(c.position.x,-c.position.z),
    render:{...sc.renderer.info.render},ocean:g.oceanStats?.()};
  }).toString()+')('+JSON.stringify(v)+','+Number(process.env.SAUNTER_WATER_TIME??18)+')');
  if(!pose.render.calls)throw Error("No scene draw: "+v.name);
  shots.push(pose);
  await wait(150); await capture('phase03e4c-'+tag+'-'+v.name);
  fs.writeFileSync('artifacts/saunter-phase03e4c-'+tag+'.json',JSON.stringify({resolution:[1440,900],shots,errors},null,2)+'\n');
 }
 await run('sc.animate();true');
}
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();