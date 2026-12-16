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
await send('Page.navigate',{url:process.env.SAUNTER_DEV_URL??('http://127.0.0.1:5183/?phase03e2='+ (process.argv[3]==='before'?'off':'on'))});
await until('!!document.querySelector(".assistance-buttons")');
await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;true');
const capture=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/saunter-'+name+'.png',Buffer.from(r.data,'base64'))};
const click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true');


const mode=process.argv[3]??'after';
const out='artifacts/saunter-phase03e2-';
const source=JSON.parse(fs.readFileSync('artifacts/saunter-phase03e1-render-settings.json','utf8')).b;
const original=JSON.parse(fs.readFileSync('artifacts/saunter-phase03d-after.json','utf8')).shots;
const portTile='3826-E186000-N2472000',cape='3826-E183000-N2469000',reef='3826-E184000-N2469000';
await run('(()=>{const css=document.createElement("style");css.textContent=".poi-markers{visibility:hidden}";document.head.append(css);return true})()');
const poses=[...source.results,...source.extra].map(v=>({...v,tile:original.find(o=>o.name===v.name)?.tile??(v.name==='palm'?reef:portTile)}));
const wanted=new Set(['street','walking','entry','balcony','distance','canopy','cape','coast','palm']);
const audit=[],screens=[];
const prior=mode==='after'?JSON.parse(fs.readFileSync(out+'before.json','utf8')).screens:null;
for(const tile of [portTile,cape,reef]){
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 const data=await run('('+(()=>{
  const g=sc.islandGeneration;
  const distance=b=>Math.hypot(b.ring[0][0]-g.spawn.point[0],b.ring[0][1]-g.spawn.point[1]);
  const secondary=new Set(g.slice?[]:g.structure.buildings.filter(b=>b.front&&b.front.distance<10)
   .sort((a,b)=>distance(a)-distance(b)).slice(0,4).map(b=>b.id));
  const list=g.structure.buildings.flatMap(b=>{
   const a=g.appearances.get(b.id),d=g.residential.get(b.id),f=a.facades.find(f=>f.edge===b.front?.index);
   if(!f||(!f.trim&&!d&&!secondary.has(b.id)))return [];
   const start=b.ring[f.edge],end=b.ring[(f.edge+1)%b.ring.length];
   return [{id:b.id,detail:d,type:a.type,height:a.height,floors:a.floors,roof:a.roof,footprint:a.footprint,
    front:f,start,end,base:b.base,cameraCollision:g.cameraObstacles.some(m=>m.userData.sourceId===a.geographicFeatureId),
    roofAttachments:a.roofAttachments}];
  });
  return {tile:g.manifest.tileId,list,placements:g.living.placements,
    lod:g.buildingLod(),thresholds:g.living.thresholds?.geometry.attributes.position.count??0};
 }).toString()+')()');
 audit.push(data);
 const views=poses.filter(v=>v.tile===tile&&wanted.has(v.name));
 const candidates=data.list.filter(b=>b.front.openings.value.length);
 const extra=[];
 if(prior){
  extra.push(...prior.filter(p=>p.tile===tile&&p.target));
 }else for(const [i,b] of candidates.slice(0,tile===portTile?6:1).entries()){
  const [a,q]=[b.start,b.end],len=Math.hypot(q[0]-a[0],q[1]-a[1]);
  const dx=(q[0]-a[0])/len,dn=(q[1]-a[1])/len;
  const door=b.front.openings.value.find(o=>o.kind!=='window')??b.front.openings.value[0];
  const window=b.front.openings.value.find(o=>o.kind==='window')??door;
  const balcony=b.front.attachments.value.find(o=>o.kind==='balcony');
  const at=(u,y,d)=>[a[0]+dx*u+dn*d,b.base+y,-a[1]-dn*u+dx*d];
  const add=(name,u,y,d,t=0,h=y)=>extra.push({name,tile,target:at(u,y,0),camera:at(u+t,h,d)});
  const label=tile===portTile?'building-'+(i+1):tile===cape?'cape-house':'reef-house';
  add(label+'-front',len/2,b.height.value*.48,Math.max(8,len*1.15));
  add(label+'-side',len/2,b.height.value*.49,4,len*.83+2);
  add(label+'-45',len/2,b.height.value*.49,Math.max(7,len*.72),len*.65+1);
  add(label+'-near',door.along,door.bottom+door.height*.5,2.2,.85);
  if(tile===portTile&&i===0){
   add('entry-45',door.along,door.height*.57,2.1,2);
   add('window-front',window.along,window.bottom+window.height/2,2.3);
   add('window-45',window.along,window.bottom+window.height/2,1.7,1.75);
   add('roof',len*.50,b.height.value+.25,9,2,b.height.value+4);
   add('apron',door.along,.02,4,2,2.15);
   add('alley',len-.18,1.2,4,2.7);
  }
  if(tile===portTile&&balcony&&!extra.some(v=>v.name==='balcony-under'))
   add('balcony-under',balcony.along??len/2,(balcony.bottom??3)+.16,4,2.15,1.6);
 }
 for(const v of [...views,...extra]){
  const fixed=await run('('+((s)=>{
   cancelAnimationFrame(sc.frame);
   const c=sc.camera,g=sc.islandGeneration,r=sc.renderer;
   const player=s.player??g.spawn.point;
   if(player.length===3)sc.debugPlaceGridPlayer(player[0],-player[2]);else sc.debugPlaceGridPlayer(...player);
   sc.player.rotation.y=1.24;
   sc.playerMixer?.setTime(0);
   c.position.fromArray(s.camera);
   if(s.target)c.lookAt(...s.target);else c.quaternion.fromArray(s.quaternion);
   c.fov=s.fov??36;c.updateProjectionMatrix();c.updateMatrixWorld();
   g.update(18,c,false);
   sc.sun.target.position.fromArray(s.target??sc.player.position.toArray());
   sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);
   sc.sun.shadow.needsUpdate=true;r.render(sc.scene,c);
   return {camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,player:sc.player.position.toArray(),lod:g.buildingLod()};
  }).toString()+')('+JSON.stringify(v)+')');
  screens.push({...v,...fixed});
  await capture('phase03e2-'+mode+'-'+v.name);
 }
 await run('sc.animate();true');
}
if(mode==='after'){
 await run('app.enterGridById('+JSON.stringify(portTile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(portTile)+'&&!!sc.activeTraveler');
 await click('.grid-view-switch button:last-child');
 await run('sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
 await until('sc.animationState==="walk"');
 await wait(500);
 await capture('phase03e2-after-walking-live');
 await run('dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));true');
}
fs.writeFileSync(out+mode+'.json',JSON.stringify({screens,audit,errors},null,2)+'\n');
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
