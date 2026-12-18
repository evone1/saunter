import {attach,libraries,bracket,facadeSockets} from '../streaming/pilotSockets'
// Phase 04B modular building generator (townhouse / shophouse / guesthouse / bungalow / shed / open shelter).
// Geometry follows the GIS footprint exactly; all appearance choices come from the BuildingRecipe.
import * as THREE from 'three'
import { parts, reduced, frameEnds } from './levels'
import { pickWindow, moduleQuads, type LodTrimContract } from '../streaming/trimContract'
import finalContract from '../../../data-src/phase04/textures/lod-trim-contract-v3.json'
import v2 from '../../../data-src/phase04/textures/lod-trim-contract-v2.json'
import schema from '../../../data-src/phase04/textures/lod-trim-contract-v1.json'
import { paintings, panel } from './paint'
import { Kit, v3, type MatKey } from './kit'
import { rng, type Random } from './seed'
import { obb, type Pt } from './recipe'
import type { BuildingRecipe } from './types'

export type Hole={l:number;r:number;b:number;t:number;kind:'window'|'door'|'shutter'|'glazing'|'open'|'balcony-door';grille?:boolean;open?:number}
type Edge={a:Pt;b:Pt;len:number;dir:Pt;out:Pt;index:number}

const trims=schema as unknown as LodTrimContract
const currentWindow=new Map(finalContract.atlases.window.cells.map(c=>[c.id,c]))
const glassOrder=finalContract.atlases.window.glazingRule.order
const FINISH:Record<string,MatKey>={plaster:'plaster',tile:'tile',brick:'brick',concrete:'concrete',metal:'metal-wall'}
const edgesOf=(ring:Pt[]):Edge[]=>ring.map((a,i)=>{
  const b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1])||1e-6
  const dir:Pt=[(b[0]-a[0])/len,(b[1]-a[1])/len]
  return {a,b,len,dir,out:[dir[1],-dir[0]],index:i}
})
const along=(e:Edge,u:number,outward=0):Pt=>[e.a[0]+e.dir[0]*u+e.out[0]*outward,e.a[1]+e.dir[1]*u+e.out[1]*outward]
const axis3=(e:Edge)=>new THREE.Vector3(e.dir[0],0,-e.dir[1])
const shade=(hex:string,f:number)=>new THREE.Color(hex).multiplyScalar(f)

/** Wall quad strip with rectangular holes, in edge-local (u along edge, y absolute). */
export function wallWithHoles(kit:Kit,key:MatKey,e:Edge,y0:number,y1:number,holes:Hole[],tint:string,offset=0){
  const levels=[...new Set([y0,y1,...holes.flatMap(h=>[h.b,h.t]).filter(y=>y>y0&&y<y1)])].sort((p,q)=>p-q)
  const P=(u:number,y:number)=>{const p=along(e,u,offset);return v3(p[0],p[1],y)}
  for(let i=1;i<levels.length;i++){
    const b=levels[i-1],t=levels[i]
    const cut=holes.filter(h=>h.b<t-1e-4&&h.t>b+1e-4).sort((p,q)=>p.l-q.l)
    let left=0
    const q=(l:number,r:number)=>{if(r-l>.004&&t-b>.004)kit.quad(key,P(l,b),P(r,b),P(r,t),P(l,t),tint)}
    for(const h of cut){q(left,h.l);left=Math.max(left,h.r)}
    q(left,e.len)
  }
}

