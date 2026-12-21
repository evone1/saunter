import * as THREE from 'three'
import type {HeightSampler} from './geography'
import type {Building} from './structure'
import {templeTrees} from './fuAnPaint'
import {Ink,inkBatch,polygon,rect,sweptRoof,type InkBatch,type V3} from './capeInk'

export const fuAnHallId=690060954

const orange='#ee7420',green='#2f9462',cream='#f2e2c0',stone='#cfc4b2',red='#d3301f',white='#fffaf0'
const teal='#159a8c',gold='#ffc22e',navy='#24406e'

function plaque(){
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=360
  const c=canvas.getContext('2d')!
  c.fillStyle='#c52a1b';c.fillRect(0,0,1024,360)
  c.fillStyle='#ffc93f';c.fillRect(22,22,980,316)
  c.fillStyle='#1d3c6b';c.fillRect(46,46,932,268)
  // Uneven brushed ground behind the characters.
  for(let i=0;i<150;i++){
    c.fillStyle=i%2?'#2c5a8c38':'#10264a3d'
    c.fillRect(50+(i*197)%860,50+(i*83)%250,40+(i*31)%90,4+(i*7)%9)
  }
  c.textAlign='center';c.textBaseline='middle'
  c.font='900 236px "DFKai-SB","BiauKai","Kaiti TC","Noto Serif TC","Microsoft JhengHei",serif'
  // Traditional plaque, read from right to left.
  for(const [i,character] of [...'宮安福'].entries()){
    const x=190+i*322
    c.lineWidth=20;c.lineJoin='round';c.strokeStyle='#7a2412';c.strokeText(character,x+5,190)
    c.lineWidth=7;c.strokeStyle='#ffe07a';c.strokeText(character,x,184)
    c.fillStyle='#ffe07a';c.fillText(character,x,184)
  }
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=8
  const material=new THREE.MeshStandardMaterial({map,roughness:.85,emissive:'#ffffff',emissiveMap:map,emissiveIntensity:.22})
  material.addEventListener('dispose',()=>map.dispose())
  return material
}

function balustrade(b:InkBatch,from:V3,to:V3,tint=white){
  const dx=to[0]-from[0],dy=to[1]-from[1],dz=to[2]-from[2],flat=Math.hypot(dx,dz)
  const n=Math.max(1,Math.round(flat/1.15)),yaw=Math.atan2(-dz,dx),slope=dy/n
  for(let i=0;i<=n;i++){
    const x=from[0]+dx*i/n,y=from[1]+dy*i/n,z=from[2]+dz*i/n
    b.box(tint,x,y+.48,z,.2,.98,.2,Ink.wood,yaw)
    b.box(tint,x,y+1.03,z,.27,.1,.27,Ink.wood,yaw)
    b.box(tint,x,y+1.14,z,.15,.14,.15,Ink.wood,yaw)
    if(i===n)continue
    const X=x+dx/n/2,Z=z+dz/n/2,hx=Math.cos(yaw)*flat/n/2,hz=-Math.sin(yaw)*flat/n/2
    const ox=Math.sin(yaw)*.055,oz=Math.cos(yaw)*.055
    for(const [low,high] of [[.14,.56],[.73,.86]])for(const s of [-1,1]){
      const a:V3=[X-hx+ox*s,y+low,Z-hz+oz*s],c:V3=[X+hx+ox*s,y+low+slope,Z+hz+oz*s]
      const top=(p:V3):V3=>[p[0],p[1]+high-low,p[2]]
      b.quad(a,c,top(c),top(a),tint,Ink.wood)
      if(s===1){
        const back=(p:V3):V3=>[p[0]-2*ox,p[1],p[2]-2*oz]
        b.quad(top(a),top(c),back(top(c)),back(top(a)),tint,Ink.wood)
      }
    }
  }
}

