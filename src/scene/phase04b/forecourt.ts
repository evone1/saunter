import * as THREE from 'three'
import { inRing, segmentDistance, type Geography, type Point } from '../geography'
import type { Structure } from '../structure'
import type { BuildingRecipe } from './types'
import { createSurfaceClassification } from '../surfaces'

// Visual regional-inference only. No polygons are added to the terrain or collision BVH.
export function paintForecourt(geo:Geography,structure:Structure,recipes:Map<number,BuildingRecipe>,land:THREE.MeshStandardMaterial){
  const size=768,span=204,step=span/size,x0=632.2-span/2,n0=600.7-span/2
  const pixels=new Uint8Array(size*size*4)
  const classify=createSurfaceClassification(geo,structure)
  const roads=structure.segments.filter(s=>segmentDistance([632.2,600.7],s.a,s.b)<111)
  const [east,north]=geo.manifest.sceneOrigin
  const water=geo.harborWater.map(h=>h.ring.map(([x,y])=>[x-east,y-north]))
  const index=(x:number,n:number)=>4*(Math.floor((n-n0)/step)*size+Math.floor((x-x0)/step))
  const isPaved=([x,n]:Point)=>x>=x0&&x<x0+span&&n>=n0&&n<n0+span&&pixels[index(x,n)]>0
  const counts={forecourt:0,frontage:0,edge:0}
  for(const {id,ring} of structure.buildings){
    const recipe=recipes.get(id)
    if(!recipe)continue
    const temple=recipe.module==='temple',pavilion=recipe.module==='shelter'
    const front=recipe.temple?.value.frontEdge??recipe.frontEdge.value
    if(front===null&&!pavilion)continue
    const depth=temple?18:pavilion?6:8
    const xs=ring.map(p=>p[0]),ns=ring.map(p=>p[1])
    // Only segments within 5.5 m of a candidate can influence the mask.
    const center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ns)+Math.max(...ns))/2]
    const radius=Math.hypot(Math.max(...xs)-center[0]+depth,Math.max(...ns)-center[1]+depth)
    const localRoads=roads.filter(s=>segmentDistance(center,s.a,s.b)<=radius+s.width*.5+5.5)
    const start=(min:number,origin:number)=>Math.max(0,Math.floor((min-depth-origin)/step))
    const end=(max:number,origin:number)=>Math.min(size,Math.ceil((max+depth-origin)/step))
    const i1=end(Math.max(...xs),x0),j1=end(Math.max(...ns),n0)
    const i0=start(Math.min(...xs),x0),j0=start(Math.min(...ns),n0)
    const k=front??0,a=ring[k],b=ring[(k+1)%ring.length]
    const length=Math.hypot(b[0]-a[0],b[1]-a[1])
    if(length<.01)continue
    const dx=(b[0]-a[0])/length,dn=(b[1]-a[1])/length
    for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){
      const offset=4*(j*size+i)
      if(pixels[offset])continue
      const x=x0+(i+.5)*step,n=n0+(j+.5)*step,p=[x,n]
      const u=(x-a[0])*dx+(n-a[1])*dn,v=(x-a[0])*dn-(n-a[1])*dx
      if(pavilion){
        if(!inRing(p,ring)&&!ring.some((q,l)=>segmentDistance(p,q,ring[(l+1)%ring.length])<depth))continue
      }else if(v<0||v>depth||u<-.45||u>length+.45)continue
      if(Math.hypot(x-632.2,n-600.7)>100)continue
      // An open pavilion has columns, not an enclosed ground floor.
      if(structure.buildingClearance(p)<=0&&!(pavilion&&inRing(p,ring)))continue
      let gap=Infinity
      for(const s of localRoads)gap=Math.min(gap,segmentDistance(p,s.a,s.b)-s.width*.5)
      if(gap<.12||(!temple&&!pavilion&&gap>5.5&&v>1.4))continue
      const ground=classify(p,false)
      if(ground.source==='mapped'||ground.surface!=='grass'||water.some(w=>inRing(p,w)))continue
      if(structure.coastDistance(p)<4||structure.harborDistance(p)<4)continue
      const court=temple||pavilion
      pixels[offset]=255
      pixels[offset+1]=court?255:0
      pixels[offset+2]=gap<.52?255:0
      pixels[offset+3]=255
      counts[court?'forecourt':'frontage']++
      if(gap<.52)counts.edge++
    }
  }
  const mask=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat)
  mask.name='04C-E regional-inference'
  mask.minFilter=THREE.LinearMipmapLinearFilter
  mask.magFilter=THREE.LinearFilter
  mask.generateMipmaps=true
  mask.needsUpdate=true
  const compile=land.onBeforeCompile,key=land.customProgramCacheKey()
  land.onBeforeCompile=(shader,renderer)=>{
    compile.call(land,shader,renderer)
    shader.uniforms.pilotPaving={value:mask}
    shader.vertexShader='varying vec2 pilotGround;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npilotGround=vec2(position.x,-position.z);')
    shader.fragmentShader='varying vec2 pilotGround; uniform sampler2D pilotPaving;\n'+shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',`
      vec2 plot=(pilotGround-vec2(${x0},${n0}))/${span}.0;
      vec3 maskP=texture2D(pilotPaving,plot).rgb;
      vec2 joint=abs(fract(pilotGround/1.6+.5)-.5)*1.6;
      float cut=1.-smoothstep(.008,.018+fwidth(pilotGround.x)+fwidth(pilotGround.y),min(joint.x,joint.y));
      vec3 slab=mix(paving*vec3(.90,.89,.86),paving*vec3(1.,.91,.80),maskP.g);
      float slots=step(.65,fract((pilotGround.x+pilotGround.y)*6.));
      float drain=mix(.19,.36,slots*(1.-smoothstep(.02,.09,fwidth(pilotGround.x))));
      slab*=1.-.13*cut*(1.-smoothstep(.03,.15,fwidth(pilotGround.x)))-drain*maskP.b;
      diffuseColor.rgb=mix(diffuseColor.rgb,slab,maskP.r);
      #include <roughnessmap_fragment>`)
  }
  land.customProgramCacheKey=()=>key+':04c-e'
  land.userData.forecourt={source:'regional-inference',step,counts}
  land.needsUpdate=true
  return {isPaved,dispose:()=>mask.dispose()}
}
