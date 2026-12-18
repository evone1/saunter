import {attach,facadeSockets} from '../streaming/pilotSockets'
import doorContract from '../../../data-src/phase04/textures/temple-door-v3-contract.json'
// Phase 04B procedural Minnan-style temple template (regional vocabulary, not a survey of any specific temple).
// Front hall + higher main hall, concave curved roofs with swallowtail ridges, portico columns, painted beams,
// and optional ornaments (ridge finial, ridge dragons, lanterns, incense burner, stone lions, blank plaque frame).
import * as THREE from 'three'
import { Kit, v3 } from './kit'
import { paintings, panel } from './paint'
import { rng } from './seed'
import type { Pt } from './recipe'
import type { BuildInput } from './building'

export function buildTemple(kit:Kit,low:Kit,input:BuildInput){
  const r=input.recipe,t=r.temple!.value,pal=r.palette.value,random=rng(r.seed^0x7e3)
  const painted=paintings.has(kit.style)
  const ring=input.ring
  // frame: f = front (outward of the front edge), s = along the facade
  const fa=ring[t.frontEdge],fb=ring[(t.frontEdge+1)%ring.length]
  const fl=Math.hypot(fb[0]-fa[0],fb[1]-fa[1])
  const s:Pt=[(fb[0]-fa[0])/fl,(fb[1]-fa[1])/fl],f:Pt=[s[1],-s[0]]
  const us=ring.map(p=>p[0]*f[0]+p[1]*f[1]),vs=ring.map(p=>p[0]*s[0]+p[1]*s[1])
  const u0=Math.min(...us),u1=Math.max(...us),w0=Math.min(...vs),w1=Math.max(...vs)
  const cu=(u0+u1)/2,cv=(w0+w1)/2,L=u1-u0,W=w1-w0
  const O:Pt=[f[0]*cu+s[0]*cv,f[1]*cu+s[1]*cv]
  const F=(u:number,v:number,h:number)=>v3(O[0]+f[0]*u+s[0]*v,O[1]+f[1]*u+s[1]*v,h)
  const AX_S=new THREE.Vector3(s[0],0,-s[1]),AX_F=new THREE.Vector3(f[0],0,-f[1])
  const base=input.base,P=t.platformM,floor=base+P,wallH=t.wallHeightM,eave=floor+wallH
  const D=Math.min(t.porticoDepthM,L*.3)
  kit.setFrame(floor,eave,1);low.setFrame(floor,eave,1)
  const wall=pal.wall,accent=pal.accent??'#2f7d6d',roofC=pal.roof,stone='#b9b3a6',gold='#d9a33c',wood=painted?'#cb5843':'#8e3b2f'
  const hl=L/2,hw=W/2
  // --- platform and steps
  kit.box('stone',F(0,0,(input.foundation+floor)/2),AX_S,W+.6,floor-input.foundation,L+.6,stone,'flat')
  for(let i=0;i<3;i++){
    const d=hl+.3+.35*(i+.5),h=floor-(i+1)*P/3
    kit.box('stone',F(d,0,(input.foundation+h)/2+.0),AX_S,W*.55,h-input.foundation+.02,.36,'#c3bdb0','flat')
  }
  // --- hall walls (back, sides) and recessed front wall behind the portico
  const wallSeg=(a:[number,number],b:[number,number],y0:number,y1:number,tint:string,key:'brick'|'plaster'|'stone'='brick')=>
    kit.quad(key,F(a[0],a[1],y0),F(b[0],b[1],y0),F(b[0],b[1],y1),F(a[0],a[1],y1),tint)
  wallSeg([-hl,hw],[-hl,-hw],floor,eave,wall)                       // back (faces -f)
  wallSeg([-hl,-hw],[hl,-hw],floor,eave,wall)                       // side (faces -s)
  wallSeg([hl,hw],[-hl,hw],floor,eave,wall)                         // side (faces +s)
  // side-wall stone dado
  for(const side of [-1,1]){
    const v=side*(hw+.02)
    kit.box('stone',F(0,v,floor+.45),AX_F,L,.9,.06,stone,'flat')
    // carved stone window (blank grille) on each side wall
    const wc=F(-hl*.25,v+side*.02,floor+2.1)
    kit.box('stone',wc,AX_F,1.4,1.4,.08,'#a9a397','flat')
    for(let i=-2;i<=2;i++)kit.box('dark',F(-hl*.25+i*.24,v+side*.05,floor+2.1),AX_F,.08,1.1,.02,'#ffffff','flat')
  }
  // front wall (recessed by D) with three doors
  const fw=hl-D
  const doors=[{c:0,w:Math.min(2.1,W*.3),h:3.0},{c:-W*.31,w:Math.min(1.3,W*.18),h:2.5},{c:W*.31,w:Math.min(1.3,W*.18),h:2.5}]
  const levels=[floor,floor+2.5,floor+3.0,eave]
  for(let i=1;i<levels.length;i++){
    const y0=levels[i-1],y1=levels[i]
    const cut=doors.filter(d=>floor+d.h>y0+1e-3).map(d=>[d.c-d.w/2,d.c+d.w/2]).sort((a,b)=>a[0]-b[0])
    let left=-hw
    for(const [l,rr] of cut){if(l>left)kit.quad('brick',F(fw,left,y0),F(fw,l,y0),F(fw,l,y1),F(fw,left,y1),wall);left=rr}
    if(hw>left)kit.quad('brick',F(fw,left,y0),F(fw,hw,y0),F(fw,hw,y1),F(fw,left,y1),wall)
  }
  // keep the slab between front wall and portico edge
  if(!painted)kit.box('stone',F(fw+.05,0,floor+.4),AX_S,W,.8,.1,stone,'flat')
  for(const d of doors){
    const baked=paintings.get(kit.style)?.near.has('temple-door')
    if(baked){
      const cell=doorContract.doors[d.c===0?'main':'side']
      panel(kit,'temple-door',[F(fw-.15,d.c-d.w/2,floor),F(fw-.15,d.c+d.w/2,floor),
        F(fw-.15,d.c+d.w/2,floor+d.h),F(fw-.15,d.c-d.w/2,floor+d.h)],cell.uv)
    }else kit.quad('wood',F(fw-.15,d.c-d.w/2,floor),F(fw-.15,d.c+d.w/2,floor),F(fw-.15,d.c+d.w/2,floor+d.h),F(fw-.15,d.c-d.w/2,floor+d.h),wood,'flat')
    // reveals
    for(const sd of [-1,1])kit.quad('stone',F(fw,d.c+sd*d.w/2,floor),F(fw-.15,d.c+sd*d.w/2,floor),F(fw-.15,d.c+sd*d.w/2,floor+d.h),F(fw,d.c+sd*d.w/2,floor+d.h),stone,'reveal')
    // stone door frame and gold studs (abstract)
    kit.box('stone',F(fw+.04,d.c,floor+d.h+.12),AX_S,d.w+.4,.24,.1,stone,'flat')
    for(const sd of [-1,1])kit.box('stone',F(fw+.04,d.c+sd*(d.w/2+.1),floor+d.h/2),AX_S,.2,d.h,.1,stone,'flat')
    if(!baked)for(let k=0;k<3;k++)for(const sd of [-1,1])kit.box('ornament',F(fw-.12,d.c+sd*d.w*.22,floor+d.h*(.3+k*.22)),AX_S,.1,.1,.04,gold,'flat')
  }
  // blank plaque frame over the main door (no text generated)
  if(t.ornaments.plaqueFrame){
    kit.box('wood',F(fw+.1,0,floor+3.45),AX_S,1.9,.62,.08,'#1f4f58','flat')
    kit.box('ornament',F(fw+.15,0,floor+3.45),AX_S,1.7,.46,.02,'#2b6874','flat')
    for(const dy of [-.33,.33])kit.box('ornament',F(fw+.12,0,floor+3.45+dy),AX_S,2.0,.06,.1,gold,'flat')
  }
  // --- portico columns (outer pair square stone, inner pair "dragon" columns as spiral relief)
  const colU=hl-.32,colVs=[-hw+.35,-W*.16,W*.16,hw-.35].slice(0,Math.max(2,Math.min(4,t.columns)))
  for(const [i,v] of colVs.entries()){
    const inner=i===1||i===2
    const g=new THREE.CylinderGeometry(inner?.2:.19,inner?.22:.21,wallH,14)
    const m=new THREE.Matrix4().makeTranslation(F(colU,v,floor+wallH/2))
    kit.add('stone',g,m,inner?'#8f9b94':stone,'flat');g.dispose()
    kit.box('stone',F(colU,v,floor+.18),AX_S,.58,.36,.58,'#a59f92','flat')
    kit.box('stone',F(colU,v,eave-.12),AX_S,.5,.24,.5,'#a59f92','flat')
    if(inner){
      const pts:THREE.Vector3[]=[]
      for(let k=0;k<=48;k++){const a=k/48*Math.PI*5.5,y=.35+k/48*(wallH-.8);pts.push(new THREE.Vector3(Math.cos(a)*.26,y,Math.sin(a)*.26))}
      const tube=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),96,.07,6,false)
      const tm=new THREE.Matrix4().makeTranslation(F(colU,v,floor))
      kit.add('ornament',tube,tm,'#7f8f86','flat');tube.dispose()
    }
  }
  // painted beams (彩繪) across the portico and short wing walls at the front corners
  const beamY=eave-.35
  kit.box('wood',F(colU,0,beamY),AX_S,W+.1,.3,.3,accent,'flat')
  kit.box('wood',F(colU,0,beamY-.3),AX_S,W+.1,.18,.26,gold,'flat')
  kit.box('wood',F(colU,0,beamY-.5),AX_S,W+.1,.22,.24,'#2d6a92','flat')
  for(const v of [-hw,hw]){kit.box('brick',F(hl-D/2,v-Math.sign(v)*.12,floor+wallH/2),AX_F,D,wallH,.24,wall);kit.box('stone',F(hl-D/2,v-Math.sign(v)*.12,floor+.45),AX_F,D+.02,.9,.28,stone,'flat')}
  if(painted){
    const edge=hw+.035,face=colU+.156
    panel(kit,'beam',[F(face,-edge,beamY-.15),F(face,edge,beamY-.15),
      F(face,edge,beamY+.15),F(face,-edge,beamY+.15)],[0,0,Math.round(2*edge/(2.15*.3)),1])
    // Lower fascia stays visible beneath the neighbouring pavilion ceiling.
    const fascia=colU+.126
    panel(kit,'beam',[F(fascia,-edge,beamY-.61),F(fascia,edge,beamY-.61),
      F(fascia,edge,beamY-.39),F(fascia,-edge,beamY-.39)],[0,.22,Math.round(2*edge*.56/(2.15*.22)),.78])
  }
  // bracket band under the eaves (斗拱, abstracted)
  for(let v=-hw+.3;v<=hw-.29;v+=.42)kit.box('ornament',F(colU+.05,v,eave-.06),AX_S,.22,.14,.36,((Math.round((v+hw)/.42))%2)?gold:'#b6463a','flat')
  // portico ceiling
  kit.quad('wood',F(hl,-hw,eave),F(hl,hw,eave),F(fw,hw,eave),F(fw,-hw,eave),'#6e2f28','soffit')
  // --- roofs: lower front hall + higher main hall, ridges parallel to the facade
  const over=t.platformM+.45
  const frontRoof={uRidge:hl-D*.9,uFront:hl+over,uBack:hl-D*1.9,eaveY:eave,ridgeY:eave+1.55}
  const mainRoof={uRidge:-hl*.18,uFront:fw-D*.2+.6,uBack:-hl-over,eaveY:eave+.65,ridgeY:eave+.65+Math.max(1.9,(L*.45)*.55)}
  const sweep=.35,upturn=.55,hv=hw+over
  for(const R of [mainRoof,frontRoof]){
    const H=R.ridgeY-R.eaveY
    const N=10,M=14
    for(const side of [1,-1]){
      const uEnd=side>0?R.uFront:R.uBack
      const pt=(i:number,j:number,dy=0)=>{
        const tt=i/N,vv=-hv+2*hv*j/M,a=Math.abs(vv)/hv
        const y=R.ridgeY-H*(2*tt-tt*tt)+sweep*a**3+upturn*tt**3*a**4+dy
        return F(R.uRidge+(uEnd-R.uRidge)*tt,vv,y)
      }
      const pos:number[]=[],under:number[]=[],uv:number[]=[]
      const slope=Array.from({length:M+1},(_,j)=>{
        const distances=[0]
        for(let i=1;i<=N;i++)distances.push(distances[i-1]+pt(i-1,j).distanceTo(pt(i,j)))
        return distances
      })
      for(let i=0;i<N;i++)for(let j=0;j<M;j++){
        const q=[pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)]
        const ord=side>0?[0,3,2,0,2,1]:[0,1,2,0,2,3]
        for(const k of ord){
          pos.push(...q[k].toArray())
          const col=j+Number(k>=2),row=i+Number(k===1||k===2)
          uv.push(2*hv*col/M,-slope[col][row])
        }
        const d=[pt(i,j,-.14),pt(i+1,j,-.14),pt(i+1,j+1,-.14),pt(i,j+1,-.14)]
        for(const k of [...ord].reverse())under.push(...d[k].toArray())
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
      if(painted)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
      kit.add('tile-roof',g,null,roofC,'roof',painted?'keep':'world');g.dispose()
      const gu=new THREE.BufferGeometry();gu.setAttribute('position',new THREE.Float32BufferAttribute(under,3))
      kit.add('wood',gu,null,'#7a3a2e','soffit');gu.dispose()
      // eave edge trim (green glazed edge)
      for(let j=0;j<M;j++){
        const a=pt(N,j,-.07),b=pt(N,j+1,-.07),mid=a.clone().add(b).multiplyScalar(.5),dir=b.clone().sub(a)
        const len=dir.length();dir.normalize()
        const m=new THREE.Matrix4().makeBasis(dir,new THREE.Vector3(0,1,0).sub(dir.clone().multiplyScalar(dir.y)).normalize(),dir.clone().cross(new THREE.Vector3(0,1,0)).normalize()).scale(new THREE.Vector3(len+.02,.12,.12)).setPosition(mid)
        kit.add('ornament',new THREE.BoxGeometry(1,1,1),m,'#2f7d6d','flat')
      }
    }
    // gable walls under the roof at both ends (v = ±hw)
    for(const sv of [-1,1]){
      const pos:number[]=[],steps=12
      for(let k=0;k<steps;k++){
        const ua=R.uBack+(R.uFront-R.uBack)*k/steps,ub=R.uBack+(R.uFront-R.uBack)*(k+1)/steps
        const yAt=(u:number)=>{const side=u>=R.uRidge?R.uFront:R.uBack,tt=Math.min(1,Math.abs(u-R.uRidge)/Math.abs(side-R.uRidge));return R.ridgeY-H*(2*tt-tt*tt)+sweep*(hw/hv)**3-.12}
        const ca=Math.max(-hl,Math.min(hl,ua)),cb=Math.max(-hl,Math.min(hl,ub))
        if(cb-ca<1e-3)continue
        const q=[F(ca,sv*hw,R.eaveY-.6),F(cb,sv*hw,R.eaveY-.6),F(cb,sv*hw,yAt(cb)),F(ca,sv*hw,yAt(ca))]
        const ord=sv<0?[0,1,2,0,2,3]:[0,2,1,0,3,2]
        for(const i of ord)pos.push(...q[i].toArray())
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
      kit.add('brick',g,null,wall);g.dispose()
    }
    // swallowtail ridge: segmented beam following the swept ridge, forked and lifted at both ends
    const sw=t.swallowtailM,segs=28
    const ridgePt=(v:number)=>{
      const a=Math.min(1,Math.abs(v)/hv),ext=Math.max(0,Math.abs(v)-hv)/sw
      return F(R.uRidge,v,R.ridgeY+.16+sweep*a**3+1.25*ext*ext)
    }
    for(let k=0;k<segs;k++){
      const va=-hv-sw+2*(hv+sw)*k/segs,vb=-hv-sw+2*(hv+sw)*(k+1)/segs
      const a=ridgePt(va),b=ridgePt(vb),dir=b.clone().sub(a),len=dir.length();dir.normalize()
      const end=Math.abs((va+vb)/2)>hv
      if(painted&&R===mainRoof&&end)continue
      const up=new THREE.Vector3(0,1,0).sub(dir.clone().multiplyScalar(dir.y)).normalize(),side=dir.clone().cross(up).normalize()
      const m=new THREE.Matrix4().makeBasis(dir,up,side).scale(new THREE.Vector3(len+.03,end?.22:.34,end?.16:.3)).setPosition(a.clone().add(b).multiplyScalar(.5))
      const bx=new THREE.BoxGeometry(1,1,1)
      if(end){ // forked tail: two splayed prongs
        for(const sd of [-1,1]){const mm=m.clone().premultiply(new THREE.Matrix4().makeTranslation(AX_F.clone().multiplyScalar(sd*.09)));kit.add('ornament',bx,mm,'#e6e1d4','flat')}
      }else kit.add('ornament',bx,m,'#e6e1d4','flat')
      // colourful ridge band
      if(!end){const mm=m.clone().scale(new THREE.Vector3(1,.35,1.08));kit.add('ornament',bx,mm,k%3===0?gold:accent,'flat')}
      bx.dispose()
    }
    // ridge ornaments on the main hall only
    if(R===mainRoof){
      if(painted){
        // Regional motif, inset into the solid ridge so the alpha padding sits below its crown.
        const width=2*hv,height=width*.31,y=R.ridgeY+.30-height*.025
        panel(kit,'ridge',[F(R.uRidge,-width/2,y),F(R.uRidge,width/2,y),
          F(R.uRidge,width/2,y+height),F(R.uRidge,-width/2,y+height)])
      }else if(t.ornaments.ridgeFinial){
        const prof=[[0,0],[.28,.05],[.34,.25],[.2,.45],[.32,.7],[.18,1.0],[.08,1.25],[0,1.35]].map(([x,y])=>new THREE.Vector2(x,y))
        const lathe=new THREE.LatheGeometry(prof,12)
        kit.add('ornament',lathe,new THREE.Matrix4().makeTranslation(F(R.uRidge,0,R.ridgeY+.32)),gold,'flat');lathe.dispose()
      }
      if(t.ornaments.ridgeDragons)for(const sd of [-1,1]){
        const pts:THREE.Vector3[]=[]
        for(let k=0;k<=20;k++){
          const q=k/20,v=sd*(hw*.85-q*(hw*.65)),y=R.ridgeY+.45+Math.sin(q*Math.PI*2.2)*.22+q*.35
          pts.push(F(R.uRidge+Math.sin(q*Math.PI*3)*.08,v,y))
        }
        const tube=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),40,.1,6,false)
        kit.add('ornament',tube,null,sd>0?'#2f7d6d':'#2d6a92','flat');tube.dispose()
        const head=new THREE.SphereGeometry(.17,8,6);kit.add('ornament',head,new THREE.Matrix4().makeTranslation(pts[20]),gold,'flat');head.dispose()
      }
    }
  }
  // --- lanterns along the front eave (red, festive; vary with season, so regional template)
  if(t.ornaments.lanterns){
    const n=Math.max(2,colVs.length-1)
    for(let i=0;i<n;i++){
      const v=(colVs[i]+colVs[i+1])/2
      const g=new THREE.SphereGeometry(.24,10,8)
      const m=new THREE.Matrix4().makeTranslation(F(colU+.05,v,beamY-1.05)).scale(new THREE.Vector3(1,1.35,1))
      kit.add('ornament',g,m,'#d23a2c','flat');g.dispose()
      for(const dy of [-.33,.33])kit.box('ornament',F(colU+.05,v,beamY-1.05+dy),AX_S,.2,.06,.2,gold,'flat')
      kit.box('metal',F(colU+.05,v,beamY-.62),AX_S,.02,.3,.02,'#333333','flat')
    }
  }
  // --- incense burner (天公爐) in front of the steps
  if(facadeSockets.has(kit)){
    // Place on the solid portico slab, behind the column line, outside all door corridors.
    const u=fw+D*.46
    const side=[-1,1].map(sign=>sign*(hw-.78)).filter(v=>D>=1.65&&
      doors.every(d=>Math.abs(d.c-v)>d.w/2+.65)&&colVs.every(c=>Math.hypot(colU-u,c-v)>1.05))
    if(side.length&&t.ornaments.incenseBurner){
      const v=side[0]
      if(!attach(kit,'incense-burner-v2',F(u,v,floor+.47),AX_S)){
        const bowl=new THREE.CylinderGeometry(.29,.19,.32,12)
        kit.add('metal',bowl,new THREE.Matrix4().makeTranslation(F(u,v,floor+.63)),'#60483b','flat')
        bowl.dispose()
      }
      kit.box('stone',F(u,v,floor+.235),AX_S,.83,.47,.72,stone,'flat')
    }
    if(side.length===2)attach(kit,'offering-table-v2',F(u,side[1],floor),AX_S)
  }else if(t.ornaments.incenseBurner){
    const prof=[[0,0],[.42,0],[.46,.12],[.3,.2],[.38,.32],[.55,.5],[.6,.78],[.5,.9],[.56,.96],[.4,1.0],[0,1.0]].map(([x,y])=>new THREE.Vector2(x,y))
    const lathe=new THREE.LatheGeometry(prof,16)
    const pos=F(hl+2.6,0,base)
    kit.add('ornament',lathe,new THREE.Matrix4().makeTranslation(pos.x,pos.y+.4,pos.z).scale(new THREE.Vector3(1,1,1)),'#5a4c3e','flat');lathe.dispose()
    for(let k=0;k<3;k++){const a=k*Math.PI*2/3;kit.box('ornament',new THREE.Vector3(pos.x+Math.cos(a)*.35,pos.y+.2,pos.z+Math.sin(a)*.35),AX_S,.1,.4,.1,'#4a3f34','flat')}
    for(const sd of [-1,1])kit.box('ornament',F(hl+2.6,sd*.5,base+1.5),AX_S,.08,.3,.22,'#5a4c3e','flat')
  }
  // --- stone lions (simplified forms)
  if(t.ornaments.stoneLions)for(const sd of [-1,1]){
    const p=F(hl+.55,sd*(W*.36),floor)
    kit.box('stone',p.clone().setY(floor+.3),AX_S,.6,.6,.7,'#9c978c','flat')
    const body=new THREE.SphereGeometry(.3,10,8)
    kit.add('stone',body,new THREE.Matrix4().makeTranslation(p.x,floor+.85,p.z).scale(new THREE.Vector3(1,1.1,1.2)),'#aaa59a','flat')
    kit.add('stone',body,new THREE.Matrix4().makeTranslation(F(hl+.75,sd*(W*.36),floor+1.25)).scale(new THREE.Vector3(.8,.8,.8)),'#aaa59a','flat')
    body.dispose()
  }
  // --- low detail
  for(const [a,b] of [[[-hl,hw],[-hl,-hw]],[[-hl,-hw],[hl,-hw]],[[hl,-hw],[hl,hw]],[[hl,hw],[-hl,hw]]] as [number,number][][])
    low.quad('brick',F(a[0],a[1],input.foundation),F(b[0],b[1],input.foundation),F(b[0],b[1],eave),F(a[0],a[1],eave),wall)
  low.polygon('tile-roof',ring,mainRoof.ridgeY-.8,roofC)
  void random
  return {top:mainRoof.ridgeY}
}
