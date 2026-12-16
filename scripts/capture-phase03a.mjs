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
const phase=process.argv[3]??'after';
const shots=[
 ['street',[717,440,2.05,734,429,1.15]],['window',[720,439,2.9,723.7,443,3.9]],
 ['balcony',[720,439,2.9,723.7,443,3.3]],['entry',[721,437,1.72,726,442,1.35]],
 ['shutter',[738,430,1.65,737,434,1.15]],['grille',[722,433,1.65,725,430,1.1]],
 ['store',[714,444,1.8,716.5,449,1.35]],['setts',[727,432,1.05,725,434,0]],
 ['junction',[718,439,1.58,724,435,0]],['shade',[714,445,1.75,701,453,.1]],['walking',null]
];
const tile='3826-E186000-N2472000';
await run('app.enterGridById('+JSON.stringify(tile)+');true');
await until('sc.islandGeneration?.manifest.tileId==='+JSON.stringify(tile)+'&&!!sc.activeTraveler || !!app.sceneCanvas.gridError');
if(await run('app.sceneCanvas.gridError'))throw Error(await run('app.sceneCanvas.gridError'));
await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true');
await click('.grid-view-switch button:last-child');await wait(600);
const previous=phase==='after'?JSON.parse(fs.readFileSync('artifacts/saunter-phase03a-before.json','utf8')):null;
const metadata=[];
for(const [name,p] of shots){
 if(p)await run(`(()=>{const [x,n,y,tx,tn,h]=${JSON.stringify(p)},g=sc.islandGeneration,c=sc.camera;
 cancelAnimationFrame(sc.frame);c.position.set(x,g.height(x,n)+y,-n);c.lookAt(tx,g.height(tx,tn)+h,-tn);c.updateMatrixWorld();
 g.update(18,c,false);if(sc.sun)sc.sun.shadow.needsUpdate=true;sc.renderer.render(sc.scene,c);return true})()`);
 else{
 await run('sc.animate();sc.debugPlaceGridPlayer(714.1,442.4);sc.cameraYaw=Math.atan2(-.73,-.67);window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));true');
 await wait(900);
 if(previous)await run(`(()=>{const p=${JSON.stringify(previous.metadata.at(-1))};cancelAnimationFrame(sc.frame);sc.camera.position.fromArray(p.camera);sc.camera.quaternion.fromArray(p.quaternion);sc.camera.updateMatrixWorld();sc.renderer.render(sc.scene,sc.camera);return true})()`);
 }
 metadata.push({name,...await run('({camera:sc.camera.position.toArray(),quaternion:sc.camera.quaternion.toArray(),fov:sc.camera.fov,animation:sc.animationState})')});
 await capture('phase03a-'+phase+'-'+name);
}
await run('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w",code:"KeyW",bubbles:true}));true');
const info=await run(`(()=>{const g=sc.islandGeneration,r=sc.renderer,materials=new Set();g.root.traverse(n=>{for(const m of [n.material].flat())if(m?.name?.includes('03A')||m?.name==='paved-setts')materials.add(m.name)});return {materials:[...materials],entries:performance.getEntriesByType('resource').filter(x=>x.name.includes('phase03')||x.name.includes('paved-setts')).map(x=>[x.name,x.responseStatus]),doors:[...g.appearances.values()].filter(b=>b.facades.some(f=>f.trim)).flatMap(b=>b.facades.flatMap(f=>f.openings.value.filter(o=>o.kind!=='window'&&o.atlasCell).map(o=>[b.geographicFeatureId,o.atlasCell]))),info:r.info.memory}})()`);
fs.writeFileSync('artifacts/saunter-phase03a-'+phase+'.json',JSON.stringify({metadata,info,errors},null,2)+'\n');
console.log(info,errors);await fetch('http://127.0.0.1:'+port+'/json/close/'+tab.id);ws.close();