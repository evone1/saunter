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
const data=JSON.parse(fs.readFileSync('public/assets/scenes/liu-qiu.catalog.json','utf8'));
const select=async id=>{
 await run('app.enterGridById('+JSON.stringify(id)+');true');
 await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(id)+'&&!!sc.activeTraveler');
};
const filename=name=>'artifacts/saunter-phase03e4b-'+name+'.json';
const save=(name,data)=>fs.writeFileSync(filename(name),JSON.stringify(data,null,2)+'\n');
try{
 await until('!!sc.homeGlobe');
 const before=await run('sc.homeGlobe.rotation.quaternion.toArray()');
 await run('sc.adjustView("right");true');
 await until('JSON.stringify(sc.homeGlobe.rotation.quaternion.toArray())!==JSON.stringify('+JSON.stringify(before)+')');
 const iterations=[];
 const ids=data.manifests.map(m=>m.tileId);
 const cells=[...new Set([tile,...ids]),tile,ids[0]];
 for(const id of cells){
  await select(id);
  await click('.grid-view-switch button:first-child');
  await wait(60);
  await click('.grid-view-switch button:last-child');
  const sample=await run('('+(()=> {
   const g=sc.islandGeneration,c=sc.camera,owner=g.root.getObjectByName('Phase 03E-4B Baisha quay');
   const disposed=window.reefResources;
   const current={geometry:{expected:0,seen:0},material:{expected:0,seen:0},texture:{expected:0,seen:0}};
   let drawn=0;
   if(owner){
    cancelAnimationFrame(sc.frame);
    c.position.set(604,5,-744);c.lookAt(614,3,-732);c.updateMatrixWorld();
    g.update(18,c,false);
    const assets={geometry:new Set(),material:new Set(),texture:new Set()};
    owner.traverse(o=>{
     if(!o.isMesh||!o.name.startsWith('Phase 03E-4B'))return;
     assets.geometry.add(o.geometry);assets.material.add(o.material);
     if(o.material.map)assets.texture.add(o.material.map);
     o.onAfterRender=()=>drawn++;
    });
    sc.renderer.render(sc.scene,c);
    sc.animate();
    for(const [type,set] of Object.entries(assets)){
     current[type].expected=set.size;
     for(const entry of set){
      const onDispose=()=>{current[type].seen++;entry.removeEventListener('dispose',onDispose)};
      entry.addEventListener('dispose',onDispose);
     }
    }
   }
   window.reefResources=current;
   return {tile:g.manifest.tileId,activeTraveler:!!sc.activeTraveler,drawn,disposePrevious:disposed,
    current,renderer:{...sc.renderer.info.memory},reef:g.reefStats?.(),port:g.portStats?.(),baseVegetation:!!g.vegetationStats,meadow:!!g.meadowStats};
  }).toString()+')()');
  iterations.push(sample);
  save('resource-audit',{iterations,errors});
 }
 const complete=iterations.length===13&&iterations.every(x=>x.activeTraveler&&
  (!x.disposePrevious||Object.values(x.disposePrevious).every(v=>v.seen===v.expected))&&
  (x.tile!==tile||x.drawn>=2));
 save('resource-audit',{complete,iterations,errors});
 save('browser-qa',{globeRotated:true,tiles:ids,visited:iterations.map(x=>x.tile),overviewAndThirdPerson:true,reefRetained:iterations.some(x=>x.reef?.stats.length===3),vegetationRetained:iterations.every(x=>x.baseVegetation&&x.meadow),resourceCycle:complete,errors});
 if(!complete)throw Error('Incomplete port draw or resource disposal');
}finally{
 await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();
}