import {fuAnNeighborId} from './fuAnTemple'
import {bendWall,bendGlass} from './capeJunction'
import * as THREE from 'three'
import { inRing } from './geography'
import type { Building } from './structure'
import { facadeWall,roofGeometry } from './buildingGeometry'
import { attachmentAssetId,type Attachment,type BuildingAppearance } from './buildingAppearance'
import type { createMaterials } from './materials'
import type { createAttachmentBatch } from './assetAttachments'
import {stableNoise} from './geography'
import {awningSurface,makeWeathering,roofFinish,wallWeathering,type FinishSample,type FinishScope} from './facadeFinishes'
import {safeRoofBox,type ResidentialDetail} from './residentialDetail'

type Materials=Awaited<ReturnType<typeof createMaterials>>
type Part=(material:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,yaw?:number,kind?:'box'|'tank',near?:boolean)=>void

export function buildFacades(item:Building, appearance:BuildingAppearance, center:number[], materials:Materials,
  wallMaterials:ReadonlyMap<string,THREE.Material>, photoMaterials:ReadonlyMap<string,THREE.Material>,
  assets:ReturnType<typeof createAttachmentBatch>,part:Part,addSurface:(m:THREE.Material,g:THREE.BufferGeometry)=>void,
  finishScope:FinishScope|undefined,samples:FinishSample[],heightAt:(east:number,north:number)=>number,residential?:ResidentialDetail,cape=false){
  const top=item.base+appearance.height.value
  const bend=cape&&(item.id===690060973||item.id===1223210118)
  const neighbor=cape&&item.id===fuAnNeighborId
  const tiled=item.id===1223210118||neighbor
  const lime=(bend||neighbor)?bendWall(tiled,item.base):undefined
  const skyGlass=bend?bendGlass():undefined
  const finishId=finishScope?roofFinish(item,appearance,finishScope):undefined
  const roofMaterial=finishId?materials.finishes.get(finishId):undefined
  const originalRoof=wallMaterials.get(appearance.roof.value.material)??materials.roofs[2]
  const roof=roofGeometry(item.ring,appearance.roof.value,top,!!roofMaterial)
  addSurface(roofMaterial??originalRoof,roof.mesh)
  if(roof.fascia)addSurface(wallMaterials.get(appearance.facades[0]?.material.value)??originalRoof,roof.fascia)
  if(roof.sample&&finishId)samples.push({kind:finishId,building:item.id,position:roof.sample})
  if(residential&&appearance.roof.value.type==='flat'&&top-item.base>5&&residential.seed>.72&&
    safeRoofBox(item,center,appearance.roofAttachments.value)){
    part(originalRoof,center[0],top+.48,-center[1],1.58,.96,1.65)
    part(materials.trim,center[0],top+.98,-center[1],1.72,.10,1.79)
    part(materials.dark,center[0],top+.47,-center[1]+.834,.56,.86,.022,0,'box',true)
  }
  for(const face of appearance.facades){
    const a=item.ring[face.edge],b=item.ring[(face.edge+1)%item.ring.length]
    const vx=b[0]-a[0],vn=b[1]-a[1],length=Math.hypot(vx,vn)
    if(length<.02)continue
    const dx=vx/length,dn=vn/length,nx=dn,nz=dx,yaw=Math.atan2(nx,nz)
    const locate=(u:number,d:number)=>[a[0]+dx*u+nx*d,-a[1]-dn*u+nz*d]
    const detail=(mat:THREE.Material,u:number,y:number,depth:number,w:number,h:number,d:number,near=false)=>{
      const [x,z]=locate(u,depth)
      part(mat,x,y,z,w,h,d,yaw,'box',near)
    }
    // ai-estimated: keep narrow, non-street returns quiet. Preserve observed openings.
    const blank=cape&&face.edge!==item.front?.index&&face.openings.evidence.kind==='regional-template'&&
      !face.texture&&length<4.6
    let holes=blank?[]:face.openings.value.flatMap(o=>{
      const left=Math.max(.09,o.along-o.width/2),right=Math.min(length-.09,o.along+o.width/2)
      const bottom=Math.max(item.foundation+.04,item.base+o.bottom),upper=Math.min(top-.10,bottom+o.height)
      return right-left>.2&&upper-bottom>.2?[{...o,left,right,bottom,height:upper-bottom}]:[]
    })
    const shutter=neighbor&&face.edge===3
    const shutterU=Math.min(length-2.21,3.58)
    const sill=item.base+.20
    if(shutter)holes=[
      ...holes.filter(h=>h.bottom>item.base+2.94),
      {kind:'shutter',left:shutterU-1.91,right:shutterU+1.91,bottom:sill,height:2.68,along:shutterU,width:3.82},
    ]
    const photo=face.texture&&photoMaterials.get(`${face.material.value}:${face.texture.value}`)
    const recessed=bend||shutter||face.edge===item.front?.index||face.openings.evidence.kind!=='regional-template'
    if(face.trim){
      const {base,accent,cornice,vine}=face.trim.value
      const plinth=wallMaterials.get(base)??materials.trim
      const strip=wallMaterials.get(accent)??materials.trim
      // Keep the visible plinth continuous while leaving the actual openings clear.
      const entries=holes.filter(o=>o.kind!=='window'&&o.bottom<item.base+.45)
        .sort((a,b)=>a.left-b.left)
      let start=.05
      for(const entry of [...entries,{left:length-.05,right:length}]){
        if(entry.left>start+.08)detail(plinth,(start+entry.left)/2,item.base+.23,.014,entry.left-start,.47,.058)
        start=entry.right
      }
      for(const side of [0,1])detail(strip,side?length-.13:.13,(top+item.base)*.5,.019,.22,top-item.base,.06)
      if(cornice)detail(strip,length/2,top-.22,.06,length,.15,.23)
      if(vine&&materials.vine&&length>3&&!holes.some(o=>o.left<.78)){
        for(let leaf=0;leaf<5;leaf++){
          const [x,z]=locate(.39+Math.sin(leaf*2.2)*.13,.105+leaf*.009)
          const source=new THREE.PlaneGeometry(.59+.15*Math.sin(leaf),.82)
          const panel=source.toNonIndexed().rotateZ(.34*Math.sin(leaf*2)).rotateY(yaw).translate(x,item.base+.53+leaf*.41,z)
          source.dispose()
          addSurface(materials.vine,panel)
        }
      }
    }
    const wall=photo||lime||wallMaterials.get(face.material.value)||materials.walls[0]
    if(shutter&&!photo){
      const plinth=Math.max(.34,sill-item.foundation)
      detail(materials.roads.concrete,shutterU,sill-plinth/2,.54,5.28,plinth,1.31)
      detail(materials.trim,shutterU,sill-.041,.54,5.28,.082,1.37)
      for(let j=0;j<33;j++)
        detail(materials.metal,shutterU,sill+.035+j*.08,-.11,3.77,.033,.054)
      detail(materials.dark,shutterU,sill+2.81,.035,4.37,.24,.126)
      const start=locate(shutterU-1.88,1.18),end=locate(shutterU-1.88,2.9)
      const ground=heightAt(end[0],-end[1])+.16
      const rampBox=new THREE.BoxGeometry(1.75,.13,Math.hypot(1.72,ground-sill))
      const ramp=rampBox.toNonIndexed()
      rampBox.dispose()
      ramp.rotateX(Math.atan2(sill-ground,1.72)).rotateY(yaw).translate((start[0]+end[0])/2,(ground+sill)/2-.05,(start[1]+end[1])/2)
      addSurface(materials.roads.concrete,ramp)
    }
    if(bend&&!photo){
      const lip=tiled?.18:.42
      if(!tiled&&face.edge===1){
        // Rain leader on the outside corner, clear of the recessed lights.
        const h=top-item.base-.26
        detail(materials.metal,.21,item.base+h/2,.14,.096,h,.096)
        for(const level of [.38,1.6,3.22])detail(materials.dark,.21,item.base+level,.14,.125,.035,.13)
      }
      detail(materials.trim,length/2,top-.07,lip*.46,length+.13,.17,lip)
      detail(materials.dark,length/2,top-.18,lip*.43,length+.04,.047,lip*.87)
      if(!tiled){
        for(let u=.26;u<length;u+=.52)detail(materials.door,u,top-.245,.15,.055,.094,.34,true)
      }
      if(face.edge!==item.front?.index){
        const h=item.base-item.foundation+.42
        detail(materials.roads.concrete,length/2,item.foundation+h/2,.017,length,h,.063)
        detail(materials.trim,length/2,item.base+.44,.035,length,.06,.10)
      }else{
        for(const entry of holes.filter(h=>h.kind==='door')){
          const center=(entry.left+entry.right)/2
          detail(materials.metal,center,entry.bottom+entry.height+.28,.45,entry.right-entry.left+.78,.115,1.)
          for(const u of [entry.left-.09,entry.right+.09])
            detail(materials.trim,u,entry.bottom+entry.height/2,.08,.13,entry.height+.42,.24)
        }
      }
    }
    const frontDetail=residential&&face.edge===item.front?.index&&!photo
    const storey=item.base+(appearance.floors.value[0]??3)
    const split=!shutter&&frontDetail&&appearance.floors.value.length>1&&storey>item.foundation&&storey<top-.5
    if(split&&residential.subtype!=='low-house'){
      const base=wallMaterials.get(face.trim?.value.base??'')??materials.roads.concrete
      addSurface(base,facadeWall(a[0],a[1],dx,dn,length,item.foundation,storey,holes,false))
      addSurface(wall,facadeWall(a[0],a[1],dx,dn,length,storey,top,holes,false))
      if(!holes.some(o=>o.bottom<storey+.07&&o.bottom+o.height>storey-.07))
        detail(materials.trim,length/2,storey,.026,length,.11,.092)
    }else addSurface(wall,facadeWall(a[0],a[1],dx,dn,length,item.foundation,top,recessed?holes:[],!!photo))
    const regional=face.openings.evidence.kind==='regional-template'
    const front=face.edge===item.front?.index
    if(cape&&!photo&&face.openings.evidence.kind==='regional-template'&&length>2){
      detail(materials.trim,length/2,top-.12,.07,length,.12,.16)
      if(front&&length>4.8){
        const end=stableNoise(item.id,82)>.5?.19:length-.19
        detail(materials.metal,end,(top+item.base)/2,.105,.085,top-item.base,.09)
        for(let h=item.base+.4;h<top-.15;h+=2.3)detail(materials.dark,end,h,.105,.11,.032,.12,true)
      }
      for(const h of holes)if(h.kind==='window'&&h.right-h.left>1.15){
        const width=h.right-h.left
        detail(materials.trim,(h.left+h.right)/2,h.bottom+h.height+.09,.115,width+.18,.077,.31,true)
      }
    }
    const nearStreet=finishScope==='street'&&!!face.trim
    const nearby=finishScope&&item.front&&item.front.distance<19&&stableNoise(item.id,331)<.34
    const hasAwning=face.attachments.value.some(f=>f.kind==='awning')
    if(front&&regional&&!photo&&(nearStreet||nearby)&&materials.weathering){
      const selected=wallWeathering(item,length,top,holes,hasAwning,u=>{
        const [x,z]=locate(u,.135)
        return heightAt(x,-z)
      })
      const cell=selected&&materials.weathering.cells[selected.kind]
      if(selected&&cell){
        const [x,z]=locate(selected.u,face.trim?.058:.021)
        const decal=makeWeathering(selected.w,selected.h,cell.uv,stableNoise(item.id,720)<.48)
        addSurface(materials.weathering.material,decal.rotateY(yaw).translate(x,selected.y,z))
        samples.push({kind:'weathering',building:item.id,position:[x,selected.y,z],outward:[nx,nz],variant:selected.kind})
      }
    }
    for(const hole of holes){
      const {left,right,bottom,height}=hole,u=(left+right)/2,w=right-left,mid=bottom+height/2
      const display=hole.kind==='door'&&hole.style==='shop-glazing'
      const atlas=hole.atlasCell?materials.facadeAtlases.get(hole.kind==='window'?'window-atlas':'door-storefront-atlas'):undefined
      const cell=!bend&&!shutter&&hole.atlasCell?atlas?.cells[hole.atlasCell]:undefined
      const panel=hole.kind==='window'||display?materials.glass:hole.kind==='shutter'?materials.shutter:
        hole.kind==='arcade'?materials.dark:hole.style==='metal-door'?materials.metal:materials.door
      const gap=shutter&&hole.kind==='shutter'?.17:bend?(tiled?.16:.24):recessed?(hole.kind==='arcade'?.34:frontDetail?
        residential.reveal+(hole.kind==='door'&&hole.bottom>item.base+2?.08:0):hole.style ? .19 : .10):-.018
      const [x,z]=locate(u,-gap)
      const indexed=new THREE.PlaneGeometry(w+.025,height+.025)
      const backing=indexed.toNonIndexed()
      indexed.dispose()
      const uv=backing.attributes.uv
      if(cell){
        const [u0,v0,u1,v1]=cell.uv
        const ratio=w/height/cell.sourceAspect
        const uScale=hole.kind==='window'?THREE.MathUtils.clamp(ratio,.63,1):1
        const vScale=hole.kind==='window'?THREE.MathUtils.clamp(1/ratio,.63,1):1
        for(let i=0;i<uv.count;i++)uv.setXY(i,(u0+u1)/2+(uv.getX(i)-.5)*(u1-u0)*uScale,
          (v0+v1)/2+(uv.getY(i)-.5)*(v1-v0)*vScale)
      }else if(hole.kind!=='window'&&!display)for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w,uv.getY(i)*height)
      backing.rotateY(yaw).translate(x,mid,z)
      addSurface(skyGlass&&hole.kind==='window'?skyGlass:cell&&atlas?atlas.material:panel,backing)
      // Recess liners close oblique views while keeping the opening behind the wall plane.
      const frame=hole.kind==='arcade'?materials.walls[0]:materials.trim
      if(recessed){
        const liner=frontDetail?wall:frame
        for(const sign of [-1,1])detail(liner,u+sign*w*.5,mid,-gap*.5,.056,height,gap+.03)
        detail(liner,u,bottom+height,-gap*.5,w,.056,gap+.03)
        if(frontDetail)detail(liner,u,bottom-.018,-gap*.5,w,.044,gap+.032)
      }
      if(hole.kind==='window'){
        if(bend){
          for(const side of [-1,1]){
            detail(materials.metal,u+side*(w/2-.04),mid,-gap+.029,.074,height,.082)
            detail(materials.metal,u,mid+side*(height/2-.036),-gap+.03,w,.072,.08)
          }
          detail(materials.trim,u,bottom-.045,.04,w+.24,.103,.39)
          detail(materials.dark,u,bottom-.102,.03,w+.19,.022,.31)
        }
        if(!bend)detail(frame,u,bottom-.04,.09-(cell&&recessed?gap/2:0),w+.14,.099,.25+(cell&&recessed?gap:0))
        if(!hole.style||hole.style!=='narrow')detail(hole.style==='sliding'?materials.metal:frame,u,mid,.025,.036,height,.045)
        if(!hole.style||hole.style==='casement'||hole.style==='guarded')detail(frame,u,mid,.025,w,.035,.045)
        if(hole.style==='sliding'||hole.style==='ribbon')
          detail(materials.metal,u,bottom+.025,-.04,w,.042,.056)
        if(hole.style==='guarded'){
          for(let i=-2;i<=2;i++)detail(materials.metal,u+i*w/5,mid,.11,.017,height*.86,.023,!!frontDetail)
          for(const heightOffset of [-.28,.28])detail(materials.dark,u,mid+height*heightOffset,.115,w*.94,.025,.025,!!frontDetail)
        }
        if(hole.curtain&&!cell)for(const side of [-1,1])
          detail(materials.trim,u+side*w*.37,mid+.05,-gap+.009,w*.19,height*.84,.015)
      }else{
        detail(frame,u,bottom-.02,.068-(cell&&recessed?gap/2:0),w+.17,.067,.27+(cell&&recessed?gap:0))
        if(hole.style&&hole.kind==='door'){
          for(const side of [-1,1])detail(frame,u+side*(w*.5-.026),mid,.027,.055,height,.07)
          detail(frame,u,bottom+height-.03,.03,w,.065,.088)
          if(!cell&&(display||hole.style==='double-door'))detail(materials.metal,u,mid,.018,.031,height,.05)
          if(!cell)detail(materials.metal,u+w*.32,mid-.10,.025,.048,.14,.045)
        }
      }
    }
    const parapet=appearance.roof.value.parapet
    if(parapet>0){
      const seat=residential?-.012:.10
      detail(materials.walls[0],length/2,top+parapet*.5+seat,.01,length,parapet,.14)
      if(residential)detail(materials.trim,length/2,top+parapet+seat,.01,length+.034,.075,.196)
    }
    if(residential&&parapet===0&&appearance.roof.value.type!=='flat')
      detail(roofMaterial??originalRoof,length/2,top-.015,.056,length+.04,.10,.18)
    if(frontDetail&&length>3.4&&top-item.base>3.2){
      const u=[.16,length-.16].find(u=>!holes.some(o=>o.left-.08<u&&o.right+.08>u)&&
        !face.attachments.value.some(a=>a.along!==undefined&&Math.abs(a.along-u)<a.size[0]/2+.14))
      if(u!==undefined){
        const bottom=item.base+.30,h=top-bottom
        detail(materials.metal,u,bottom+h/2,.10,.068,h,.068,true)
        for(const y of [bottom+.27,top-.26])detail(materials.dark,u,y,.064,.105,.066,.124,true)
      }
    }
    if(length>1.5)detail(materials.trim,length/2,top-.045,.035,length,.10,.14)
    for(const fixture of face.attachments.value){
      const u=fixture.along??length/2
      if(u<0||u>length)continue
      const y=Math.max(item.foundation,item.base+(fixture.bottom??0))
      if(frontDetail&&fixture.kind==='awning'){
        const w=Math.min(fixture.size[0],2*Math.min(u,length-u)-.10)
        const depth=Math.min(.92,fixture.size[2]),[x,z]=locate(u,depth/2+.02)
        const clearance=Math.max(...[-w/2,0,w/2].map(offset=>{
          const [x,z]=locate(u+offset,depth)
          return heightAt(x,-z)
        }))
        const mounting=Math.max(y,clearance+2.82)
        const ceiling=mounting+fixture.size[1]+.06
        if(ceiling>top||w<.62||holes.some(o=>o.left<u+w/2&&o.right>u-w/2&&o.bottom<ceiling&&o.bottom+o.height>mounting-.02))continue
        attach({...fixture,size:[w,fixture.size[1],depth]},x,mounting,z,yaw,residential.seed<.42)
        continue
      }
      const [x,z]=locate(u,fixture.outward??.1)
      const cloth=front&&!photo&&(nearStreet||nearby)&&fixture.kind==='awning'&&y-item.base>=2.12&&
        fixture.size[2]>=.31&&fixture.size[0]<=length-.2&&stableNoise(item.id,338)<.62
      attach(fixture,x,y,z,yaw+THREE.MathUtils.degToRad(fixture.headingDegrees??0),!!cloth)
    }
  }
  for(const fixture of appearance.roofAttachments.value){
    const [e,n,y]=fixture.position??[0,0,0]
    const point=[center[0]+e,center[1]+n]
    if(!inRing(point,item.ring))continue
    attach(fixture,point[0],roof.height(new THREE.Vector2(point[0],point[1]))+y,-point[1],
      THREE.MathUtils.degToRad(fixture.headingDegrees??0))
  }
  function attach(fixture:Attachment,x:number,y:number,z:number,yaw:number,cloth=false){
    if(assets.place(attachmentAssetId(fixture),x,y,z,yaw,fixture.size))return
    const [w,h,d]=fixture.size
    const next=(mat:THREE.Material,u:number,v:number,depth:number,W:number,H:number,D:number,kind:'box'|'tank'='box',near=false)=>
      part(mat,x+Math.cos(yaw)*u+Math.sin(yaw)*depth,y+v,z-Math.sin(yaw)*u+Math.cos(yaw)*depth,W,H,D,yaw,kind,near)
    switch(fixture.kind){
      case 'water-tank':
        next(materials.dark,0,.06,0,w,.12,d)
        next(materials.metal,0,h*.52,0,w*.88,h*.72,d*.88,'tank')
        next(materials.trim,0,h*.91,0,w*.57,h*.09,d*.60,'tank')
        break
      case 'air-conditioner':
        next(materials.trim,0,h*.5,0,w,h,d)
        next(materials.dark,-w*.12,h*.51,d*.52,w*.54,h*.63,.024)
        for(let i=-1;i<=1;i++)next(materials.metal,-w*.12,h*(.52+i*.13),d*.58,w*.47,.013,.018)
        next(materials.dark,0,.018,0,w*.83,.036,d*1.16)
        break
      case 'balcony':
        next(materials.trim,0,.06,0,w,residential?.16:.12,d)
        next(materials.dark,0,h*.92,d*.49,w,.052,.06)
        if(fixture.style==='masonry')next(materials.walls[0],0,.38,d*.49,w,.62,.12)
        else{
          if(fixture.style==='glazed')next(materials.glass,0,h*.48,d*.49,w*.94,h*.71,.028)
          for(let i=-2;i<=2;i++)next(materials.metal,i*w*.2,h*.51,d*.49,.04,h*.76,.05)
        }
        if(residential&&d>.35){
          for(const sign of [-1,1]){
            next(materials.dark,sign*(w/2-.04),h*.92,0,.07,.052,d)
            for(const offset of [-.32,.20])next(materials.metal,sign*(w/2-.04),h*.49,d*offset,.039,h*.77,.045,'box',true)
          }
        }
        break
      case 'awning':
        {
          const fabric=cloth?materials.finishes.get('awning-fabric'):undefined
          if(fabric){
            addSurface(fabric,awningSurface(w,d,h,yaw,x,y,z))
            const nx=Math.sin(yaw),nz=Math.cos(yaw)
            samples.push({kind:'awning-fabric',building:item.id,position:[x+nx*d*.39,y+h*.36,z+nz*d*.39],outward:[nx,nz]})
            next(materials.trim,0,h*.36,d*.49,w,.035,.035)
          }else{
            const finish=residential?(residential.seed>.65?materials.finishes.get('roof-corrugated-metal'):materials.roads.concrete):undefined
            next(finish??materials.awnings[item.id%materials.awnings.length],0,h*.5,0,w,h,d)
            next(materials.trim,0,h*.33,d*.48,w,h*.9,.055)
          }
        }
        if(faceIndexForDetail()){
          for(const side of [-1,1]){
            if(!residential){next(materials.dark,side*w*.37,-.045,-d*.17,.04,.14,d*.45);continue}
            const member=new THREE.BoxGeometry(.037,.038,Math.hypot(d*.61,.22))
            const bracket=member.toNonIndexed().rotateX(-Math.atan2(.22,d*.61))
              .translate(side*w*.37,-.103,-d*.14).rotateY(yaw).translate(x,y,z)
            member.dispose()
            addSurface(materials.dark,bracket)
          }
        }
        break
      default:
        next(fixture.kind==='sign'?materials.awnings[item.id%materials.awnings.length]:materials.metal,0,h*.5,0,w,h,d)
    }
  }
  function faceIndexForDetail(){return appearance.facades.some(f=>f.trim)}
}
