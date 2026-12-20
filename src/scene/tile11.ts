import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {inRing,inLand,segmentDistance,type Point,type Geography} from './geography'
import {trimPaving,vergePlants} from './tile11Paving'
import type {Structure} from './structure'
import type {StreamView} from './streaming/types'
import type {loadLandmarks} from './landmarks04f'

type Unit={
  id:string;level:'A'|'B'|'C';poi:string[];replace:number[];ring?:Point[]
  frame:{position:Point;heightM:number;bearingDeg:number}
  files:string[];bounds:number[];origin:number[]
}
type Part={mesh:T.Group;release:()=>void;lod:number}
const base='/.data/tile11/'
const key=(e:number,n:number)=>Math.floor(e/25)+':'+Math.floor(n/25)
const edge=(p:Point,r:Point[])=>Math.min(...r.map((a,i)=>segmentDistance(p,a,r[(i+1)%r.length])))
const clamp=T.MathUtils.clamp
const bell=(t:number)=>1-T.MathUtils.smoothstep(t,0,1)

// Profiles match the front step runs in the delivered unit builders (local metres).
const treads:Record<string,[number,number,number,number,number]>={
  'chenghuang-temple':[4.2,.9,0,.45,3],
  'chilong-temple':[5,5.15,0,2.72,16],
  'fuquan-temple':[2.98,.85,.05,.35,2],
  'shuixian-temple':[6.05,1.05,.35,.30,2],
}
function unitInfo(u:Unit){
  const {position:[e,n],heightM:h,bearingDeg}=u.frame
  const b=bearingDeg*Math.PI/180,c=Math.cos(b),s=Math.sin(b)
  const at=(x:number,f:number):Point=>[e+c*x+s*f,n-s*x+c*f]
  const [x,f,z]=u.origin,[w,y,d]=u.bounds
  const [E,N]=at(x,f)
  const ring=(u.ring??[[x-w/2,f+d/2],[x+w/2,f+d/2],[x+w/2,f-d/2],[x-w/2,f-d/2]]).map(([a,b])=>at(a,b))
  const boat=u.id.endsWith('-boat'),pier=u.id==='ferry-pier'
  const bottom=h+z,top=bottom+y
  const chunk='3826-c125-E'+(186000+Math.floor(E/125)*125)+'-N'+(2472000+Math.floor(N/125)*125)
  const local=(e1:number,n1:number)=>[(e1-e)*c-(n1-n)*s,(e1-e)*s+(n1-n)*c]
  const half=u.ring?Math.min(9,Math.abs(u.ring[0][0]-u.ring[1][0])/2):w*.46
  return {u,E,N,h,at,b,ring,boat,pier,bottom,top,chunk,local,half,steps:treads[u.id],
    distance:Infinity,want:2,current:null as Part|null,job:null as AbortController|null,retry:0}
}
type Site=ReturnType<typeof unitInfo>

// The packer only emits embedded baseColor images, sRGB with the same sampler.
// One promise per content hash per tile. Aborting one site cannot cancel another's texture.
function texturePool(signal:AbortSignal){
  const pool=new Map<string,{refs:number,p:Promise<T.Texture>}>()
  function acquire(file:string,leases:Set<string>){
    if(!/^[a-f0-9]{64}\.(png|jpg)$/.test(file))throw Error('Unexpected tile image')
    let slot=pool.get(file)
    if(!slot){
      const p=fetch(base+file,{signal}).then(async r=>{
        if(!r.ok)throw Error(file)
        const image=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'})
        const t=new T.Texture(image)
        t.flipY=false;t.anisotropy=4;t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true
        return t
      })
      slot={refs:0,p};pool.set(file,slot)
    }
    if(!leases.has(file)){leases.add(file);slot.refs++}
    return slot.p
  }
  function release(leases:Set<string>){
    for(const file of leases){
      const slot=pool.get(file)!
      if(--slot.refs)continue
      pool.delete(file)
      slot.p.then(t=>{t.dispose();t.image.close()}).catch(()=>{})
    }
    leases.clear()
  }
  return {acquire,release,pool}
}

