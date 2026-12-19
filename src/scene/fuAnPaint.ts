import * as THREE from 'three'

export function paintRandom(seed:number){
  return ()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
}

export function paintCanvas(w:number,h:number){
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  return canvas.getContext('2d')!
}

export function paintTexture(canvas:HTMLCanvasElement){
  const texture=new THREE.CanvasTexture(canvas)
  texture.colorSpace=THREE.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

function dab(c:CanvasRenderingContext2D,random:()=>number,x:number,y:number,w:number,h:number,tint:string){
  c.fillStyle=tint
  c.beginPath()
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9,r=.65+random()*.48
    c.lineTo(x+Math.cos(a)*w*r,y+Math.sin(a)*h*r)
  }
  c.closePath()
  c.fill()
}

export function paintedGround(c:CanvasRenderingContext2D,w:number,h:number,bricks:boolean){
  const random=paintRandom(bricks?2307:871)
  c.fillStyle=bricks?'#c98b73':'#928a80'
  c.fillRect(0,0,w,h)
  if(bricks)for(let row=0;row<16;row++)for(let col=-1;col<17;col++){
    const x=(col+(row%2)*.5)*w/16,y=row*h/16
    const faded=(row+Math.floor(col/2)*3)%5===1
    c.fillStyle=faded?'#b2a58e':(row+col)%4===0?'#bd7b6a':'#ca8b75'
    c.fillRect(x+.58,y+.58,w/16-1.16,h/16-1.16)
  }
  const patches=bricks?['#f3c89a45','#9954594f','#d2a27a4f','#8f919151']:
    ['#b2a48c82','#6b758197','#9ba29c57','#605e5952']
  for(let i=0;i<63;i++){
    const x=random()*w,y=random()*h
    const width=w*(.03+random()*.16),height=h*(.018+random()*.11)
    for(const u of [-w,0,w])for(const v of [-h,0,h])dab(c,random,x+u,y+v,width,height,patches[i%4])
  }
  for(let i=0;i<66;i++){
    const x=random()*w,y=random()*h
    for(let j=0;j<3;j++)
      dab(c,random,x+j*2,y+j*2,w*(.007+random()*.043),1+random()*2.4,
        i%2?'#ead3ac39':'#474e572b')
  }
}

function leafCard(){
  const c=paintCanvas(256,256),random=paintRandom(917)
  for(let y=0;y<17;y++)for(let x=0;x<23;x++){
    const u=(x-11)/11,v=(y-8)/8
    if(u*u+v*v>1.03+random()*.21)continue
    if((u<-.18&&u>-.47&&v>-.2&&v<.21)||random()<.21)continue
    const tone=v<-.48?['#a4b754','#c5ca63','#739144']:v<.21?['#7c9946','#5b853e','#9aab52']:['#355847','#4a7045','#68864c']
    const xx=127+u*108+(random()-.5)*17,yy=128+v*89+(random()-.5)*22
    dab(c,random,xx,yy,7+random()*12,4+random()*9,tone[Math.floor(random()*3)])
    if(random()<.31)dab(c,random,xx-3,yy-4,6,2,'#c6cb7359')
  }
  return paintTexture(c.canvas)
}

