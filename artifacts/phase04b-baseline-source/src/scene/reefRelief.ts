import * as THREE from 'three'
import {inLand,inRing,type Geography,type Point,type Polygon} from './geography'
import type {Model} from './landscape'
import type {Structure} from './structure'

export type ReefOptions={debug:string|null;models:ReadonlyMap<string,Model>}
type Vertex=[number,number,number]
type Buffer={positions:number[];uv:number[];wet:number[]}
const buffer=():Buffer=>({positions:[],uv:[],wet:[]})
const middle=(a:Point,b:Point):Point=>[(a[0]+b[0])*.5,(a[1]+b[1])*.5]
const signed=(p:Point,q:Point,r:Point)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
const metres=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const wet=(y:number)=>1-THREE.MathUtils.smoothstep(y,-.29,-.03)

export function buildReefRelief(root:THREE.Group,geo:Geography,structure:Structure,polygons:Polygon[],
  rock:THREE.Material,cliff:THREE.Material,focus:Point,options:ReefOptions){
  const [e,n]=geo.manifest.sceneOrigin
  const gradient=([x,y]:Point)=>Math.sin((x+e)*.47+(y+n)*.29)*.55+Math.sin((x+e)*.18-(y+n)*.42)*.45
  const height=(p:Point)=>{
    const shore=structure.coastDistance(p)
    const wave=gradient(p)
    const ledge=THREE.MathUtils.smoothstep(wave,-.24,.18)*.25
    return -.13+Math.min(1,shore/.65)*(.19+ledge+wave*.15)+.043*Math.sin((p[0]+e)*2.1-(p[1]+n)*1.4)
  }
  const cut=(loop:Point[],i:number)=>{
    const p=loop[i],a=loop.at(i-1)!,b=loop[(i+1)%loop.length]
    const cut=Math.min(.23,metres(a,p)*.24,metres(b,p)*.24)
    if(structure.coastDistance(p)<.21||cut<.11||Math.abs(signed(a,p,b))<.05)return [p]
    const shorten=(q:Point)=>p.map((v,j)=>v+(q[j]-v)*cut/metres(p,q))
    const before=shorten(a),after=shorten(b),mid=middle(before,after)
    return inRing(mid,loop)&&!inLand(mid,geo.cell.land)?[before,after]:[p]
  }
  const rings=polygons.map(poly=>poly.map((ring,i)=>{
    const loop=ring.slice(0,-1)
    return i===0?loop.flatMap((_,j)=>cut(loop,j)):loop
  }))
  const owner=new THREE.Group()
  owner.name='Phase 03E-4A reef relief'
  owner.userData={provenance:'regional-inference',crs:'EPSG:3826',visualOnly:true}
  root.add(owner)
  const makeMaterial=(original:THREE.Material,side:boolean)=>{
    const mat=original.clone()
    if(!(mat instanceof THREE.MeshStandardMaterial))return mat
    if(options.debug==='section')mat.color.set(side?'#956346':'#47798a')
    mat.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 reefBlend; varying vec2 vReefBlend; varying vec2 reefWorld;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvReefBlend=reefBlend; reefWorld=vec2(position.x,-position.z);')
      const rockMap=rock instanceof THREE.MeshStandardMaterial?rock.map:null
      if(side&&rockMap)shader.uniforms.reefShoulder={value:rockMap}
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nvarying vec2 vReefBlend,reefWorld; uniform sampler2D reefShoulder;')
        .replace('#include <map_fragment>','#include <map_fragment>\n'+
          (side&&rockMap?'diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(reefShoulder,reefWorld/5.).rgb*diffuse,vReefBlend.y);\n':'')+
          (options.debug==='wet'?'diffuseColor.rgb=mix(vec3(.74,.42,.12),vec3(.10,.44,.83),vReefBlend.x);':
          'diffuseColor.rgb*=mix(vec3(1.),vec3(.56,.60,.59),vReefBlend.x);'))
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.,.73,vReefBlend.x);')
    }
    mat.customProgramCacheKey=()=>`reef-relief-${side}-${options.debug??''}`
    return mat
  }
  const topMat=makeMaterial(rock,false),wallMat=makeMaterial(cliff,true)
  const levels:THREE.Group[]=[]
  const stats:{top:number;wall:number;sections:number;min:number;max:number;degenerate:number;duplicate:number;sharedBoundary:number}[]=[]
  for(const detail of [2,1,0]){
    const top=buffer(),side=buffer(),seen=new Set<string>()
    let min=Infinity,max=-Infinity,sections=0,degenerate=0,duplicate=0,sharedBoundary=0
    function face(out:Buffer,points:Vertex[],uv:Point[],blend:number[]){
      const a=new THREE.Vector3(...points[0]),b=new THREE.Vector3(...points[1]),c=new THREE.Vector3(...points[2])
      if(b.sub(a).cross(c.sub(a)).lengthSq()<1e-12){degenerate++;return}
      const key=points.map(p=>p.map(v=>v.toFixed(6)).join(',')).sort().join('/')
      if(seen.has(key)){duplicate++;return}
      seen.add(key)
      for(const [i,p] of points.entries()){
        min=Math.min(min,p[1]);max=Math.max(max,p[1])
        out.positions.push(...p);out.uv.push(...uv[i]);out.wet.push(wet(p[1]),blend[i])
      }
    }
    function topFace(p:Point,q:Point,r:Point){
      const vertices=signed(p,q,r)>0?[p,q,r]:[p,r,q]
      face(top,vertices.map(v=>[v[0],height(v),-v[1]]),vertices,[0,0,0])
    }
    for(const polygon of rings){
      const vectors=polygon.map(loop=>loop.map(p=>new THREE.Vector2(p[0],p[1])))
      const flat=polygon.flat()
      for(const [i,j,k] of THREE.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1))){
        const [p,q,r]=[flat[i],flat[j],flat[k]]
        if(!detail){topFace(p,q,r);continue}
        const [a,b,c]=[middle(p,q),middle(q,r),middle(r,p)]
        topFace(p,a,c);topFace(a,q,b);topFace(c,b,r)
        if(detail===2){
          const center=[(p[0]+q[0]+r[0])/3,(p[1]+q[1]+r[1])/3]
          topFace(a,b,center);topFace(b,c,center);topFace(c,a,center)
        }else topFace(a,b,c)
      }
      for(const [ringIndex,loop] of polygon.entries()){
        const samples=detail?loop.flatMap((p,i)=>[p,middle(p,loop[(i+1)%loop.length])]):loop
        let along=(e+n)%4
        const winding=Math.sign(loop.reduce((sum,p,i)=>sum+signed([0,0],p,loop[(i+1)%loop.length]),0))||1
        const slices=samples.map((p,i)=>{
          const a=samples.at(i-1)!,b=samples[(i+1)%samples.length]
          const dx=b[0]-a[0],dn=b[1]-a[1],length=Math.hypot(dx,dn)||1
          const step=Math.min(.17,metres(a,p)*.22,metres(p,b)*.22)
          const profile=gradient(p),y=height(p),base=-.47
          const lerp=(t:number)=>THREE.MathUtils.lerp(y,base,t)
          const layers=detail===2?[[0,y],[.22,lerp(.19)],[1,lerp(.43+profile*.06)],[.47,lerp(.73)],[.74,base]]:
            detail===1?[[0,y],[.75,lerp(.42)],[.6,base]]:[[0,y],[0,base]]
          return layers.map(([offset,y]):Vertex=>{
            const shift=step*offset*(.66+.34*profile)*winding*(ringIndex?-1:1)
            const place=[p[0]-dn/length*shift,p[1]+dx/length*shift]
            const [x,n]=!inLand(place,geo.cell.land)?place:p
            return [x,y,-n]
          })
        })
        for(const [i,p] of samples.entries()){
          const j=(i+1)%samples.length,q=samples[j],span=metres(p,q)
          if(structure.coastDistance(middle(p,q))>.084){
            const a=slices[i],b=slices[j]
            sections++;sharedBoundary++
            for(let k=0;k<a.length-1;k++){
              const corners=[a[k],b[k],b[k+1],a[k+1]]
              const us=[along,along+span,along+span,along]
              const blend=[k===0?1:0,k===0?1:0,0,0]
              for(const indices of (winding>0===(ringIndex===0)?[[0,2,1],[0,3,2]]:[[0,1,2],[0,2,3]]))
                face(side,indices.map(i=>corners[i]),indices.map(i=>[us[i],(corners[i][1]+.47)*1.11]),indices.map(i=>blend[i]))
            }
          }
          along+=span
        }
      }
    }
    const group=new THREE.Group()
    for(const [data,material,label] of [[top,topMat,'top'],[side,wallMat,'wall']] as const){
      const geo=new THREE.BufferGeometry()
      geo.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3))
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2))
      geo.setAttribute('reefBlend',new THREE.Float32BufferAttribute(data.wet,2))
      geo.computeVertexNormals()
      const mesh=new THREE.Mesh(geo,material)
      mesh.name='Phase 03E-4A '+label
      mesh.receiveShadow=true
      group.add(mesh)
    }
    levels.push(group);owner.add(group)
    stats.push({top:top.positions.length/9,wall:side.positions.length/9,sections,min,max,degenerate,duplicate,sharedBoundary})
  }
  const anchors:{id:string;local:Vertex;embedded:number}[]=[]
  const rocks=new THREE.Group()
  for(const [i,poly] of rings.entries()){
    const ring=poly[0]
    const candidates=ring.filter(p=>structure.coastDistance(p)>.57&&structure.coastDistance(p)<1.36&&structure.roadDistance(p)>10)
      .sort((a,b)=>gradient(b)-gradient(a))
    const point=candidates.find(p=>anchors.every(a=>metres(p,[a.local[0],-a.local[2]])>3))
    const id=['shore-boulder-slab','shore-boulder','shore-boulder-pillar'][i%3]
    const model=options.models.get(id)
    if(!point||!model)continue
    const rock=model.root.clone(true),size=.36+.25*(gradient(point)+1)*.5
    const center=model.bounds.getCenter(new THREE.Vector3()),extent=model.bounds.getSize(new THREE.Vector3())
    const group=new THREE.Group()
    group.position.set(point[0],height(point)-.20,-point[1])
    group.rotation.y=gradient(point)*2.1
    group.scale.setScalar(size/Math.max(.01,extent.y))
    rock.position.sub(new THREE.Vector3(center.x,model.bounds.min.y,center.z))
    rock.traverse(o=>{if(o instanceof THREE.Mesh){o.userData.sharedGeometry=o.userData.sharedMaterial=true;o.receiveShadow=true}})
    group.add(rock);rocks.add(group)
    anchors.push({id,local:group.position.toArray(),embedded:.20})
  }
  owner.add(rocks)
  let lod=0,switches=0
  const audit=()=>({source:'regional-inference',originalTriangles:266,searchRadiusMeters:39,outlineBevelMaxMeters:.23,
    wallInsetMaxMeters:.17,materialBatches:2,stats,anchors,lod,switches,collision:'visual only'})
  if(options.debug==='geometry'||options.debug==='section'){
    for(const group of levels)for(const mesh of [...group.children] as THREE.Mesh[]){
      const lines=new THREE.LineSegments(new THREE.WireframeGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:0x384f55,transparent:true,opacity:.48}))
      group.add(lines)
      // Mesh-based ownership is handled by the island; debug lines are local to this feature.
    }
  }
  return {audit,update(camera:THREE.Camera,overview:boolean){
    const d=Math.hypot(camera.position.x-focus[0],camera.position.z+focus[1])
    const next=overview?2:d<(lod===0?36:31)?0:d<(lod===2?92:101)?1:2
    if(next!==lod){lod=next;switches++}
    for(const [i,level] of levels.entries())level.visible=i===lod
    rocks.visible=lod<2
  },dispose(){
    owner.traverse(o=>{if(o instanceof THREE.LineSegments){o.geometry.dispose();(o.material as THREE.Material).dispose()}})
  }}
}
