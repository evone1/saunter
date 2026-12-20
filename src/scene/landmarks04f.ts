import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type {Geography,Point} from './geography'
import {inLand,inRing} from './geography'
import proposal from '../../data-src/phase04f/landmarks/placement.proposal.v1.json'
import build from '../../artifacts/phase04f/build-lingshan.json'

const F=proposal.templeFrame
const origin=F.origin
function frame(e:number,n:number){
  const a=e-origin[0],b=n-origin[1]
  return [a*F.xAxis[0]+b*F.xAxis[1],a*F.fAxis[0]+b*F.fAxis[1]]
}
function world(x:number,f:number):Point{
  return [origin[0]+x*F.xAxis[0]+f*F.fAxis[0],origin[1]+x*F.xAxis[1]+f*F.fAxis[1]]
}
function offset(x:number,f:number,b:{x:number[],f:number[]}){
  return Math.hypot(Math.max(b.x[0]-x,0,x-b.x[1]),Math.max(b.f[0]-f,0,f-b.f[1]))
}
function along(x:number,f:number,line:number[][]){
  const [[a,b],[c,d]]=line,dx=c-a,df=d-b,len=Math.hypot(dx,df)
  const dist=((x-a)*dx+(f-b)*df)/len
  const t=T.MathUtils.clamp(dist/len,0,1)
  return {t,len,dist,side:Math.abs((x-a)*df-(f-b)*dx)/len,off:Math.hypot(x-a-t*dx,f-b-t*df)}
}
const stairs=proposal.terrainPads.filter(p=>p.line)
const replaced=new Set<number>(proposal.models.flatMap(m=>m.replacesBuildings))
const close=(e:number,n:number)=>Math.abs(e-origin[0])<82&&Math.abs(n-origin[1])<82
export async function loadLandmarks(geo:Geography,signal:AbortSignal){
  if(geo.cell.id!==proposal.tileId||proposal.revision!==2)throw Error('Unexpected landmark revision')
  for(const id of replaced)if(!geo.cell.buildings.some(b=>b.osmId===id))throw Error('Unmatched footprint '+id)
  const paving=proposal.paving[0]
  const ring=geo.cell.roads.find(a=>a.osmId===paving.osmWay)?.geometry.map(part=>part[0])
  if(!ring||ring.length<3)throw Error('Missing mapped plaza')
  const root=new T.Group(),loader=new GLTFLoader()
  root.name='V2 landmarks'
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>()
  let disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    root.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose()})
    geometries.forEach(g=>g.dispose())
    materials.forEach(m=>m.dispose())
    textures.forEach(t=>{t.dispose();t.source.data?.close?.()})
  }
  async function bytes(url:string){
    const r=await fetch(url,{signal})
    if(!r.ok)throw Error(url+' '+r.status)
    return r.arrayBuffer()
  }
  const levels=proposal.models.map(m=>{
    const node=new T.Group()
    const id=m.id as keyof typeof build.assets
    const loc=build.assets[id]?.originInFrame
    const [e,n]=loc?world(loc[0],loc[1]):m.position!
    node.position.set(e,loc?F.plazaHeightM+loc[2]:m.heightM!,-n)
    node.rotation.y=-m.bearingDeg*Math.PI/180
    node.name=m.id
    node.userData={anchor:m.anchor,revision:proposal.revision,replaces:m.replacesBuildings}
    root.add(node)
    return {node,id:m.id,range:loc?120:90,near:false,parts:[] as T.Group[]}
  })
  // Own both immutable GLB levels for one tile lifetime. Never publish a partial replacement.
  const jobs=levels.flatMap(l=>[0,1].map(async i=>{
    const buf=await bytes('/data-src/phase04f/models/'+l.id+'-lod'+i+'.glb')
    const part=(await loader.parseAsync(buf,'')).scene
    part.traverse(o=>{
      if(!(o instanceof T.Mesh))return
      o.castShadow=o.receiveShadow=true
      geometries.add(o.geometry)
      for(const mat of [o.material].flat()){
        materials.add(mat)
        mat.envMapIntensity=1.15
        for(const t of Object.values(mat))if(t instanceof T.Texture){textures.add(t);t.anisotropy=8}
      }
    })
    l.parts[i]=part
    part.visible=i===1
    l.node.add(part)
  }))
  jobs.push((async()=>{
    const image=await createImageBitmap(new Blob([await bytes('/'+paving.texture)]),{imageOrientation:'flipY'})
    const map=new T.Texture(image)
    textures.add(map)
    map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping
    map.repeat.setScalar(1/paving.repeatM);map.anisotropy=8;map.needsUpdate=true
    const g=new T.ShapeGeometry(new T.Shape(ring.map(([e,n])=>new T.Vector2(e,n))))
    geometries.add(g)
    g.rotateX(-Math.PI/2).translate(0,paving.heightM+.05,0)
    const m=new T.MeshStandardMaterial({color:paving.colour,map,roughness:.95})
    materials.add(m)
    const mesh=new T.Mesh(g,m)
    mesh.name='V2 plaza';mesh.receiveShadow=true;root.add(mesh)
  })())
  const error=(await Promise.allSettled(jobs)).find(r=>r.status==='rejected')
  if(error||signal.aborted){dispose();throw error?.reason??signal.reason}
  const base=geo.height
  // Regional inference only. Join the mapped flights at their authored end
  // landings. Both rendering and contact use the same stepped surface.
  const lower=stairs[0].line!, upper=stairs[1].line!
  const lead=[23.1,16.5]
  const [leadE,leadN]=world(lead[0],lead[1])
  const joins=[
    {line:[lead,lower[0]],lo:base(leadE,leadN),hi:8.7,start:0,end:1.18},
    {line:[lower[1],upper[0]],lo:19.2,hi:20.98,start:.68,end:.68},
  ].map(j=>{
    const [[x,f],[u,v]]=j.line,len=Math.hypot(u-x,v-f)
    const count=Math.max(1,Math.ceil(Math.abs(j.hi-j.lo)/.18))
    const run=(len-j.start-j.end)/count
    const rise=(j.hi-j.lo)/count
    return {...j,len,run,rise,count}
  })
  const slab=new T.BoxGeometry(1.7,1.45,1)
  const stone=new T.MeshStandardMaterial({color:0xaba59b,roughness:.94})
  geometries.add(slab);materials.add(stone)
  const steps=new T.InstancedMesh(slab,stone,joins.reduce((n,j)=>n+j.count,0))
  steps.name='Side stairs (regional-inference)'
  steps.receiveShadow=true
  let idx=0
  for(const j of joins){
    const [[x,f],[u,v]]=j.line
    const [a,b]=world(x,f),[c,d]=world(u,v)
    for(let i=0;i<j.count;i++){
      const t=(j.start+j.run*(i+.5))/j.len
      const matrix=new T.Matrix4().makeRotationY(Math.atan2(c-a,b-d))
      matrix.scale(new T.Vector3(1,1,j.run))
      matrix.setPosition(a+(c-a)*t,j.lo+j.rise*(i+1)-.725,-b-(d-b)*t)
      steps.setMatrixAt(idx++,matrix)
    }
  }
  root.add(steps)
  function joinHeight(x:number,f:number,width:number){
    for(const j of joins){
      const a=along(x,f,j.line)
      if(a.side<=width&&a.dist>=j.start&&a.dist<=j.len-j.end)
        return j.lo+j.rise*Math.min(j.count,1+Math.floor((a.dist-j.start)/j.run))
    }
  }
  function clear(p:number[]){
    if(!close(p[0],p[1]))return false
    const [x,f]=frame(p[0],p[1])
    return joinHeight(x,f,1.3)!==undefined||proposal.clearance.some(b=>offset(x,f,b)===0)
  }
  function height(e:number,n:number){
    let h=base(e,n)
    if(!close(e,n))return h
    const [x,f]=frame(e,n)
    for(const p of proposal.terrainPads){
      const a=p.line?along(x,f,p.line):null
      const distance=a?Math.max(0,a.off-p.halfWidthM!):offset(x,f,{x:p.x!,f:p.f!})
      if(distance>=p.blendM)continue
      const target=a?T.MathUtils.lerp(p.heightsM![0],p.heightsM![1],a.t):p.heightM!
      if(!p.cutOnly||target<h)h=T.MathUtils.lerp(h,target,1-T.MathUtils.smoothstep(distance,0,p.blendM))
    }
    const cap=joinHeight(x,f,1.2)
    return cap===undefined?h:Math.min(h,cap-.34)
  }
  // Collision profiles use V2's authored stair heights, not the lower terrain cuts.
  function floor(e:number,n:number){
    if(!close(e,n))return
    const [x,f]=frame(e,n)
    const contact=joinHeight(x,f,.85)
    if(contact!==undefined)return contact
    for(const [i,p] of stairs.entries()){
      const {dist,len,side}=along(x,f,p.line!)
      if(side>1.2||dist< -1.2||dist>len+1.2)continue
      const [lo,hi]=i?[17.4,23]:[5.1,15.6]
      const run=(len-4)/3,rise=(hi-lo)/3,steps=Math.round(rise/.165)
      const flight=T.MathUtils.clamp(Math.floor(dist/(run+2)),0,2)
      const step=T.MathUtils.clamp(Math.ceil((dist-flight*(run+2))*steps/run),0,steps)
      return F.plazaHeightM+lo+rise*(flight+step/steps)
    }
    if(Math.abs(x+1.775)<=3.45&&f>=17.5&&f<=22.8)
      return 3.6+4.5*Math.ceil((22.8-f)*26/5.3)/26
    if(f>=9&&((f<=16.3&&x>=-14.5&&x<=10.9)||(f<=17.5&&x>=-9.6&&x<=6.3)))return 8.1
    if(x>=-22&&x<=25.4&&f>=-58.6&&f<=-33.2)return 26.6
    if(x>=-17.6&&x<=17.6&&f>=-19.2&&f<=-9.05)return 13.2
    if(inRing([e,n],ring!))return paving.heightM+.05
  }
  function walk(e:number,n:number){return floor(e,n)??height(e,n)}
  function blocked(e:number,n:number){
    if(Math.hypot(e-220.526,n-1067.553)<2.7)return true
    if(!close(e,n))return false
    const [x,f]=frame(e,n)
    // V2 offering rail and incense burner. Keep the side aisles open.
    if(Math.abs(x+1.6)<1.48&&Math.abs(f-16.2)<.32)return true
    if(Math.abs(x+1.6)<.87&&Math.abs(f-15.25)<.64)return true
    if(f<13.3&&f>9&&Math.abs(x+1.775)<6.7)return true
    if(Math.abs(f+44)<4.5&&(Math.abs(x+17.4)<4||Math.abs(x-16.2)<4))return true
    for(const p of stairs){
      const a=along(x,f,p.line!)
      if(a.dist>0&&a.dist<a.len&&a.side>.91&&a.side<1.51)return true
    }
    return false
  }
  function spawn(rock:boolean){
    const point=rock?[205,1046] as Point:world(-1.775,34)
    const target=rock?[220.526,1067.553]:world(-1.775,0)
    if(!inLand(point,geo.cell.land))return
    return {point,yaw:Math.atan2(target[0]-point[0],point[1]-target[1])}
  }
  const seen=new WeakSet<T.InstancedMesh>()
  const m=new T.Matrix4(),v=new T.Vector3()
  function sweep(group:T.Object3D){
    group.traverse(o=>{
      if(!(o instanceof T.InstancedMesh)||seen.has(o))return
      seen.add(o)
      o.updateWorldMatrix(true,false)
      let count=0
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,m)
        v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld)
        if(clear([v.x,-v.z]))continue
        if(i!==count){
          o.setMatrixAt(count,m)
          if(o.instanceColor)o.instanceColor.copyAt(count,o.instanceColor,i)
        }
        count++
      }
      if(count!==o.count){o.count=count;o.instanceMatrix.needsUpdate=true;if(o.instanceColor)o.instanceColor.needsUpdate=true}
    })
  }
  function update(camera:T.Camera,overview:boolean){
    for(const l of levels){
      const distance=camera.position.distanceTo(l.node.position)
      l.near=!overview&&distance<l.range*(l.near?1.08:1)
      l.parts[0].visible=l.near;l.parts[1].visible=!l.near
    }
  }
  return {root,clear,height,walk,floor,blocked,spawn,replaced,update,sweep,dispose,levels,world,geometries,materials,textures}
}