/** Ridge dragon facing +x or -x, modelled as a painted ceramic figure. */
function dragon(b:InkBatch,x:number,y:number,z:number,dir:number,s=1){
  const spine:V3[]=Array.from({length:15},(_,i)=>{
    const t=i/14
    return [x+dir*(t*2.35-1.2)*s,y+(.22+.24*Math.sin(t*12.2+.8)+t*t*.5)*s,z+.12*Math.sin(t*9)*s]
  })
  b.tube(spine,.125*s,px=>['#16a06a','#1fb27a','#f2b632','#12855f'][Math.abs(Math.floor(px*7))%4],46,7)
  for(let i=1;i<14;i++)for(const j of [0,.5]){
    const p=spine[i],q=spine[i+1]
    b.add(new THREE.ConeGeometry(.062*s,.25*s,4).rotateZ(dir*.4),i%2?'#ef3f24':'#ffcf3d',Ink.flat,
      p[0]+(q[0]-p[0])*j,p[1]+(q[1]-p[1])*j+.2*s,p[2]+(q[2]-p[2])*j)
  }
  const h=spine[14]
  b.add(new THREE.IcosahedronGeometry(.23*s,1).scale(1.12,.92,.86),'#1fa873',Ink.flat,h[0]+dir*.1*s,h[1]+.1*s,h[2])
  b.box('#ffc83a',h[0]+dir*.39*s,h[1]+.12*s,h[2],.34*s,.13*s,.24*s)
  b.box('#e2321f',h[0]+dir*.36*s,h[1]-.03*s,h[2],.28*s,.06*s,.17*s)
  for(const side of [-1,1]){
    b.add(new THREE.SphereGeometry(.052*s,7,5),'#fff8df',Ink.flat,h[0]+dir*.23*s,h[1]+.24*s,h[2]+side*.13*s)
    b.tube([[h[0],h[1]+.22*s,h[2]+side*.1*s],[h[0]-dir*.2*s,h[1]+.48*s,h[2]+side*.17*s],[h[0]-dir*.1*s,h[1]+.64*s,h[2]+side*.2*s]],.034*s,'#ffd85a',8,5)
    b.tube([[h[0]+dir*.45*s,h[1]+.1*s,h[2]+side*.1*s],[h[0]+dir*.68*s,h[1]+.3*s,h[2]+side*.2*s],[h[0]+dir*.6*s,h[1]+.5*s,h[2]+side*.27*s]],.016*s,'#ff5a35',8,4)
    for(const t of [3,8]){
      const p=spine[t]
      b.tube([p,[p[0]+dir*.14*s,p[1]-.18*s,p[2]+side*.22*s],[p[0]+dir*.3*s,p[1]-.23*s,p[2]+side*.24*s]],.044*s,'#12855f',6,5)
    }
  }
  const tail=spine[0]
  for(let i=-1;i<=1;i++)b.add(new THREE.ConeGeometry(.07*s,.42*s,4).rotateZ(dir*(1.1+i*.45)),i?'#ef4a28':'#ffcf3d',Ink.flat,tail[0]-dir*.15*s,tail[1]+(.12+i*.1)*s,tail[2])
}

function ridge(b:InkBatch,x:number,y:number,z:number,w:number,dragons:number){
  const at=(t:number):V3=>[x+t*w/2,y+.62*Math.abs(t)**3.2,z]
  const steps=18
  for(let i=0;i<steps;i++){
    const p=at(i/steps*2-1),q=at((i+1)/steps*2-1)
    const u0=p[0]-x,u1=q[0]-x
    for(const s of [-.13,.13])b.quad([p[0],p[1]-.18,z+s],[q[0],q[1]-.18,z+s],[q[0],q[1]+.3,z+s],[p[0],p[1]+.3,z+s],teal,Ink.frieze,[[u0,0],[u1,0],[u1,1],[u0,1]])
    b.quad([p[0],p[1]+.3,z+.18],[q[0],q[1]+.3,z+.18],[q[0],q[1]+.3,z-.18],[p[0],p[1]+.3,z-.18],'#ff8a24')
    for(const s of [-.18,.18])b.quad([p[0],p[1]+.24,z+s],[q[0],q[1]+.24,z+s],[q[0],q[1]+.34,z+s],[p[0],p[1]+.34,z+s],gold)
  }
  for(const s of [-1,1]){
    // Forked swallowtail with cut-porcelain flowers.
    const e=at(s)
    for(const f of [0,.16])b.tube([[e[0]-s*.3,e[1]+.1+f,z],[e[0]+s*.25,e[1]+.3+f*1.8,z],[e[0]+s*.66,e[1]+.75+f*3,z]],.07,f?'#e8402a':gold,10,5)
    for(let k=0;k<7;k++){
      const p=at(s*(.62+k*.055))
      b.add(new THREE.ConeGeometry(.085,.36,5).rotateZ(Math.sin(k*2.1)*.5),['#ff5a7a','#3aa7dd','#ffe04a','#35b872'][k%4],Ink.flat,p[0],p[1]+.46,z+(k%2?.1:-.1))
    }
  }
  if(!dragons)return
  const size=dragons,base=y+.34
  dragon(b,x-w*.22,base,z,1,size)
  dragon(b,x+w*.22,base,z,-1,size)
  b.add(new THREE.IcosahedronGeometry(.23*size,2),'#ff4a2a',Ink.flat,x,base+.62*size,z)
  for(let k=0;k<7;k++){
    const a=k/7*Math.PI*2
    b.add(new THREE.ConeGeometry(.07*size,.3*size,4).rotateZ(-a),k%2?'#ffd23c':'#ff8a1f',Ink.flat,x+Math.sin(a)*.33*size,base+(.62+Math.cos(a)*.33)*size,z)
  }
}