/** Fill one opening: reveals, frame, glass / door / shutter, sill, optional grille. */
function fillHole(kit:Kit,e:Edge,h:Hole,r:Recipe,random:Random,offset=0){
  const pal=r.palette.value, depth=h.kind==='open'?0:facadeSockets.has(kit)?.29:.2
  const P=(u:number,y:number,o:number)=>{const p=along(e,u,offset+o);return v3(p[0],p[1],y)}
  // reveals (inward)
  const rev=pal.trim
  kit.quad('plaster',P(h.l,h.b,0),P(h.l,h.b,-depth),P(h.l,h.t,-depth),P(h.l,h.t,0),rev,'reveal')
  kit.quad('plaster',P(h.r,h.b,-depth),P(h.r,h.b,0),P(h.r,h.t,0),P(h.r,h.t,-depth),rev,'reveal')
  kit.quad('plaster',P(h.l,h.t,0),P(h.l,h.t,-depth),P(h.r,h.t,-depth),P(h.r,h.t,0),rev,'reveal')
  if(h.b>0)kit.quad('plaster',P(h.r,h.b,0),P(h.r,h.b,-depth),P(h.l,h.b,-depth),P(h.l,h.b,0),rev,'reveal')
  const w=h.r-h.l,ht=h.t-h.b,mid=(h.l+h.r)/2,ax=axis3(e)
  const center=(u:number,y:number,o:number)=>P(u,y,o)
  const inner=-depth+.04
  if(facadeSockets.get(kit)?.has('window-frame-v1')&&h.kind!=='open'){
    const edge=pal.trim
    const foot=h.kind==='window'?h.b-.04:h.b+.04
    kit.box('metal',P(mid,h.t+.05,.066),ax,w+.23,.10,.22,edge,'flat')
    for(const l of [h.l-.038,h.r+.038])
      kit.box('metal',P(l,(foot+h.t)/2,.027),ax,.076,h.t-foot,.074,'#ae9c84','flat')
    const awning=w<=.901?'rain-awning-v2-1200':'rain-awning-v2-2000'
    if(h.kind==='window'&&!(w<=1.7&&h.l>.32&&e.len-h.r>.32&&attach(parts.get(kit)?.close??kit,awning,P(mid,h.t+.20,0),ax)))kit.box('metal',P(mid,h.t+.14,.20),ax,w+.33,.046,.48,'#62837c','flat')
  }
  if(h.kind==='window'||h.kind==='glazing'||h.kind==='balcony-door'){
    const split=parts.get(kit)
    const current=paintings.get(kit.style)?.near.has('window-v2')
    const glassIndex=(i:number)=>Math.abs(Math.round(e.a[0]*7+e.a[1]*13+mid*5+h.b*3)+i)
    const pane=(l:number,r:number,uv:number[])=>{
      panel(split!.mid,'window-framed',[P(l,h.b,inner),P(r,h.b,inner),P(r,h.t,inner),P(l,h.t,inner)],uv)
    }
    if(split&&current&&h.kind==='glazing'&&w>=2.3){
      // Only the two approved modules. Fit the original opening without
      // changing the footprint, near glazing or door collision.
      const bay=currentWindow.get('sf-bay')!,door=currentWindow.get('sf-door')!
      const n=Math.max(1,Math.round((w-door.moduleM[0])/bay.moduleM[0]))
      const step=w*bay.moduleM[0]/(n*bay.moduleM[0]+door.moduleM[0])
      for(let i=0;i<n;i++)pane(h.l+i*step,h.l+(i+1)*step,bay.uv)
      pane(h.l+n*step,h.r,door.uv)
      kit=split.close
    }else if(split&&h.kind==='window'){
      const choice=pickWindow(trims,r.typology.value,w,ht,h.grille?'vbar':'none',(r.seed>>>0)/4294967296)
      if(choice&&(!h.grille||choice.cell.id.endsWith('-vbar'))){
        // Keep v1's typology selection. IDs migrate, UV rectangles do not.
        // Bronze is a regional style inference, never a surveyed attribute.
        const bronze=current&&w/ht>.87&&w/ht<1.3&&(r.seed>>>0)%7===0
        const type=bronze?'bronze-4pane'+(h.grille?'-vbar':''):choice.cell.id
        const n=current?Math.max(1,Math.round(w/ht)):choice.modules
        for(let j=0;j<n;j++){
          const glass=glassOrder[glassIndex(j)%glassOrder.length]
          const cell=current?(currentWindow.get(type+'--'+glass)??currentWindow.get(type)!):choice.cell
          pane(h.l+j*w/n,h.l+(j+1)*w/n,cell.uv)
        }
        kit=split.close
      }
    }
    const frameId=Math.abs(w-.9)<.01?'0912':Math.abs(w-1.5)<.01?'1514':Math.abs(w-1.8)<.01?'1814':''
    const modular=h.kind==='window'&&frameId&&Math.abs(ht-(frameId==='0912'?1.2:1.4))<.055&&
      attach(kit,'window-frame-v1-'+frameId,P(mid,h.b+(ht-(frameId==='0912'?1.2:1.4))/2,inner+.06),ax)
    if(!modular){
    const windows=paintings.get(kit.style)?.windows
    const cells=windows?Object.values(windows).filter(c=>c.mode==='glazing'):[]
    if(h.kind==='window'&&cells.length){
      const count=Math.max(1,Math.round(w/ht))
      for(let i=0;i<count;i++){
        const l=h.l+w*i/count,r=h.l+w*(i+1)/count
        const cell=cells[glassIndex(i)%cells.length]
        panel(kit,'window',[P(l,h.b,inner),P(r,h.b,inner),P(r,h.t,inner),P(l,h.t,inner)],cell.uv)
      }
      kit.box('trim',center(mid,h.b-.035,.045),ax,w+.14,.07,.18,pal.trim,'flat')
    }else kit.quad('glass',P(h.l,h.b,inner),P(h.r,h.b,inner),P(h.r,h.t,inner),P(h.l,h.t,inner),'#ffffff','flat',true)
    const frame=h.kind==='glazing'?'#5e6b70':pal.trim==='#faf7ef'&&random()<.5?'#8d979a':'#dcd8cc'
    const t=paintings.has(kit.style)?.045:.06
    if(reduced.has(kit))frameEnds.add(kit)
    kit.box('metal',center(mid,h.t-t/2,inner+.03),ax,w,t,.06,frame,'flat')
    kit.box('metal',center(mid,h.b+t/2,inner+.03),ax,w,t,.06,frame,'flat')
    kit.box('metal',center(h.l+t/2,(h.b+h.t)/2,inner+.03),ax,t,ht,.06,frame,'flat')
    kit.box('metal',center(h.r-t/2,(h.b+h.t)/2,inner+.03),ax,t,ht,.06,frame,'flat')
    const panes=Math.max(1,Math.round(w/(h.kind==='glazing'?1.2:.75)))
    for(let i=1;i<panes;i++)kit.box('metal',center(h.l+w*i/panes,(h.b+h.t)/2,inner+.03),ax,.045,ht,.05,frame,'flat')
    frameEnds.delete(kit)
    if(h.kind==='window'){
      kit.box('trim',center(mid,h.b-.04,.04),ax,w+.16,.08,.16,pal.trim,'flat') // sill
      if(ht>1.1&&random()<.5)kit.box('metal',center(mid,h.b+ht*.55,inner+.03),ax,w,.04,.05,frame,'flat') // transom
    }
    }else{
      if(pal.trim==='#faf7ef')random()
      if(ht>1.1)random()
    }
    if(h.grille){
      const g='#4d5759',bars=Math.max(3,Math.round(w/.13))
      kit.box('metal',center(mid,h.t-.03,.08),ax,w+.1,.04,.04,g,'flat')
      kit.box('metal',center(mid,h.b+.03,.08),ax,w+.1,.04,.04,g,'flat')
      kit.box('metal',center(mid,(h.b+h.t)/2,.08),ax,w+.1,.03,.03,g,'flat')
      for(let i=0;i<=bars;i++)kit.box('metal',center(h.l+w*i/bars,(h.b+h.t)/2,.08),ax,.022,ht,.022,g,'flat')
      for(const s of [-1,1])kit.box('metal',center(mid+s*(w/2+.02),(h.b+h.t)/2,.04),ax,.03,ht,.1,g,'flat')
    }
  }else if(h.kind==='door'){
    kit.quad('wood',P(h.l,h.b,inner),P(h.r,h.b,inner),P(h.r,h.t,inner),P(h.l,h.t,inner),pal.door,'flat')
    const leaves=w>1.3?2:1
    for(let i=0;i<leaves;i++){
      const l=h.l+w*i/leaves+.12,rr=h.l+w*(i+1)/leaves-.12
      kit.box('wood',center((l+rr)/2,h.b+ht*.62,inner+.02),ax,rr-l,ht*.42,.03,shade(pal.door,.86),'flat')
      kit.box('wood',center((l+rr)/2,h.b+ht*.22,inner+.02),ax,rr-l,ht*.26,.03,shade(pal.door,.86),'flat')
    }
    kit.box('stone',center(mid,h.b-.06,.18),ax,w+.3,.14,.42,'#bdb7ab','flat') // step
  }else if(h.kind==='shutter'){
    const painted=paintings.has(kit.style)
    const open=h.open??0, sb=h.b+ht*open
    if(open>0)kit.quad('dark',P(h.l,h.b,-.9),P(h.r,h.b,-.9),P(h.r,sb,-.9),P(h.l,sb,-.9),'#ffffff','flat')
    kit.quad('metal',P(h.l,sb,inner),P(h.r,sb,inner),P(h.r,h.t,inner),P(h.l,h.t,inner),pal.shutter,'flat')
    for(let y=sb+.18;y<h.t-.05;y+=painted?.16:.24)kit.box('metal',center(mid,y,inner+.015),ax,w,painted?.018:.03,.03,shade(pal.shutter,.82),'flat')
    kit.box('metal',center(mid,h.t-.18,inner+.08),ax,w+.12,.36,.2,shade(pal.shutter,.9),'flat') // roller box
    kit.box('metal',center(mid,sb+.03,inner+.03),ax,w,.06,.05,shade(pal.shutter,.7),'flat')
  }else if(h.kind==='open'){
    kit.quad('dark',P(h.l,h.b,-.7),P(h.r,h.b,-.7),P(h.r,h.t,-.7),P(h.l,h.t,-.7),'#ffffff','flat')
  }
}

