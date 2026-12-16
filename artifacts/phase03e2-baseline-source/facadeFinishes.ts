import * as THREE from 'three'
import {stableNoise} from './geography'
import type {Building} from './structure'
import type {BuildingAppearance} from './buildingAppearance'

export type FinishScope='street'|'secondary'
export type FinishSample={kind:string;building:number;position:[number,number,number];outward?:[number,number];variant?:string}
type FaceOpening={left:number;right:number;bottom:number;height:number;kind:string}

export function roofFinish(item:Building,appearance:BuildingAppearance,scope:FinishScope){
  const roof=appearance.roof.value
  if(roof.type==='flat'||['photo-checked','measured'].includes(appearance.roof.evidence.kind))return
  const known=item.roofFinish.toLowerCase()
  if(/concrete|asbestos|slate|thatch|wood|glass|green|bitumen|asphalt/.test(known))return
  if(/tile|terracotta|ceramic/.test(known))return 'roof-red-tile'
  if(/metal|steel|tin|zinc/.test(known)||roof.type==='shed'||appearance.type.value==='harbor')return 'roof-corrugated-metal'
  if(appearance.type.value==='temple')return 'roof-red-tile'
  if(appearance.type.value==='bungalow'&&(scope==='street'||stableNoise(item.id,171)<.68))
    return stableNoise(item.id,106)<.76?'roof-red-tile':'roof-corrugated-metal'
}

export function wallWeathering(item:Building,length:number,top:number,openings:FaceOpening[],awning:boolean,groundAt:(u:number)=>number){
  if(length<2.45||top-item.base<2.15)return
  const salt=item.id
  const leftFirst=stableNoise(salt,173)<.5
  const door=openings.find(o=>o.kind!=='window'&&o.bottom-item.base<.7)
  const candidates=[
    ...(awning&&door?[{kind:'rain-streak',u:door.right+.62,y:door.bottom+door.height-.61,w:.76,h:1.15}]:[]),
    ...[leftFirst?1:-1,leftFirst?-1:1].map(side=>{
      const u=side>0?Math.min(1.05,length*.22):length-Math.min(1.05,length*.22)
      const h=.48+stableNoise(salt,72)*.16
      return {kind:'foot-moss',u,y:Math.max(groundAt(u)+.12,item.base+.06)+h/2,
        w:1.45+stableNoise(salt,279)*.35,h}
    }),
    {kind:stableNoise(salt,89)>.75?'plaster-wear':'fine-crackle',
      u:length*.5,y:item.base+.84,w:.90,h:.73},
  ]
  const slot=stableNoise(salt,121)
  const ordered=slot>.68&&candidates[0]?.kind==='rain-streak'?candidates:
    [...candidates.slice(candidates[0]?.kind==='rain-streak'?1:0),...candidates.filter(c=>c.kind==='rain-streak')]
  if(slot<.14)ordered.unshift(candidates[candidates.length-1])
  return ordered.find(d=>{
    if(d.u-d.w/2<.12||d.u+d.w/2>length-.12||d.y-d.h/2<item.foundation+.03||d.y+d.h/2>top-.18)return false
    return openings.every(o=>d.u+d.w/2<o.left-.15||d.u-d.w/2>o.right+.15||
      d.y+d.h/2<o.bottom-.10||d.y-d.h/2>o.bottom+o.height+.13)
  })
}

export function makeWeathering(width:number,height:number,uv:[number,number,number,number],mirror:boolean){
  const indexed=new THREE.PlaneGeometry(width,height)
  const panel=indexed.toNonIndexed()
  indexed.dispose()
  const [u,v,U,V]=uv,coords=panel.attributes.uv
  for(let i=0;i<coords.count;i++){
    const s=coords.getX(i)
    coords.setXY(i,u+(mirror?1-s:s)*(U-u),v+coords.getY(i)*(V-v))
  }
  return panel
}

/** World-metre UVs share the same stripe phase across the cloth and its front hem. */
export function awningSurface(width:number,depth:number,height:number,yaw:number,x:number,y:number,z:number){
  const geometry=new THREE.BufferGeometry()
  const positions:number[]=[],uv:number[]=[]
  const rear=depth*-.5,front=depth*.5,backHeight=height*.96,frontHeight=height*.36
  const slant=Math.hypot(depth,backHeight-frontHeight)
  const emit=(s:number,h:number,d:number,t:number)=>{
    positions.push(s*width/2,h,d);uv.push((s+1)*width/2,t)
  }
  emit(-1,backHeight,rear,0);emit(-1,frontHeight,front,slant);emit(1,backHeight,rear,0)
  emit(1,backHeight,rear,0);emit(-1,frontHeight,front,slant);emit(1,frontHeight,front,slant)
  emit(-1,frontHeight-.10,front,slant+.10);emit(1,frontHeight-.10,front,slant+.10);emit(-1,frontHeight,front,slant)
  emit(1,frontHeight-.10,front,slant+.10);emit(1,frontHeight,front,slant);emit(-1,frontHeight,front,slant)
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  return geometry.rotateY(yaw).translate(x,y,z)
}

