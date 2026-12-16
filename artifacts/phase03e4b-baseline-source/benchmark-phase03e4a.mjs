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
const phase='walk', kind=process.argv[3]??'street', tile=kind==='reef'?'3826-E184000-N2469000':'3826-E186000-N2472000';
const baseline=phase==='after'?JSON.parse(fs.readFileSync('artifacts/saunter-phase02-before.json','utf8')):null;
const views=[
 ['street',[717,440,2.05,734,429,1.15]],
 ['entry',[721,437,1.72,726,442,1.35]],
 ['balcony',[723,434,2.45,727,439,4.5]],
 ['canopy',[714,445,1.75,701,453,3]],
 ['paving',[729,433,1.48,718,440,.05]],
 ['harbor',[592,809,10,533,788,0]],
 ['distance',[690,461,2.6,656,493,6]],
 ['walking',null],
];
const enter=async id=>{
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
 if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true');
 await click('.grid-view-switch button:last-child');
};
await enter(tile);
if(phase==='walk'){
 const duration=Number(process.env.SAUNTER_BENCH_SECONDS??60)
 if(!Number.isFinite(duration)||duration<5||duration>120)throw Error('Invalid walking sample duration');
 const result=await run(`(async()=>{
   const g=sc.islandGeneration,route=[],kind=${JSON.stringify(kind)},remaining=[...(g.slice?.segments??[])];
   let cursor=g.slice?.endpoints[0];
   while(kind==="street"&&remaining.length){
     const nearest=remaining.flatMap((seg,i)=>[[seg.a,seg.b,i],[seg.b,seg.a,i]])
       .sort((a,b)=>Math.hypot(a[0][0]-cursor[0],a[0][1]-cursor[1])-Math.hypot(b[0][0]-cursor[0],b[0][1]-cursor[1]))[0];
     if(Math.hypot(nearest[0][0]-cursor[0],nearest[0][1]-cursor[1])>2)break;
     if(!route.length)route.push(nearest[0]);
     route.push(nearest[1]);cursor=nearest[1];remaining.splice(nearest[2],1);
   }
   if(kind==='port')route.push([785.4813019646713,651.9838885444558],[693.7967766864382,716.3107711403429]);
   if(kind==='reef'){
    const s=g.structure.segments.find(s=>s.id==='232321618:2');
    const point=t=>s.a.map((x,i)=>x+(s.b[i]-x)*t);
    route.push(point(.12),point(.88));
   }
   for(let i=1;i<route.length;i++)for(let t=0;t<=1;t+=.04){
    const p=route[i-1].map((v,k)=>v+(route[i][k]-v)*t);
    if(sc.gridBlockReason(p))throw Error('Unsafe route '+kind+' at '+p);
   }
   const first=route[0];
   const nextFrame=()=>new Promise(requestAnimationFrame);
   const key=(kind,k)=>window.dispatchEvent(new KeyboardEvent(kind,{key:k,code:k==='w'?'KeyW':'Space',bubbles:true,cancelable:true}));
   if(route.length<2||sc.gridBlockReason(first))throw Error('No valid walking route');
   sc.debugPlaceGridPlayer(first[0],first[1]);sc.resetMovement();
   let target=1,direction=1;
   const motion=()=>{const p=sc.player.position;
    if(Math.hypot(route[target][0]-p.x,route[target][1]+p.z)<.65){
      if(target===0||target===route.length-1)direction=-direction;
      target+=direction;
    }
    const [x,n]=route[target];sc.cameraYaw=Math.atan2(p.x-x,n+p.z);
   };
   motion();key('keydown','w');await new Promise(r=>setTimeout(r,3200));
   let previous=await nextFrame(),position=sc.player.position.clone(),covered=0,walkFrames=0;
   const start=previous, samples=[], snapshots=[];
   while(previous-start<${duration*1000}){
     motion();const t=await nextFrame();samples.push(t-previous);previous=t;
     covered+=position.distanceTo(sc.player.position);position.copy(sc.player.position);
     if(sc.animationState==='walk')walkFrames++;
     if(samples.length%120===0)snapshots.push({...sc.renderer.info.render,textures:sc.renderer.info.memory.textures,
       seconds:(t-start)/1000,lod:g.vegetationStats?.().cards,buildingLod:g.buildingLod?.(),meadow:g.meadowStats?.(false),geometry:sc.renderer.info.memory.geometries,reef:g.reefStats?.()});
   }
   key('keyup','w');const sorted=[...samples].sort((a,b)=>b-a),low=sorted.slice(0,Math.ceil(samples.length*.01));
   const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length,avgFrame=avg(samples);
   const gl=sc.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
   return {gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),seconds:(previous-start)/1000,fps:1000/avg(samples),
     onePercentLow:1000/avg(low),frameTimeMs:avg(samples),samples:samples.length,coveredMeters:covered,walkFrames,
     longestFrameMs:sorted[0],
     resolution:[1440,900],route,drawCalls:avg(snapshots.map(v=>v.calls)),triangles:avg(snapshots.map(v=>v.triangles)),
     textures:avg(snapshots.map(v=>v.textures)),end:sc.player.position.toArray(),
     ...(g.vegetationStats?{frameTimeStdDevMs:Math.sqrt(avg(samples.map(ms=>(ms-avgFrame)**2))),
        frameSeriesMs:samples,renderSamples:snapshots}:{} )};
 })()`);
 const interrupted=result.seconds>duration+1||result.longestFrameMs>1000;
 fs.writeFileSync(`artifacts/${process.env.SAUNTER_BENCH_PREFIX??'saunter-phase02'}-walk-${interrupted?'interrupted':'benchmark'}.json`,JSON.stringify({result,errors},null,2)+'\n');
 if(interrupted)process.exitCode=1;
 console.log({kind,fps:result.fps,low:result.onePercentLow,coveredMeters:result.coveredMeters,seconds:result.seconds,gpu:result.gpu,errors});
}else{
await run('sc.debugPlaceGridPlayer(714.1,442.4); sc.cameraYaw=Math.atan2(-.73,-.67);true');
await wait(650);
const metadata=[];
for(const [name,p] of views){
 if(p){
 const view=await run(`(()=>{const [x,n,y,tx,tn,dy]=${JSON.stringify(p)},g=sc.islandGeneration,c=sc.camera;cancelAnimationFrame(sc.frame);c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+dy,-tn);c.updateMatrixWorld();g.update(12,c,false);sc.renderer.render(sc.scene,c);return {camera:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov}})()`);
 metadata.push({name,...view});
 }else{
 await run('sc.animate();sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
 await wait(900);
 if(baseline){
   const pose=baseline.metadata.find(v=>v.name==='walking');
   await run(`(()=>{const pose=${JSON.stringify(pose)},camera=sc.camera;cancelAnimationFrame(sc.frame);
     camera.position.fromArray(pose.camera);camera.quaternion.fromArray(pose.quaternion);camera.updateMatrixWorld();
     sc.islandGeneration.update(12,camera,false);sc.renderer.render(sc.scene,camera);return true})()`);
 }
 metadata.push({name,...await run('({camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov,animation:sc.animationState,player:sc.player.position.toArray()})')});
 await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));true');
 }
 await capture('phase02-'+phase+'-'+name);
}
if(phase==='after'){
 const detail=await run(`(()=>{const g=sc.islandGeneration;return {slice:g.slice&&{...g.slice,lengthMeters:g.slice.segments.reduce((sum,s)=>sum+s.length,0)},
  origin:g.manifest.sceneOrigin,plants:g.groves,buildings:[...g.appearances.values()].filter(b=>b.facades.some(f=>f.trim))}})()`);
 fs.writeFileSync('artifacts/saunter-phase02-slice.json',JSON.stringify(detail,null,2)+'\n');
}
const audit=[];
const ids=await run('fetch("/assets/scenes/liu-qiu.catalog.json").then(r=>r.json()).then(c=>c.manifests.map(m=>m.tileId))');
for(const id of ids){
 await enter(id);
 audit.push(await run(`(async()=>{const T=await import('/node_modules/.vite/deps/three.js'),g=sc.islandGeneration,c=sc.camera;
 cancelAnimationFrame(sc.frame);
 if(g.manifest.tileId==='3826-E186000-N2472000'){c.position.set(717,g.height(717,440)+2.05,-440);c.lookAt(734,g.height(734,429)+1.15,-429);c.updateMatrixWorld();}
 g.update(12,c,false);const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));const types={};
 for(const mesh of g.root.children){if(!mesh.isInstancedMesh)continue; const id=mesh.name.split(' / ')[0];if(!['island-tree','island-tree-distance','palm','palm-slice','palm-distance','coastal-shrub','sorrel'].includes(id))continue;
 const batch=types[id]??={points:{},parts:0};batch.parts++;
 mesh.geometry.computeBoundingSphere();for(let j=0;j<mesh.count;j++){const mat=new T.Matrix4();mesh.getMatrixAt(j,mat);const pos=new T.Vector3().setFromMatrixPosition(mat);
 const sphere=mesh.geometry.boundingSphere.clone().applyMatrix4(mat), key=(mesh.userData.placementOrigins?.[j]??[pos.x,-pos.z]).map(p=>+p.toFixed(2)).join(',');const seen=mesh.visible&&frustum.intersectsSphere(sphere);
 batch.points[key]=(batch.points[key]??false)||seen;}
 }
 const data=Object.fromEntries(Object.entries(types).map(([k,v])=>[k,{total:Object.keys(v.points).length,visible:Object.values(v.points).filter(Boolean).length,points:v.points}]));
 sc.animate();return {tile:g.manifest.tileId,types:data,traveler:!!sc.activeTraveler,
  reef:g.root.children.some(node=>node.name.startsWith('Inferred reef shelf'))};})()`));
 if(phase==='after'&&id==='3826-E184000-N2469000'){
  const shot=JSON.parse(fs.readFileSync('artifacts/saunter-phase01-D.json','utf8')).find(row=>row.name==='03-shore');
  await run(`(()=>{const pose=${JSON.stringify(shot)},camera=sc.camera;cancelAnimationFrame(sc.frame);
    camera.position.fromArray(pose.camera);camera.quaternion.fromArray(pose.quaternion);camera.updateMatrixWorld();
    sc.islandGeneration.update(12,camera,false);sc.renderer.render(sc.scene,camera);return true})()`);
  await capture('phase02-after-reef');
 }
}
fs.writeFileSync('artifacts/saunter-phase02-'+phase+'.json',JSON.stringify({metadata,audit,errors},null,2)+'\n');console.log(audit.map(x=>[x.tile,Object.fromEntries(Object.entries(x.types).map(([k,v])=>[k,[v.total,v.visible]]))]),errors);
}
await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);
ws.close();
