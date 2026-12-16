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
const grid='3826-E186000-N2472000';
const enter=async id=>{
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
};
await enter(grid);
await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true');
await click('.grid-view-switch button:last-child');
const details=[];
for(const cell of ['sheer-right','shutter-blue','diamond-grille','shutter-sliding-glass']){
 const pose=await run('('+((cell)=>{
   const g=sc.islandGeneration,c=sc.camera;
   let best,score=-Infinity;
   for(const b of g.structure.buildings)for(const face of g.appearances.get(b.id)?.facades??[]){
     const a=b.ring[face.edge],z=b.ring[(face.edge+1)%b.ring.length],l=Math.hypot(z[0]-a[0],z[1]-a[1]);
     if(l<.2)continue;
     const dx=(z[0]-a[0])/l,dn=(z[1]-a[1])/l;
     for(const o of face.openings.value.filter(o=>o.atlasCell===cell)){
       const x=a[0]+dx*o.along,n=a[1]+dn*o.along,dist=o.kind==='window'?3.2:3.7;
       const cx=x+dn*dist-dx*.44,cn=n-dx*dist-dn*.44;
       if(sc.gridBlockReason([cx,cn]))continue;
       const weight=o.width-Math.abs(g.height(cx,cn)-b.base)*.4;
       if(weight<score)continue;
       score=weight;best={id:b.id,c:[cx,b.base+o.bottom+o.height*.56,-cn],t:[x,b.base+o.bottom+o.height*.49,-n]};
     }
   }
   if(!best)return null;
   cancelAnimationFrame(sc.frame);c.position.fromArray(best.c);c.lookAt(...best.t);c.updateMatrixWorld();
   g.update(18,c,false);if(sc.sun)sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
   return {...best,quaternion:c.quaternion.toArray(),fov:c.fov};
 }).toString()+')('+JSON.stringify(cell)+')');
 if(pose){await capture('phase03a-detail-'+cell);details.push({cell,...pose})}
}
await run('sc.animate();true');
const cameraQA=await run('('+(()=>{
 const point=sc.findBuildingApproachCase();
 if(!point)throw Error('No building approach test location');
 sc.debugPlaceGridPlayer(...point.from);
 const [e,n]=point.vector;
 sc.cameraYaw=Math.atan2(e,-n);
 sc.followYaw=sc.cameraYaw;
 sc.updateFollowCamera(0);
 const distance=sc.followDistance, ideal=sc.cameraDistance;
 if(!(distance>0&&distance<ideal))throw Error('Camera was not avoiding the building');
 return {distance,ideal};
}).toString()+')()');
const catalog=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const ids=[...new Set(JSON.stringify(catalog).match(/3826-E[0-9]+-N[0-9]+/g))];
if(ids.length!==11)throw Error('Unexpected grid catalog: '+ids);
const tiles=[];
for(const id of ids){
 await enter(id);
 await click('.grid-view-switch button:first-child');await wait(170);
 await click('.grid-view-switch button:last-child');await wait(180);
 const state=await run('(()=>{const g=sc.islandGeneration;return {id:g.manifest.tileId,spawn:g.spawn,traveler:!!sc.activeTraveler,spawnBlocker:sc.gridBlockReason(g.spawn.point),textures:sc.renderer.info.memory.textures}})()');
 if(state.id!==id||!state.traveler||state.spawnBlocker)throw Error('Tile '+id);
 tiles.push(state);
}
fs.writeFileSync('artifacts/saunter-phase03a-browser-qa.json',JSON.stringify({details,cameraQA,tiles,errors},null,2)+'\n');
console.log({details,cameraQA,tiles,errors});await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
