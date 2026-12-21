import {brush} from './capeInk'
import * as THREE from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {Structure} from './structure'
import type {HeightSampler} from './geography'

export function onLookout(x:number,n:number){
  return (Math.abs(x-390)<3.6&&Math.abs(n-663)<5.6)||
    (Math.abs(x-877)<3.5&&Math.abs(n-418)<3.5)||
    (Math.abs(x-398)<3.5&&Math.abs(n-614)<3.5)
}

// ai-estimated dimensions. OSM 5621052625 viewpoint and 3762409084 shelter.
export function capeLookouts(root:THREE.Group,height:HeightSampler){
  const parts:THREE.BufferGeometry[]=[]
  function part(g:THREE.BufferGeometry,color:string,x:number,y:number,z:number,angle=0){
    const c=new THREE.Color(color),rgb=[]
    for(let i=0;i<g.attributes.position.count;i++)rgb.push(c.r,c.g,c.b)
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
    g.rotateY(angle).translate(x,y,z)
    parts.push(g.toNonIndexed())
    g.dispose()
  }
  const rail='#397598',wood='#986347',stone='#dbccb5'
  for(const [e,n,covered] of [[390.046,662.803,0],[398.007,614.136,1],[877.376,418.145,2]]){
    const base=height(e,n)
    const box=(x:number,z:number,y:number,w:number,d:number,h:number,c:string)=>
      part(new THREE.BoxGeometry(w,h,d),c,e+x,base+y,-n+z)
    // Open east approach. Keep the visible paving close to the walkable DEM.
    const ground=(x:number,z:number)=>height(e+x,n-z)-base
    const half=covered?3:5
    for(let i=-half;i<=half;i++){
      const y=ground(-3,i)
      box(-3,i,y+.53,.085,.085,1.12,rail)
      if(i<half)for(const h of [.38,.73,1.06]){
        const dy=ground(-3,i+1)-y
        part(new THREE.BoxGeometry(.09,.075,Math.hypot(1,dy)).rotateX(-Math.atan(dy)),rail,e-3,base+y+h+dy/2,-n+i+.5)
      }
    }
    for(const s of [-1,1]){
      for(let i=0;i<3;i++){
        const y=ground(i-3,s*half),dy=ground(i-2,s*half)-y
        box(i-2,s*half,y+dy+.53,.08,.08,1.1,rail)
        for(const h of [.38,.73,1.06])
          part(new THREE.BoxGeometry(Math.hypot(1,dy),.075,.09).rotateZ(Math.atan(dy)),rail,e+i-2.5,base+y+dy/2+h,-n+s*half)
      }
      const y=ground(0,s*1.8)
      for(let j=-1;j<=1;j++)box(j*.15,s*1.8,y+.46,.14,2,.07,wood)
      for(const z of [-.78,.78])box(0,s*1.8+z,y+.15,.32,.12,.62,stone)
      if(covered)box(0,s*2.3,2.85,5.45,.29,.28,wood)
      if(covered)for(const x of [-2.3,2.3]){
        const lo=ground(x,s*2.3)-.25
        box(x,s*2.3,(lo+3)/2,.26,.26,3-lo,stone)
        if(s===1)box(x,0,2.85,.29,5.45,.28,wood)
      }
    }
    if(covered){
      const green=covered===2
      part(new THREE.ConeGeometry(4.45,1.45,4),green?'#428572':'#ae5539',e,base+3.73,-n,Math.PI/4)
      for(let i=0;i<4;i++){
        const angle=Math.PI/4+i*Math.PI/2
        const ridge=new THREE.CylinderGeometry(.074,.088,4.73,8).rotateZ(1.256)
        ridge.translate(2.24,.04,0).rotateY(angle)
        part(ridge,green?'#76afa1':'#d78c61',e,base+3.76,-n)
      }
      for(const s of [-1,1]){
        box(0,s*3.12,2.95,6.34,.11,.15,green?'#295c59':'#803f30')
        for(let j=-5;j<=5;j++)box(j*.53,s*2.73,2.87,.09,.13,.76,wood)
      }
      box(0,0,3,6.32,6.32,.14,wood)
    }else{
      // Terrain-following brick borders, subdivided to follow the slope.
      for(let i=-5;i<5;i++)for(let j=-3;j<3;j++){
        const g=new THREE.BoxGeometry(.996,.09,.996)
        const p=g.attributes.position
        for(let k=0;k<p.count;k++)p.setY(k,p.getY(k)+ground(j+.5+p.getX(k),i+.5+p.getZ(k)))
        part(g,Math.abs(i+.5)>4||j===-3?'#b87964':'#c5beb2',e+j+.5,base-.018,-n+i+.5)
      }
    }
  }
  // 海子口漁港, 觀光署圖 3-1-38. ai-estimated boats inside water probes.
  for(const [x,n,yaw,paint] of [[855,450,.06,'#358288'],[855,431,-.23,'#47739a'],[850,415,-.41,'#b75537']] as const){
    const boat=(g:THREE.BufferGeometry,c:string,y:number,z=0)=>part(g.translate(0,0,z),c,x,y,-n,yaw)
    const hull=new THREE.BoxGeometry(2.2,.92,7.8,1,1,8)
    const p=hull.attributes.position
    for(let i=0;i<p.count;i++){
      const bow=Math.max(0,p.getZ(i)/3.9)
      p.setX(i,p.getX(i)*(1-.91*bow**2)*(p.getY(i)<0?.72:1))
      p.setY(i,p.getY(i)+.39*bow**3)
    }
    hull.computeVertexNormals()
    boat(hull,'#faf1dd',.01)
    boat(new THREE.BoxGeometry(1.9,.21,5.8),paint,.44,-.86)
    boat(new THREE.BoxGeometry(1.65,1.09,2.6),'#ece4ca',1.02,-1)
    boat(new THREE.BoxGeometry(1.68,.48,2.64),'#375261',1.27,-1)
    boat(new THREE.BoxGeometry(2.1,.15,3.35),paint,1.65,-1)
    boat(new THREE.CylinderGeometry(.033,.05,2.3,6),wood,2.69,-1.56)
    for(const side of [-1,1])for(const z of [-2.6,-.65,1])
      boat(new THREE.TorusGeometry(.235,.087,6,12).rotateY(Math.PI/2).translate(side*1.09,0,0),'#38424a',.3,z)
  }
  // Low riprap at the mapped basin edge. ai-estimated, retain the basin opening.
  for(const [a,b] of [[[799.39,469.92],[760.87,396.16]],[[760.87,396.16],[783.98,383.22]]]){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1])
    for(let i=0;i<length;i+=1.14+.63*Math.sin(i*2.8)){
      const x=a[0]+(b[0]-a[0])*i/length,n=a[1]+(b[1]-a[1])*i/length
      const rock=new THREE.DodecahedronGeometry(1.22).scale(1+.32*Math.cos(i),.43+.24*Math.sin(i),.92+.47*Math.sin(i*4.1)).rotateY(i)
      const color=['#8b8373','#a99b81','#797976'][Math.floor(i)%3]
      const g=rock.index?rock.toNonIndexed():rock
      const c=new THREE.Color(color),rgb=[]
      for(let j=0;j<g.attributes.position.count;j++)rgb.push(c.r,c.g,c.b)
      g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
      parts.push(g.translate(x+.47*Math.sin(i*2.1),height(x,n)-.12,-n+.73*Math.cos(i*1.7)))
    }
  }
  // Breakwater tips, outside the navigable gap.
  for(const [x,n,dx,dn] of [[789,378,-.93,-.48],[813,350,.89,-.58]]){
    for(let i=0;i<19;i++){
      const angle=i*2.41
      for(let j=0;j<4;j++){
        const arm=new THREE.CylinderGeometry(.26,.49,1.48,6).translate(0,.57,0)
        if(j)arm.rotateZ(1.91).rotateY(j*2.094)
        arm.rotateX(angle).rotateZ(angle*.71)
        part(arm,i%3===0?'#8b918e':'#b2aca0',x+dx*i+.64*Math.cos(angle),.38+.38*Math.sin(angle),-n-dn*i)
      }
    }
  }
  const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({vertexColors:true}))
  mesh.name='Cape lookouts · ai-estimated'
  mesh.castShadow=mesh.receiveShadow=true
  root.add(mesh)
  parts.forEach(g=>g.dispose())
}