function lion(b:InkBatch,x:number,y:number,z:number,turn:number){
  const tint='#b9b3a0',dark='#938f82'
  b.box(stone,x,y+.1,z,1.02,1.6,1.12,Ink.stone)
  b.box('#e0d6c4',x,y+.94,z,1.18,.14,1.28,Ink.stone)
  const g=(r:number,sx:number,sy:number,sz:number)=>new THREE.IcosahedronGeometry(r,2).scale(sx,sy,sz)
  const at=(source:THREE.BufferGeometry,dx:number,dy:number,dz:number,c=tint)=>b.add(source,c,Ink.wood,x+dx,y+1+dy,z+dz)
  at(g(.4,.86,1,1.05),0,.38,-.22);at(g(.34,.95,1.3,.82),0,.72,.12)
  at(g(.33,1.05,.98,1),turn*.05,1.28,.24)
  for(let i=0;i<11;i++){const a=i/11*Math.PI*2;at(g(.12,1,1,1),turn*.05+Math.sin(a)*.32,1.3+Math.cos(a)*.31,.1,dark)}
  b.box(dark,x+turn*.08,y+2.18,z+.56,.36,.2,.26,Ink.wood)
  b.box('#c8472e',x+turn*.08,y+2.06,z+.54,.26,.06,.22)
  for(const s of [-1,1]){
    at(new THREE.CylinderGeometry(.095,.13,.82,7),s*.2,.42,.38)
    at(g(.15,1,.6,1.3),s*.2,.08,.46,dark);at(g(.19,.8,1.1,1.2),s*.32,.2,-.2,dark)
    at(g(.034,1,.7,1),s*.11+turn*.08,1.37,.545,'#33322e')
  }
  at(g(.18,1,1,1),turn*.24,.14,.56,'#c9a24a')
}