type Recipe=BuildingRecipe
export type BuildInput={ring:Pt[];base:number;foundation:number;recipe:Recipe;party:boolean[]}

function planOpenings(e:Edge,role:'front'|'side'|'party',storey:number,y0:number,y1:number,r:Recipe,random:Random,balconyHere:boolean,arcadeGround:boolean):Hole[]{
  const holes:Hole[]=[],L=e.len
  if(role==='party'||L<1.6)return holes
  const grille=r.grilles.value&&storey<=1
  if(role==='front'&&storey===0){
    const gf=r.groundFloor.value
    const door=(c:number,w=1.0)=>holes.push({l:c-w/2,r:c+w/2,b:y0+.18,t:y0+.18+2.2,kind:'door'})
    if(gf==='shop-shutter'||gf==='garage-shutter'){
      const w=Math.min(gf==='garage-shutter'?3.0:5.4,L-1.1)
      const c=gf==='garage-shutter'&&L>4.6?w/2+.5:L/2
      if(w>1.6)holes.push({l:c-w/2,r:c+w/2,b:y0+.12,t:Math.min(y1-.55,y0+2.9),kind:'shutter',open:random()<.55?.25+random()*.55:0})
      if(gf==='garage-shutter'&&L-(c+w/2)>1.5)door(c+w/2+.85,.9)
    }else if(gf==='shop-glazing'){
      const w=Math.min(L-1.0,6.5)
      holes.push({l:L/2-w/2,r:L/2+w/2,b:y0+.12,t:Math.min(y1-.5,y0+2.85),kind:'glazing'})
    }else if(gf==='residential'){
      const c=L>3.4?L*(random()<.5?.3:.7):L/2
      door(c,L>4?1.25:.95)
      if(L>3.4){const wc=c<L/2?Math.min(L-1.1,c+2.0):Math.max(1.1,c-2.0);holes.push({l:wc-.75,r:wc+.75,b:y0+.95,t:y0+2.35,kind:'window',grille})}
    }else if(gf==='open'){
      holes.push({l:.4,r:L-.4,b:y0,t:y1-.4,kind:'open'})
    }
    void arcadeGround
    return holes
  }
  const bays=Math.max(1,Math.round(L/(role==='front'?3.3:4.6)))
  const bay=L/bays
  for(let i=0;i<bays;i++){
    const c=bay*(i+.5)
    if(role==='side'&&random()>.62)continue
    if(role==='front'&&balconyHere&&(bays===1||i===Math.floor(bays/2))){
      const w=Math.min(bay-.5,random()<.5?1.8:2.4)
      if(w>.8)holes.push({l:c-w/2,r:c+w/2,b:y0+.06,t:Math.min(y1-.45,y0+2.35),kind:'balcony-door'})
      continue
    }
    const w=Math.min(bay-.6,role==='front'?(random()<.4?1.5:1.8):(random()<.5?.9:1.2))
    const h=role==='front'?1.45:1.15
    if(w>.55)holes.push({l:c-w/2,r:c+w/2,b:y0+.95,t:Math.min(y1-.35,y0+.95+h),kind:'window',grille:grille&&random()<.8})
  }
  return holes
}

