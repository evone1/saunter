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

function leafCard(){
  const c=paintCanvas(256,256),random=paintRandom(917)
  for(let y=0;y<17;y++)for(let x=0;x<23;x++){
    const u=(x-11)/11,v=(y-8)/8
    if(u*u+v*v>1.03+random()*.21)continue
    if((u<-.18&&u>-.47&&v>-.2&&v<.21)||random()<.21)continue
    const tone=v<-.48?['#a9d83f','#d3ec5c','#86c53a']:v<.21?['#6dbb36','#4aa23a','#94cf42']:['#1f7a4d','#2f8f45','#4fa53f']
    const xx=127+u*108+(random()-.5)*17,yy=128+v*89+(random()-.5)*22
    dab(c,random,xx,yy,7+random()*12,4+random()*9,tone[Math.floor(random()*3)])
    if(random()<.31)dab(c,random,xx-3,yy-4,6,2,'#f1f79a80')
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
  for(const [x,z,size] of [[13.6,6.5,1],[9.6,-15.5,.97]]){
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

// Summer cumulus around the whole horizon: flat blue bases, sunlit crowns.
export function templeClouds(){
  const W=2048,H=512,c=paintCanvas(W,H),random=paintRandom(120358)
  const clouds=[[210,430,330,250],[560,455,210,110],[880,440,400,200],[1230,462,180,80],[1490,425,360,285],[1840,455,270,130],[700,190,190,46],[1370,150,230,50],[60,170,170,40]]
  for(const [x,y,w,h] of clouds){
    const puffs=Array.from({length:90},()=>{
      const t=random()*2-1,crown=(1-t*t)**.7*(.72+.28*Math.sin(t*7+x)),v=Math.sqrt(random())
      return {x:x+t*w*.5,y:y-h*crown*v,r:(.055+.075*random())*Math.min(w,h*1.5)*(1.15-v*.45)}
    }).sort((a,b)=>a.y-b.y)
    // Three passes shift from cool shade to warm light inside the same shapes.
    c.filter='blur(1.6px)'
    for(const [dx,dy,scale,tint] of [[0,0,1,'#a9cbe9'],[-.1,-.17,.93,'#dcecf8'],[-.2,-.34,.78,'#ffffff']] as const){
      c.fillStyle=tint
      c.beginPath()
      for(const p of puffs)for(const wrap of [-W,0,W]){
        const px=p.x+dx*p.r+wrap,py=p.y+dy*p.r
        c.moveTo(px+p.r*scale,py)
        c.ellipse(px,py,p.r*scale,p.r*scale*.82,0,0,Math.PI*2)
      }
      c.fill()
    }
    c.filter='none'
  }
  const texture=paintTexture(c.canvas)
  texture.wrapS=THREE.RepeatWrapping
  return texture
}
