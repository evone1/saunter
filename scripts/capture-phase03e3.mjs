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
await send('Page.navigate',{url:process.env.SAUNTER_DEV_URL??('http://127.0.0.1:5183/?phase03e3='+ (process.argv[3]==='before'?'off':'on&vegetation-quality='+(process.argv[4]??'balanced')))});
await until('!!document.querySelector(".assistance-buttons")');
await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true');
const capture=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/saunter-'+name+'.png',Buffer.from(r.data,'base64'))};
const click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true');


const mode=process.argv[3]??'after', quality=process.argv[4]??'balanced';
const name=mode==='before'?'before':mode==='detail'?'details':mode==='debug'?process.argv[5]??'density':quality==='balanced'?'after':quality;
const path='artifacts/saunter-phase03e3-';
const former=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e2-after.json','utf8')).screens;
const earlier=JSON.parse(fs.readFileSync('artifacts/saunter-phase03b-after.json','utf8')).shots;
const rough=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-after.json','utf8')).shots;
const tile='3826-E186000-N2472000',cape='3826-E183000-N2469000',reef='3826-E184000-N2469000';
const views=[...former.filter(v=>['street','walking','entry','canopy','distance','apron','cape','coast','palm','alley','balcony'].includes(v.name)),
 ...earlier.filter(v=>['frond','branch','tree-near','tree-mid','tree-far','vine','cape-canopy'].includes(v.name)),
 ...rough.filter(v=>['grass-border','roots','understory','shoulder','meadow','hill','cliff','shelf','asphalt','harbor'].includes(v.name))];
const chosen=mode==='detail'?[]:mode==='debug'?views.filter(v=>['roots','cape','palm'].includes(v.name)):
 quality==='balanced'?views:views.filter(v=>['street','walking','roots','cape','palm'].includes(v.name));
const shots=[],audit=[];
await run('(()=>{const css=document.createElement("style");css.textContent=".poi-markers{visibility:hidden}";document.head.append(css);return true})()');
for(const id of [tile,cape,reef]){
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.activeTraveler&&!!sc.player || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await click('.grid-view-switch button:last-child');
 const state=await run('({meadow:sc.islandGeneration.meadowStats?.(),canopy:sc.islandGeneration.vegetationStats(),profile:sc.islandGeneration.profile.id})');
 audit.push({id,...state});
 if(mode==='quick'){
  const validation=await run('({vegetation:sc.islandGeneration.meadowStats?.()?.totals,renderer:sc.renderer.info.render})');
  if(!validation.vegetation?.[0])throw Error('grass missing: '+id);
  console.log(id,validation);
 }
 for(const v of chosen.filter(v=>v.tile===id)){
  if(mode==='quick'&&!['street','meadow','palm'].includes(v.name))continue;
  const snap=await run('('+((v)=>{
   const g=sc.islandGeneration,c=sc.camera,r=sc.renderer;
   cancelAnimationFrame(sc.frame);
   if(v.player)sc.debugPlaceGridPlayer(v.player[0],-v.player[2]);else sc.debugPlaceGridPlayer(...g.spawn.point);
   sc.player.rotation.y=1.24;sc.playerMixer?.setTime(0);
   c.position.fromArray(v.camera);c.quaternion.fromArray(v.quaternion);c.fov=v.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(18,c,false);
   sc.sun.target.position.copy(sc.player.position);
   sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.shadow.needsUpdate=true;
   r.render(sc.scene,c);
   return {name:v.name,tile:g.manifest.tileId,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,
    player:sc.player.position.toArray(),meadow:g.meadowStats?.(),render:{...r.info.render},resources:{...r.info.memory}};
  }).toString()+')('+JSON.stringify(v)+')');
  shots.push(snap);await capture('phase03e3-'+(mode==='quick'?'quick':name)+'-'+v.name);
 }
 if((mode==='after'&&quality==='balanced'||mode==='detail')&&id!==cape){
  const ground=id===tile?Object.entries(state.meadow?.samples??{}).map(([kind,points])=>[kind,points[0],false]):[];
  const canopyKinds=id===reef?['palm-single-frond']:id===tile?['broadleaf-side-cluster','creeping-vine-atlas']:[];
  const featured=canopyKinds.map(kind=>{
   const p=state.canopy.samples.find(p=>p.kind===kind);
   return [kind,p?.point,true,p?.owner];
  });
  for(const [kind,point,canopy,owner] of [...ground,...featured]){
   if(!point)continue;
   await run('('+((values)=>{
    const [point,canopy,kind,owner]=values,g=sc.islandGeneration,c=sc.camera;
    const [x,y,z]=point,offset=canopy?3.2:1.02;
    cancelAnimationFrame(sc.frame);
    let nx=.86,nz=.51;
    c.position.set(x+offset,y+.65,z+offset*.58);c.lookAt(x,y,z);c.updateMatrixWorld();g.update(18,c,false);
    if(kind==='creeping-vine-atlas'){
     const b=g.structure.buildings.find(b=>b.id===Number(owner.split(':').at(-1)));
     if(b?.front){
      const a=b.ring[b.front.index],v=b.ring[(b.front.index+1)%b.ring.length];
      const width=Math.hypot(v[0]-a[0],v[1]-a[1]);nx=(v[1]-a[1])/width;nz=(v[0]-a[0])/width;
     }
    }else if(!canopy){
     const matrix=c.matrix.clone();
     g.root.traverse(node=>{
      if(node.name!=='Phase 03E-3 meadow section')return;
      for(let i=0;i<node.count;i++){
       node.getMatrixAt(i,matrix);
       const m=matrix.elements;
       if(Math.hypot(x-m[12],z-m[14])>.025)continue;
       const length=Math.hypot(m[8],m[10]);nx=m[8]/length;nz=m[10]/length;
      }
     });
    }
    c.position.set(x+offset*nx,y+(canopy?.55:.64),z+offset*nz);
    c.lookAt(x,y+(kind==='creeping-vine-atlas'?-.42:canopy?0:.18),z);
    c.updateMatrixWorld();g.update(18,c,false);
    sc.sun.target.position.set(x,y,z);sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
    sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);
   }).toString()+')('+JSON.stringify([point,canopy,kind,owner])+')');
   await capture('phase03e3-detail-'+kind);
  }
 }
 if(id===tile&&quality==='balanced'&&(mode==='before'||mode==='after')){
  await click('.grid-view-switch button:first-child');
  const overview=await run('('+(()=>{
   const g=sc.islandGeneration,c=sc.camera;
   cancelAnimationFrame(sc.frame);
   c.position.set(790,130,-500);c.lookAt(711,9,-443);c.fov=36;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(18,c,true);sc.renderer.render(sc.scene,c);
   return {name:'overview',tile:g.manifest.tileId,camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,player:sc.player.position.toArray()};
  }).toString()+')()');
  shots.push(overview);await capture('phase03e3-'+name+'-overview');
 }
 await run('sc.animate();true');
}
if(mode==='after'&&quality==='balanced'){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler&&!!sc.player');
 await click('.grid-view-switch button:last-child');
 await run('sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
 await until('sc.animationState==="walk"');await wait(450);await capture('phase03e3-after-walking-live');
 await run('dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));true');
}
fs.writeFileSync(path+(mode==='quick'?'quick':name)+'.json',JSON.stringify({resolution:[1440,900],shots,audit,errors},null,2)+'\n');
console.log(mode,quality,shots.length,errors);
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
