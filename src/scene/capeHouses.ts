import * as THREE from 'three'
import {stableNoise} from './geography'
import type {Building} from './structure'
import type {BuildingAppearance} from './buildingAppearance'
import {roofGeometry} from './buildingGeometry'
import {Ink,inkBatch,type InkBatch,type V3} from './capeInk'

// Hand-painted island houses for tile 01. Footprint, height and storeys come from
// the existing data; colours, openings and fittings are ai-estimated.
const palettes=[
  {wall:'#ffe3a6',trim:'#fff7e2',frame:'#2f8c97',door:'#c9472c',roof:'#ee7a2a'},
  {wall:'#9fdbe0',trim:'#fffaf0',frame:'#f7f1df',door:'#2b6f96',roof:'#e8632c'},
  {wall:'#ffb795',trim:'#fff0d8',frame:'#3c7d6c',door:'#8a4a2c',roof:'#2f9a8c'},
  {wall:'#fff2d8',trim:'#f2a83c',frame:'#d8523a',door:'#2c7f88',roof:'#f08a2e'},
  {wall:'#b9e2b4',trim:'#fffbe8',frame:'#b8602f',door:'#e0a030',roof:'#d9512d'},
  {wall:'#ffd063',trim:'#fff4d6',frame:'#356f9c',door:'#b23f2c',roof:'#2f8fa0'},
  {wall:'#ff9d86',trim:'#fff6ea',frame:'#5b8f9c',door:'#a3513a',roof:'#ec7030'},
] as const

type Face={a:number[];dx:number;dn:number;length:number;yaw:number;base:number;top:number}

function local(face:Face){
  const nx=face.dn,nz=face.dx
  return (u:number,y:number,out:number):V3=>[face.a[0]+face.dx*u+nx*out,y,-face.a[1]-face.dn*u+nz*out]
}
function slab(b:InkBatch,f:Face,tint:string,u:number,y:number,out:number,w:number,h:number,d:number,kind:(typeof Ink)[keyof typeof Ink]=Ink.wood,pitch=0){
  const p=local(f)(u,y,out)
  b.box(tint,p[0],p[1],p[2],w,h,d,kind,f.yaw,true,pitch)
}

function window(b:InkBatch,f:Face,u:number,y:number,w:number,h:number,style:number,p:(typeof palettes)[number],seed:number){
  const at=local(f)
  for(const s of [-1,1])slab(b,f,p.trim,u+s*(w/2+.06),y,.06,.14,h+.26,.15)
  slab(b,f,p.trim,u,y+h/2+.09,.09,w+.36,.15,.22)
  slab(b,f,p.trim,u,y-h/2-.09,.13,w+.42,.13,.32)
  b.quad(at(u-w/2,y-h/2,.015),at(u+w/2,y-h/2,.015),at(u+w/2,y+h/2,.015),at(u-w/2,y+h/2,.015),'#4f9fbd',Ink.glass,[[0,0],[1,0],[1,1],[0,1]])
  for(const s of [-1,1])slab(b,f,p.frame,u+s*(w/2-.04),y,.035,.08,h,.06)
  for(const s of [-1,1])slab(b,f,p.frame,u,y+s*(h/2-.04),.035,w,.08,.06)
  slab(b,f,p.frame,u,y,.04,.06,h,.06)
  if(style!==1)slab(b,f,p.frame,u,y+h*.18,.04,w,.05,.06)
  if(style===2)for(const s of [-1,1]){
    // Louvred shutters folded back against the plaster.
    slab(b,f,p.door,u+s*(w*.5+.36),y,.07,.46,h+.04,.07)
    for(let k=-2;k<=2;k++)slab(b,f,p.trim,u+s*(w*.5+.36),y+k*h*.17,.11,.34,.035,.03)
  }
  if(style===3){
    slab(b,f,'#a8582f',u,y-h/2-.2,.28,w*.92,.2,.26)
    for(let k=0;k<6;k++){
      const c=at(u+(k/5-.5)*w*.8,y-h/2-.04+.05*Math.sin(k*3+seed*9),.3)
      b.add(new THREE.IcosahedronGeometry(.13,0),k%2?'#57b53a':'#3d9440',Ink.wood,...c)
      b.add(new THREE.IcosahedronGeometry(.06,0),['#ff5f7e','#ffd93d','#ffffff'][(k+Math.floor(seed*7))%3],Ink.flat,c[0],c[1]+.12,c[2])
    }
  }
  if(style===4){
    for(let k=0;k<5;k++)slab(b,f,k%2?'#fff8e6':p.door,u+(k-2)*(w+.4)/5,y+h/2+.2,.36,(w+.4)/5,.05,.8,Ink.wood,.5)
  }
}

