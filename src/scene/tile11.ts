import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {inRing,inLand,segmentDistance,type Point,type Geography} from './geography'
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
  return {u,E,N,h,at,b,ring,boat,pier,bottom,top,chunk,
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
    if(!a.pier&&!a.boat)obstacles.push(proxy)
  }
  const around=(e:number,n:number)=>buckets.get(key(e,n))??[]
  function blocked(e:number,n:number){
    if(v2.blocked(e,n))return true
    for(const a of around(e,n)){
      if(a.pier){
        const x=(e-a.E)*Math.cos(a.b)-(n-a.N)*Math.sin(a.b)
        const f=(e-a.E)*Math.sin(a.b)+(n-a.N)*Math.cos(a.b)+a.u.origin[1]
        if((Math.abs(x-Math.round(x/5.4)*5.4)<.46&&Math.abs(x)<11.3&&Math.min(Math.abs(f+2),Math.abs(f+5.4))<.46)||
           (Math.abs(x-Math.round(x/7.5)*7.5)<1.45&&Math.abs(x)<9&&Math.abs(f+5)<.55))return true
      }else if(!a.u.replace.length&&(inRing([e,n],a.ring)||edge([e,n],a.ring)<.32))return true
    }
    return false
  }
  function clear(p:number[]){
    return v2.clear(p)||around(p[0],p[1]).some(a=>inRing(p,a.ring)||edge(p,a.ring)<.55)
  }
  function height(e:number,n:number){
    let h=v2.height(e,n)
    for(const a of around(e,n)){
      if(a.boat||a.pier)continue
      const p=[e,n],inside=inRing(p,a.ring)
      const d=inside?0:edge(p,a.ring)
      if(d>1.4)continue
      // Keep existing slopes inside the authored foundation envelope.
      const target=clamp(h,a.bottom+.04,a.u.ring?a.top-2:a.h+.06)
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
  const failed=new Set<string>(),history:{unit:string;lod:number;ms:number}[]=[]
  const pending=new Map<Site,Part>()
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
  function unload(a:Site){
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
      if(want===2){unload(a);continue}
      if(!a.job&&!pending.has(a)&&a.current?.lod!==want&&a.retry<=performance.now())wanted.push(a)
    }
    // Publish at most one complete replacement per frame. Keep fallback until ready.
    const next=pending.entries().next().value
    if(next){
      const [a,part]=next
      pending.delete(a);unload(a);group.add(part.mesh)
      proxies.get(a)!.visible=false;a.current=part;loads++
    }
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
    group.removeFromParent();material.dispose();v2.dispose()
  }
  function stats(){
    return {active,peak,loads,unloads,cancelled,failed:[...failed],textures:pool.pool.size,queued:pending.size,
      resident:sites.filter(a=>a.current).length,missing:sites.filter(a=>a.want<2&&a.want!==a.current?.lod).length,
      duplicates:sites.filter(a=>proxies.get(a)!.visible===!!a.current).length}
  }
  v2.root.add(group)
  return {...v2,replaced,clear,blocked,spawn,height,walk:(e:number,n:number)=>v2.floor(e,n)??height(e,n),
    update,dispose,tile:{sites,chunks,marker,obstacles,stats,history,approach}}
}
