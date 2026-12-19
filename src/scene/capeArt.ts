import * as THREE from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {Building,Structure} from './structure'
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

// Fixed world coordinates keep the pigment on the surface during camera motion.
export function pigment(m:THREE.MeshStandardMaterial,grass:boolean){
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+'cape'+grass
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.vertexShader='varying vec2 capeP;\n'+shader.vertexShader.replace('void main() {','void main() { capeP=position.xz;')
    shader.fragmentShader='varying vec2 capeP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 patchUV=capeP+2.3*sin(capeP.yx*.32+sin(capeP*.57))+5.*cos(capeP*.091);
      float wash=.68*sin(patchUV.x*.34+sin(patchUV.y*.6))*sin(patchUV.y*.31+sin(patchUV.x*.19))
        +.32*sin(patchUV.x*.087+patchUV.y*.12);
      float grit=fract(52.982*fract(dot(floor(capeP*vec2(27.,54.)),vec2(.06711,.00584))))-.5;
      float closeUp=1.-smoothstep(10.,42.,length(vViewPosition));
      diffuseColor.rgb*=(1.+grit*.14*closeUp);
      ${grass?`diffuseColor.rgb*=mix(vec3(.55,.78,.79),vec3(1.16,1.05,.78),.5+.5*wash);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.28,.15),smoothstep(.54,.88,wash+grit*.1)*.48);`:
      `diffuseColor.rgb*=1.+.053*wash;`}
    `)
  }
}


export const capeBuildings=new WeakSet<Structure>()

// ai-estimated. GIS shell, axis along the long western wall, entry on the road edge.
export function fuAn(root:THREE.Group,item:Building){
  const hall=new THREE.Group()
  hall.name='福安宮 · osm:way:690060954 · ai-estimated'
  const parts:THREE.BufferGeometry[]=[]
  function add(g:THREE.BufferGeometry,c:string){
    const data=g.index?g.toNonIndexed():g
    if(g!==data)g.dispose()
    const color=new THREE.Color(c),rgb=[]
    for(let i=0;i<data.attributes.position.count;i++)rgb.push(color.r,color.g,color.b)
    data.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
    data.computeVertexNormals()
    parts.push(data)
  }
  const base=item.base
  const shell=new THREE.ExtrudeGeometry(new THREE.Shape(item.ring.map(([x,n])=>new THREE.Vector2(x,n))),
    {depth:base+5.7-item.foundation,bevelEnabled:false})
  add(shell.rotateX(-Math.PI/2).translate(0,item.foundation,0),'#d7bfa1')
  const red='#a73f2b',gold='#e4ac52',tile='#bd542f'
  for(const [y,w,d,rise] of [[5.6,14,25,2.85],[8,11,18,2.76]]){
    const yaw=Math.atan2(-.49,.87)
    const roof=new THREE.BoxGeometry(w,.24,d,32,1,24)
    const p=roof.attributes.position
    for(let i=0;i<p.count;i++){
      const u=Math.abs(p.getX(i)*2/w),v=Math.abs(p.getZ(i)*2/d)
      const h=rise*(1-v)**1.6+.83*u**6+.32*v**6
      p.setY(i,p.getY(i)+h)
    }
    add(roof.rotateY(yaw).translate(898,base+y,-431),tile)
    for(const z of [-d/2,0,d/2]){
      const beam=new THREE.BoxGeometry(w+.35,.23,.26,32,1,1)
      const b=beam.attributes.position
      for(let i=0;i<b.count;i++)b.setY(i,b.getY(i)+.83*(b.getX(i)*2/w)**6)
      add(beam.translate(0,z===0?rise+.16:.29,z).rotateY(yaw).translate(898,base+y,-431),z===0?gold:red)
    }
    if(y===8)add(new THREE.BoxGeometry(10,2.4,17).rotateY(yaw).translate(898,base+6.85,-431),'#923e29')
  }
  const [x,n]=item.ring[3],[ex,en]=item.ring[4]
  const angle=Math.atan2(en-n,ex-x),width=Math.hypot(ex-x,en-n)
  function front(g:THREE.BufferGeometry,u:number,y:number,d:number,c:string){
    add(g.translate(u,y,d).rotateY(angle).translate(x,base,-n),c)
  }
  for(let i=0;i<4;i++){
    const u=.45+(width-.9)*i/3
    front(new THREE.CylinderGeometry(.19,.22,5.65,16),u,2.8,.63,red)
    for(const h of [.38,4.9])front(new THREE.CylinderGeometry(.26,.26,.18,16),u,h,.63,gold)
    if(i<3){
      const center=u+(width-.9)/6
      front(new THREE.BoxGeometry(2.12,3.66,.12),center,1.83,.06,'#482c2a')
      for(let j=-3;j<=3;j++)front(new THREE.BoxGeometry(.052,2.06,.09),center+j*.27,2.42,.16,red)
    }
  }
  front(new THREE.BoxGeometry(width+.25,.53,1.55),width/2,5.02,.71,red)
  front(new THREE.BoxGeometry(width+.38,.09,1.64),width/2,4.8,.72,gold)
  const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({vertexColors:true}))
  mesh.castShadow=mesh.receiveShadow=true
  hall.add(mesh)
  root.add(hall)
  parts.forEach(g=>g.dispose())
}