function insetEdge(ring:Pt[],index:number,d:number):Pt[]{
  const e=edgesOf(ring)[index]
  return ring.map((p,i)=>i===index||i===(index+1)%ring.length?[p[0]-e.out[0]*d,p[1]-e.out[1]*d] as Pt:p)
}

/** Simple pitched roof on the footprint's oriented box. */
function pitchedRoof(kit:Kit,ring:Pt[],top:number,kind:string,roofKey:MatKey,roofTint:string,wallKey:MatKey,wallTint:string,random:Random,ceiling?:{key:MatKey;tint:string}){
  const box=obb(ring),over=.45
  const hl=box.length/2+over,hw=box.width/2+over
  const slope=Math.tan(THREE.MathUtils.degToRad(kind.startsWith('shed')?12:kind.includes('metal')?16:24))
  const C=(u:number,v:number,h:number)=>v3(box.center[0]+box.axis[0]*u+box.cross[0]*v,box.center[1]+box.axis[1]*u+box.cross[1]*v,h)
  const rise=hw*slope, y=top-over*slope*.6
  const thick=.12
  if(kind.startsWith('shed')){
    const high=y+2*hw*slope
    kit.quad(roofKey,C(-hl,-hw,y),C(hl,-hw,y),C(hl,hw,high),C(-hl,hw,high),roofTint,'roof')
    kit.quad(roofKey,C(-hl,hw,high-thick),C(hl,hw,high-thick),C(hl,-hw,y-thick),C(-hl,-hw,y-thick),shade(roofTint,.7),'soffit')
    for(const s of [-1,1]){
      const u=s*(box.length/2)
      const tri=new THREE.BufferGeometry()
      const pts=s>0?[C(u,-box.width/2,top),C(u,box.width/2,top),C(u,box.width/2,top+box.width*slope)]:[C(u,box.width/2,top),C(u,-box.width/2,top),C(u,box.width/2,top+box.width*slope)]
      tri.setAttribute('position',new THREE.Float32BufferAttribute(pts.flatMap(p=>p.toArray()),3))
      kit.add(wallKey,tri,null,wallTint);tri.dispose()
    }
    kit.quad(wallKey,C(box.length/2,box.width/2,top),C(-box.length/2,box.width/2,top),C(-box.length/2,box.width/2,top+box.width*slope),C(box.length/2,box.width/2,top+box.width*slope),wallTint)
    return
  }
  const ridge=y+rise
  if(kind.startsWith('hipped')){
    const hr=Math.max(0,hl-hw)
    kit.quad(roofKey,C(-hl,-hw,y),C(hl,-hw,y),C(hr,0,ridge),C(-hr,0,ridge),roofTint,'roof')
    kit.quad(roofKey,C(hl,hw,y),C(-hl,hw,y),C(-hr,0,ridge),C(hr,0,ridge),roofTint,'roof')
    const t1=new THREE.BufferGeometry()
    t1.setAttribute('position',new THREE.Float32BufferAttribute([...C(hl,-hw,y).toArray(),...C(hl,hw,y).toArray(),...C(hr,0,ridge).toArray(),
      ...C(-hl,hw,y).toArray(),...C(-hl,-hw,y).toArray(),...C(-hr,0,ridge).toArray()],3))
    kit.add(roofKey,t1,null,roofTint,'roof');t1.dispose()
  }else{
    kit.quad(roofKey,C(-hl,-hw,y),C(hl,-hw,y),C(hl,0,ridge),C(-hl,0,ridge),roofTint,'roof')
    kit.quad(roofKey,C(hl,hw,y),C(-hl,hw,y),C(-hl,0,ridge),C(hl,0,ridge),roofTint,'roof')
    // gable walls
    for(const s of [-1,1]){
      const u=s*box.length/2,g=new THREE.BufferGeometry()
      const p=s>0?[C(u,-box.width/2,top),C(u,box.width/2,top),C(u,0,ridge-.05)]:[C(u,box.width/2,top),C(u,-box.width/2,top),C(u,0,ridge-.05)]
      g.setAttribute('position',new THREE.Float32BufferAttribute(p.flatMap(q=>q.toArray()),3))
      kit.add(wallKey,g,null,wallTint);g.dispose()
      if(!ceiling||!paintings.has(kit.style))kit.quad(roofKey,C(u*(hl/(box.length/2)),-hw,y-thick),C(u*(hl/(box.length/2)),0,ridge-thick),C(u*(hl/(box.length/2)),0,ridge),C(u*(hl/(box.length/2)),-hw,y),shade(roofTint,.8),'flat')
    }
  }
  // soffit under the eaves; open pavilions get a sloped, light ceiling instead of a flat dark plane
  if(ceiling&&!kind.startsWith('hipped')){
    kit.quad(ceiling.key,C(hl,0,ridge-thick),C(hl,-hw,y-thick),C(-hl,-hw,y-thick),C(-hl,0,ridge-thick),ceiling.tint,'flat')
    kit.quad(ceiling.key,C(-hl,0,ridge-thick),C(-hl,hw,y-thick),C(hl,hw,y-thick),C(hl,0,ridge-thick),ceiling.tint,'flat')
  }else kit.quad(roofKey,C(-hl,hw,y-thick),C(hl,hw,y-thick),C(hl,-hw,y-thick),C(-hl,-hw,y-thick),shade(roofTint,.62),'soffit')
  const ax=new THREE.Vector3(box.axis[0],0,-box.axis[1])
  kit.box(roofKey,C(0,0,ridge+.06),ax,2*(kind.startsWith('hipped')?Math.max(.4,hl-hw):hl)+.1,.16,.26,shade(roofTint,.82),'roof')
  if(paintings.has(kit.style)&&roofKey==='tile-roof'){
    for(const side of [-1,1]){
      kit.box('ornament',C(0,side*hw,y-.055),ax,2*hl+.04,.15,.12,ceiling?'#45817a':'#995841','flat')
      if(ceiling){
        const end=side*hl
        for(const v of [-hw,hw])kit.quad('ornament',C(end,v,y),C(end,0,ridge),C(end,0,ridge-thick),C(end,v,y-thick),'#53847a','flat')
      }
    }
  }
  // tile courses as subtle ridges (tile roofs only)
  if(roofKey==='tile-roof'&&!paintings.has(kit.style))for(let v=.5;v<hw-.2;v+=.62)for(const s of [-1,1])
    kit.box('tile-roof',C(0,s*v,y+(hw-v)*slope+.03),ax,2*hl-.1,.05,.07,shade(roofTint,.9),'roof')
  void random
}

