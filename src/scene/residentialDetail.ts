import {stableNoise,type Point} from './geography'
import type {Attachment,BuildingAppearance,Facade,Opening} from './buildingAppearance'
import type {Building} from './structure'

export const residentialEvidence={kind:'regional-template',reference:'Saunter Phase 03E-2 · GIS frontage and regional architectural inference'} as const

export function residentialDetail(building:Building,appearance:BuildingAppearance){
  const type=appearance.type.value
  const seed=stableNoise(building.id,514)
  const subtype=type==='harbor'?'harbor-shed':type==='guesthouse'?'island-guesthouse':
    type==='temple'?'temple':appearance.floors.value.length===1?'low-house':
    type==='shop'?'street-shop':seed<.36?'tiled-townhouse':seed<.72?'cement-house':'modern-flat'
  return {subtype,seed,reveal:subtype==='modern-flat'?.22:subtype==='tiled-townhouse'?.16:.12}
}
export type ResidentialDetail=ReturnType<typeof residentialDetail>

export function residentialFront(building:Building,appearance:BuildingAppearance,detail:ResidentialDetail):BuildingAppearance{
  const faces=appearance.facades.map((face):Facade=>{
    if(face.edge!==building.front?.index||face.texture||face.openings.evidence.kind!=='regional-template')return face
    const {subtype,seed}=detail
    const a=building.ring[face.edge],b=building.ring[(face.edge+1)%building.ring.length]
    const length=Math.hypot(a[0]-b[0],a[1]-b[1])
    const fixtures=face.attachments.value.filter(part=>part.kind!=='balcony')
    const balconies=face.attachments.value.filter(part=>part.kind==='balcony')
    const trim=face.trim??{value:{base:subtype==='cement-house'?'brick':'tile',accent:'plaster',cornice:false},evidence:residentialEvidence}
    const openings=face.openings.value.map((opening):Opening=>{
      if(opening.evidence&&opening.evidence.kind!=='regional-template')return opening
      const balcony=balconies.find(f=>Math.abs((f.along??0)-opening.along)<.15&&
        Math.abs((f.bottom??0)-opening.bottom)<1.35&&(f.bottom??0)>2.55)
      if(balcony&&opening.kind==='window'&&balcony.along!==undefined&&
        balcony.along>balcony.size[0]/2+.12&&length-balcony.along>balcony.size[0]/2+.12){
        const bottom=(balcony.bottom??0)+.12
        const height=Math.min(2.04,opening.bottom+opening.height-bottom+.10)
        if(height>1.72){
          const recessed=subtype==='modern-flat'
          const size:[number,number,number]=[balcony.size[0],.98,recessed?.28:balcony.size[2]]
          fixtures.push({...balcony,size,outward:recessed?.12:balcony.outward,evidence:residentialEvidence})
          return {...opening,bottom,height,kind:'door',style:'double-door',atlasCell:'shutter-sliding-glass',evidence:residentialEvidence}
        }
      }
      if(opening.kind==='window'&&subtype==='tiled-townhouse')return {...opening,
        style:seed<.17?'guarded':'sliding',evidence:residentialEvidence}
      return opening
    })
    return {...face,trim,openings:{value:openings,evidence:residentialEvidence},
      attachments:{value:[...fixtures,...balconies.filter(a=>a.evidence&&a.evidence.kind!=='regional-template')],evidence:residentialEvidence}}
  })
  return {...appearance,facades:faces}
}

export function safeRoofBox(building:Building,center:Point,roofAttachments:readonly Attachment[]){
  if(building.ring.length<4)return false
  const [x,n]=center
  return roofAttachments.every(a=>Math.hypot(a.position?.[0]??0,a.position?.[1]??0)>2.35)&&
    building.ring.every((point,i)=>{
      const next=building.ring[(i+1)%building.ring.length]
      const dx=next[0]-point[0],dn=next[1]-point[1]
      return (dx*(n-point[1])-dn*(x-point[0]))/Math.hypot(dx,dn)>1.25
    })
}