export function capeHouses(root:THREE.Group,ink:THREE.Material,heightAt:(e:number,n:number)=>number){
  const cells=new Map<string,InkBatch>()
  let count=0
  function build(item:Building,appearance:BuildingAppearance,centre:number[]){
    const key=Math.floor(centre[0]/90)+':'+Math.floor(centre[1]/90)
    const b=cells.get(key)??inkBatch()
    cells.set(key,b)
    const r=(n:number)=>stableNoise(item.id,n)
    const p=palettes[count++*3%palettes.length]
    const base=item.base,top=base+appearance.height.value
    const storeys=Math.max(1,Math.min(6,Math.round((top-base)/3.15))),rise=(top-base)/storeys
    const ring=item.ring
    const pitched=ring.length<=5&&storeys<=3&&r(503)<.62
    b.setSeed(r(504))
    for(let edge=0;edge<ring.length;edge++){
      const a=ring[edge],c=ring[(edge+1)%ring.length]
      const length=Math.hypot(c[0]-a[0],c[1]-a[1])
      if(length<.05)continue
      const dx=(c[0]-a[0])/length,dn=(c[1]-a[1])/length
      const f:Face={a,dx,dn,length,yaw:Math.atan2(dn,dx),base,top}
      const at=local(f),front=edge===item.front?.index
      b.setSeed(r(510+edge))
      const low=item.foundation,wall=(y0:number,y1:number,tint:string)=>
        b.quad(at(0,y0,0),at(length,y0,0),at(length,y1,0),at(0,y1,0),tint,Ink.plaster,[[0,y0-base],[length,y0-base],[length,y1-base],[0,y1-base]])
      wall(low,top,p.wall)
      // Painted dado, storey bands and corner pilasters.
      slab(b,f,r(505)<.5?p.door:'#b9ab97',length/2,(low+base+.55)/2,.03,length+.04,base+.55-low,.07,Ink.plaster)
      for(let s=1;s<storeys;s++)slab(b,f,p.trim,length/2,base+s*rise,.06,length+.1,.17,.14)
      for(const u of [.12,length-.12])slab(b,f,p.trim,u,(base+top)/2,.035,.26,top-base,.09)
      slab(b,f,p.trim,length/2,top-.06,.16,length+.36,.2,.4)
      if(length<1.9)continue
      const bays=Math.max(1,Math.floor((length-.6)/(2.5+r(506)*.9))),pitch=(length-.5)/bays
      const door=front?Math.floor(r(507)*bays):-1
      for(let s=0;s<storeys;s++){
        const floor=base+s*rise
        for(let i=0;i<bays;i++){
          const u=.25+pitch*(i+.5),noise=stableNoise(item.id,600+edge*97+s*13+i)
          if(s===0&&i===door){
            slab(b,f,p.trim,u,floor+1.22,.05,1.5,2.52,.13)
            slab(b,f,p.door,u,floor+1.12,.10,1.16,2.24,.1)
            for(const q of [-1,1])for(const y of [.62,1.52])slab(b,f,p.trim,u+q*.27,floor+y,.16,.36,.62,.03)
            b.add(new THREE.SphereGeometry(.05,7,5),'#ffd34a',Ink.flat,...at(u+.45,floor+1.08,.2))
            slab(b,f,'#cfc3ae',u,(low+floor+.04)/2,.55,1.9,floor+.04-low,1.05,Ink.stone)
            slab(b,f,p.roof,u,floor+2.68,.55,1.95,.1,1.15,Ink.wood,.22)
            // Spring couplets beside the door.
            for(const q of [-1,1])slab(b,f,'#e2301f',u+q*.86,floor+1.35,.07,.2,1.5,.03)
            continue
          }
          if(s===0&&front&&pitch>2.4&&noise<.4){
            slab(b,f,p.trim,u,floor+1.33,.05,pitch*.86,2.66,.1)
            slab(b,f,p.frame,u,floor+1.24,.09,pitch*.76,2.44,.07)
            for(let k=0;k<12;k++)slab(b,f,p.trim,u,floor+.2+k*.2,.135,pitch*.75,.03,.03)
            for(let k=0;k<6;k++)slab(b,f,k%2?'#fff8e6':p.door,u+(k-2.5)*pitch/6.4,floor+2.74,.62,pitch/6.4,.06,1.35,Ink.wood,.36)
            continue
          }
          if(noise>.91)continue
          const w=Math.min(pitch-.75,1+noise*.75),h=Math.min(rise-1.2,1.05+stableNoise(item.id,520+s)*.55)
          if(w<.5||h<.5)continue
          const balcony=front&&s>0&&noise>.55&&w>1
          const style=balcony?1:1+Math.floor(stableNoise(item.id,700+edge*31+s*7+i)*4.4)
          const roomy=pitch>w+1.75
          window(b,f,u,floor+rise*.53,w,h,style===2&&!roomy?3:style,p,noise)
          if(balcony){
            const W=Math.min(pitch-.16,w+1)
            slab(b,f,'#efe3cd',u,floor+.12,.48,W,.16,.96,Ink.stone)
            slab(b,f,p.trim,u,floor+1.02,.9,W,.1,.12)
            for(let k=0;k<=8;k++)slab(b,f,p.trim,u+(k/8-.5)*(W-.12),floor+.58,.9,.07,.8,.07)
            for(const q of [-1,1])slab(b,f,p.trim,u+q*(W/2-.05),floor+1.02,.46,.1,.1,.9)
          }else if(noise>.2&&noise<.33&&s>0){
            slab(b,f,'#e8ecea',u,floor+.36,.3,.78,.5,.46)
            slab(b,f,'#56747f',u-.1,floor+.36,.54,.42,.36,.02)
          }
        }
      }
      if(length>4&&r(530+edge)<.7){
        const u=r(531+edge)<.5?.42:length-.42
        slab(b,f,'#8aa4a6',u,(base+top)/2,.13,.1,top-base-.2,.1)
        for(let y=base+.6;y<top-.4;y+=1.9)slab(b,f,'#58686a',u,y,.12,.17,.06,.16)
      }
      // Potted greens and climbing leaves soften the foot of the wall.
      for(let k=0;k<Math.min(3,length/3);k++){
        const u=.6+stableNoise(item.id,540+edge*5+k)*(length-1.2),spot=at(u,0,.42)
        if(front&&Math.abs(u-(.25+pitch*(door+.5)))<1.3)continue
        const y=heightAt(spot[0],-spot[2])
        if(y>base+.8||r(560+edge*3+k)<.35)continue
        b.add(new THREE.CylinderGeometry(.2,.14,.32,8),k%2?'#d2693b':'#3f88a6',Ink.wood,spot[0],y+.16,spot[2])
        for(let j=0;j<4;j++)b.add(new THREE.IcosahedronGeometry(.17+.07*(j%2),0),['#4fae3c','#76c844','#358c45'][j%3],Ink.wood,
          spot[0]+Math.sin(j*2.4)*.14,y+.46+j*.11,spot[2]+Math.cos(j*2.4)*.14)
      }
      if(!pitched){
        slab(b,f,p.trim,length/2,top+.42,-.08,length,.86,.16,Ink.plaster)
        slab(b,f,p.frame,length/2,top+.9,-.06,length+.1,.12,.3)
      }
    }
    b.setSeed(r(570))
    if(pitched){
      const grown=ring.map(([x,n])=>{
        const l=Math.hypot(x-centre[0],n-centre[1])||1
        return [x+(x-centre[0])/l*.75,n+(n-centre[1])/l*.75]
      }) as typeof ring
      const roof=roofGeometry(grown,{type:'hipped',slopeDegrees:27+r(571)*8,material:'tile',parapet:0},top-.02,true)
      b.add(roof.mesh,p.roof,Ink.tile)
      if(roof.fascia)b.add(roof.fascia,'#ffcf4a')
      for(let i=0;i<grown.length;i++){
        const q=grown[i],s=grown[(i+1)%grown.length],l=Math.hypot(s[0]-q[0],s[1]-q[1])
        b.box('#ffd24a',(q[0]+s[0])/2,top+.02,-(q[1]+s[1])/2,l+.1,.2,.14,Ink.wood,Math.atan2(s[1]-q[1],s[0]-q[0]))
      }
      // Soffit closes the overhang.
      for(const t of THREE.ShapeUtils.triangulateShape(grown.map(q=>new THREE.Vector2(q[0],q[1])),[])){
        const [u,v,w]=t.map(i=>[grown[i][0],top-.06,-grown[i][1]] as V3)
        b.quad(u,v,w,w,'#b98a5f',Ink.wood)
      }
    }else{
      const deck=roofGeometry(ring,{type:'flat',slopeDegrees:0,material:'concrete',parapet:0},top)
      b.add(deck.mesh,r(572)<.5?'#4fa58c':'#d98a5a',Ink.stone)
      const yaw=Math.atan2(ring[1][1]-ring[0][1],ring[1][0]-ring[0][0])
      if(r(573)<.75&&appearance.height.value>5){
        for(const dx of [-.28,.28])b.box('#7a8c90',centre[0]+dx,top+.4,-centre[1],.08,.7,1,Ink.wood,yaw)
        b.add(new THREE.CylinderGeometry(.56,.56,1.35,14),'#cfe3e6',Ink.wood,centre[0],top+1.4,-centre[1])
        b.add(new THREE.ConeGeometry(.58,.26,14),'#a8c8d0',Ink.wood,centre[0],top+2.2,-centre[1])
      }
    }
  }
  return {build,finish(){
    for(const [key,b] of cells)if(b.count)root.add(b.finish(ink,'Cape painted houses '+key+' · ai-estimated'))
    cells.clear()
  }}
}
