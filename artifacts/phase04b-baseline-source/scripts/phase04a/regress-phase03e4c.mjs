// Phase 04A copy of scripts/check-phase03e4c.mjs: identical checks, but results are written to
// artifacts/phase04a/regress-03e4c/ so Codex's Phase 03E-4C artifacts are never overwritten.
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
const capture=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/phase04a/regress-03e4c/'+name+'.png',Buffer.from(r.data,'base64'))};
const click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true');

const reef='3826-E184000-N2469000',portTile='3826-E186000-N2472000',cape='3826-E183000-N2469000';
const ids=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8')).manifests.map(m=>m.tileId);
const read=name=>JSON.parse(fs.readFileSync('artifacts/saunter-'+name+'.json','utf8'));
const oldReef=read('phase03e4a-collision-audit').reef;
const oldPort=read('phase03e4b-collision-off').tests;
const variant=process.argv[3]??'on';
const data={collisions:[],resource:[],seams:{},errors};
const save=(name,value)=>{fs.mkdirSync('artifacts/phase04a/regress-03e4c',{recursive:true});fs.writeFileSync('artifacts/phase04a/regress-03e4c/'+name+'.json',JSON.stringify(value,null,2)+'\n')};
const select=async tile=>{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await until('!!document.querySelector(".grid-view-switch")'); // Phase 04A: scene card appears once the scene is explorable
};
try{
 await until('!!sc.homeGlobe');
 const before=await run('sc.homeGlobe.rotation.quaternion.toArray()');
 await run('sc.adjustView("right");true');
 await until('JSON.stringify(sc.homeGlobe.rotation.quaternion.toArray())!==JSON.stringify('+JSON.stringify(before)+')');
 const itinerary=variant==='off'?[portTile,reef]:[...new Set([reef,portTile,...ids]),reef,portTile,cape];
 for(const tile of itinerary){
  await select(tile);
  await click('.grid-view-switch button:first-child');
  await click('.grid-view-switch button:last-child');
  await wait(200);
  const checkpoints=tile===reef?oldReef:tile===portTile?oldPort:[];
  const pose=tile===reef?{camera:[726,24,-728],target:[706,0,-729]}:
    tile===portTile?{camera:[592,11.24,-809],target:[570,0,-820]}:null;
  const t=await run('('+((checkpoints,pose)=>{
   const g=sc.islandGeneration,r=sc.renderer,c=sc.camera;
   const sea=g.root.getObjectByName('World-phase ocean and GIS shoreline');
   const old=window.oceanDisposal,seen={};
   const assets={geometry:sea.geometry,material:sea.material};
   for(const key of ['shore','reefContact','sandMap','rubbleMap']){
    const texture=sea.material.uniforms[key]?.value;
    if(texture)assets[key]=texture;
   }
   for(const [key,resource] of Object.entries(assets)){
    seen[key]={count:0,name:resource.name};
    const listener=()=>{seen[key].count++;resource.removeEventListener('dispose',listener)};
    resource.addEventListener('dispose',listener);
   }
   window.oceanDisposal=seen;
   let drawn=0;
   if(pose){
    cancelAnimationFrame(sc.frame);
    c.position.fromArray(pose.camera);c.lookAt(...pose.target);c.updateMatrixWorld();
    sea.onAfterRender=()=>drawn++;g.update(18,c,false);r.render(sc.scene,c);
    sea.onAfterRender=()=>{};sc.animate();
   }
   const stats=g.oceanStats();
   const probes=checkpoints.map(p=>({point:p.point,blocked:sc.gridBlockReason(p.point),height:g.height(...p.point)}));
   const seam=[];
   if(stats.style!=='a'&&['3826-E184000-N2469000','3826-E183000-N2469000'].includes(g.manifest.tileId)){
    const u=sea.material.uniforms,[e,n]=g.manifest.sceneOrigin;
    const image=u.shore.value.image;
    for(let x=183976;x<=184024;x+=8)for(let y=2469304;y<=2469344;y+=8){
     const i=Math.floor((x-e-u.margin.value.x)/stats.shore.step);
     const j=Math.floor((y-n-u.margin.value.y)/stats.shore.step);
     const k=(i+j*image.width)*4;
     seam.push({world:[x,y],attributes:Array.from(image.data.slice(k,k+4)),phase:[x-e+u.origin.value.x,y-n+u.origin.value.y]});
    }
   }
   return {tile:g.manifest.tileId,style:stats.style,drawn,old,seen,stats,probes,seam,memory:{...r.info.memory},
    traveler:!!sc.activeTraveler,reef:!!g.reefStats,port:!!g.portStats,meadow:!!g.meadowStats};
  }).toString()+')('+JSON.stringify(checkpoints)+','+JSON.stringify(pose)+')');
  data.resource.push({...t,probes:undefined,seam:undefined});
  if(!data.collisions.some(x=>x.tile===tile))data.collisions.push({tile,probes:t.probes});
  if(t.seam.length)data.seams[tile]=t.seam;
  save('resource-'+variant,data.resource);
 }
 save('collision-'+variant,data.collisions);
 if(variant==='on'){
  const baseline=read('phase03e4c-collision-off');
  const result=data.collisions.filter(v=>v.probes.length).map(v=>{
   const old=baseline.find(x=>x.tile===v.tile).probes;
   return {tile:v.tile,probes:v.probes.length,water:v.probes.filter(x=>x.blocked==='WATER_COLLISION').length,
    mismatches:v.probes.filter((x,i)=>JSON.stringify(x)!==JSON.stringify(old[i])).length};
  });
  save('collision-audit',{result});
  const r=data.seams[reef],c=data.seams[cape];
  const same=c.filter((p,i)=>JSON.stringify(p)===JSON.stringify(r[i])).length;
  save('seam-audit',{comparison:'World-aligned RGBA texels and vertex shader phase',matched:same,total:c.length,tileA:reef,tileB:cape,samples:c});
  const leaks=data.resource.flatMap(x=>Object.entries(x.old??{}).filter(([,asset])=>asset.count!==1));
  const pass=leaks.length===0&&same===c.length&&result.every(x=>x.mismatches===0)&&
   data.resource.filter(x=>x.reef||x.port).every(x=>x.drawn>0);
  save('resource-audit',{pass,leaks,iterations:data.resource,errors});
  save('browser-qa',{globe:true,tiles:ids,transitions:itinerary.length-1,VRM:data.resource.every(x=>x.traveler),
   overviewAndWalk:true,reefAndPort:data.resource.some(x=>x.reef)&&data.resource.some(x=>x.port),resourcePass:pass,errors});
  if(!pass)throw Error('Ocean geometry/resource regression');
 }
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}