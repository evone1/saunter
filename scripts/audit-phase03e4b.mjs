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

const tile='3826-E186000-N2472000';
try{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 const source=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
 const ring=source.harborWater.find(x=>x.id==='osm:way:232294174').ring.map(([e,n])=>[e-186000,n-2472000]);
 const r=await run('('+((ring)=>{
  const g=sc.islandGeneration,port=g.root.getObjectByName('Phase 03E-4B Baisha quay');
  const tests=[];
  for(let i=1;i<ring.length;i++){
   const a=ring[i-1],b=ring[i],dx=b[0]-a[0],dn=b[1]-a[1],d=Math.hypot(dx,dn);
   for(const t of [.10,.50,.90])for(const offset of [-2,-.5,0,.5,2]){
    const point=[a[0]+dx*t+offset*dn/d,a[1]+dn*t-offset*dx/d];
    tests.push({segment:i,point,blocker:sc.gridBlockReason(point),y:g.height(...point)});
   }
  }
  const roster=xs=>port?xs.filter(o=>port.getObjectById(o.id)).length:0;
  return {tests,contacts:roster(g.surfaces),cameraObstacles:roster(g.cameraObstacles),port:g.portStats?.()};
 }).toString()+')('+JSON.stringify(ring)+')');
 const variant=process.argv[3]??'on';
 fs.writeFileSync('artifacts/saunter-phase03e4b-collision-'+variant+'.json',JSON.stringify({variant,...r,errors},null,2)+'\n');
 if(variant==='on'){
  const baseline=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4b-collision-off.json','utf8'));
  const differences=r.tests.filter((v,i)=>v.blocker!==baseline.tests[i]?.blocker||v.y!==baseline.tests[i]?.y);
  fs.writeFileSync('artifacts/saunter-phase03e4b-collision-audit.json',JSON.stringify({count:r.tests.length,differences,
    water:r.tests.filter(v=>v.blocker==='WATER_COLLISION').length,contacts:r.contacts,cameraObstacles:r.cameraObstacles},null,2)+'\n');
  const before=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e4b-before.json','utf8'));
  fs.writeFileSync('artifacts/saunter-phase03e4b-geometry-audit.json',JSON.stringify({oldWallTriangles:before.shots[0].oldWallTriangles,
    scope:'Visual only; existing mapped harbor-water edge and unmodified quayside paved band',...r.port,errors},null,2)+'\n');
  if(differences.length||r.contacts||r.cameraObstacles||!r.port?.stats.length)throw Error('Port audit mismatch');
 }
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}