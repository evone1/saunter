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

const tile='3826-E184000-N2469000';
try{
 await run('app.enterGridById('+JSON.stringify(tile)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler');
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true');
 await click('.grid-view-switch button:last-child');
 await wait(450);
 const audit=await run('('+(()=> {
  const g=sc.islandGeneration,owner=g.root.getObjectByName('Phase 03E-4A reef relief');
  const insideSurfaces=g.surfaces.filter(m=>owner.getObjectById(m.id)).length;
  const topology=[], probes=new Map();
  for(const group of owner.children.filter(o=>o.children[0]?.name==='Phase 03E-4A top')){
   const [top,wall]=group.children.map(m=>m.geometry.getAttribute('position'));
   const key=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)].join(',');
   const topKeys=new Set(Array.from({length:top.count},(_,i)=>key(top,i)));
   const edge=(a,b)=>a<b?a+'/'+b:b+'/'+a;
   const topEdges=new Map();
   for(let i=0;i<top.count;i+=3){
    const keys=[i,i+1,i+2].map(j=>key(top,j));
    for(const [a,b] of [[keys[0],keys[1]],[keys[1],keys[2]],[keys[2],keys[0]]]){
     const id=edge(a,b);topEdges.set(id,(topEdges.get(id)??0)+1);
    }
   }
   const rim=new Set();
   const marker=group.children[1].geometry.getAttribute('reefBlend');
   for(let i=0;i<wall.count;i+=3){
    const upper=[i,i+1,i+2].filter(j=>marker.getY(j)===1);
    if(upper.length===2)rim.add(edge(...upper.map(j=>key(wall,j))));
   }
   const missingRimEdges=[...rim].filter(id=>topEdges.get(id)!==1);
   const overSharedTopEdges=[...topEdges].filter(([,count])=>count>2).length;
   const wallTopKeys=new Set();
   for(let i=0;i<wall.count;i++){
    if(group.children[1].geometry.getAttribute('reefBlend').getY(i)===1)wallTopKeys.add(key(wall,i));
   }
   const missingTopVertices=[...wallTopKeys].filter(k=>!topKeys.has(k));
   topology.push({top:top.count/3,wall:wall.count/3,wallTopVertices:wallTopKeys.size,missingTopVertices,rimEdges:rim.size,missingRimEdges,overSharedTopEdges});
   if(!probes.size)for(let i=0;i<top.count;i+=3){
    const point=[0,2].map(component=>[i,i+1,i+2].reduce((s,j)=>s+top.getComponent(j,component),0)/3*(component===2?-1:1));
    const k=point.map(v=>v.toFixed(2)).join(',');
    if(!probes.has(k))probes.set(k,{point,blocker:sc.gridBlockReason(point)});
   }
  }
  const [a,b]=[[653.7966831694939,742.6880291760899],[683.6997234563751,761.36432030797]];
  const road=Array.from({length:11},(_,i)=>a.map((v,k)=>v+(b[k]-v)*(.12+.076*i)))
   .map(point=>({point,blocker:sc.gridBlockReason(point)}));
  const reef=[...probes.values()];
  return {geometry:g.reefStats(),topology,collision:{insideSurfaces,reef,road,
    walkableReef:reef.filter(p=>!p.blocker).length,blockedRoad:road.filter(p=>p.blocker).length}};
 }).toString()+')()');
 const save=(name,data)=>fs.writeFileSync('artifacts/saunter-phase03e4a-'+name+'.json',JSON.stringify(data,null,2)+'\n');
 save('geometry-edge-audit',{...audit.geometry,topology:audit.topology,errors});
 save('collision-audit-detailed',{...audit.collision,errors});
 if(audit.topology.some(l=>l.missingRimEdges.length||l.overSharedTopEdges))throw Error('Reef top/wall boundary mismatch');
 if(audit.collision.insideSurfaces||audit.collision.walkableReef||audit.collision.blockedRoad)throw Error('Reef collision mismatch');
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}