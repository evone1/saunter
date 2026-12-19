// Phase 04F: show the landmark GLBs inside the running dev scene and measure them. Changes live only in the page; src/ is not touched.
//   node scripts/phase04f/preview-scene.mjs     (SAUNTER_DEV_URL=dev server of this worktree, Chrome CDP on 9310)
import fs from 'node:fs'
import {openTab,BASE} from '../phase04a/cdp.mjs'
// P04F_SET=<folder with placement.json, build-lingshan.json and *.glb> previews an archived version with the same cameras; its numbers are not written to artifacts/.
const SET=process.env.P04F_SET,OUT=SET?`${SET}/scene`:'.data/phase04f/scene',P=JSON.parse(fs.readFileSync(SET?`${SET}/placement.json`:'data-src/phase04f/landmarks/placement.proposal.v1.json','utf8'))
const built=JSON.parse(fs.readFileSync(SET?`${SET}/build-lingshan.json`:'artifacts/phase04f/build-lingshan.json','utf8')).assets;P.models.forEach(m=>{m.base=SET??'data-src/phase04f/models'})
for(const m of P.models)m.origin=built[m.id]?.originInFrame??null
const t=await openTab({url:BASE,width:1440,height:900})
t.on('Inspector.targetCrashed',()=>{console.error('page crashed');process.exit(1)});await t.send('Inspector.enable')
await t.until('!!document.querySelector(".assistance-buttons")')
await t.run(`window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas.$.setupState;app.enterGridById("${P.tileId}");true`)
await t.until(`sc.islandGeneration?.manifest.tileId==="${P.tileId}"&&!!sc.activeTraveler`,120000)
await t.run('Promise.resolve(sc.islandGeneration.detailsReady).then(()=>true)')
await t.run('cancelAnimationFrame(sc.frame);true')
const views=JSON.parse(fs.readFileSync('scripts/phase04f/preview-views.json','utf8'))
const inPage=async(P,views)=>{
  const dep=async name=>{for(const r of performance.getEntriesByType('resource'))if(r.name.includes('/deps/')&&r.name.includes(name))return r.name;return null}
  const THREE=await import(await dep('/three.js')),loaderUrl=await dep('GLTFLoader'),{GLTFLoader}=await import(loaderUrl)
  const g=sc.islandGeneration,r=sc.renderer,c=sc.camera,F=P.templeFrame
  const world=(x,f)=>[F.origin[0]+x*F.xAxis[0]+f*F.fAxis[0],F.origin[1]+x*F.xAxis[1]+f*F.fAxis[1]],toFrame=(e,n)=>{const a=e-F.origin[0],b=n-F.origin[1];return[a*F.xAxis[0]+b*F.xAxis[1],a*F.fAxis[0]+b*F.fAxis[1]]}
  const along=(p,x,f)=>{const[a,b]=p.line,dx=b[0]-a[0],df=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(f-a[1])*df)/(dx*dx+df*df)));return[t,Math.max(0,Math.hypot(x-a[0]-dx*t,f-a[1]-df*t)-p.halfWidthM)]}
  const off=(b,x,f)=>b.line?along(b,x,f)[1]:Math.hypot(Math.max(b.x[0]-x,0,x-b.x[1]),Math.max(b.f[0]-f,0,f-b.f[1]))
  const level=(h,e,n)=>{const[x,f]=toFrame(e,n);let touched=false;for(const p of P.terrainPads){let w=1-off(p,x,f)/p.blendM;if(w<=0)continue;w=w>=1?1:w*w*(3-2*w);const goal=p.line?p.heightsM[0]+(p.heightsM[1]-p.heightsM[0])*along(p,x,f)[0]:p.heightM;if(p.cutOnly&&goal>h)continue;h+=(goal-h)*w;touched=true}return touched?h:null}
  const eyes=v=>{const at=([a,b,h],frame)=>{const[e,n]=frame==='temple'?world(a,b):[a,b];return new THREE.Vector3(e,h,-n)};c.position.copy(at(v.eye,v.frame));c.fov=v.fov??45;c.near=.1;c.updateProjectionMatrix();c.lookAt(at(v.target,v.frame));c.updateMatrixWorld()}
  const people=g.root.getObjectByName('Traveler controller');if(people)people.visible=false
  const draw=(v,image)=>{eyes(v);sc.sun.target.position.copy(new THREE.Vector3(225,0,-1010));sc.sun.position.copy(sc.sun.target.position).add(sc.sunOffset);sc.sun.target.updateMatrixWorld();g.update(18,c,false);r.shadowMap.needsUpdate=true;r.render(sc.scene,c);return image?r.domElement.toDataURL('image/jpeg',.9):null}
  const gl=r.getContext(),pixel=new Uint8Array(4)
  const time=v=>{eyes(v);g.update(18,c,false);const list=[];for(let i=0;i<70;i++){const s=performance.now();r.render(sc.scene,c);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);if(i>=10)list.push(performance.now()-s)}list.sort((a,b)=>a-b);return{calls:r.info.render.calls,triangles:r.info.render.triangles,medianMs:+list[30].toFixed(2),p95Ms:+list[57].toFixed(2)}}
  window.P04F={THREE,draw,time,res:()=>({geometries:r.info.memory.geometries,textures:r.info.memory.textures})}
  const shots={before:{},after:{}},stats={before:{},groundOnly:{},after:{}}
  // streaming reacts to the camera, so each pose is settled before it is used
  const settle=async v=>{eyes(v);for(let i=0;i<12;i++){g.update(18+i,c,false);r.render(sc.scene,c);await new Promise(q=>setTimeout(q,30))}}
  for(const v of views){await settle(v);if(v.before)shots.before[v.name]=draw(v,true);if(v.measure)stats.before[v.name]=time(v)}
  const mem0=window.P04F.res()
  // ---- hide the three old buildings and anything standing in the clearance; runtime needs an ID based rule instead
  const keep=/ocean|cloud|DEM surface|GIS road|quay/i,cut={triangles:0,instances:0},rings=g.structure.buildings.filter(b=>P.models.some(m=>m.replacesBuildings.includes(b.id))).map(b=>b.ring)
  const inRing=(e,n,q)=>{let k=false;for(let i=0,j=q.length-1;i<q.length;j=i++)if((q[i][1]>n)!==(q[j][1]>n)&&e<(q[j][0]-q[i][0])*(n-q[i][1])/(q[j][1]-q[i][1])+q[i][0])k=!k;return k}
  const near=(e,n)=>rings.some(q=>inRing(e,n,q)||q.some((a,i)=>{const b=q[(i+1)%q.length],dx=b[0]-a[0],dy=b[1]-a[1],s=Math.max(0,Math.min(1,((e-a[0])*dx+(n-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(e-a[0]-dx*s,n-a[1]-dy*s)<1.2}))
  const clear=(e,n)=>{const[x,f]=toFrame(e,n);return P.clearance.some(b=>off(b,x,f)===0)}
  const v3=new THREE.Vector3(),m4=new THREE.Matrix4(),meshes=[];g.root.updateMatrixWorld(true);g.root.traverse(o=>{if(o.isMesh&&!(people&&(()=>{let p=o;while(p){if(p===people)return true;p=p.parent}})()))meshes.push(o)})
  const ground=/DEM surface|GIS road|Living surfaces|entry thresholds/i
  for(const o of meshes){
    if(o.isInstancedMesh){for(let i=0;i<o.count;i++){o.getMatrixAt(i,m4);v3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);if(clear(v3.x,-v3.z)){m4.makeScale(0,0,0);o.setMatrixAt(i,m4);cut.instances++}}o.instanceMatrix.needsUpdate=true;continue}
    const geo=o.geometry,p=geo.attributes.position;if(!p||p.count<3)continue
    if(!keep.test(o.name)){
      const idx=geo.index?Array.from(geo.index.array):Array.from({length:p.count},(_,i)=>i),out=[];let hit=0
      for(let i=0;i<idx.length;i+=3){let e=0,n=0;for(let k=0;k<3;k++){v3.fromBufferAttribute(p,idx[i+k]).applyMatrix4(o.matrixWorld);e+=v3.x/3;n-=v3.z/3}if(ground.test(o.name)?clear(e,n)&&near(e,n):near(e,n)){hit++;continue}out.push(idx[i],idx[i+1],idx[i+2])}
      if(hit){cut.triangles+=hit;if(geo.groups.length>1)console.warn('groups',o.name);geo.setIndex(out);geo.setDrawRange(0,Infinity)}
    }
  }
  // ---- level the plaza and courts: refine the terrain locally, then move the ground meshes
  const refine=o=>{
    let geo=o.geometry,names=Object.keys(geo.attributes);const sizes=Object.fromEntries(names.map(k=>[k,geo.attributes[k].itemSize])),get=(k,i)=>{const a=geo.attributes[k],q=[];for(let j=0;j<a.itemSize;j++)q.push(a.getComponent(i,j));return q}
    const idx=geo.index?geo.index.array:null,count=idx?idx.length:geo.attributes.position.count,res=Object.fromEntries(names.map(k=>[k,[]]));let tri=[]
    for(let i=0;i<count;i+=3)tri.push([0,1,2].map(k=>{const q=idx?idx[i+k]:i+k;return Object.fromEntries(names.map(n=>[n,get(n,q)]))}))
    const mid=(a,b)=>Object.fromEntries(names.map(n=>[n,a[n].map((x,j)=>(x+b[n][j])/2)]))
    const touches=q=>{const s=q.map(v=>toFrame(v.position[0],-v.position[2])),x=s.map(a=>a[0]),f=s.map(a=>a[1]);return P.terrainPads.some(q=>{const p=q.line?{blendM:q.blendM+q.halfWidthM,x:q.line.map(a=>a[0]).sort((a,b)=>a-b),f:q.line.map(a=>a[1]).sort((a,b)=>a-b)}:q;return Math.min(...x)<p.x[1]+p.blendM&&Math.max(...x)>p.x[0]-p.blendM&&Math.min(...f)<p.f[1]+p.blendM&&Math.max(...f)>p.f[0]-p.blendM})}
    const edge=(a,b)=>Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])
    // longest-edge bisection on both sides keeps the surface closed: an edge is split by length alone
    for(let pass=0;pass<12;pass++){const next=[];let split=0;for(const q of tri){const L=[edge(q[0],q[1]),edge(q[1],q[2]),edge(q[2],q[0])],k=L.indexOf(Math.max(...L));if(L[k]>.9&&touches(q)){const a=q[k],b=q[(k+1)%3],d=q[(k+2)%3],m=mid(a,b);next.push([a,m,d],[m,b,d]);split++}else next.push(q)}tri=next;if(!split)break}
    for(const q of tri)for(const v of q)for(const n of names)res[n].push(...v[n])
    const made=new THREE.BufferGeometry();for(const n of names)made.setAttribute(n,new THREE.Float32BufferAttribute(res[n],sizes[n]));return made
  }
  let padTriangles=0
  for(const o of meshes){if(o.isInstancedMesh||!ground.test(o.name))continue;const terrain=/DEM surface/.test(o.name),before=o.geometry.index?.count??o.geometry.attributes.position.count;if(terrain){o.geometry=refine(o);padTriangles=(o.geometry.attributes.position.count-before)/3}
    const p=o.geometry.attributes.position;let moved=0;for(let i=0;i<p.count;i++){const h=p.getY(i),e=p.getX(i),n=-p.getZ(i),base=terrain?h:g.height(e,n),q=level(base,e,n);if(q!==null){p.setY(i,h+q-base);moved++}}
    if(moved){p.needsUpdate=true;if(terrain){const nn=o.geometry.attributes.normal,old=nn?nn.clone():null;o.geometry.computeVertexNormals();if(old){const now=o.geometry.attributes.normal;for(let i=0;i<p.count;i++)if(level(p.getY(i),p.getX(i),-p.getZ(i))===null)now.setXYZ(i,old.getX(i),old.getY(i),old.getZ(i))}}o.geometry.computeBoundingSphere()}}
  // ---- paving: the mapped pedestrian area, and the estimated court in front of the octagonal hall
  const paved=[];for(const q of P.paving){let ring;if(q.osmWay){const w=g.cell.roads.find(a=>a.osmId===q.osmWay);ring=w?.geometry.map(part=>part[0]);if(!ring||ring.length<3){paved.push(q.id+': outline not in tile');continue}}else ring=[[q.x[0],q.f[0]],[q.x[1],q.f[0]],[q.x[1],q.f[1]],[q.x[0],q.f[1]]].map(a=>world(...a))
    const shape=new THREE.Shape(ring.map(a=>new THREE.Vector2(a[0],a[1]))),geo=new THREE.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);geo.translate(0,q.heightM+.05,0);const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:q.colour,roughness:.95,envMapIntensity:1.1}));if(q.texture){const map=await new THREE.TextureLoader().loadAsync('/'+q.texture);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(1/q.repeatM,1/q.repeatM);map.anisotropy=8;mesh.material.map=map;mesh.material.needsUpdate=true};mesh.receiveShadow=true;sc.scene.add(mesh);paved.push(q.id+': '+ring.length+' points')}
  // ---- load the landmarks with both levels of detail
  const loader=new GLTFLoader(),group=new THREE.Group();group.name='Phase 04F preview';const t0=performance.now()
  for(const m of P.models){
    const lod=new THREE.LOD();for(const[k,d]of[['lod0',0],['lod1',m.id==='p04f-vase-rock'?90:120]]){const s=(await loader.loadAsync(`/${m.base}/${m.id}-${k}.glb`)).scene;s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.envMapIntensity=1.15;for(const k of ['map','normalMap'])if(o.material[k])o.material[k].anisotropy=8}});lod.addLevel(s,d)}
    const[e,n]=m.origin?world(m.origin[0],m.origin[1]):m.position;lod.position.set(e,m.origin?F.plazaHeightM+m.origin[2]:m.heightM,-n);lod.rotation.y=-m.bearingDeg*Math.PI/180;lod.name=m.id;group.add(lod)
  }
  // plant sections stream in with the camera, so the clearance is applied again at every stop
  const done=new WeakSet(meshes),sweep=()=>g.root.traverse(o=>{if(!o.isInstancedMesh||done.has(o))return;done.add(o);o.updateWorldMatrix(true,false);let hit=0;for(let i=0;i<o.count;i++){o.getMatrixAt(i,m4);v3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);if(clear(v3.x,-v3.z)){m4.makeScale(0,0,0);o.setMatrixAt(i,m4);hit++}}if(hit){o.instanceMatrix.needsUpdate=true;cut.instances+=hit}})
  sc.scene.add(group);const loadMs=Math.round(performance.now()-t0)
  for(const v of views){await settle(v);sweep();shots.after[v.name]=draw(v,true);if(v.measure){stats.after[v.name]=time(v);group.visible=false;stats.groundOnly[v.name]=time(v);group.visible=true}}
  window.P04F.shots=shots;return{shots:Object.fromEntries(Object.entries(shots).map(([k,o])=>[k,Object.keys(o)])),stats,cut,paved,padTriangles,loadMs,memory:{before:mem0,after:window.P04F.res()}}
}
const result=await t.run(`(${inPage})(${JSON.stringify(P)},${JSON.stringify(views)})`).catch(async e=>{console.error(e.message);await t.send('Page.close').catch(()=>{});process.exit(1)})
fs.mkdirSync(OUT,{recursive:true})
// one image per message: the debugging socket drops very large replies
for(const[k,names]of Object.entries(result.shots))for(const n of names)fs.writeFileSync(`${OUT}/${n}${k==='before'?'-before':''}.jpg`,Buffer.from((await t.run(`P04F.shots.${k}[${JSON.stringify(n)}]`)).split(',')[1],'base64'))
const{shots,...report}=result
fs.writeFileSync(SET?`${SET}/scene-performance.json`:'artifacts/phase04f/scene-performance.json',JSON.stringify({measuredAt:new Date().toISOString().slice(0,10),viewport:[1440,900],method:'60 frames per view after 10 warm-up frames, render plus a 1 pixel read-back; headless Chrome on the development laptop GPU (AMD Radeon 880M)',...report,errors:t.errors},null,1)+'\n')
console.log(JSON.stringify({...report,errors:t.errors},null,1));t.send('Page.close').catch(()=>{});setTimeout(()=>process.exit(),300)