/** Octagonal drum/bell pavilion with green glazed tiers. */
function pavilion(b:InkBatch,x:number,y:number,z:number,r:number,tiers:number,n:number,storey:number,tile=green){
  for(let t=0;t<tiers;t++){
    const body=polygon(x,z,r*(1-t*.13),n),low=y+t*storey,high=low+storey*.8
    for(let i=0;i<n;i++){
      const p=body[i],q=body[(i+1)%n],w=Math.hypot(q[0]-p[0],q[1]-p[1])
      b.quad([p[0],low-.5,p[1]],[q[0],low-.5,q[1]],[q[0],high-.28,q[1]],[p[0],high-.28,p[1]],cream,Ink.plaster)
      b.quad([p[0],high-.28,p[1]],[q[0],high-.28,q[1]],[q[0],high+.12,q[1]],[p[0],high+.12,p[1]],teal,Ink.frieze,[[0,0],[w,0],[w,1],[0,1]])
      b.box(red,p[0],(low+high)/2-.1,p[1],.17,high-low+.3,.17,Ink.wood)
      const mx=(p[0]+q[0])/2,mz=(p[1]+q[1])/2,l=Math.hypot(mx-x,mz-z),ox=(mx-x)/l,oz=(mz-z)/l,yaw=Math.atan2(ox,oz)
      const win=Math.min(storey*.42,1.1)
      b.box('#8f2a1c',mx+ox*.02,low+storey*.36,mz+oz*.02,w*.56,win,.07,Ink.wood,yaw)
      for(const s of [-1,1])b.box('#4a7f97',mx+ox*.05+Math.cos(yaw)*s*w*.13,low+storey*.36,mz+oz*.05-Math.sin(yaw)*s*w*.13,w*.2,win*.82,.04,Ink.wood,yaw)
      if(t){
        const rail=polygon(x,z,r*(1-t*.13)+.42,n)
        balustrade(b,[rail[i][0],low-.42,rail[i][1]],[rail[(i+1)%n][0],low-.42,rail[(i+1)%n][1]])
      }
    }
    const top=t===tiers-1
    sweptRoof(b,polygon(x,z,top?.12:r*(1-t*.13)*.92,n),polygon(x,z,r*(1-t*.13)+.95,n),high+.05,top?storey*.62:storey*.3,.34,{tile})
    if(top){
      b.add(new THREE.CylinderGeometry(.06,.2,.5,8),gold,Ink.flat,x,high+storey*.62+.25,z)
      b.add(new THREE.SphereGeometry(.2,10,8),red,Ink.flat,x,high+storey*.62+.6,z)
      b.add(new THREE.ConeGeometry(.1,.45,8),gold,Ink.flat,x,high+storey*.62+.95,z)
    }
  }
}