export async function extendTile(v2:Awaited<ReturnType<typeof loadLandmarks>>,geo:Geography,signal:AbortSignal,visit:string|null){
  const response=await fetch(base+'catalog.json',{signal,cache:'no-store'})
  const {units}=await response.json() as {units:Unit[]}
  const sites=units.map(unitInfo)
  const ids=new Set(geo.cell.buildings.map(b=>b.osmId))
  const replaced=new Set(v2.replaced)
  for(const a of sites)for(const id of a.u.replace){
    if(!ids.has(id)||replaced.has(id))throw Error('Unexpected replacement '+id)
    replaced.add(id)
  }
  if(sites.length!==80||replaced.size!==48)throw Error('Incomplete tile')
  const buckets=new Map<string,Site[]>(),pois=new Map<string,Site>()
  const chunks=new Map<string,Site[]>()
  const group=new T.Group(),obstacles:T.Mesh[]=[]
  const proxies=new Map<Site,T.Mesh>()
  const retaining:T.Mesh[]=[]
  const material=new T.MeshStandardMaterial({color:0xded2bb,roughness:1})
  for(const a of sites){
    const {u,E,N,ring,bottom,top,chunk}=a
    for(const id of u.poi)pois.set(id,a)
    if(!chunks.has(chunk))chunks.set(chunk,[])
    chunks.get(chunk)!.push(a)
    const radius=Math.hypot(u.bounds[0],u.bounds[2])/2+10
    for(let e=E-radius;e<=E+radius+25;e+=25)for(let n=N-radius;n<=N+radius+25;n+=25){
      const k=key(e,n)
      if(!buckets.has(k))buckets.set(k,[])
      buckets.get(k)!.push(a)
    }
    const shape=new T.Shape(ring.map(([x,z])=>new T.Vector2(x,z)))
    const g=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth:a.pier?.28:(top-bottom)*.85})
    g.rotateX(-Math.PI/2).translate(0,a.pier?top-.3:bottom,0)
    const proxy=new T.Mesh(g,material)
    proxy.name='far '+u.id
    group.add(proxy);proxies.set(a,proxy)
    if(u.id==='harbour-terminal'){
      // Support the sloping quay with a recessed plinth. Do not raise the road
      // or interpolate the height of the terminal into the public waterfront.
      const [w,,d]=u.bounds
      const low=Math.min(...ring.map(([e,n])=>geo.height(e,n)),0)-.5
      const plinth=new T.Mesh(new T.BoxGeometry(w-.12,bottom-low,d-.18),
        new T.MeshStandardMaterial({color:0x948c80,roughness:1}))
      plinth.position.set(E,(bottom+low)/2,-N);plinth.rotation.y=-a.b
      plinth.receiveShadow=true;plinth.name='Terminal retaining wall (regional-inference)'
      retaining.push(plinth);group.add(plinth)
    }
    if(!a.pier&&!a.boat)obstacles.push(proxy)
  }
  const around=(e:number,n:number)=>buckets.get(key(e,n))??[]
  function floor(e:number,n:number){
    for(const a of around(e,n)){
      if(!a.steps)continue
      const [half,start,end,rise,count]=a.steps,[x,f]=a.local(e,n)
      if(Math.abs(x)<half-.23&&f>=end&&f<=start)
        return a.h+rise*Math.min(count,1+Math.floor((start-f)*count/(start-end)))/count
    }
    return v2.floor(e,n)
  }
  // Project each opening to the edge of the first forward street. A ray that
  // misses or crosses another building must not pave over an entire vacant lot.
  const reaches=new Map<Site,number[]>()
  const pavingAudit={removed:{} as Record<string,number>,connected:0,vertices:0,plants:0}
  function connect(structure:Structure){
    const solids:{name:string;ring:Point[]}[]=[]
    for(const a of sites){
      if(a.boat)continue
      const box=(left:number,right:number,front:number,back:number)=>{
        solids.push({name:a.u.id,ring:[a.at(left,front),a.at(right,front),a.at(right,back),a.at(left,back)]})
      }
      if(a.pier){
        for(const x of [-10.8,-5.4,0,5.4,10.8])for(const f of [-2,-5.4])box(x-.135,x+.135,f+.135,f-.135)
        continue
      }
      if(a.u.ring)solids.push({name:a.u.id,ring:a.ring})
      else for(const b of structure.buildings)if(a.u.replace.includes(b.id))solids.push({name:a.u.id,ring:b.collision})
      if(a.steps){
        const [w,start]=a.steps
        box(-w,w,start,.0)
        if(a.u.id==='fuquan-temple')box(3.3,7.2,.1,-3.6)
      }
      const close=structure.segments.filter(r=>segmentDistance(a.u.frame.position,r.a,r.b)<a.half+15)
      const limits=[]
      for(let i=0;i<=6;i++){
        const x=a.half*(i/3-1)
        let reach=a.steps?6.3:2.4
        for(let j=0;j<=24;j++){
          const p=a.at(x,j*.5)
          if(!inLand(p,geo.cell.land))break
          if(close.some(r=>segmentDistance(p,r.a,r.b)<=r.width*.5+.35)){
            reach=Math.max(reach,j*.5+.9);pavingAudit.connected++;break
          }
          if(j>1&&structure.buildingClearance(p)<.1)break
        }
        limits.push(reach)
      }
      reaches.set(a,limits)
    }
    pavingAudit.removed=trimPaving(structure,solids)
    const beds:{id:string;positions:Point[]}[]=[]
    for(const a of sites){
      if(!a.u.ring||a.steps||a.half<2.3)continue
      const positions:Point[]=[]
      for(const side of [-1,1]){
        const p=a.at(side*(a.half+1.35),1.45)
        if(!inLand(p,geo.cell.land)||clear(p)||structure.buildingClearance(p)<1||
          structure.coastDistance(p)<8||structure.harborDistance(p)<6||
          structure.segments.some(s=>segmentDistance(p,s.a,s.b)<s.width/2+1.05))continue
        if(beds.some(b=>b.positions.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<1.6)))continue
        const h=height(p[0],p[1])
        if([-.45,.45].some(dx=>Math.abs(h-height(p[0]+dx,p[1]))>.2||Math.abs(h-height(p[0],p[1]+dx))>.2))continue
        positions.push(p)
      }
      if(positions.length)beds.push({id:a.u.id,positions})
      pavingAudit.plants+=positions.length
    }
    if(beds.length){
      const leaves=vergePlants(beds,height)
      group.add(leaves);retaining.push(leaves)
    }
  }
  function apron(e:number,n:number){
    for(const a of around(e,n)){
      const reach=reaches.get(a)
      if(!reach)continue
      const [x,f]=a.local(e,n)
      if(Math.abs(x)>a.half+.62||f<-.9)continue
      const t=clamp((x/Math.max(.1,a.half)+1)*3,0,5.999),i=Math.floor(t)
      if(f<=T.MathUtils.lerp(reach[i],reach[i+1],t-i))return a
    }
  }
  function paint(g:T.BufferGeometry){
    const {position,pavedMix,hardFinish,surfaceMix}=g.attributes
    for(let i=0;i<position.count;i++){
      if(pavedMix.getX(i)>.5||surfaceMix.getW(i)>.3)continue
      const e=position.getX(i),n=-position.getZ(i)
      const a=apron(e,n)
      if(!a)continue
      const [x,f]=a.local(e,n)
      const fringe=T.MathUtils.smoothstep(Math.abs(x)-a.half,-.24,.65)
      const joints=.5+.5*Math.cos(x*1.9+f*.12)
      padded(i,fringe,a.steps?.78+.09*joints:.06+.08*joints)
    }
    function padded(i:number,fringe:number,tile:number){
      pavedMix.setX(i,1-.38*fringe)
      hardFinish.setXY(i,.055,tile)
      pavingAudit.vertices++
    }
  }
  function refine(e:number,n:number){
    return around(e,n).some(a=>!a.boat&&Math.abs(a.local(e,n)[0])<a.half+8&&Math.abs(a.local(e,n)[1]-5)<13)
  }
  function blocked(e:number,n:number){
    if(v2.blocked(e,n))return true
    for(const a of around(e,n)){
      if(a.steps){
        const [x,f]=a.local(e,n),[half,start]=a.steps
        if(f>0&&f<start&&Math.abs(x)>=half-.23&&Math.abs(x)<half+.4)return true
      }
      if(a.pier){
        const x=(e-a.E)*Math.cos(a.b)-(n-a.N)*Math.sin(a.b)
        const f=(e-a.E)*Math.sin(a.b)+(n-a.N)*Math.cos(a.b)+a.u.origin[1]
        const postX=clamp(Math.round(x/5.4),-2,2)*5.4
        if(Math.hypot(x-postX,Math.min(Math.abs(f+2),Math.abs(f+5.4)))<.13+.32||
           (Math.abs(x-Math.round(x/7.5)*7.5)<1.45&&Math.abs(x)<9&&Math.abs(f+5)<.55))return true
      }else if(!a.u.replace.length&&(inRing([e,n],a.ring)||edge([e,n],a.ring)<.32))return true
    }
    return false
  }
  function clear(p:number[]){
    return v2.clear(p)||!!apron(p[0],p[1])||around(p[0],p[1]).some(a=>inRing(p,a.ring)||edge(p,a.ring)<.55)
  }
  function height(e:number,n:number){
    let h=v2.height(e,n)
    for(const a of around(e,n)){
      if(a.boat||a.pier)continue
      const [x,f]=a.local(e,n)
      if(a.steps&&Math.abs(x)<a.steps[0]+.5&&f>=0&&f<a.steps[1]+1.6){
        h+=(a.h-h)*bell(Math.max(0,f-a.steps[1])/1.6)
        continue
      }
      const p=[e,n],inside=inRing(p,a.ring)
      const d=inside?0:edge(p,a.ring)
      if(d>1.4)continue
      // Keep existing slopes inside the authored foundation envelope.
      const target=clamp(h,a.u.id==='harbour-terminal'?-Infinity:a.bottom+.04,a.u.ring?a.top-2:a.h+.06)
      h+=bell(d/1.4)*(target-h)
    }
    return h
  }
  function approach(a:Site,ok:(p:Point)=>boolean,stand=1.4){
    for(const d of [stand,1.5,3,5,8,12,18,25,32]){
      for(const x of [0,2,-2,4,-4,7,-7]){
        const p=a.at(x,d+(a.boat?a.u.bounds[2]/2:0))
        if(ok(p))return p
      }
      for(let i=0;i<16;i++){
        const t=i*Math.PI/8
        const p:Point=[a.E+Math.sin(t)*(d+3),a.N+Math.cos(t)*(d+3)]
        if(ok(p))return p
      }
    }
  }
  function marker(id:string,ok:(p:Point)=>boolean){
    if(id==='rock'||id==='osm:node:2406736044'){
      const p=v2.spawn(id==='rock')?.point
      if(p&&ok(p))return {point:p,reachable:true,anchor:id==='rock'?new T.Vector3(220.526,12,-1067.553):new T.Vector3(241.43,18,-984.35)}
    }
    const a=pois.get(id)
    if(!a)return
    const p=approach(a,ok)
    return {point:p??[a.E,a.N],reachable:!!p,anchor:new T.Vector3(a.E,a.top+.7,-a.N)}
  }
  function spawn(rock:boolean){
    const a=sites.find(a=>a.u.id===visit)
    if(!a)return v2.spawn(rock)
    const point=approach(a,p=>inLand(p,geo.cell.land)&&!blocked(p[0],p[1])&&
      !geo.cell.buildings.some(b=>inRing(p,b.geometry[0])||edge(p,b.geometry[0])<1.01),10)
    return point?{point,yaw:Math.atan2(a.E-point[0],point[1]-a.N)}:undefined
  }
  const lifetime=new AbortController(),pool=texturePool(lifetime.signal)
  let active=0,disposed=false,loads=0,unloads=0,cancelled=0,peak=0
  const seen=new Set<string>(),failed=new Set<string>(),history:{unit:string;lod:number;ms:number}[]=[]
  const pending=new Map<Site,Part>()
  const ready=new Set<()=>void>()
  async function request(a:Site){
    const lod=a.want,job=a.job=new AbortController(),start=performance.now()
    const leases=new Set<string>()
    active++;peak=Math.max(peak,active)
    try{
      const url=a.u.files[lod]
      if(!/^[a-f0-9]{64}\.glb$/.test(url))throw Error(a.u.id)
      const res=await fetch(base+url,{signal:job.signal})
      if(!res.ok)throw Error(url)
      const buf=await res.arrayBuffer()
      if(!legacy){
        // Admit at most one completed network request per frame into the parser.
        await new Promise<void>(resolve=>{
          const resume=()=>{ready.delete(resume);job.signal.removeEventListener('abort',resume);resolve()}
          ready.add(resume)
          if(job.signal.aborted)resume()
          else job.signal.addEventListener('abort',resume,{once:true})
        })
      }
      job.signal.throwIfAborted()
      const loader=new GLTFLoader()
      loader.register((parser:{json:{images:{uri:string}[];textures:{source:number}[]}})=>({
        name:'SaunterTileTextures',
        loadTexture:(i:number)=>pool.acquire(parser.json.images[parser.json.textures[i].source].uri,leases)
      }))
      const mesh=(await loader.parseAsync(buf,'')).scene
      mesh.position.set(a.E,a.bottom,-a.N);mesh.rotation.y=-a.b
      mesh.name=a.u.id;mesh.userData={level:a.u.level,chunk:a.chunk,lod}
      const mats=new Set<T.Material>(),geos=new Set<T.BufferGeometry>()
      mesh.traverse((m:T.Object3D)=>{
        if(!(m instanceof T.Mesh))return
        m.castShadow=m.receiveShadow=true
        geos.add(m.geometry)
        for(const mat of [m.material].flat())mats.add(mat)
      })
      const release=()=>{
        mesh.removeFromParent()
        geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose())
        pool.release(leases)
      }
      if(disposed||job.signal.aborted||a.want!==lod){release();return}
      pending.set(a,{mesh,lod,release})
      failed.delete(a.u.id)
      history.push({unit:a.u.id,lod,ms:performance.now()-start})
      if(history.length>160)history.shift()
    }catch(err){
      pool.release(leases)
      if(!job.signal.aborted&&!disposed){
        failed.add(a.u.id);a.retry=performance.now()+15000
        console.warn('Tile11 retaining previous representation',a.u.id,err)
      }
    }finally{active--;a.job=null}
  }
  // Batch only compatible opaque meshes within one owner cell. Source geometry stays
  // valid for camera probes. A swap invalidates the batch before releasing its leases.
  const batches=new Map<string,T.Mesh[]>(),dirty=new Set(chunks.keys())
  const transforming=new WeakMap<T.Mesh,T.BufferGeometry>()
  let maxBatchMs=0,maxPublishMs=0,slices=0,rebuilt=0
  let task:{id:string;steps:Generator<void>}|undefined
  const legacy=new URLSearchParams(location.search).get('t11-batch')==='legacy'
  function invalidate(id:string){
    if(task?.id===id){task.steps.return(undefined);task=undefined}
    if(dirty.has(id)&&!batches.has(id))return
    for(const m of batches.get(id)??[]){m.removeFromParent();m.geometry.dispose()}
    batches.delete(id)
    for(const a of chunks.get(id)!){
      proxies.get(a)!.visible=!a.current
      if(a.current)a.current.mesh.traverse(o=>{if(o instanceof T.Mesh)o.visible=true})
    }
    dirty.add(id)
  }
  function* rebuild(id:string){
    const sets=new Map<string,T.Mesh[]>()
    const merged:T.Mesh[]=[]
    batches.set(id,merged)
    for(const a of chunks.get(id)!){
      const obj=a.current?.mesh??proxies.get(a)!
      obj.updateWorldMatrix(true,true)
      obj.traverse(o=>{
        if(!(o instanceof T.Mesh)||Array.isArray(o.material)||o.material.transparent)return
        const m=o.material
        const k=[m.name,m.map?.uuid,m.vertexColors,m.roughness,m.metalness,m.color.getHex(),m.side,
          !!o.geometry.index,Object.keys(o.geometry.attributes).sort().join(),o.castShadow].join('/')
        if(!sets.has(k))sets.set(k,[])
        sets.get(k)!.push(o)
      })
    }
    const inverse=group.matrixWorld.clone().invert()
    for(const meshes of sets.values()){
      if(meshes.length<2)continue
      const geometries:T.BufferGeometry[]=[]
      for(const m of meshes){
        let geometry=transforming.get(m)
        if(!geometry){
          geometry=m.geometry.clone().applyMatrix4(inverse.clone().multiply(m.matrixWorld))
          transforming.set(m,geometry)
        }
        geometries.push(geometry)
        yield
      }
      const g=mergeGeometries(geometries)
      // CPU-only transformed copies are weakly owned by their source meshes.
      if(!g)continue
      const first=meshes[0],mesh=new T.Mesh(g,first.material)
      mesh.name='Tile11 '+id;mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow
      meshes.forEach(m=>{m.visible=false})
      merged.push(mesh);group.add(mesh)
      yield
    }
    dirty.delete(id);rebuilt++
  }
  function batchSlice(ms:number){
    if(!task){
      const id=Array.from(dirty).find(k=>legacy||!chunks.get(k)!.some(a=>a.job||pending.has(a)))
      if(!id)return
      task={id,steps:rebuild(id)}
    }
    const start=performance.now()
    do{
      if(task.steps.next().done){task=undefined;break}
    }while(legacy||performance.now()-start<ms)
    slices++
    maxBatchMs=Math.max(maxBatchMs,performance.now()-start)
  }
  function costs(){
    return Array.from(chunks,([chunk,items])=>{
      let calls=0,triangles=0
      const count=(o:T.Object3D)=>{
        if(o instanceof T.Mesh&&o.visible){calls++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3}
      }
      for(const a of items)(a.current?.mesh??proxies.get(a)!).traverse(count)
      for(const m of batches.get(chunk)??[])count(m)
      return {chunk,calls,triangles}
    })
  }
  function unload(a:Site){
    invalidate(a.chunk)
    if(a.current){a.current.release();a.current=null;unloads++}
    proxies.get(a)!.visible=true
  }
  function update(camera:T.Camera,overview:boolean,viewer?:StreamView){
    if(disposed)return
    v2.update(camera,overview)
    const [e,n]=viewer?.position??[camera.position.x,-camera.position.z]
    const [vx,vn]=viewer?.velocity??[0,0]
    const wanted:Site[]=[]
    for(const list of chunks.values())for(const a of list){
      const d=overview?Infinity:Math.hypot(e-a.E,n-a.N)-Math.max(...[a.u.bounds[0],a.u.bounds[2]])/2
      a.distance=d
      const near=a.u.level==='C'?50:90
      const want=d<near+(a.want===0?10:0)?0:d<(a.want<2?180:155)?1:2
      if(a.want!==want){
        a.want=want
        if(a.job&&!a.job.signal.aborted){a.job.abort();cancelled++}
        pending.get(a)?.release();pending.delete(a)
      }
      if(want===2){if(a.current)unload(a);continue}
      if(!a.job&&!pending.has(a)&&a.current?.lod!==want&&a.retry<=performance.now())wanted.push(a)
    }
    // Publish at most one complete replacement per frame. Keep fallback until ready.
    const start=performance.now()
    const next=pending.entries().next().value
    if(next){
      const [a,part]=next
      pending.delete(a);unload(a);group.add(part.mesh)
      if(part.lod===0)seen.add(a.u.id)
      proxies.get(a)!.visible=false;a.current=part;loads++
    }
    if(next)maxPublishMs=Math.max(maxPublishMs,performance.now()-start)
    // A frame that has just attached geometry is already paying the WebGL upload cost.
    if(legacy||(!next&&!ready.size))batchSlice((viewer?.frameMs??16)>18 ? .45 : 1.25)
    if(!next&&!pending.size)ready.values().next().value?.()
    if(active+pending.size<3&&wanted.length){
      const score=(a:Site)=>a.distance+Math.hypot(e+vx*2-a.E,n+vn*2-a.N)*.4
      wanted.sort((a,b)=>score(a)-score(b))
      void request(wanted[0])
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true;lifetime.abort()
    for(const a of sites){a.job?.abort();unload(a)}
    pending.forEach(p=>p.release());pending.clear()
    proxies.forEach(m=>m.geometry.dispose())
    for(const m of retaining){m.geometry.dispose();(m.material as T.Material).dispose()}
    group.removeFromParent();material.dispose();v2.dispose()
  }
  function stats(){
    return {dirty:dirty.size,maxBatchMs,maxPublishMs,slices,rebuilt,active,peak,loads,unloads,cancelled,failed:[...failed],textures:pool.pool.size,queued:pending.size,
      resident:sites.filter(a=>a.current).length,missing:sites.filter(a=>a.want<2&&a.want!==a.current?.lod).length,
      duplicates:sites.filter(a=>a.current&&proxies.get(a)!.visible).length}
  }
  v2.root.add(group)
  return {...v2,replaced,clear,blocked,spawn,height,floor,walk:(e:number,n:number)=>floor(e,n)??height(e,n),
    update,dispose,tile:{sites,connect,pavingAudit,costs,seen,paint,refine,chunks,marker,obstacles,stats,history,approach}}
}
