import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {segmentDistance,type Geography} from './geography'
import type {Structure} from './structure'

// ai-estimated finishes at the bend of 232312889. Local metres, north = -Z.
const brush = `
float grainHash(vec2 p){
  vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float dab(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(grainHash(i),grainHash(i+vec2(1,0)),f.x),
             mix(grainHash(i+vec2(0,1)),grainHash(i+vec2(1)),f.x),f.y);
}
float stroke(vec2 p){
  p=mat2(.82,.57,-.57,.82)*p;
  return .55*dab(p)+.29*dab(p*vec2(2.4,6.7))+.16*dab(p*vec2(9.,18.));
}
`

// Interpolate across a narrow, broken strip of compacted soil along the GIS road.
// The actual asphalt mesh and the terrain BVH remain unchanged.
export function bendPaint(roads:Structure['segments'],grass:boolean){
  const local=roads.filter(s=>/^(232312889:[2-6]|80635296:[0-2]|1299511346:[01])$/.test(s.id))
  const distances=local.map(({a,b,width})=>{
    const v=(p:number[])=>'vec2('+p.map(x=>x.toFixed(4)).join(',')+')'
    return 'edge=min(edge,roadGap(p,'+v(a)+','+v(b)+')-'+(width/2).toFixed(2)+');'
  }).join('\n')
  return {
    header:brush+`
      float roadGap(vec2 p,vec2 a,vec2 b){
        vec2 d=b-a;
        return length(p-a-d*clamp(dot(p-a,d)/max(dot(d,d),.001),0.,1.));
      }`,
    body:`
    vec2 p=vec2(capeP.x,-capeP.y);
    float area=1.-smoothstep(28.,44.,length(p-vec2(805.,502.)));
    if(area>0.){
      float edge=60.;
      ${distances}
      float broad=stroke(p*.54),small=stroke(p*3.8);
      float grit2=grainHash(floor(p*61.))-.5;
      float foot=edge+.62*(small-.5)+.11*grit2+1.1*(broad-.5);
      ${grass?`
      float blade=stroke(p*vec2(10.,4.));
      float mass=smoothstep(.24,.77,broad+.32*(small-.5)+.31*(blade-.5));
      vec3 field=mix(vec3(.066,.172,.107),vec3(.51,.61,.16),mass);
      field=mix(field,vec3(.64,.59,.23),.37*smoothstep(.58,.73,small));
      field*=.74+.51*blade;
      vec3 gritSoil=mix(vec3(.24,.166,.10),vec3(.58,.475,.29),small+.23*grit2);
      vec3 painted=mix(gritSoil,field,smoothstep(.11,.88,foot));
      painted*=.81+.34*small+.23*grit2*closeUp;
      diffuseColor.rgb=mix(diffuseColor.rgb,painted,area*.72);
      `:`
      float repair=smoothstep(.54,.59,broad+.125*(small-.5));
      float scuff=smoothstep(-.38,.08,foot);
      vec3 stone=mix(vec3(.94,.98,1.02),vec3(1.11,1.075,1.035),repair);
      stone*=.88+.24*small+closeUp*(.18*grit2+.18*(dab(p*21.)-.5));
      vec3 worn=mix(diffuseColor.rgb*stone,vec3(.325,.276,.217)*(.63+.69*small+.29*grit2),scuff*.78);
      diffuseColor.rgb=mix(diffuseColor.rgb,worn,area);
      `}
    }`
  }
}

export function bendWall(tiled:boolean,base:number){
  const wall=new THREE.MeshStandardMaterial({color:tiled?'#e2d9c4':'#e4d8bc',roughness:.89})
  wall.name='Cape limewash · ai-estimated'
  wall.customProgramCacheKey=()=>wall.name+base
  wall.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 plasterP;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n plasterP=position;')
    s.fragmentShader='varying vec3 plasterP;\n'+brush+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float h=plasterP.y-${base.toFixed(3)};
      vec2 q=vec2(dot(plasterP.xz,vec2(.87,.53)),h);
      float wash=stroke(q*1.7),tooth=stroke(q*vec2(12.,4.));
      float tide=1.-smoothstep(.23,.96,h+(wash-.5)*.36);
      diffuseColor.rgb*=mix(vec3(.73,.78,.83),vec3(1.17,1.08,.94),wash);
      diffuseColor.rgb*=.92+.25*tooth;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.239,.21),.74*tide);
      ${tiled?`
        vec2 tile=q*vec2(5.,7.);
        vec2 seam=abs(fract(tile)-.5);
        diffuseColor.rgb*=.95+.12*grainHash(floor(tile))-.24*smoothstep(.407,.49,max(seam.x,seam.y));
      `:''}
    `)
  }
  return wall
}

export function bendGlass(){
  const glass=new THREE.MeshStandardMaterial({color:'#344e56',roughness:.29})
  glass.name='Cape reflected sky · ai-estimated'
  glass.onBeforeCompile=s=>{
    s.fragmentShader=brush+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float cloud=stroke(ray.xy*vec2(8.,20.));
      float sky=smoothstep(-.18,.32,ray.y+cloud*.12);
      totalEmissiveRadiance+=mix(vec3(.014,.028,.034),vec3(.34,.57,.72),sky)*(.56+.63*cloud);
    `)
  }
  return glass
}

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
        const hue=new THREE.Color('#296b50').lerp(new THREE.Color('#b2ca4a'),Math.max(0,v.y*.36+.14+rand()*.25))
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
    const tone=new THREE.Color(golden?'#d2b354':'#70a149').lerp(new THREE.Color('#e1d96b'),rand()*.43)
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