// Gouache ground. Fixed world metres keep every brush mark on the surface.
export function pigment(m:THREE.MeshStandardMaterial,grass:boolean){
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+'cape-gouache'+grass
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.vertexShader='varying vec2 capeP;varying float capeY;\n'+shader.vertexShader.replace('void main() {','void main() { capeP=position.xz;capeY=position.y;')
    shader.fragmentShader='varying vec2 capeP;varying float capeY;\n'+brush+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      {
      float eye=length(vViewPosition);
      float close=1.-smoothstep(9.,48.,eye),mid=1.-smoothstep(45.,190.,eye);
      float broad=gouache(capeP*.115),patchy=gouache(capeP*.43+19.);
      ${grass?`
      float tuft=stroke(capeP*vec2(1.9,3.1)),leaf=close<=0.?.5:.5*dab(mat2(.94,.34,-.34,.94)*capeP*vec2(38.,7.))+.5*dab(mat2(.91,-.41,.41,.91)*capeP*vec2(31.,6.));
      vec3 deep=vec3(.050,.235,.055),fresh=vec3(.150,.455,.050),sunny=vec3(.400,.640,.075);
      vec3 field=mix(fresh,sunny,broad);
      field=mix(field,deep,.46*(1.-patchy)*mix(.45,1.,mid));
      // Short overlapping dabs, then crisp blades near the traveller.
      field=mix(field,mix(deep,sunny,smoothstep(.36,.64,tuft)),.24*mid*(1.-close*.45));
      field*=1.+close*.42*(smoothstep(.36,.64,leaf)-.5);
      if(close>0.){
      vec2 cell=floor(capeP*2.1);
      vec2 spot=fract(capeP*2.1)-.2-.6*vec2(grainHash(cell),grainHash(cell+7.));
      float bloom=step(.925,grainHash(cell+31.))*smoothstep(.48,.62,dab(capeP*.21+4.))*smoothstep(.105,.07,length(spot))*close;
      field=mix(field,mix(vec3(1.,.96,.82),vec3(1.,.62,.05),step(.5,grainHash(cell+3.))),bloom);
      }
      vec3 dirt=mix(vec3(.50,.335,.165),vec3(.76,.58,.32),patchy)*(.86+.28*tuft);
      vec3 shoreSand=mix(vec3(.80,.63,.37),vec3(.97,.83,.56),broad*.6+patchy*.4)*(.93+.14*tuft);
      vec3 reefRock=mix(vec3(.36,.29,.24),vec3(.84,.69,.46),patchy*.7+tuft*.3);
      vec3 slab=mix(vec3(.50,.47,.43),vec3(.72,.66,.54),patchy)*(.9+.2*tuft);
      vec3 ground=mix(field,dirt,smoothstep(.40,.62,vSurfaceMix.y+.35*(tuft-.5)));
      ground=mix(ground,shoreSand,smoothstep(.30,.60,vSurfaceMix.w+.35*(tuft-.5)));
      // Bare reef belongs to the waterline. Higher ground keeps turf with outcrops.
      float shoreline=1.-smoothstep(1.5,3.3,capeY+1.5*(patchy-.5));
      float outcrop=smoothstep(.69,.75,dab(capeP*.31+40.)*.7+tuft*.3)*.8;
      ground=mix(ground,reefRock,smoothstep(.34,.60,vSurfaceMix.x+.3*(tuft-.5))*max(shoreline,outcrop));
      ground=mix(ground,slab,smoothstep(.30,.62,vPavedMix+.3*(tuft-.5)));
      diffuseColor.rgb=mix(ground,diffuseColor.rgb,.07);`:`
      // Asphalt: cool body, sun-bleached drifts, tar repairs, cracks and grit.
      float drag=stroke(capeP*vec2(.9,2.3)),grain=grainHash(floor(capeP*46.));
      vec3 tar=mix(vec3(.175,.190,.245),vec3(.335,.335,.365),broad*.55+patchy*.45);
      tar=mix(tar,vec3(.50,.465,.42),.30*smoothstep(.56,.74,drag)*mid);
      vec2 p=mat2(.86,.51,-.51,.86)*capeP*.21;
      vec2 id=floor(p),q=abs(fract(p+.05*(dab(capeP*1.7)-.5))-.5);
      float repair=step(.74,grainHash(id+5.))*step(q.x,.30)*step(q.y,.22+.12*grainHash(id));
      float rim=repair*(1.-step(q.x,.287)*step(q.y,.207+.12*grainHash(id)));
      tar=mix(tar,vec3(.115,.128,.175)*(.85+.4*drag),repair*.72);
      tar=mix(tar,vec3(.025,.028,.042),rim*.8);
      if(mid>0.){
      float vein=abs(dab(capeP*.62+.55*dab(capeP*3.1))-.5);
      float crack=(1.-smoothstep(.0,.0075+.004*dab(capeP*7.),vein))*smoothstep(.44,.56,dab(capeP*.17+2.));
      tar=mix(tar,vec3(.022,.024,.036),crack*.88*mid);
      tar=mix(tar,vec3(.30,.36,.13),.55*smoothstep(.0075,.018,vein)*(1.-smoothstep(.018,.034,vein))*smoothstep(.62,.72,dab(capeP*1.1))*smoothstep(.44,.56,dab(capeP*.17+2.)));
      }
      tar*=1.+close*.17*(grain-.5);
      tar=mix(tar,vec3(.62,.58,.50),close*.35*step(.988,grain));
      diffuseColor.rgb=tar;`}
      }
    `)
  }
}


export const capeBuildings=new WeakSet<Structure>()
