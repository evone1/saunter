import * as THREE from 'three'

// Hand-painted finish shared by the cape temple and houses. One merged mesh per
// area, one shader: every face carries its pigment plus a surface kind and its
// own metre coordinates, so stains and tile courses stay attached to the wall.
export const Ink={flat:0,plaster:1,tile:2,stone:3,glass:4,frieze:5,wood:6} as const
export type InkKind=typeof Ink[keyof typeof Ink]
export type V3=readonly [number,number,number]

export const brush=`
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
// Gouache-like steps: broad flat patches with a soft, broken border.
float gouache(vec2 p){
  float n=.62*dab(p)+.38*dab(p*2.7+7.3)+.16*(dab(p*vec2(11.,5.))-.5);
  return .5*smoothstep(.33,.42,n)+.5*smoothstep(.56,.64,n);
}
`

export function inkMaterial(){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,side:THREE.DoubleSide})
  material.name='Cape hand-painted ink'
  material.customProgramCacheKey=()=>'cape-ink-v1'
  material.onBeforeCompile=s=>{
    s.vertexShader='attribute vec4 ink;\nvarying vec4 vInk;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vInk=ink;')
    s.fragmentShader='varying vec4 vInk;\n'+brush+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      {
      int kind=int(vInk.x+.5);
      vec2 q=vInk.yz;
      float seed=vInk.w;
      vec2 o=q+seed*vec2(37.,19.);
      float near=1.-smoothstep(14.,70.,length(vViewPosition));
      vec3 c=diffuseColor.rgb;
      float body=gouache(o*.55);
      if(kind==1){
        c*=mix(vec3(.80,.85,.95),vec3(1.13,1.07,.95),body);
        c*=.93+.15*stroke(o*vec2(5.,1.7));
        // Rain runs, rising damp, lost plaster and hairline cracks.
        float run=smoothstep(.56,.86,dab(vec2(o.x*2.6,o.y*.17)))*smoothstep(.2,.75,dab(vec2(o.x*9.,o.y*.6)));
        c*=mix(vec3(1.),vec3(.60,.63,.60),run*.62);
        float damp=1.-smoothstep(.12,1.25,q.y+(dab(o*vec2(1.6,.5))-.5)*1.3);
        c=mix(c,vec3(.20,.235,.15),damp*.62);
        float loss=.62*dab(o*.74)+.38*dab(o*3.7);
        float chip=smoothstep(.775,.79,loss),rim=smoothstep(.755,.775,loss)-chip;
        vec2 brick=vec2(o.x*4.1+.5*mod(floor(o.y*12.),2.),o.y*12.);
        vec2 joint=abs(fract(brick)-.5);
        vec3 under=mix(vec3(.47,.185,.105),vec3(.62,.29,.16),grainHash(floor(brick)));
        under=mix(under,vec3(.52,.46,.37),step(.43,max(joint.x*.97,joint.y*1.04)));
        c=mix(c,under,chip);
        c*=1.-rim*.42;
        float crack=1.-smoothstep(.0,.011,abs(dab(o*vec2(.9,1.3)+.4*dab(o*5.))-.5));
        c*=1.-crack*.5*near*smoothstep(.5,.62,dab(o*.36+9.));
      }else if(kind==2){
        // Barrel tiles: u follows the ridge, v runs down to the eave.
        float row=q.x/.27,course=q.y/.34;
        float barrel=abs(fract(row)-.5)*2.;
        float id=grainHash(vec2(floor(row),floor(course))+seed*91.);
        c*=mix(vec3(.74,.70,.78),vec3(1.18,1.12,.98),id*.62+body*.38);
        float relief=mix(1.22,.40,smoothstep(.30,.94,barrel));
        relief*=1.-.42*smoothstep(.80,.97,fract(course));
        c*=mix(.86,relief,.25+.75*near);
        float moss=smoothstep(.60,.76,.6*dab(o*.8)+.4*dab(o*3.3));
        c=mix(c,vec3(.17,.235,.105),moss*.42);
      }else if(kind==3){
        c*=mix(vec3(.78,.82,.92),vec3(1.12,1.07,.97),body);
        vec2 slab=vec2(q.x/.62+.5*mod(floor(q.y/.31),2.),q.y/.31);
        vec2 seam=abs(fract(slab+.035*(dab(o*5.)-.5))-.5);
        c*=.88+.22*grainHash(floor(slab)+seed*13.);
        c*=1.-.22*near*smoothstep(.445,.49,max(seam.x*1.015,seam.y));
        c=mix(c,vec3(.16,.205,.11),.48*smoothstep(.62,.80,stroke(o*1.4)));
      }else if(kind==4){
        // Panes: q is 0..1 over one window. Painted sky with two glints.
        float sky=smoothstep(.05,1.,q.y+.16*(dab(q*vec2(4.,7.)+seed*50.)-.5));
        c=mix(c*.42,c*1.5+vec3(.02,.06,.09),sky);
        float slash=q.x*.8+q.y*.6+seed;
        float glint=smoothstep(.045,.02,abs(fract(slash)-.4))+smoothstep(.10,.07,abs(fract(slash)-.56));
        c=mix(c,vec3(.68,.86,.92),.42*min(glint,1.)*step(.25,q.y));
      }else if(kind==5){
        // Painted beam. u in metres, v is 0..1 over the band.
        vec2 cell=vec2(fract(q.x*1.35)-.5,(q.y-.5)*.92);
        float flip=mod(floor(q.x*1.35),2.)*2.-1.;
        float r=length(cell),a=atan(cell.y*flip,cell.x);
        float curl=smoothstep(.15,.42,sin(a*2.+r*21.))*smoothstep(.45,.40,r)*smoothstep(.10,.13,r);
        c=mix(c,vec3(.92,.53,.09),curl);
        c=mix(c,vec3(.66,.07,.035),smoothstep(.105,.085,r));
        c=mix(c,vec3(.97,.72,.28),smoothstep(.045,.03,r));
        float lozenge=smoothstep(.07,.05,abs(abs(cell.x)-.5)+abs(cell.y)*.35);
        c=mix(c,vec3(.10,.33,.62),lozenge);
        float edge=abs(q.y-.5);
        c=mix(c,vec3(.93,.60,.13),step(.40,edge));
        c=mix(c,vec3(.58,.055,.03),step(.445,edge));
        c*=.80+.36*stroke(o*vec2(3.,6.));
      }else{
        c*=mix(vec3(.82,.84,.92),vec3(1.10,1.06,.97),body);
        c*=.90+.2*stroke(o*(kind==6?vec2(14.,1.4):vec2(3.1,2.3)));
        float worn=smoothstep(.71,.76,.55*dab(o*2.3)+.45*dab(o*9.));
        c=mix(c,c*.52+vec3(.075,.06,.045),worn*.55);
      }
      diffuseColor.rgb=max(c,vec3(.004));
      }
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // Pigment keeps its hue in shade instead of sinking to black.
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(.17,.16,.165);
    `)
  }
  return material
}

type Tint=string|((x:number,y:number,z:number)=>string)

/** Collects painted faces. Coordinates are metres in the caller's frame. */
export function inkBatch(){
  const position:number[]=[],normal:number[]=[],color:number[]=[],ink:number[]=[]
  const cache=new Map<string,THREE.Color>()
  const pigment=(id:string)=>{
    let value=cache.get(id)
    if(!value)cache.set(id,value=new THREE.Color(id))
    return value
  }
  let seed=0
  function vertex(p:V3,n:V3,tint:string,kind:InkKind,u:number,v:number){
    const c=pigment(tint)
    position.push(...p);normal.push(...n);color.push(c.r,c.g,c.b);ink.push(kind,u,v,seed)
  }
  /** Counter-clockwise from the lower left, seen from outside. */
  function quad(a:V3,b:V3,c:V3,d:V3,tint:string,kind:InkKind=Ink.flat,uv?:readonly (readonly [number,number])[]){
    const e:V3=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],f:V3=[d[0]-b[0],d[1]-b[1],d[2]-b[2]]
    const n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]]
    const l=Math.hypot(...n)||1,unit:V3=[n[0]/l,n[1]/l,n[2]/l]
    const size=(p:V3,q:V3)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])
    const w=size(a,b),h=size(a,d),map=uv??[[0,0],[w,0],[w,h],[0,h]]
    const points=[a,b,c,d]
    for(const i of [0,1,2,0,2,3])vertex(points[i],unit,tint,kind,map[i][0],map[i][1])
  }
  /** Upright box. `frame` gives centre, width axis yaw. Hidden faces can be skipped. */
  function box(tint:string,x:number,y:number,z:number,w:number,h:number,d:number,kind:InkKind=Ink.flat,yaw=0,skipBack=false,pitch=0){
    const cos=Math.cos(yaw),sin=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch)
    const at=(i:number,j:number,k:number):V3=>{
      const lx=i*w/2,ly=j*h/2*cp-k*d/2*sp,lz=j*h/2*sp+k*d/2*cp
      return [x+cos*lx+sin*lz,y+ly,z-sin*lx+cos*lz]
    }
    const face=(a:number[],b:number[],c:number[],e:number[],U:number,V:number)=>{
      const P=(p:number[])=>at(p[0],p[1],p[2])
      quad(P(a),P(b),P(c),P(e),tint,kind,kind===Ink.frieze?[[0,0],[U,0],[U,1],[0,1]]:[[0,0],[U,0],[U,V],[0,V]])
    }
    face([-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1],w,h)
    if(!skipBack)face([1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1],w,h)
    face([1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1],d,h)
    face([-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1],d,h)
    face([-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1],w,d)
    face([-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],w,d)
  }
  function add(source:THREE.BufferGeometry,tint:Tint,kind:InkKind=Ink.flat,x=0,y=0,z=0){
    const g=source.index?source.toNonIndexed():source
    if(g!==source)source.dispose()
    const p=g.getAttribute('position'),n=g.getAttribute('normal'),t=g.getAttribute('uv')
    for(let i=0;i<p.count;i++){
      const face=i-i%3
      const id=typeof tint==='string'?tint:tint(p.getX(face),p.getY(face),p.getZ(face))
      const planar=kind===Ink.tile&&t
      vertex([p.getX(i)+x,p.getY(i)+y,p.getZ(i)+z],[n.getX(i),n.getY(i),n.getZ(i)],id,kind,
        planar?t.getX(i):p.getX(i)+p.getZ(i)*.7,planar?t.getY(i):p.getY(i)+p.getZ(i)*.3)
    }
    g.dispose()
  }
  function tube(points:V3[],radius:number,tint:Tint,segments=points.length*3,sides=6){
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),segments,radius,sides,false),tint)
  }
  return {quad,box,add,tube,
    setSeed:(value:number)=>{seed=value-Math.floor(value)},
    get count(){return position.length/3},
    finish(material:THREE.Material,name:string){
      const g=new THREE.BufferGeometry()
      g.setAttribute('position',new THREE.Float32BufferAttribute(position,3))
      g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3))
      g.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
      g.setAttribute('ink',new THREE.Float32BufferAttribute(ink,4))
      const mesh=new THREE.Mesh(g,material)
      mesh.name=name
      mesh.castShadow=mesh.receiveShadow=true
      return mesh
    }}
}
export type InkBatch=ReturnType<typeof inkBatch>

/** Curved tile roof between two matching outlines (x,z), upturned at each corner. */
export function sweptRoof(b:InkBatch,inner:(readonly [number,number])[],outer:(readonly [number,number])[],y:number,rise:number,lift:number,
  {tile,lip='#ffc52e',under='#2c8a9c',band='#d6402a',hip='#2f9a6c'}:{tile:string;lip?:string;under?:string;band?:string;hip?:string}){
  const n=outer.length,across=14,down=5
  for(let side=0;side<n;side++){
    const next=(side+1)%n
    const mix=(a:readonly [number,number],c:readonly [number,number],t:number)=>[a[0]+(c[0]-a[0])*t,a[1]+(c[1]-a[1])*t]
    const length=Math.hypot(outer[next][0]-outer[side][0],outer[next][1]-outer[side][1])
    const run=Math.hypot(outer[side][0]-inner[side][0],outer[side][1]-inner[side][1])
    const at=(i:number,j:number,drop=0):V3=>{
      const a=i/across,t=j/down
      const [x0,z0]=mix(inner[side],inner[next],a),[x1,z1]=mix(outer[side],outer[next],a)
      const corner=Math.abs(a*2-1)
      return [x0+(x1-x0)*t,y-drop+rise*(1-t)**1.55+lift*t*t*corner**4,z0+(z1-z0)*t]
    }
    const uv=(i:number,j:number)=>[(i/across-.5)*length,j/down*run] as const
    for(let i=0;i<across;i++){
      for(let j=0;j<down;j++){
        b.quad(at(i,j+1),at(i+1,j+1),at(i+1,j),at(i,j),tile,Ink.tile,[uv(i,j+1),uv(i+1,j+1),uv(i+1,j),uv(i,j)])
      }
      b.quad(at(i,0,.22),at(i+1,0,.22),at(i+1,down,.22),at(i,down,.22),under)
      b.quad(at(i,down,.12),at(i+1,down,.12),at(i+1,down),at(i,down),lip)
      b.quad(at(i,down,.22),at(i+1,down,.22),at(i+1,down,.12),at(i,down,.12),band)
    }
    // Round tile ends along the eave, then the hip with its curled finial.
    const ends=Math.floor(length/.54)
    for(let k=1;k<ends;k++){
      const p=at(k/ends*across,down,.07)
      b.box('#ffdf73',p[0],p[1],p[2],.15,.15,.11,Ink.flat,Math.atan2(outer[next][0]-outer[side][0],outer[next][1]-outer[side][1])+Math.PI/2)
    }
    const corner:V3[]=Array.from({length:6},(_,j)=>{const p=at(0,j);return [p[0],p[1]+.07,p[2]]})
    const tip=corner[5],dx=outer[side][0]-inner[side][0],dz=outer[side][1]-inner[side][1],l=Math.hypot(dx,dz)||1
    corner.push([tip[0]+dx/l*.24,tip[1]+.17,tip[2]+dz/l*.24],[tip[0]+dx/l*.31,tip[1]+.43,tip[2]+dz/l*.31])
    b.tube(corner,.075,hip,14,5)
  }
}
export const rect=(x:number,z:number,w:number,d:number)=>
  [[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]] as [number,number][]
export const polygon=(x:number,z:number,r:number,n:number)=>
  Array.from({length:n},(_,i)=>{const a=(i*2-1)*Math.PI/n;return [x+Math.sin(a)*r,z+Math.cos(a)*r] as [number,number]})
