import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {segmentDistance,type Geography} from './geography'
import type {Structure} from './structure'

// A small wind-shaped crown on the seaward verge, not a row of street trees.
// Branch and leaf positions are deterministic, in metres. All planting is ai-estimated.
export function bendVerge(root:THREE.Group,geo:Geography,structure:Structure){
  let seed=232312889
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const V=THREE.Vector3
  const bark:THREE.BufferGeometry[]=[]
  const colors:number[]=[],points:number[]=[],normals:number[]=[]
  function blade(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,n:THREE.Vector3,tone:THREE.Color){
    points.push(...a.toArray(),...b.toArray(),...c.toArray())
    for(const f of [.76,.89,1.17]){
      colors.push(f*tone.r,f*tone.g,f*tone.b)
      normals.push(n.x,n.y,n.z)
    }
  }
  function limb(a:THREE.Vector3,b:THREE.Vector3,r:number){
    const delta=b.clone().sub(a)
    const g=new THREE.CylinderGeometry(.62*r,r,delta.length()+.035,7)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),delta.normalize()))
    bark.push(g.translate(...a.clone().lerp(b,.5).toArray()))
  }
  const foot=new V(801,geo.height(801,490)-.2,-490)
  const fork=foot.clone().add(new V(-.35,2.14,.2))
  limb(foot,fork,.25)
  for(let i=0;i<8;i++){
    const angle=i*2.4,r=i<6?2.05+rand()*1.24:.63
    const elbow=fork.clone().add(new V(Math.cos(angle)*r*.48,1+rand(),Math.sin(angle)*r*.48))
    limb(fork,elbow,.12)
    for(let j=0;j<3;j++){
      const u=angle+j*.52-.52
      const crown=fork.clone().add(new V(Math.cos(u)*r-.6,3.5-.47*r+rand()*1.38,Math.sin(u)*r))
      limb(elbow,crown,.059)
      for(let k=0;k<210;k++){
        const v=new V(rand()-.5,rand()-.5,rand()-.5).normalize()
        const pos=crown.clone().addScaledVector(v,.36+rand()*.96)
        pos.y=THREE.MathUtils.lerp(crown.y,pos.y,.64)
        const hue=new THREE.Color('#2a8a48').lerp(new THREE.Color('#c4e84c'),Math.max(0,v.y*.36+.14+rand()*.25))
        const axis=new V(rand()-.5,rand()*.48-.2,rand()-.5).normalize().multiplyScalar(.18+rand()*.16)
        const cross=new V(axis.z,.05,-axis.x).normalize().multiplyScalar(.083+rand()*.094)
        const normal=v.clone().add(new V(0,.8,0)).normalize()
        const a=pos.clone().sub(cross),b=pos.clone().add(cross)
        const tip=pos.clone().add(axis),stem=pos.clone().addScaledVector(axis,-.82)
        blade(stem,a,tip,normal,hue)
        blade(stem,b,tip,normal,hue)
      }
    }
  }
  const trunk=new THREE.Mesh(mergeGeometries(bark),new THREE.MeshStandardMaterial({color:'#705444'}))
  trunk.castShadow=trunk.receiveShadow=true
  root.add(trunk)
  bark.forEach(g=>g.dispose())
  function batch(name:string,cast:boolean){
    const g=new THREE.BufferGeometry()
    for(const [key,values] of [['position',points],['color',colors],['normal',normals]] as const){
      g.setAttribute(key,new THREE.Float32BufferAttribute(values,3))
      values.length=0
    }
    const m=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide})
    m.onBeforeCompile=s=>{
      // Normals already follow the whole canopy, including back-facing cards.
      s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        if(!gl_FrontFacing) normal=-normal;`)
      s.uniforms.breeze=wind
      s.vertexShader='uniform float breeze;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.x+=${cast?'.044':'.009'}*sin(position.x*2.1+position.z*.61+breeze*1.8);
      `)
    }
    m.customProgramCacheKey=()=>name
    const mesh=new THREE.Mesh(g,m)
    mesh.name=name
    mesh.castShadow=cast
    mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  }
  const wind={value:0}
  batch('Cape crown · ai-estimated',true)
  const roads=structure.segments.filter(r=>Math.hypot(r.a[0]-805,r.a[1]-500)<85)
  for(let i=0;i<2100;i++){
    const e=784+rand()*38,n=481+rand()*37
    const distance=Math.min(...roads.map(r=>segmentDistance([e,n],r.a,r.b)-r.width*.5))
    if(distance<.49||distance>6.4||structure.buildingClearance([e,n])<1.15)continue
    const patch=Math.sin(e*.78+Math.cos(n*.9))+Math.cos(n*.95)
    if(patch<-.39&&distance>1.1)continue
    const golden=rand()<.21
    const tone=new THREE.Color(golden?'#f0d24a':'#6cc23c').lerp(new THREE.Color('#d8ee5a'),rand()*.43)
    for(let j=0;j<20;j++){
      const x=e+rand()-.5,z=n+rand()-.5
      const p=new V(x,geo.height(x,z)-.017,-z)
      const tip=p.clone().add(new V(rand()*.128-.106,.046+rand()*.113,rand()*.12-.06))
      blade(p,p.clone().add(new V(.021,0,-.017)),tip,new V(rand()-.5,.9,rand()-.5).normalize(),tone)
    }
  }
  const grasses=batch('Cape verge · ai-estimated',false)
  return (seconds:number,camera:THREE.Camera)=>{
    wind.value=seconds
    grasses.visible=camera.position.distanceTo(foot)<78
  }
}
