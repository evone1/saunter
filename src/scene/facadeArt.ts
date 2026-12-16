import { stableNoise } from './geography'
import type { Building } from './structure'
import type { Attachment, BuildingAppearance, Opening } from './buildingAppearance'

// Regional artwork on the Phase 02 frontage. Photo-checked faces retain their input.
export function paintStreetFrontage(appearance:BuildingAppearance, building:Building):BuildingAppearance {
  return {...appearance,facades:appearance.facades.map(face=>{
    if(!face.trim||face.edge!==building.front?.index||face.openings.evidence.kind!=='regional-template')return face
    const a=building.ring[face.edge],b=building.ring[(face.edge+1)%building.ring.length]
    const length=Math.hypot(b[0]-a[0],b[1]-a[1])
    const entry=face.openings.value.find(o=>o.kind==='door'||o.kind==='shutter')
    const roll=stableNoise(building.id,102)
    let replacement=entry
    if(entry){
      const limit=Math.min(2.5,2*(Math.min(entry.along,length-entry.along)-.22))
      const type=appearance.type.value
      const wide=limit>=1.9
      const cell=type==='harbor'&&wide?(roll<.5?'shutter-blue':'shutter-silver'):
        type==='shop'&&wide?(roll<.22?'shutter-silver':roll<.49?'shutter-sliding-glass':'shop-display'):
        type==='guesthouse'&&wide?(roll<.66?'shutter-sliding-glass':'wood-double'):
        wide&&roll<.20?'shutter-blue':wide&&roll<.34?'shutter-silver':
        wide&&roll<.49?'shutter-sliding-glass':limit>=1.42&&roll<.64?'arched-grille':
        limit>=1.6&&roll<.76?'diamond-grille':limit>=1.53&&roll<.87?'wood-double':'metal-single'
      const widths:Record<string,number>={'shutter-blue':2.32,'shutter-silver':2.3,'shutter-sliding-glass':2.25,
        'shop-display':2.35,'arched-grille':1.68,'diamond-grille':1.92,'wood-double':1.75,'metal-single':1.05}
      replacement={...entry,width:Math.min(widths[cell],Math.max(entry.width,limit)),atlasCell:cell}
    }
    const openings=face.openings.value.flatMap((part,i):Opening[]=>{
      if(part===entry&&replacement)return [replacement]
      if(part.kind!=='window')return [part]
      if(replacement&&part.bottom<replacement.bottom+replacement.height+.12&&
        part.bottom+part.height>replacement.bottom&&
        Math.abs(part.along-replacement.along)<(part.width+replacement.width)/2+.10)return []
      const variation=stableNoise(building.id,110+i)
      const choices=part.style==='narrow'?['frosted-plain','frosted-silhouette']:
        part.style==='ribbon'?['cloud-reflection','wide-sheer','swept-curtain']:
        part.curtain?['sheer-right','blue-side-curtain','wide-sheer']:['cloud-reflection','swept-curtain','blue-side-curtain']
      return [{...part,atlasCell:variation>.972&&part.bottom>2.5?'muted-interior':choices[Math.floor(variation*choices.length)]}]
    })
    const attachments=face.attachments.value.map((part):Attachment=>part.kind==='awning'&&entry&&replacement&&
      part.along!==undefined&&Math.abs(part.along-entry.along)<.15&&part.evidence?.kind==='regional-template'?
      {...part,size:[Math.max(part.size[0],replacement.width+.45),part.size[1],part.size[2]]}:part)
    return {...face,attachments:{...face.attachments,value:attachments},openings:{value:openings,evidence:{kind:'regional-template',
      reference:'Saunter Phase 03A / artwork assigned by frontage, opening dimensions and regional building type'}}}
  })}
}