// OSM footprint and orientation. The 11.5 m face (edge 4-0) is square to the
// hall's long axis and looks onto the road junction, so it is the entrance.
// All dimensions above the footprint are ai-estimated.
export function fuAn(root:THREE.Group,item:Building,height:HeightSampler,ink:THREE.Material){
  const hall=new THREE.Group()
  hall.name='天南福安宮 · osm:way:690060954 · ai-estimated'
  const a=item.ring[4],c=item.ring[0]
  const angle=Math.atan2(c[1]-a[1],c[0]-a[0])
  const e=(a[0]+c[0])/2,n=(a[1]+c[1])/2
  const cos=Math.cos(angle),sin=Math.sin(angle)
  const ground=(u:number,v:number)=>height(e+cos*u+sin*v,n+sin*u-cos*v)
  const base=ground(-5.7,-8)+.35
  hall.rotation.y=angle
  hall.position.set(e,base,-n)
  root.add(hall)
  const b=inkBatch()
  const floor=(x:number,z:number)=>ground(x,z)-base

  // Terrace inside the mapped footprint, so the existing collision still fits.
  b.setSeed(.13)
  b.box(cream,0,-1.75,-13.1,11.3,3.5,20.4,Ink.plaster)
  b.box('#fff1d6',0,-.06,-13.1,11.62,.2,20.7,Ink.stone)
  for(const z of [-5,-8.6,-12.2,-15.8,-19.4]){
    b.box('#ffc629',5.67,-.93,z,.09,.86,1.35,Ink.wood)
    for(const s of [-1,1])b.box('#3d6c84',5.72,-.93,z+s*.31,.05,.68,.54,Ink.glass)
  }
  const bottom=Math.min(floor(-2.6,0),floor(2.6,0)),steps=Math.max(5,Math.round(-bottom/.165))
  const run=2.9/steps
  for(let i=0;i<steps;i++){
    const y=bottom*(i+1)/(steps+1),z=-2.95+(i+.5)*run
    b.setSeed(i*.37)
    b.box(i%2?'#d8cbb6':'#e2d6c1',0,y-1,z,5,2,run+.02,Ink.wood)
    b.box('#f6ead2',0,y-.02,z+run*.46,5,.055,run*.14)
  }
  for(const s of [-1,1]){
    const foot=bottom+.05
    // Solid stair cheek with the white rail above.
    b.quad([s*2.62,foot-1.4,.05],[s*2.62,foot-1.4,-2.95],[s*2.62,.02,-2.95],[s*2.62,foot,.05],cream,Ink.plaster)
    b.quad([s*2.4,foot,.05],[s*2.72,foot,.05],[s*2.72,.05,-2.95],[s*2.4,.05,-2.95],'#fff3db',Ink.wood)
    balustrade(b,[s*2.62,foot,-.02],[s*2.62,.02,-2.95])
    balustrade(b,[s*2.62,.02,-3],[s*5.65,.02,-3])
    balustrade(b,[s*5.65,.02,-3],[s*5.65,.02,-9])
    lion(b,s*3.6,floor(s*3.6,-.8),-.8,-s)
    // Red lamp posts at the terrace corners.
    b.tube([[s*5.2,0,-3.3],[s*5.2,3.9,-3.3],[s*5.1,4.7,-3.1],[s*4.65,5.05,-2.6]],.06,'#e0331f',16,7)
    b.box('#fff6d8',s*4.5,5.03,-2.45,.3,.12,.5)
  }

  // Porch, doors and the two bays of painted walls.
  b.setSeed(.42)
  b.box('#b8452f',0,2.05,-6.95,10.7,4.1,.3,Ink.plaster)
  for(const s of [-1,1]){
    b.box('#c9573a',s*5.2,2.05,-5.4,.3,4.1,3,Ink.plaster)
    b.box('#3f9d8f',s*5.03,2.1,-5.4,.06,2.2,2,Ink.frieze)
  }
  for(const x of [-3.25,0,3.25]){
    const w=x?1.75:2.3
    b.box('#f0dfbd',x,1.6,-6.79,w+.46,3.2,.16,Ink.stone)
    for(const s of [-1,1]){
      b.box('#d42a1c',x+s*w*.255,1.42,-6.67,w*.49,2.72,.1,Ink.wood)
      // Door guardians: robe, sash, face and halberd in flat colour.
      const X=x+s*w*.255
      b.box(s>0?'#1f7fb0':'#1b9a6b',X,1.25,-6.6,w*.31,1.2,.035,Ink.wood)
      b.box(gold,X,1.32,-6.575,w*.33,.13,.03)
      b.box('#ffd56b',X,1.78,-6.575,w*.36,.17,.03)
      b.add(new THREE.SphereGeometry(.13,10,8).scale(1,1.15,.4),'#f3b98b',Ink.flat,X,2.02,-6.57)
      b.box(red,X,2.21,-6.57,.31,.13,.04)
      b.box('#ffe27a',X+s*w*.2,1.5,-6.57,.04,1.75,.03)
    }
    b.box('#1b3f70',x,3.45,-6.74,w+.1,.5,.14,Ink.wood)
    b.box(gold,x,3.45,-6.66,w-.15,.32,.05)
  }
  for(const x of [-1.62,1.62]){
    b.box('#f3cf8a',x,1.6,-6.76,.74,2.7,.1,Ink.wood)
    b.box(navy,x,1.6,-6.7,.5,2.45,.05,Ink.wood)
    for(let k=0;k<6;k++)b.box('#ffd34e',x,2.5-k*.37,-6.665,.25,.2,.02)
  }
  // Coiled dragon columns.
  for(const x of [-4.75,-1.95,1.95,4.75]){
    const outer=Math.abs(x)>3,s=Math.sign(x)
    b.add(new THREE.CylinderGeometry(.4,.46,.36,8),'#e9dcc2',Ink.stone,x,.18,-3.75)
    b.add(new THREE.CylinderGeometry(.215,.23,3.35,14),outer?'#dc3a25':'#b9c1b6',Ink.wood,x,2,-3.75)
    const coil:V3[]=Array.from({length:27},(_,i)=>{const t=i/26,w=t*Math.PI*5.2*s;return [x+Math.sin(w)*.27,.5+t*2.85,-3.75+Math.cos(w)*.27]})
    b.tube(coil,.092,(_x,y)=>['#17a27a','#23b98a','#f5c03a'][Math.abs(Math.floor(y*9))%3],80,6)
    const h=coil[26]
    b.add(new THREE.IcosahedronGeometry(.19,1),'#20b184',Ink.flat,h[0],h[1],h[2]+.08)
    b.box(gold,h[0],h[1],h[2]+.29,.18,.12,.24)
    b.box(gold,x,3.68,-3.75,.6,.14,.6)
  }
  b.box('#d6402a',0,3.83,-3.75,10.9,.2,.46,Ink.wood)
  b.box(teal,0,4.17,-3.75,10.8,.52,.34,Ink.frieze)
  b.box(teal,0,4.17,-6.8,10.8,.52,.34,Ink.frieze)
  b.box('#8d3524',0,4.42,-5.3,10.8,.1,3.2,Ink.wood)
  for(let i=-10;i<=10;i++){
    b.box(i%2?gold:'#2f7fc1',i*.52,4.42,-3.45,.2,.2,.5)
    b.box(i%2?red:'#27a077',i*.52,4.56,-3.3,.28,.12,.62)
  }
  for(const x of [-3.3,3.3]){
    b.add(new THREE.SphereGeometry(.34,14,10).scale(1,1.15,1),'#ee2f1f',Ink.wood,x,3.15,-3.95)
    b.add(new THREE.CylinderGeometry(.15,.15,.86,10),gold,Ink.flat,x,3.15,-3.95)
    b.tube([[x,2.7,-3.95],[x,2.45,-3.95],[x,2.3,-3.95]],.05,'#ffb52a',4,5)
  }

  // Three orange tiers, each a full hipped skirt with a painted drum between.
  b.setSeed(.71)
  sweptRoof(b,rect(0,-5.7,8.6,3.7),rect(0,-5.7,13.1,8.1),4.66,1.15,.66,{tile:orange})
  b.box('#bf3a27',0,5.75,-5.7,8.4,.75,3.5,Ink.wood)
  b.box(teal,0,6.06,-5.7,8.5,.5,3.6,Ink.frieze)
  sweptRoof(b,rect(0,-5.7,5.6,2.1),rect(0,-5.7,10.3,5.9),6.35,1,.62,{tile:orange})
  b.box('#bf3a27',0,7.3,-5.7,5.4,.8,2,Ink.wood)
  b.box(teal,0,7.65,-5.7,5.5,.48,2.1,Ink.frieze)
  sweptRoof(b,rect(0,-5.7,5.7,.05),rect(0,-5.7,7.7,4.2),7.95,1.3,.62,{tile:orange})
  ridge(b,0,9.34,-5.7,6.1,.98)
  for(const s of [-1,1]){
    dragon(b,s*5.05,5.12,-2.25,s,.62)
    dragon(b,s*3.9,6.78,-3.2,s,.52)
  }

  // Main hall behind the porch.
  b.setSeed(.27)
  b.box(cream,0,2.2,-15.1,10.8,4.4,15.9,Ink.plaster)
  b.box('#c44a30',0,.3,-15.1,10.96,.62,16.02,Ink.plaster)
  b.box(teal,0,4.28,-15.1,10.98,.5,16.08,Ink.frieze)
  for(const s of [-1,1])for(const z of [-9.6,-12.6,-15.6,-18.6,-21.4]){
    b.box(red,s*5.45,2.2,z-1.45,.2,3.5,.24,Ink.wood)
    b.box('#f2c24b',s*5.45,2.25,z,.14,1.75,1.5,Ink.wood)
    b.box('#25758c',s*5.5,2.25,z,.1,1.5,1.26,Ink.wood)
    for(let k=-2;k<=2;k++)b.box('#ef5b34',s*5.56,2.25,z+k*.24,.05,1.5,.07)
    for(const y of [-.4,.4])b.box('#ef5b34',s*5.56,2.25+y,z,.05,.07,1.26)
  }
  sweptRoof(b,rect(0,-15.3,7.4,7.6),rect(0,-15.3,13,17.2),4.6,1.5,.62,{tile:orange})
  b.box('#bf3a27',0,6.1,-15.3,7.2,.9,7.4,Ink.wood)
  sweptRoof(b,rect(0,-15.3,4.8,.05),rect(0,-15.3,9,9.2),6.5,1.75,.62,{tile:orange})
  ridge(b,0,8.35,-15.3,5.2,.8)
  for(const s of [-1,1])pavilion(b,s*4.15,5.9,-10.6,1.15,2,6,1.75)

  // Furnace to the right of the court, photo-based position, ai-estimated size.
  const fx=8.6,fz=1.4,fy=floor(fx,fz)
  b.setSeed(.9)
  b.add(new THREE.CylinderGeometry(1.5,1.62,.5,6),stone,Ink.stone,fx,fy+.1,fz)
  pavilion(b,fx,fy+.75,fz,1.1,3,6,1.35,orange)
  b.box('#2c1b16',fx,fy+.85,fz+.97,.6,.62,.06)
  b.box(gold,fx,fy+1.25,fz+1,.86,.16,.08)

  // Seaside shelter and court edge.
  const gx=14.6,gz=-5.4,gy=floor(gx,gz)
  b.box(stone,gx,gy+.05,gz,3.9,.4,3.9,Ink.stone)
  for(const dx of [-1.5,1.5])for(const dz of [-1.5,1.5])b.box(red,gx+dx,gy+1.5,gz+dz,.22,2.8,.22,Ink.wood)
  sweptRoof(b,rect(gx,gz,.14,.14),rect(gx,gz,5,5),gy+2.85,1.5,.4,{tile:green})
  b.add(new THREE.SphereGeometry(.2,10,8),gold,Ink.flat,gx,gy+4.5,gz)
  for(let z=-3;z<10;z+=2.6)balustrade(b,[11.4,floor(11.4,z),z],[11.4,floor(11.4,z+2.6),z+2.6],'#f0e8d8')
  for(const [x,z,tint] of [[6.1,3.6,'#1c8f9e'],[7,3.9,'#ffc83a'],[7.9,4.2,'#e8492f']] as const)scooter(b,x,floor(x,z),z,tint)
  court(b,floor)
  hall.add(b.finish(ink,'福安宮建築與廟埕物件'))

  const sign=new THREE.Mesh(new THREE.BoxGeometry(3.5,1.23,.16),plaque())
  sign.position.set(0,4.28,-3.02)
  sign.rotation.x=.1
  sign.castShadow=sign.receiveShadow=true
  sign.name='福安宮匾額'
  hall.add(sign)
  templeTrees(hall,ground,base)
}