export function buildTownhouse(kit:Kit,low:Kit,input:BuildInput){
  const r=input.recipe,random=rng(r.seed^0x5a17),pal=r.palette.value
  const ring=input.ring,S=r.storeys.value,gH=r.groundStoreyHeightM.value,sH=r.storeyHeightM.value
  const shed=r.module==='shed'
  const top=input.base+(shed?Math.max(3.4,gH):gH+(S-1)*sH)
  const jitter=1+(random()-.5)*2*kit.style.shading.perBuildingJitter
  kit.setFrame(input.base,top,jitter);low.setFrame(input.base,top,jitter)
  const split=parts.get(kit)
  split?.close.setFrame(input.base,top,jitter);split?.mid.setFrame(input.base,top,jitter)
  const key=FINISH[r.wallFinish.value]??'plaster'
  const front=r.frontEdge.value
  const arcade=r.arcade.value&&front!==null?r.arcade.value.depthM:0
  const ground=arcade?insetEdge(ring,front!,arcade):ring
  const E=edgesOf(ring),G=edgesOf(ground)
  const role=(i:number)=>i===front?'front':input.party[i]?'party':'side'
  const balconies=new Set(r.balconies.value?.storeys??[])
  // --- low-detail massing (overview / far)
  for(const e of E)low.quad(key,v3(e.a[0],e.a[1],input.foundation),v3(e.b[0],e.b[1],input.foundation),v3(e.b[0],e.b[1],top),v3(e.a[0],e.a[1],top),pal.wall)
  low.polygon(r.roof.value.includes('tile')?'tile-roof':'concrete',ring,top+(r.roof.value.startsWith('flat')?.9:.2),r.roof.value.includes('tile')?pal.roof:'#cfcac0')
  // --- storeys
  for(let s=0;s<S;s++){
    const y0=s===0?input.foundation:input.base+gH+(s-1)*sH, y1=s===0?input.base+gH:Math.min(top,input.base+gH+s*sH)
    const edges=s===0?G:E
    for(const e of edges){
      const rl=role(e.index)
      const holes=planOpenings(e,rl,s,s===0?input.base:y0,y1,r,random,balconies.has(s),!!arcade)
      const extra:Hole[]=[]
      if(s===0&&rl==='front'&&!input.party[e.index]&&facadeSockets.get(kit)?.has('window-frame-v1')&&e.len>7){
        for(let u=1.65;u<e.len-1.3;u+=3.0){
          if(!holes.some(h=>h.l<u+1.03&&h.r>u-1.03)){
            const h:Hole={l:u-.75,r:u+.75,b:input.base+.9,t:input.base+2.3,kind:'window',grille:true}
            extra.push(h);holes.push(h)
          }
        }
      }
      if(rl==='front'&&facadeSockets.get(kit)?.has('eave-trim-v1')){
        const p=along(e,e.len/2,.13)
        const lib=libraries.get(kit),count=Math.floor(e.len-.6)
        if(count>0&&['head','mid','tail'].every(t=>lib?.['eave-trim-v1-'+t])){
          let at=(e.len-count-.6)/2
          for(let j=-1;j<=count;j++){
            const part=j<0?'head':j===count?'tail':'mid'
            attach(kit,'eave-trim-v1-'+part,v3(...along(e,at,0),y1-.22),axis3(e))
            at+=part==='mid'?1:.3
          }
        }else kit.box('metal',v3(...p,y1-.15),axis3(e),e.len,.11,.31,pal.trim,'flat')
        kit.box('metal',v3(...p,y1-.24),axis3(e),e.len,.055,.27,'#846f5e','flat')
      }
      wallWithHoles(kit,key,e,y0,y1,holes,pal.wall)
      for(const h of holes)fillHole(kit,e,h,r,extra.includes(h)?rng(r.seed+Math.round(h.l*100)):random)
      // pipes and AC on side walls
      if(rl==='side'&&s===S-1&&r.pipes.value&&e.len>2&&random()<.5){
        const u=random()<.5?.25:e.len-.25,p=along(e,u,.12),g=new THREE.CylinderGeometry(.05,.05,top-input.base,6)
        kit.add('metal',g,new THREE.Matrix4().makeTranslation(p[0],(top+input.base)/2,-p[1]),'#9aa3a3','flat');g.dispose()
      }
    }
  }
  // --- floor bands, plinth, parapet
  for(let s=1;s<S;s++){
    const y=input.base+gH+(s-1)*sH
    for(const e of E)if(role(e.index)!=='party'||s>0){const m=along(e,e.len/2,.05);kit.box('trim',v3(m[0],m[1],y),axis3(e),e.len+.1,.17,.14,pal.trim,'flat')}
  }
  if(!shed)for(const e of G){const m=along(e,e.len/2,.03);kit.box('stone',v3(m[0],m[1],(input.foundation+input.base+.38)/2),axis3(e),e.len+.06,input.base+.38-input.foundation,.08,pal.plinth,'flat')}
  // --- arcade (騎樓)
  if(arcade&&front!==null){
    const e=E[front],g=G[front]
    const y=input.base+gH
    const cols=Math.max(2,Math.round(e.len/3.6)+1)
    for(let i=0;i<cols;i++){
      const u=.24+(e.len-.48)*i/(cols-1),p=along(e,u,-.24)
      kit.box(key,v3(p[0],p[1],(input.foundation+y)/2),axis3(e),.48,y-input.foundation,.48,pal.wall)
      kit.box('stone',v3(p[0],p[1],input.base+.2),axis3(e),.56,.4,.56,pal.plinth,'flat')
    }
    const corners=[g.b,g.a,e.a,e.b] as Pt[]
    kit.quad('plaster',v3(e.a[0],e.a[1],y),v3(e.b[0],e.b[1],y),v3(g.b[0],g.b[1],y),v3(g.a[0],g.a[1],y),shade(pal.wall,.9),'soffit')
    kit.polygon('tile',corners,input.base+.13,'#cdbfa8')
    const m=along(e,e.len/2,-.02);kit.box('stone',v3(m[0],m[1],(input.foundation+input.base+.13)/2),axis3(e),e.len,input.base+.13-input.foundation,.06,pal.plinth,'flat')
    // beam over the arcade
    const bm=along(e,e.len/2,-.15);kit.box(key,v3(bm[0],bm[1],y-.25),axis3(e),e.len,.5,.3,pal.wall)
  }
  // --- balconies
  if(r.balconies.value&&front!==null){
    const e=E[front],{depthM,railing}=r.balconies.value
    const d=paintings.has(kit.style)?Math.min(1.35,depthM):depthM
    for(const s of balconies){
      if(s>=S)continue
      const y=input.base+gH+(s-1)*sH
      const L=e.len-.5, m=along(e,e.len/2,d/2),ax=axis3(e)
      if(facadeSockets.get(kit)?.has('balcony-rail-v1')){
        for(const u of [.55,e.len-.55])attach(split?.close??kit,'balcony-bracket-v1',v3(...along(e,u,0),y-.15),ax)
        const p=along(e,e.len/2,d)
        kit.box('metal',v3(...p,y-.14),ax,L+.04,.14,.12,'#bea98b','flat')
      }
      kit.box('concrete',v3(m[0],m[1],y-.07),ax,L,.16,d,pal.trim,'flat')
      kit.quad('concrete',v3(...along(e,.25+L,d),y-.15),v3(...along(e,.25,d),y-.15),v3(...along(e,.25,0),y-.15),v3(...along(e,.25+L,0),y-.15),shade(pal.trim,.85),'soffit')
      const o=along(e,e.len/2,d-.05)
      if(railing==='masonry'){
        kit.box(key,v3(o[0],o[1],y+.5),ax,L,1.0,.12,pal.wall)
        kit.box('trim',v3(o[0],o[1],y+1.03),ax,L+.06,.06,.18,pal.trim,'flat')
        for(const u of [.31,e.len-.31]){const p=along(e,u,d/2);kit.box(key,v3(p[0],p[1],y+.5),ax,.12,1.0,d,pal.wall)}
      }else if(railing==='metal'){
        const rail='#56615f',posts=Math.max(4,Math.round(L/.14))
        kit.box('metal',v3(o[0],o[1],y+1.0),ax,L,.05,.05,rail,'flat')
        const barsKit=split?.close??kit
        if(split){
          const atlas=paintings.get(kit.style)?.near.has('mask-v2')?v2.atlases.mask as unknown as typeof trims.atlases.ironwork:trims.atlases.ironwork
          const cell=atlas.cells.find(c=>c.id===trims.selection.railing.metal)!
          for(const {s0,s1,uv} of moduleQuads(cell,L)){
            const a=along(e,.25+s0,d-.05),b=along(e,.25+s1,d-.05)
            panel(split.mid,'ironwork',[v3(...a,y+.1),v3(...b,y+.1),v3(...b,y+.98),v3(...a,y+.98)],uv)
          }
        }
        const lib=libraries.get(barsKit)
        if(L>=1&&lib?.['balcony-rail-v1-mid']&&lib['balcony-rail-v1-post']){
          const count=Math.floor(L),margin=(L-count)/2
          const point=(u:number)=>v3(...along(e,.25+u,d-.05),y+.01)
          for(let j=0;j<=count;j++){
            attach(barsKit,'balcony-rail-v1-post',point(margin+j),ax)
            if(j<count)attach(barsKit,'balcony-rail-v1-mid',point(margin+j),ax)
          }
          if(margin>.02)for(const u of [margin/2,L-margin/2])barsKit.box('metal',point(u).add(new THREE.Vector3(0,.5,0)),ax,margin,1,.04,rail,'flat')
        }else{
        barsKit.box('metal',v3(o[0],o[1],y+.12),ax,L,.04,.04,rail,'flat')
        for(let i=0;i<=posts;i++){const p=along(e,.25+L*i/posts,d-.05);barsKit.box('metal',v3(p[0],p[1],y+.56),ax,.022,.9,.022,rail,'flat')}
        }
        for(const u of [.27,e.len-.27]){const p=along(e,u,d/2);kit.box('metal',v3(p[0],p[1],y+1.0),new THREE.Vector3(e.out[0],0,-e.out[1]),d,.05,.05,rail,'flat')}
      }else{
        kit.box(key,v3(o[0],o[1],y+.45),ax,L,.9,.1,pal.wall)
        kit.quad('glass',v3(...along(e,.25,d-.04),y+.9),v3(...along(e,.25+L,d-.04),y+.9),v3(...along(e,.25+L,d-.04),y+2.4),v3(...along(e,.25,d-.04),y+2.4),'#ffffff','flat',true)
        kit.box('metal',v3(o[0],o[1],y+2.45),ax,L,.1,.08,'#9aa3a3','flat')
        kit.box('metal-roof',v3(m[0],m[1],y+2.55),ax,L+.1,.06,d+.1,pal.accent??'#7d9a9c','roof')
      }
    }
  }
  // --- awning and sign frame (no text is generated)
  if(front!==null&&!arcade){
    const e=E[front],ax=axis3(e)
    if(r.awning.value){
      const L=Math.min(e.len-.4,5.5),y=input.base+Math.min(gH-.25,3.0),u0=(e.len-L)/2
      const painted=paintings.has(kit.style)
      const reach=painted?Math.min(1.15,L*.33):1.25,edge=y-(painted?.32:.45),valance=painted?.18:.26
      kit.quad('awning',v3(...along(e,u0,0),y+.05),v3(...along(e,u0+L,0),y+.05),v3(...along(e,u0+L,reach),edge),v3(...along(e,u0,reach),edge),pal.awning,'roof')
      kit.quad('awning',v3(...along(e,u0+L,reach),edge),v3(...along(e,u0+L,0),y+.05),v3(...along(e,u0,0),y+.05),v3(...along(e,u0,reach),edge),shade(pal.awning,.7),'soffit')
      const vm=along(e,e.len/2,reach);kit.box('awning',v3(vm[0],vm[1],edge-valance/2),ax,L,valance,.02,shade(pal.awning,.92),'flat')
    }
    if(r.signFrame.value&&S>1){
      const L=Math.min(e.len-.6,4.8),y=input.base+gH-.38,m=along(e,e.len/2,.08)
      kit.box('metal',v3(m[0],m[1],y),ax,L,.62,.1,'#6c7478','flat')
      const p=along(e,e.len/2,.135);kit.box('trim',v3(p[0],p[1],y),ax,L-.12,.5,.02,random()<.5?'#f1ede2':'#e6eee9','flat')
    }
  }
  // --- roof
  const rk=r.roof.value
  if(rk==='flat-parapet'||rk==='flat-addition'){
    kit.polygon('concrete',ring,top,'#cdc8bd')
    for(const e of E){
      const m=along(e,e.len/2,-.08),ax=axis3(e)
      kit.box(key,v3(m[0],m[1],top+.45),ax,e.len,.9,.16,pal.wall)
      kit.box('trim',v3(m[0],m[1],top+.93),ax,e.len+.05,.07,.26,pal.trim,'flat')
    }
    const box=obb(ring)
    const C=(u:number,v:number)=>[box.center[0]+box.axis[0]*u+box.cross[0]*v,box.center[1]+box.axis[1]*u+box.cross[1]*v] as Pt
    const ax=new THREE.Vector3(box.axis[0],0,-box.axis[1])
    if(r.rooftop.value.stairHousing&&box.length>4&&box.width>3.2){
      const su=box.length/2-1.6,sv=-box.width/2+1.45,p=C(su,sv),h=2.5
      kit.box(key,v3(p[0],p[1],top+h/2),ax,2.6,h,2.3,pal.wall)
      kit.box('concrete',v3(p[0],p[1],top+h+.06),ax,2.9,.12,2.6,'#c9c4b8','flat')
      const dp=C(su-1.31,sv);kit.box('wood',v3(dp[0],dp[1],top+1.05),new THREE.Vector3(box.cross[0],0,-box.cross[1]),.9,2.0,.04,pal.door,'flat')
    }
    if(rk==='flat-addition'&&box.length>5){
      const L=box.length*.5,W=box.width-1.0,u=-box.length/4,p=C(u,0),h=2.4
      kit.box('metal-wall',v3(p[0],p[1],top+h/2),ax,L,h,W,pal.accent??'#9aa9a4')
      const slope=.35
      const P=(du:number,dv:number,dh:number)=>{const q=C(u+du,dv);return v3(q[0],q[1],top+h+dh)}
      kit.quad('metal-roof',P(-L/2-.3,-W/2-.3,0),P(L/2+.3,-W/2-.3,0),P(L/2+.3,W/2+.3,slope),P(-L/2-.3,W/2+.3,slope),pal.accent??'#7d9a9c','roof')
      kit.quad('metal-roof',P(-L/2-.3,W/2+.3,slope-.05),P(L/2+.3,W/2+.3,slope-.05),P(L/2+.3,-W/2-.3,-.05),P(-L/2-.3,-W/2-.3,-.05),'#5d6668','soffit')
    }
    for(let i=0;i<r.rooftop.value.waterTanks;i++){
      const p=C(-box.length/2+1.0+i*1.35,box.width/2-1.0)
      const stand=new THREE.Matrix4()
      for(const [du,dv] of [[-.45,-.45],[.45,-.45],[.45,.45],[-.45,.45]]){
        const q=[p[0]+du,p[1]+dv];kit.box('metal',v3(q[0],q[1],top+.3),ax,.06,.6,.06,'#7d8584','flat')
      }
      kit.box('metal',v3(p[0],p[1],top+.62),ax,1.1,.06,1.1,'#7d8584','flat')
      const segments=reduced.has(kit)?12:14
      const tank=new THREE.CylinderGeometry(.55,.55,1.15,segments)
      stand.makeTranslation(p[0],top+1.24,-p[1]);kit.add('metal',tank,stand,pal.tank,'flat');tank.dispose()
      const lid=new THREE.CylinderGeometry(.2,.5,.18,segments)
      // Bottom cap is inside the tank (lid bottom 1.810, body top 1.815).
      if(reduced.has(kit))lid.setIndex(Array.from(lid.index!.array).slice(0,segments*9))
      stand.makeTranslation(p[0],top+1.9,-p[1]);kit.add('metal',lid,stand,pal.tank,'flat');lid.dispose()
    }
  }else if(r.module!=='shelter'){
    const roofKey:MatKey=rk.includes('tile')?'tile-roof':'metal-roof'
    pitchedRoof(kit,ring,top,rk,roofKey,rk.includes('tile')?pal.roof:pal.accent??'#7d9a9c',key,pal.wall,random)
  }
  // --- air conditioners (side and back walls first)
  const acWalls=E.filter(e=>role(e.index)==='side'&&e.len>1.8)
  for(let i=0;i<r.airConditioners.value&&acWalls.length;i++){
    const e=acWalls[Math.floor(random()*acWalls.length)],s=Math.floor(random()*S)
    const y=input.base+(s===0?1.9:gH+(s-1)*sH+2.1),u=.8+random()*(e.len-1.6),p=along(e,u,.2)
    kit.box('metal',v3(p[0],p[1],y),axis3(e),.82,.56,.3,'#e8e7e1','flat')
    const f=along(e,u,.36);kit.box('dark',v3(f[0],f[1],y),axis3(e),.6,.4,.01,'#ffffff','flat')
    const k=along(e,u,.18);kit.box('metal',v3(k[0],k[1],y-.33),axis3(e),.7,.04,.34,'#8b9192','flat')
  }
  return {top}
}

