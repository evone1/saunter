import * as THREE from 'three'
import {inLand,segmentDistance,type Geography,type Point} from './geography'
import type {Structure} from './structure'

type Edge={a:Point;b:Point;inward:Point;along:number;length:number}
type Station={point:Point;normal:Point;along:number;height:number;width:number;wallInset:number}
type ProfilePoint=[offset:number,height:number]
type Buffer={position:number[];uv:number[];finish:number[]}
const buffer=():Buffer=>({position:[],uv:[],finish:[]})
const seaLevel=-.24
const basinId='osm:way:232294174'
export const isBaishaQuay=(tile:string,id:string)=>tile==='3826-E186000-N2472000'&&id===basinId
const mix=(a:Point,b:Point,t:number):Point=>[THREE.MathUtils.lerp(a[0],b[0],t),THREE.MathUtils.lerp(a[1],b[1],t)]
const shifted=(p:Point,d:Point,s:number):Point=>[p[0]+d[0]*s,p[1]+d[1]*s]

export function buildPortQuay(root:THREE.Group,geo:Geography,structure:Structure,edges:Edge[],
  concrete:THREE.MeshStandardMaterial,wall:THREE.MeshStandardMaterial,debug:string|null){
  if(!edges.length)return
  const runs:Edge[][]=[]
  const connects=(a:Edge,b:Edge)=>a.b[0]===b.a[0]&&a.b[1]===b.a[1]&&
    a.inward[0]*b.inward[0]+a.inward[1]*b.inward[1]>-.86
  for(const edge of edges){
    const run=runs.at(-1)
    if(run&&connects(run.at(-1)!,edge))run.push(edge)
    else runs.push([edge])
  }
  if(runs.length>1&&connects(runs.at(-1)!.at(-1)!,runs[0][0])){
    runs[0]=[...runs.pop()!,...runs[0]]
  }

  const [east,north]=geo.manifest.sceneOrigin
  // Width saturates at .43 m, so distant road edges cannot change it.
  const maxReach=structure.segments.reduce((v,r)=>Math.max(v,r.width*.5+.64),0)
  function station(point:Point,along:number,normal:Point):Station{
    const free=structure.roadDistance(point)>maxReach?Infinity:structure.segments.reduce((min,r)=>Math.min(min,segmentDistance(point,r.a,r.b)-r.width*.5),Infinity)
    let width=Math.min(.43,Math.max(0,free-.20))
    while(width>=.035&&!inLand(shifted(point,normal,width),geo.cell.land))width*=.5
    if(width<.035)width=0
    const wallInset=inLand(shifted(point,normal,.07),geo.cell.land)?.07:0
    return {point,normal,width,along,wallInset,height:Math.max(seaLevel+.10,geo.height(point[0],point[1]))}
  }
  const paths=runs.map(run=>{
    const closed=connects(run.at(-1)!,run[0])
    const points:Station[]=[]
    let start=run[0].along
    for(const [i,edge] of run.entries()){
      const previous=run[i-1]??(closed?run.at(-1):undefined)
      const [a,b]=edge.inward
      const v=previous?[a+previous.inward[0],b+previous.inward[1]]:[a,b]
      const projection=Math.max(Math.hypot(...v)*.65,a*v[0]+b*v[1],.01)
      points.push(station(edge.a,start,[v[0]/projection,v[1]/projection]))
      const count=Math.ceil(edge.length/6.8)
      for(let k=1;k<count;k++)points.push(station(mix(edge.a,edge.b,k/count),start+edge.length*k/count,edge.inward))
      // The following station uses the same projected corner for both adjoining edges.
      if(i===run.length-1){
        const back=closed?points[0]:station(edge.b,start+edge.length,edge.inward)
        points.push({...back,along:start+edge.length})
      }
      start+=edge.length
    }
    return {closed,points}
  })

  const group=new THREE.Group()
  group.name='Phase 03E-4B Baisha quay'
  group.userData={source:'regional-inference',geographicFeatureId:basinId,visualOnly:true}
  root.add(group)

  function finish(source:THREE.MeshStandardMaterial,top:boolean){
    const material=source.clone()
    if(debug==='section')material.color.set(top?'#cb9f61':'#82b2b1')
    if(debug==='geometry')material.wireframe=true
    material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nattribute float quayDistance; varying float quayAlong; varying vec3 quayPoint;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nquayAlong=quayDistance; quayPoint=position;')
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nvarying float quayAlong; varying vec3 quayPoint;')
        .replace('#include <map_fragment>',`#include <map_fragment>
          float panel = floor(quayAlong / 4.6);
          float seamDistance = abs(fract(quayAlong / 4.6 + .5) - .5);
          float seam = 1. - smoothstep(.002, .009, seamDistance);
          float dampOffset = .045 * sin(quayPoint.x * .76 + quayPoint.z * .24);
          float wet = 1. - smoothstep(${seaLevel-.07}, ${seaLevel+.42}, quayPoint.y + dampOffset);
          diffuseColor.rgb *= (.97 + .04 * fract(sin(panel * 7.83) * 431.92)) * (1. - seam * .16);
          ${top?'':'diffuseColor.rgb *= mix(vec3(1.), vec3(.67,.71,.66), wet);'}
          ${debug==='wetness'?'diffuseColor.rgb=mix(vec3(.72,.51,.22),vec3(.10,.40,.66),wet);':''}
          ${debug==='uv'?'diffuseColor.rgb=mix(vec3(.19,.52,.48),vec3(.84,.77,.59),step(.5,fract(quayAlong)) );':''}`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          ${top?'':'roughnessFactor *= mix(1., .8, wet);'}`)
    }
    material.customProgramCacheKey=()=>`baisha-quay-${top}-${debug??''}`
    return material
  }
  const deckMaterial=finish(concrete,true),wallMaterial=finish(wall,false)
  const lods:THREE.Group[]=[]
  const stats:Array<Record<"triangles"|"cap"|"wall"|"vertices"|"geometries"|"materialBatches"|"minHeight"|"maxHeight"|"degenerateSuppressed"|"duplicate"|"invalid",number>>=[]
  for(const detail of [2,1,0]){
    const deck=buffer(),side=buffer()
    let degenerate=0,invalid=0,minHeight=Infinity,maxHeight=-Infinity
    const seen=new Set<string>()
    let duplicate=0
    function profile(p:Station):ProfilePoint[]{
      const {height:y,width:w,wallInset:s}=p
      const inside=shifted(p.point,p.normal,w)
      const inner=geo.height(inside[0],inside[1])+.034
      const lip=.13+.022*Math.sin((east+north+p.along)*.053)
      const outer=y+.064
      const foot=seaLevel-.52
      if(detail===0)return [[w,inner],[0,outer],[0,foot]]
      if(detail===1)return [[w,inner],[0,outer],[0,outer-lip],[s,foot]]
      return [[w,inner],[w*.12,outer],[0,outer-.035],[0,outer-lip],[s,outer-lip-.06],[s,seaLevel-.10],[s,foot]]
    }
    function tri(out:Buffer,corners:[Station,ProfilePoint][]){
      const vertices=corners.map(([p,[d,y]])=>{
        const [x,n]=shifted(p.point,p.normal,d)
        return new THREE.Vector3(x,y,-n)
      })
      const [a,b,c]=vertices
      if(new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).lengthSq()<1e-12){degenerate++;return}
      const key=vertices.map(v=>v.toArray().map(n=>n.toFixed(5)).join(',')).sort().join('/')
      if(seen.has(key)){duplicate++;return}
      seen.add(key)
      for(const [i,v] of vertices.entries()){
        if(!Number.isFinite(v.x+v.y+v.z)){invalid++;return}
        const [p]=corners[i]
        minHeight=Math.min(minHeight,v.y);maxHeight=Math.max(maxHeight,v.y)
        out.position.push(v.x,v.y,v.z)
        const dry=THREE.MathUtils.clamp((v.y-seaLevel)/Math.max(.12,p.height+.064-seaLevel),0,1)
        const wet=THREE.MathUtils.clamp((v.y-seaLevel)/.52,-1,0)
        out.uv.push(...(out===deck?[v.x,-v.z]:[p.along,4*(.27+.68*dry+.20*wet)]))
        out.finish.push(p.along)
      }
    }
    for(const {points,closed} of paths){
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],pa=profile(a),pb=profile(b)
        const dx=b.point[0]-a.point[0],dn=b.point[1]-a.point[1]
        const reverse=dx*(a.normal[1]+b.normal[1])-dn*(a.normal[0]+b.normal[0])<0
        for(let k=0;k<pa.length-1;k++){
          const v:[Station,ProfilePoint][]=[[a,pa[k]],[b,pb[k]],[b,pb[k+1]],[a,pa[k+1]]]
          const target=k===0||detail===2&&k===1?deck:side
          for(const order of (reverse?[[0,1,2],[0,2,3]]:[[0,2,1],[0,3,2]]))
            tri(target,order.map(j=>v[j]))
        }
      }
    }
    for(const {points,closed} of paths){
      if(closed)continue
      for(const [p,neighbor] of [[points[0],points[1]],[points.at(-1)!,points.at(-2)!]]){
        if(p.width<=p.wallInset+.015)continue
        const rim:ProfilePoint[]=[...profile(p),[p.width,seaLevel-.52]]
        const dx=neighbor.point[0]-p.point[0],dn=neighbor.point[1]-p.point[1]
        const flip=dx*p.normal[1]-dn*p.normal[0]<0
        for(const indices of THREE.ShapeUtils.triangulateShape(rim.map(([d,y])=>new THREE.Vector2(d,y)),[]))
          tri(side,(flip?indices.reverse():indices).map(i=>[p,rim[i]]))
      }
    }
    const level=new THREE.Group()
    level.name=`Quay LOD ${lods.length}`
    for(const [data,material,name] of [[deck,deckMaterial,'cap'],[side,wallMaterial,'wall']] as const){
      const geometry=new THREE.BufferGeometry()
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.position,3))
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2))
      geometry.setAttribute('quayDistance',new THREE.Float32BufferAttribute(data.finish,1))
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh=new THREE.Mesh(geometry,material)
      mesh.name=`Phase 03E-4B quay ${name}`
      mesh.receiveShadow=true
      level.add(mesh)
    }
    stats.push({triangles:(deck.position.length+side.position.length)/9,cap:deck.position.length/9,
      wall:side.position.length/9,vertices:(deck.position.length+side.position.length)/3,
      geometries:2,materialBatches:2,minHeight,maxHeight,degenerateSuppressed:degenerate,duplicate,invalid})
    level.visible=lods.length===0
    lods.push(level)
    group.add(level)
  }

  const anchors=edges.map(({a,b,inward,along,length})=>{
    const [x,n]=mix(a,b,.5)
    return {world:[x+east,n+north],local:[x,n],wallTop:geo.height(x,n),outward:[-inward[0],0,inward[1]],along,length,
      provenance:'regional-inference',featureId:basinId}
  })
  let lod=0,switches=0
  return {stats:()=>({source:'regional-inference',basinId,seaLevel,stats,anchors,lod,switches,runs:paths.length,
    stations:paths.reduce((n,p)=>n+p.points.length,0)}),
    update(camera:THREE.Camera,overview:boolean){
      const [x,n]=[camera.position.x,-camera.position.z]
      let distance=Infinity
      for(const anchor of anchors)distance=Math.min(distance,Math.hypot(anchor.local[0]-x,anchor.local[1]-n)-anchor.length*.35)
      const next=overview?2:distance<(lod===0?82:70)?0:distance<(lod===2?177:195)?1:2
      if(next===lod)return
      lods[lod].visible=false;lods[next].visible=true;lod=next;switches++
    },
  }
}