function scooter(b:InkBatch,x:number,y:number,z:number,tint:string){
  for(const dz of [-.59,.6]){
    b.add(new THREE.CylinderGeometry(.235,.235,.125,14).rotateZ(Math.PI/2),'#34383f',Ink.flat,x,y+.24,z+dz)
    b.add(new THREE.CylinderGeometry(.126,.126,.135,12).rotateZ(Math.PI/2),'#b9c4c4',Ink.flat,x,y+.24,z+dz)
  }
  b.add(new THREE.SphereGeometry(.35,15,8).scale(.74,.79,1.94),tint,Ink.wood,x,y+.51,z-.18)
  b.add(new THREE.SphereGeometry(.26,13,7).scale(.86,.37,2.05),'#6b3f2c',Ink.flat,x,y+.78,z-.19)
  b.add(new THREE.BoxGeometry(.293,.69,.21).rotateX(-.26),tint,Ink.wood,x,y+.65,z+.43)
  b.box('#3a3e42',x,y+1.04,z+.44,.57,.04,.047)
  for(const side of [-1,1])b.add(new THREE.SphereGeometry(.086,9,6).scale(1,.71,.24),'#d8eeee',Ink.flat,x+side*.29,y+1.25,z+.44)
}

/** Worn stone court between the stairs and the road junction. */
function court(b:InkBatch,floor:(x:number,z:number)=>number){
  b.setSeed(.55)
  const rows=26,columns=30
  const at=(i:number,j:number):V3=>{
    const z=-3.1+14*i/rows,left=-5.3+Math.max(0,z)*.155
    const x=left+(11.6-left)*j/columns
    return [x,floor(x,z)+.055,z]
  }
  for(let i=0;i<rows;i++)for(let j=0;j<columns;j++){
    const p=[at(i+1,j),at(i+1,j+1),at(i,j+1),at(i,j)]
    b.quad(p[0],p[1],p[2],p[3],'#e2c9a0',Ink.stone,p.map(v=>[v[0],v[2]] as const))
    if(i===rows-1){
      const [u,v]=p
      const edge=(q:V3,y:number,z:number):V3=>[q[0],q[1]+y,q[2]+z]
      b.quad(edge(u,.09,.13),edge(v,.09,.13),edge(v,.09,-.13),edge(u,.09,-.13),'#f1e3c8',Ink.wood)
      b.quad(edge(u,-.35,.13),edge(v,-.35,.13),edge(v,.09,.13),edge(u,.09,.13),'#d9c7a6',Ink.wood)
    }
  }
}