export function templeTrees(root:THREE.Group,ground:(u:number,v:number)=>number,base:number){
  const leaf=leafCard()
  const material=new THREE.MeshStandardMaterial({map:leaf,alphaTest:.47,side:THREE.DoubleSide,roughness:1,emissiveMap:leaf,emissive:0x384738,emissiveIntensity:.64})
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:leaf,alphaTest:.47,side:THREE.DoubleSide})
  material.addEventListener('dispose',()=>{leaf.dispose();depth.dispose()})
  const bark=new THREE.MeshStandardMaterial({color:'#695741',roughness:1})
  const twig=new THREE.CylinderGeometry(.66,1,1,8)
  const blade=new THREE.PlaneGeometry(1,1)
  const rng=paintRandom(2406646227)
  function branch(a:THREE.Vector3,b:THREE.Vector3,r:number){
    const part=new THREE.Mesh(twig,bark)
    const delta=b.clone().sub(a)
    part.position.copy(a).lerp(b,.5)
    part.scale.set(r,delta.length()+.03,r)
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize())
    part.castShadow=part.receiveShadow=true
    root.add(part)
  }
  for(const [x,z,size] of [[-7.4,5.5,1],[17.4,8.5,.97]]){
    const y=ground(x,z)-base
    const dirt=new THREE.Mesh(new THREE.CircleGeometry(1.05*size,15),new THREE.MeshStandardMaterial({color:'#857352'}))
    dirt.rotation.x=-Math.PI/2
    dirt.position.set(x,y+.035,z)
    dirt.receiveShadow=true
    root.add(dirt)
    const foot=new THREE.Vector3(x,y-.09,z)
    const fork=foot.clone().add(new THREE.Vector3(.28,2.81*size,-.19))
    branch(foot,fork,.20*size)
    for(let i=0;i<4;i++){
      const angle=i*1.57+.37
      const toe=foot.clone().add(new THREE.Vector3(Math.cos(angle)*.7,.076,Math.sin(angle)*.67))
      toe.y=ground(toe.x,toe.z)-base-.028
      branch(foot.clone().add(new THREE.Vector3(0,.31,0)),toe,.092)
    }
    const crowns=new THREE.InstancedMesh(blade,material,36)
    crowns.customDepthMaterial=depth
    crowns.castShadow=crowns.receiveShadow=true
    const transform=new THREE.Object3D()
    for(let i=0;i<9;i++){
      const angle=i*2.399,spread=(.5+rng()*1.85)*size
      const end=fork.clone().add(new THREE.Vector3(Math.cos(angle)*spread,(1.22+rng()*1.37)*size,Math.sin(angle)*spread))
      branch(fork,end,.066*size)
      for(let j=0;j<4;j++){
        transform.position.copy(end)
        transform.position.x+=(rng()-.5)*.79
        transform.position.y+=(rng()-.5)*.59
        transform.position.z+=(rng()-.5)*.81
        transform.rotation.set((j%2?.57:-.77)+rng()*.44,j*1.83,.24*(rng()-.5))
        const width=(2.23+rng()*1.19)*size
        transform.scale.set(width,width*(.73+rng()*.2),1)
        transform.updateMatrix()
        crowns.setMatrixAt(i*4+j,transform.matrix)
      }
    }
    crowns.computeBoundingSphere()
    root.add(crowns)
  }
}

// Azimuthal cloud shapes painted in layers with an illuminated upper-left edge.
export function templeClouds(){
  const c=paintCanvas(1024,512)
  const random=paintRandom(120358)
  const clouds=[
    {x:420,y:323,w:300,h:275},
    {x:774,y:370,w:233,h:129},
    {x:160,y:386,w:192,h:89},
  ]
  for(const {x,y,w,h} of clouds){
    const puffs=Array.from({length:48},(_,i)=>{
      const t=(i/47)*2-1
      return {x:x+t*w*.47,y:y-Math.cos(t*Math.PI*.5)*(h*.45+random()*h*.30)+random()*h*.43,
        r:w*(.047+random()*.115)*(.83+Math.cos(t*Math.PI*.5)*.19)}
    }).sort((a,b)=>b.y-a.y)
    c.save()
    c.beginPath()
    c.ellipse(x,y-h*.24,w*.52,h*.68,0,0,Math.PI*2)
    c.clip()
    c.beginPath()
    for(const {x:px,y:py,r} of puffs){
      c.moveTo(px+r,py)
      c.arc(px,py,r,0,Math.PI*2)
    }
    c.clip()
    const tint=c.createLinearGradient(x,y-h*.91,x+w*.2,y+h*.2)
    tint.addColorStop(0,'#fff8e2')
    tint.addColorStop(.58,'#f5f6ea')
    tint.addColorStop(.83,'#cbdbe2')
    tint.addColorStop(1,'#afc9db')
    c.fillStyle=tint
    c.fillRect(x-w,y-h*1.25,w*2,h*1.8)
    for(const {x:px,y:py,r} of puffs){
      dab(c,random,px+r*.25,py+r*.34,r*.68,r*.27,'#a6bdd82c')
    }
    for(let i=0;i<59;i++){
      const p=puffs[i%puffs.length],r=p.r
      const v=.42+random()*.46
      const xx=p.x-r*v,yy=p.y-r*(.26+random()*.45)
      dab(c,random,xx,yy,2+r*.26,1+r*.07,'#fff7dc46')
    }
    c.restore()
  }
  return paintTexture(c.canvas)
}
