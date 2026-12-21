import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {HeightSampler} from './geography'
import type {Building} from './structure'
import {paintedGround,templeTrees} from './fuAnPaint'
import {bendWall} from './capeJunction'

export const fuAnHallId=690060954
export const fuAnNeighborId=1223210113

type Color=string
function batch(root:THREE.Group){
  const parts:THREE.BufferGeometry[]=[]
  function add(source:THREE.BufferGeometry,tint:Color,x=0,y=0,z=0){
    const g=source.index?source.toNonIndexed():source
    if(g!==source)source.dispose()
    const c=new THREE.Color(tint),rgb=[]
    for(let i=0;i<g.attributes.position.count;i++){
      const normal=g.getAttribute('normal')
      const variation=1+.035*Math.sin(g.getAttribute('position').getX(i)*1.9+z*.83)
      const faceScale=tint==='#d98939'?(normal.getY(i)>.25?1.16:normal.getY(i)<-.25?.27:.61):1
      rgb.push(c.r*variation*faceScale,c.g*variation*faceScale,c.b*variation*faceScale)
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
    parts.push(g.translate(x,y,z))
  }
  function box(tint:Color,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new THREE.BoxGeometry(w,h,d),tint,x,y,z)
  }
  function finish(name:string){
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85})
    // Indirect light from the pale court is strongest on textured, painted wood.
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.075,.081,.096);
      `)
    }
    const model=new THREE.Mesh(mergeGeometries(parts),material)
    model.name=name
    model.castShadow=model.receiveShadow=true
    root.add(model)
    parts.forEach(g=>g.dispose())
  }
  return {add,box,finish}
}

function panel(draw:(c:CanvasRenderingContext2D,w:number,h:number)=>void,w=768,h=256){
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  draw(canvas.getContext('2d')!,w,h)
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=4
  const material=new THREE.MeshStandardMaterial({map,roughness:.87})
  material.addEventListener('dispose',()=>map.dispose())
  return material
}

const vermilion='#9f3e2a',jade='#386e62',gold='#e3a645',ink='#29373a',wood='#50312a'
function scrolls(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
  for(let i=0;i<8;i++){
    const xx=x+w*(i+.5)/8,yy=y+Math.cos(i*1.7)*h*.19
    for(const [color,line] of [['#65392a',14],['#e5ae58',10],['#ffc776',3]] as const){
      c.strokeStyle=color
      c.lineWidth=line
      c.beginPath()
      c.moveTo(xx-w/14,yy+h*.27)
      c.bezierCurveTo(xx+w/10,yy+h*.4,xx-w/19,yy-h*.42,xx+w/15,yy-h*.24)
      c.stroke()
    }
    c.fillStyle=i%2?'#6a9da7':'#6bba9c'
    for(let j=0;j<4;j++){
      c.beginPath()
      c.ellipse(xx+j*8-12,yy+h*.34-Math.sin(j)*6,8,4,0,0,Math.PI*2)
      c.fill()
    }
  }
}

// Relative layout from the supplied front photo. Dimensions and hidden faces are ai-estimated.
export function fuAn(root:THREE.Group,item:Building,height:HeightSampler){
  const hall=new THREE.Group()
  hall.name='天南福安宮 · osm:way:690060954 · ai-estimated'
  const a=item.ring[3],b=item.ring[4]
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0])
  const e=(a[0]+b[0])/2,n=(a[1]+b[1])/2
  const cos=Math.cos(angle),sin=Math.sin(angle)
  const ground=(u:number,v:number)=>height(e+cos*u+sin*v,n+sin*u-cos*v)
  const base=ground(0,0)+.32
  hall.rotation.y=angle
  hall.position.set(e,base,-n)
  root.add(hall)
  const {add,box,finish}=batch(hall)
  // Main walls and recessed end of the porch.
  const body=new THREE.BoxGeometry(8.5,5.43,8.72).translate(0,1.415,-7)
  const wall=new THREE.Mesh(body,bendWall(false,0))
  wall.castShadow=wall.receiveShadow=true
  hall.add(wall)
  box('#8f8076',0,4.16,-7,9.12,.22,9.17)
  box('#bdb19b',0,.09,-7,8.62,.45,8.84)
  box('#9a8d7b',0,-.11,-.96,9.15,.45,4.8)
  for(let i=0;i<3;i++)box('#a0937e',0,-.30+i*.115,1.73-i*.34,9.42,.28,.46)
  box('#393031',0,1.85,-2.68,8.75,3.72,.17)
  for(const x of [-3.15,-1.18,1.18,3.15]){
    box(ink,x,1.68,-2.37,.38,3.37,.39)
    box(gold,x,3.25,-2.16,.44,.11,.26)
  }
  for(const x of [-2.22,0,2.22]){
    box('#22343b',x,1.61,-2.43,1.76,2.92,.09)
    for(const edge of [-.83,.83])box('#907348',x+edge,1.61,-2.35,.045,2.92,.055)
    box('#c5954d',x,.38,-2.31,1.63,.045,.06)
  }
  box(wood,0,.52,-1.95,1.34,1.04,.49)
  box(gold,0,.54,-1.69,1.07,.73,.035)
  for(const x of [-.86,.86,-2.71,2.71]){
    add(new THREE.SphereGeometry(.16,14,9).scale(1,1.25,1),'#d99845',x,3.04,-1.74)
    box(gold,x,3.27,-1.74,.038,.27,.036)
  }
  // Tin extensions over the deep porch with visible wooden rafters.
  box(wood,0,3.89,-.85,10.56,.23,4.95)
  for(let i=-10;i<=10;i++)box('#75503d',i*.488,3.74,-.85,.081,.145,4.9)
  for(const side of [-1,1]){
    add(new THREE.BoxGeometry(2.1,.11,4.86).rotateZ(-side*.16),vermilion,side*5.15,3.83,-1.02)
    for(let j=0;j<3;j++)box(wood,side*4.9,1.74,-2+j*1.47,.17,3.6,.19)
  }

  const pillars=panel((c,w,h)=>{
    c.fillStyle='#b04a37'
    c.fillRect(0,0,w,h)
    for(let i=0;i<6;i++){
      c.save()
      c.translate(w/2,i*h/6+h/12)
      c.rotate(-.16)
      scrolls(c,-w*.59,0,w*1.18,h*.126)
      c.restore()
    }
    for(let i=0;i<18;i++){
      c.fillStyle=i%3?'#5b9ca7':'#eac167'
      c.beginPath()
      c.ellipse((i*53)%w,(i*91)%h,14,9,i,0,7)
      c.fill()
    }
  },256,768)
  for(const x of [-3.44,3.44]){
    const column=new THREE.Mesh(new THREE.CylinderGeometry(.218,.24,3.58,28),pillars)
    column.position.set(x,1.97,1.03)
    column.castShadow=column.receiveShadow=true
    hall.add(column)
    for(const [y,r,h] of [[.15,.34,.30],[.39,.267,.16],[3.76,.277,.19]]){
      add(new THREE.CylinderGeometry(r,r*.93,h,24),y<.5?jade:gold,x,y,1.03)
    }
  }

  const arch=new THREE.Shape()
  arch.moveTo(-4.6,0)
  arch.lineTo(4.6,0)
  arch.lineTo(4.6,.50)
  arch.quadraticCurveTo(0,2.57,-4.6,.50)
  arch.closePath()
  add(new THREE.ExtrudeGeometry(arch,{depth:.26,bevelEnabled:true,bevelSize:.045,bevelThickness:.055,bevelSegments:1}),vermilion,0,3.83,1.43)
  const frieze=panel((c,w,h)=>{
    c.fillStyle='#ac5a3d'
    c.fillRect(0,0,w,h)
    c.fillStyle='#47755d'
    c.fillRect(0,h*.09,w,h*.14)
    scrolls(c,w*.018,h*.60,w*.96,h*.72)
  })
  const faceGeometry=new THREE.ShapeGeometry(arch,32)
  const uv=faceGeometry.getAttribute('uv'),pos=faceGeometry.getAttribute('position')
  for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+4.6)/9.2,pos.getY(i)/1.58)
  const archFace=new THREE.Mesh(faceGeometry,frieze)
  archFace.position.set(0,3.835,1.751)
  archFace.receiveShadow=true
  hall.add(archFace)
  box(jade,0,4.52,1.78,2.13,1.10,.17)
  box(gold,0,4.52,1.89,1.96,.91,.10)
  const lettering=panel((c,w,h)=>{
    c.fillStyle='#f1d89a'
    c.fillRect(0,0,w,h)
    c.strokeStyle='#bc8850'
    c.lineWidth=14
    c.strokeRect(20,20,w-40,h-40)
    c.fillStyle='#17394d'
    c.textAlign='center'
    c.textBaseline='middle'
    c.font='bold 188px "Microsoft JhengHei", "Noto Sans TC", sans-serif'
    // Read the traditional plaque from right to left, 福、安、宮.
    for(const [i,character] of [...'宮安福'].entries())c.fillText(character,w*(i+.5)/3,h*.54)
  },720,256)
  const plaque=new THREE.Mesh(new THREE.PlaneGeometry(1.83,.80),lettering)
  plaque.position.set(0,4.52,1.947)
  plaque.receiveShadow=true
  hall.add(plaque)

  function roof(x:number,y:number,z:number,w:number,d:number,rise:number){
    const f=(u:number,v:number)=>rise*Math.max(0,1-Math.abs(v))**1.33+.63*u**8+.31*u**8*Math.abs(v)
    const g=new THREE.BoxGeometry(w,.115,d,28,1,16)
    const p=g.getAttribute('position')
    for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)+f(p.getX(i)*2/w,p.getZ(i)*2/d))
    g.computeVertexNormals()
    add(g,'#d98939',x,y,z)
    for(const front of [-1,1]){

      const lip=new THREE.CatmullRomCurve3(Array.from({length:17},(_,i)=>{
        const u=i/8-1
        return new THREE.Vector3(x+w*u/2,y+f(u,1),z+d/2*front)
      }))
      add(new THREE.TubeGeometry(lip,24,.072,6,false),vermilion)
    }
    const ridge=new THREE.CatmullRomCurve3(Array.from({length:21},(_,i)=>{
      const u=i/10-1
      return new THREE.Vector3(x+w*.5*u,y+f(u,0)+.11,z)
    }))
    add(new THREE.TubeGeometry(ridge,28,.079,6,false),gold)
    for(const side of [-1,1]){
      for(let j=0;j<2;j++){
        const u=side*(.50+j*.13)
        const crest=new THREE.CatmullRomCurve3([
          new THREE.Vector3(x+w*u/2,y+f(u,0),z),
          new THREE.Vector3(x+w*u/2+side*.18,y+f(u,0)+.26,z+.04),
          new THREE.Vector3(x+w*u/2+side*.32,y+f(u,0)+.48+j*.10,z+.14)
        ])
        add(new THREE.TubeGeometry(crest,7,.073,6,false),j%2?gold:jade)
      }
    }
    add(new THREE.SphereGeometry(.145,10,7).scale(.85,1.66,.85),gold,x,y+rise+.54,z)
  }
  box(jade,0,5.65,-.42,5.00,1.82,3.85)
  for(let i=-9;i<=9;i++){
    const x=i*.252
    box(i%2?gold:vermilion,x,6.13,1.53,.101,.63,.21)
    box(i%2?jade:gold,x,5.65,1.56,.142,.153,.24)
  }
  roof(0,6.58,-.42,5.95,4.31,1.02)
  roof(0,7.44,-.68,4.75,3.20,.51)
  // Flanking turrets read separately from the narrow central silhouette.
  for(const x of [-3.48,3.48]){
    box(vermilion,x,5.27,.20,1.57,1.72,1.82)
    box(jade,x,5.64,1.015,1.33,1.16,.20)
    for(let i=-2;i<=2;i++)box(gold,x+i*.249,5.62,1.14,.051,1.03,.06)
    roof(x,5.02,.14,2.44,2.54,.29)
    roof(x,6.19,.13,2.34,2.55,.51)
  }
  roof(0,4.23,-7,9.37,9.37,1.07)

  // Small altar structure to the right and a separate seaside shelter.
  const sideY=ground(6.9,-.38)-base
  box('#786557',6.9,sideY+.17,-.38,2.23,.34,2.10)
  box(vermilion,6.9,sideY+1.08,-.38,1.68,1.61,1.61)
  box('#604039',6.9,sideY+1.2,.444,1.20,1.27,.09)
  for(const x of [6.39,7.41])box(gold,x,sideY+1.24,.50,.081,1.15,.081)
  box(jade,6.9,sideY+2.03,-.38,1.13,.46,1.10)
  roof(6.9,sideY+1.83,-.38,2.34,2.20,.25)
  roof(6.9,sideY+2.39,-.38,1.66,1.71,.40)
  const gx=12.05,gz=-2.92,gy=ground(gx,gz)-base
  box('#69665b',gx,gy+.16,gz,3.50,.32,3.48)
  for(const dx of [-1.44,1.44])for(const dz of [-1.44,1.44]){
    const bottom=ground(gx+dx,gz+dz)-base
    const top=gy+2.71
    box('#353a37',gx+dx,(bottom+top)/2,gz+dz,.18,top-bottom,.18)
  }
  const cap=new THREE.ConeGeometry(2.79,1.97,4,1).rotateY(Math.PI*.25)
  add(cap,'#5e5e51',gx,gy+3.52,gz)
  for(const ring of Array.from({length:13},(_,i)=>i)){
    const width=3.89*(1-ring/13),h=gy+2.55+1.97*ring/13
    for(const s of [-1,1]){
      box('#8c836f',gx,h,gz+s*width/2,width,.026,.036)
      box('#8c836f',gx+s*width/2,h,gz,.036,.026,width)
    }
  }
  add(new THREE.SphereGeometry(.126,10,7),'#353a37',gx,gy+4.59,gz)
  for(let i=0;i<33;i++){
    const x=9+i*.56,z=-5.30-.04*i,y=ground(x,z)-base
    box('#4e5550',x,y+.55,z,.069,1.1,.074)
    if(i<32){
      const dy=ground(x+.56,z-.04)-base-y
      for(const h of [.28,1.03])add(new THREE.BoxGeometry(Math.hypot(.56,dy),.068,.08).rotateZ(Math.atan2(dy,.56)),'#5e645c',x+.28,y+h+dy/2,z-.02)
    }
  }
  // Scooters stand to the side of the steps, facing the square.
  for(const [x,z,tint] of [[5.25,2.89,'#436267'],[6.16,3.12,'#b5b7a5'],[7.15,3.35,'#343b43']] as const){
    const y=ground(x,z)-base
    for(const dz of [-.59,.60]){
      add(new THREE.CylinderGeometry(.235,.235,.125,14).rotateZ(Math.PI/2),'#303237',x,y+.24,z+dz)
      add(new THREE.CylinderGeometry(.126,.126,.135,12).rotateZ(Math.PI/2),'#7b878b',x,y+.24,z+dz)
    }
    add(new THREE.SphereGeometry(.35,15,8).scale(.74,.79,1.94),tint,x,y+.51,z-.18)
    add(new THREE.SphereGeometry(.26,13,7).scale(.86,.37,2.05),'#313235',x,y+.78,z-.19)
    add(new THREE.BoxGeometry(.293,.69,.21).rotateX(-.26),tint,x,y+.65,z+.43)
    box('#3a3e42',x,y+1.04,z+.44,.57,.04,.047)
    for(const side of [-1,1]){
      add(new THREE.CylinderGeometry(.015,.015,.24,6).rotateZ(side*.37),'#4a4b4c',x+side*.235,y+1.14,z+.44)
      add(new THREE.SphereGeometry(.086,9,6).scale(1,.71,.24),'#c4d1d0',x+side*.29,y+1.25,z+.44)
    }
  }
  finish('福安宮建築與廟埕物件')
  addCourt(hall,ground,base)
  addLane(hall,ground,base)
  templeTrees(hall,ground,base)
}

function addCourt(hall:THREE.Group,ground:(x:number,z:number)=>number,base:number){
  const material=panel((c,w,h)=>paintedGround(c,w,h,true),512,512)
  material.map!.wrapS=material.map!.wrapT=THREE.RepeatWrapping
  const pos:number[]=[],uv:number[]=[]
  for(let r=0;r<32;r++)for(let c=0;c<53;c++){
    function v(i:number,j:number){
      const z=-5.3+20.1*i/32
      const left=Math.max(-4.55,4.4-(z+5.3)*1.43)
      const x=left+(22.1-left)*j/53
      return [x,z]
    }
    const a=v(r,c),b=v(r,c+1),d=v(r+1,c),e=v(r+1,c+1)
    for(const [x,z] of [a,d,b,b,d,e]){
      pos.push(x,ground(x,z)-base+.105,z)
      uv.push(x/3.42,z/3.42)
    }
  }
  const paved=new THREE.BufferGeometry()
  paved.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  paved.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  paved.computeVertexNormals()
  const bricks=new THREE.Mesh(paved,material)
  bricks.name='紅灰色廟埕 · ai-estimated'
  bricks.receiveShadow=true
  hall.add(bricks)
}


function addLane(hall:THREE.Group,ground:(x:number,z:number)=>number,base:number){
  const asphalt=panel((c,w,h)=>paintedGround(c,w,h,false),512,512)
  asphalt.map!.wrapS=asphalt.map!.wrapT=THREE.RepeatWrapping
  const geometry=new THREE.PlaneGeometry(5.3,28,9,56).rotateX(-Math.PI/2)
  const positions=geometry.getAttribute('position'),uv=geometry.getAttribute('uv')
  for(let i=0;i<positions.count;i++){
    const z=positions.getZ(i)+.7
    const boundary=Math.max(-4.55,4.4-(z+5.3)*1.43)
    const x=boundary-2.62+positions.getX(i)
    positions.setXYZ(i,x,ground(x,z)-base+.084,z)
    uv.setXY(i,x/5.3,z/6.9)
  }
  geometry.computeVertexNormals()
  const lane=new THREE.Mesh(geometry,asphalt)
  lane.name='廟旁窄巷鋪面 · ai-estimated'
  lane.receiveShadow=true
  hall.add(lane)
}