export function buildShelter(kit:Kit,low:Kit,input:BuildInput){
  const r=input.recipe,ring=input.ring,box=obb(ring),pal=r.palette.value
  const h=input.base+4.1
  kit.setFrame(input.base,h,1);low.setFrame(input.base,h,1)
  const C=(u:number,v:number)=>[box.center[0]+box.axis[0]*u+box.cross[0]*v,box.center[1]+box.axis[1]*u+box.cross[1]*v] as Pt
  const ax=new THREE.Vector3(box.axis[0],0,-box.axis[1]),cr=new THREE.Vector3(box.cross[0],0,-box.cross[1])
  const nu=Math.max(2,Math.round(box.length/4.2)+1),hl=box.length/2-.25,hw=box.width/2-.25
  const temple=r.roof.value==='temple-canopy'
  const post=temple?'#b84a3c':'#7f8a8a'
  for(let i=0;i<nu;i++)for(const s of [-1,1]){
    const p=C(-hl+2*hl*i/(nu-1),s*hw)
    const lib=libraries.get(kit)
    if(temple&&lib?.['temple-column-v1-base']&&lib['temple-column-v2-capital']&&lib['temple-bracket-v2']){
      const bottom=input.base+.43,top=h-.24-.54-.24
      attach(kit,'temple-column-v1-base',v3(...p,input.base),ax)
      kit.box('stone',v3(...p,(input.foundation+input.base)/2),ax,.6,Math.max(.01,input.base-input.foundation),.6,'#ada698','flat')
      kit.box('ornament',v3(...p,(bottom+top)/2),ax,.22,top-bottom,.22,post,'flat')
      attach(kit,'temple-column-v2-capital',v3(...p,top),ax)
      bracket(kit,v3(...p,top+.24),ax)
      if(i===0||i===nu-1)attach(kit,'temple-beam-end-v2',v3(...p,h-.26),new THREE.Vector3(-ax.z,0,ax.x).multiplyScalar(i===0?1:-1))
      continue
    }
    kit.box(temple?(paintings.has(kit.style)?'ornament':'plaster'):'metal',v3(p[0],p[1],(input.foundation+h)/2),ax,.22,h-input.foundation,.22,post,'flat')
    if(temple&&facadeSockets.get(kit)?.has('temple-bracket-v1')){
      bracket(kit,v3(...p,h-.78),ax)
      kit.box('metal',v3(...p,h-.85),ax,.29,.13,.30,'#bd8845','flat')
    }
    const foot=paintings.has(kit.style)?Math.max(.2,input.base+.2-input.foundation):.2
    kit.box('stone',v3(p[0],p[1],input.base+.2-foot/2),ax,.36,foot,.36,'#a7a39a','flat')
  }
  for(const s of [-1,1]){const p=C(0,s*hw);kit.box('metal',v3(p[0],p[1],h-.12),ax,2*hl+.2,.24,.14,post,'flat')}
  for(let i=0;i<nu;i++){const p=C(-hl+2*hl*i/(nu-1),0);kit.box('metal',v3(p[0],p[1],h-.1),cr,2*hw+.2,.18,.12,post,'flat')}
  if(temple&&paintings.has(kit.style)){
    for(const side of [-1,1]){
      const a=C(-hl,side*(hw+.075)),b=C(hl,side*(hw+.075))
      panel(kit,'beam',[v3(...a,h-.24),v3(...b,h-.24),v3(...b,h),v3(...a,h)],[0,.22,Math.round(2*hl*.56/(2.15*.24)),.78])
    }
  }
  if(!paintings.has(kit.style))kit.polygon('stone',ring,input.base+.06,'#c9c2b4')
  pitchedRoof(kit,ring,h,temple?'gabled-tile':'gabled-metal',temple?'tile-roof':'metal-roof',temple?'#e48d63':pal.accent??'#7d9a9c',temple?'plaster':'metal-wall',temple?'#c4533f':pal.accent??'#7d9a9c',rng(r.seed),
    temple?{key:'wood',tint:'#d9b48c'}:{key:'metal-wall',tint:'#c9cfcc'})
  low.polygon('metal-roof',ring,h+.4,pal.accent??'#7d9a9c')
  return {top:h}
}
