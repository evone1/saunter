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


const input=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4-baseline.json','utf8'));
const variant=process.argv[3]??'on';
const reefTile='3826-E184000-N2469000';
const saved=input.shots.filter(s=>s.name.startsWith('reef-')||s.name.startsWith('coast-seam'));
const extra=[
 ['front',[703,2.1,-734],[689,.03,-731]],['side',[701,1.6,-744],[693,.05,-731]],
 ['angle',[711,4.1,-737],[691,.22,-728]],['joint',[698,1.7,-730],[690,.10,-727]],
 ['top',[702,7.8,-731],[691,.16,-726]],['undercut',[700.6,.69,-730.7],[697.1,-.08,-730.7]],
 ['waterline',[700.7,.28,-731],[697,-.17,-731]],['land-join',[692,2,-719],[690,.06,-726]],
 ['low',[705,.63,-734],[694,.07,-731]],['middle',[721,7,-743],[690,.2,-731]],
 ['far',[789,22,-765],[691,.22,-731]],
].map(([name,camera,target])=>({name,tile:reefTile,camera,target,fov:36}));
const shots=[],tiles=[];
for(const tile of [reefTile,'3826-E183000-N2469000','3826-E186000-N2472000']){
 let views=[...saved,...extra].filter(s=>s.tile===tile);
 if(tile.startsWith('3826-E186'))views=input.shots.filter(s=>s.name==='entrance-water');
 if(variant!=='on'&&variant!=='off')views=views.filter(s=>['angle','undercut'].includes(s.name));
 if(process.env.SAUNTER_CAPTURE_VIEW)views=views.filter(s=>s.name===process.env.SAUNTER_CAPTURE_VIEW);
 if(!views.length)continue;
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.player');
 await click('.grid-view-switch button:last-child');
 const data=await run('('+(()=>{
  const g=sc.islandGeneration;
  const pos=g.spawn.point, candidates=g.structure.segments.filter(r=>r.length>5)
   .map(r=>({id:r.id,a:r.a,b:r.b,length:r.length,dist:Math.hypot((r.a[0]+r.b[0])/2-686,(r.a[1]+r.b[1])/2-730)}))
   .sort((a,b)=>a.dist-b.dist).slice(0,12);
  return {id:g.manifest.tileId,spawn:pos,geometry:g.reefStats?.(),baseline:g.surfaceAudit.reef,candidates};
 }).toString()+')()');
 tiles.push(data);
 for(const view of views){
  const shot=await run('('+((v)=>{
   const g=sc.islandGeneration,c=sc.camera;
   cancelAnimationFrame(sc.frame);
   if(v.player)sc.debugPlaceGridPlayer(v.player[0],-v.player[2]);
   c.position.fromArray(v.camera);
   if(v.quaternion)c.quaternion.fromArray(v.quaternion);else c.lookAt(...v.target);
   c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(18,c,false);
   sc.sun.target.position.fromArray(v.shadowFocus??v.target);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
   sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
   return {name:v.name,tile:g.manifest.tileId,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),
    player:sc.player.position.toArray(),fov:c.fov,reef:g.reefStats?.(),render:sc.renderer.info.render};
  }).toString()+')('+JSON.stringify(view)+')');
  shots.push(shot);await capture('phase03e4a-'+variant+'-'+view.name);
 }
 await run('sc.animate();true');
}
fs.writeFileSync('artifacts/saunter-phase03e4a-'+variant+(process.env.SAUNTER_CAPTURE_VIEW?'-'+process.env.SAUNTER_CAPTURE_VIEW:'')+'.json',JSON.stringify({resolution:[1440,900],shots,tiles,errors},null,2)+'\n');
console.log(shots.length,errors);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();