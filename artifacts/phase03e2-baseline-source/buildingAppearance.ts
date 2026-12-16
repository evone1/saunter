import { inRing, stableNoise, type Geography, type Ring } from './geography'
import type { Building } from './structure'

export type EvidenceKind='gis'|'photo-checked'|'measured'|'data-inferred'|'regional-template'|'unknown'
export type Evidence={kind:EvidenceKind;reference?:string}
export type Claim<T>={value:T;evidence:Evidence}
export type BuildingType='bungalow'|'townhouse'|'guesthouse'|'shop'|'temple'|'harbor'
export type RoofType='flat'|'shed'|'gabled'|'hipped'
export type OpeningStyle='sliding'|'guarded'|'narrow'|'ribbon'|'casement'|'wood-door'|'metal-door'|'double-door'|'shop-glazing'
export type Opening={kind:'door'|'window'|'shutter'|'arcade';along:number;bottom:number;width:number;height:number;evidence?:Evidence;
  style?:OpeningStyle;curtain?:boolean;atlasCell?:string}
export type Attachment={
  kind:'water-tank'|'air-conditioner'|'awning'|'sign'|'pipe'|'balcony'|'roof-vent'
  assetId?:string; along?:number; bottom?:number; outward?:number;
  position?:[number,number,number]; headingDegrees?:number; size:[number,number,number]; evidence?:Evidence
  style?:'masonry'|'glazed'|'metal-railing'
}
export type Facade={
  edge:number; heading:Claim<number>; material:Claim<string>; texture?:Claim<string>;
  openings:Claim<Opening[]>; attachments:Claim<Attachment[]>
  trim?:Claim<{base:string;accent:string;cornice:boolean;vine?:boolean}>
}
export type BuildingAppearance={
  schemaVersion:1;geographicFeatureId:string; type:Claim<BuildingType>; footprint:Claim<Ring>;
  height:Claim<number>; floors:Claim<number[]>; roof:Claim<{type:RoofType;slopeDegrees:number;material:string;parapet:number;
    fieldEvidence?:Partial<Record<'type'|'slopeDegrees'|'material'|'parapet',Evidence>>}>;
  facades:Facade[]; roofAttachments:Claim<Attachment[]>; evidence:Evidence
}
export type AppearanceInput=Partial<Pick<BuildingAppearance,'type'|'height'|'floors'|'roof'|'roofAttachments'|'evidence'>> & {
  schemaVersion:1;geographicFeatureId:string;facades?: (Partial<Facade>&Pick<Facade,'edge'>)[]
}
export const attachmentAssetId=(item:Attachment)=>item.assetId??item.kind

const geographic:Evidence={kind:'gis'}
const inferred:Evidence={kind:'data-inferred'}
const regional:Evidence={kind:'regional-template'}
const claim=<T>(value:T,evidence:Evidence=regional):Claim<T>=>({value,evidence})
const types=['bungalow','townhouse','guesthouse','shop','temple','harbor']
const roofTypes=['flat','shed','gabled','hipped']
const evidenceKinds=['gis','photo-checked','measured','data-inferred','regional-template','unknown']
const openings=['door','window','shutter','arcade']
const attachments=['water-tank','air-conditioner','awning','sign','pipe','balcony','roof-vent']
const openingStyles=['sliding','guarded','narrow','ribbon','casement','wood-door','metal-door','double-door','shop-glazing']

function validEvidence(e?:Evidence){
  return !!e&&evidenceKinds.includes(e.kind)&&
  (!['photo-checked','measured'].includes(e.kind)||(typeof e.reference==='string'&&!!e.reference.trim()))
}
const inRange=(value:number,min:number,max:number)=>Number.isFinite(value)&&value>=min&&value<=max
const attachmentValid=(a:Attachment)=>!!a&&attachments.includes(a.kind)&&Array.isArray(a.size)&&a.size.length===3&&
  (a.style===undefined||['masonry','glazed','metal-railing'].includes(a.style))&&
  (a.evidence===undefined||validEvidence(a.evidence))&&
  a.size.every(v=>inRange(v,.01,50))&&
  [a.along,a.bottom,a.outward,a.headingDegrees].every(v=>v===undefined||Number.isFinite(v))&&
  (a.position===undefined||(a.position.length===3&&a.position.every(Number.isFinite)))

export function readAppearance(value:unknown,id:string):AppearanceInput|undefined{
  const d=value as AppearanceInput|undefined
  if(!d||d.schemaVersion!==1||d.geographicFeatureId!==id)return
  if(d.evidence&&!validEvidence(d.evidence))return
  const claims=[d.type,d.height,d.floors,d.roof,d.roofAttachments].filter(Boolean)
  if(claims.some(item=>!validEvidence(item?.evidence)))return
  if(d.type&&!types.includes(d.type.value)||d.height&&!inRange(d.height.value,2.1,100))return
  if(d.floors&&(!Array.isArray(d.floors.value)||!d.floors.value.length||d.floors.value.length>24||
    d.floors.value.some(h=>!inRange(h,1.5,12))))return
  if(d.roof&&(!d.roof.value||!roofTypes.includes(d.roof.value.type)||!inRange(d.roof.value.slopeDegrees,0,65)||
    !inRange(d.roof.value.parapet,0,2)||typeof d.roof.value.material!=='string'||
    Object.values(d.roof.value.fieldEvidence??{}).some(e=>!validEvidence(e))))return
  if(d.roofAttachments&&(!Array.isArray(d.roofAttachments.value)||!d.roofAttachments.value.every(attachmentValid)))return
  if(d.facades&&(!Array.isArray(d.facades)||d.facades.some(f=>{
    if(!f||!Number.isInteger(f.edge)||f.edge<0)return true
    if([f.heading,f.material,f.texture,f.openings,f.attachments,f.trim].some(item=>item&&!validEvidence(item.evidence)))return true
    if(f.trim&&(!f.trim.value||typeof f.trim.value.base!=='string'||typeof f.trim.value.accent!=='string'||
      typeof f.trim.value.cornice!=='boolean'||(f.trim.value.vine!==undefined&&typeof f.trim.value.vine!=='boolean')))return true
    if(f.heading&&!Number.isFinite(f.heading.value)||f.material&&typeof f.material.value!=='string'||
      f.texture&&!/^\/assets\/[\w./-]+\.(?:png|jpe?g|webp)$/i.test(f.texture.value))return true
    if(f.attachments&&(!Array.isArray(f.attachments.value)||!f.attachments.value.every(attachmentValid)))return true
    return !!f.openings&&(!Array.isArray(f.openings.value)||f.openings.value.some(o=>
      !o||!openings.includes(o.kind)||![o.along,o.bottom,o.width,o.height].every(Number.isFinite)||o.width<=0||o.height<=0||
      (o.style!==undefined&&!openingStyles.includes(o.style))||(o.curtain!==undefined&&typeof o.curtain!=='boolean')||
      (o.atlasCell!==undefined&&!/^[a-z][a-z0-9-]{1,45}$/.test(o.atlasCell))||
      (o.evidence!==undefined&&!validEvidence(o.evidence))))
  })))return
  return d
}

const templates:Record<BuildingType,{wall:string;roof:RoofType;slope:number;parapet:number;bay:number;balcony:boolean;awning:boolean}>={
  bungalow:{wall:'plaster',roof:'gabled',slope:21,parapet:0,bay:2.7,balcony:false,awning:false},
  townhouse:{wall:'tile',roof:'flat',slope:0,parapet:.43,bay:2.6,balcony:true,awning:false},
  guesthouse:{wall:'plaster',roof:'flat',slope:0,parapet:.52,bay:2.8,balcony:true,awning:true},
  shop:{wall:'tile',roof:'flat',slope:0,parapet:.38,bay:2.6,balcony:false,awning:true},
  temple:{wall:'brick',roof:'hipped',slope:26,parapet:0,bay:3.4,balcony:false,awning:false},
  harbor:{wall:'metal',roof:'shed',slope:10,parapet:0,bay:4.1,balcony:false,awning:false},
}

export function describeBuilding(item:Building,geo:Geography,input?:AppearanceInput):BuildingAppearance{
  const id=`osm:way:${item.id}`
  const tags=geo.manifest.buildings[item.id]
  const places=geo.cell.places.filter(place=>inRing(place.center,item.ring))
  const tagType=/temple|religious|shrine/.test(item.use)||places.some(p=>p.tags.amenity==='place_of_worship')?'temple':
    /hotel|guest_house/.test(item.use)||places.some(p=>/hotel|guest_house|hostel/.test(p.tags.tourism??''))?'guesthouse':
    /commercial|retail|shop/.test(item.use)||places.some(p=>p.tags.shop||/restaurant|cafe/.test(p.tags.amenity??''))?'shop':
    /warehouse|industrial|shed/.test(item.use)?'harbor':undefined
  const type=input?.type??claim<BuildingType>(tagType??(item.floors<=1?'bungalow':'townhouse'),tagType?inferred:regional)
  const template=templates[type.value], height=input?.height??claim(item.height,
    item.provenance==='tagged-height'?geographic:item.provenance==='levels-estimate'?inferred:regional)
  const floorValues=input?.floors?.value??Array.from({length:item.floors},()=>height.value/item.floors)
  const sum=floorValues.reduce((a,b)=>a+b,0)
  const floors=claim(floorValues.map(h=>h*height.value/sum),
    Math.abs(height.value-sum)>.01?inferred:input?.floors?.evidence??inferred)
  const n=(salt:number)=>stableNoise(item.id,salt)
  const roofType:RoofType=tags?.roof==='hipped'?'hipped':tags?.roof?item.roof:
    type.value==='townhouse'&&n(9)>.94?'shed':template.roof
  const roof=input?.roof??claim({type:roofType,slopeDegrees:roofType==='flat'?0:template.slope||20,
    material:/metal|steel/.test(item.roofFinish)?'metal':/concrete/.test(item.roofFinish)?'concrete':roofType==='flat'?'concrete':'metal',
    parapet:roofType==='flat'?template.parapet:0,fieldEvidence:{
      type:tags?.roof&&(tags.roof===roofType||tags.roof==='skillion'&&roofType==='shed')?geographic:regional,
      slopeDegrees:regional,material:item.roofFinish?inferred:regional,parapet:regional,
    }},tags?.roof?inferred:regional)
  const wall=/metal|steel/.test(item.finish)?'metal':/brick/.test(item.finish)?'brick':/tile|ceramic/.test(item.finish)?'tile':
    /plaster|concrete|stucco/.test(item.finish)?'plaster':type.value==='townhouse'&&n(2)<.54?'plaster':template.wall
  const facades:Facade[]=item.ring.map(([x,y],edge)=>{
    const [ex,ey]=item.ring[(edge+1)%item.ring.length]
    const dx=ex-x,dn=ey-y,length=Math.hypot(dx,dn),front=edge===item.front?.index
    const edgeInput=input?.facades?.find(f=>f.edge===edge)
    const panes:Opening[]=[], fixtures:Attachment[]=[]
    if(length>=1.8){
      const bays=Math.min(7,Math.max(1,Math.round(length/(template.bay*(front?1:1.26)))))
      const bay=length/bays
      let base=0
      for(const [floor,span] of floors.value.entries()){
        for(let j=0;j<bays;j++){
          const along=(j+.5)*bay
          if(front&&!floor&&j===Math.floor(bays/2)){
            const commercial=['shop','harbor'].includes(type.value)
            const h=Math.min(commercial?2.9:2.30,span-.20)
            const w=Math.min(bay*.82,commercial?2.65:type.value==='temple'?1.8:1.15)
            const arcade=type.value==='shop'&&length>5.4&&span>2.9&&n(77)>.48
            panes.push({kind:arcade?'arcade':commercial?(n(5)>.43||type.value==='harbor'?'shutter':'door'):'door',
              along,bottom:.02,width:w,height:h})
            if(template.awning&&!arcade)fixtures.push({kind:'awning',along,bottom:h+.17,outward:.39,size:[w+.46,.13,.73]})
            if(type.value==='shop')fixtures.push({kind:'sign',along,bottom:h+.4,outward:.11,size:[w,.26,.09]})
            continue
          }
          if(!front&&((!floor&&type.value==='harbor')||n(edge*79+j*17+floor*13)>(floor?.82:.63)))continue
          const h=Math.min(span*.45,type.value==='temple'?.75:1.30)
          const bottom=base+(floor?span*.25:span*.31)
          panes.push({kind:'window',along,bottom,width:Math.min(bay*.63,type.value==='harbor'?1.8:1.52),height:h})
          if(front&&floor&&j===Math.floor(bays/2)&&template.balcony&&n(floor+14)>.40)
            fixtures.push({kind:'balcony',along,bottom:base,outward:.42,size:[Math.min(2.5,bay*.90),.9,.84]})
          else if(front&&floor&&j===0&&type.value!=='temple'&&n(floor+22)>.64)
            fixtures.push({kind:'air-conditioner',along,bottom:Math.max(base+.07,bottom-.42),outward:.18,size:[.63,.38,.30]})
        }
        base+=span
      }
      if(front&&type.value!=='temple')fixtures.push({kind:'pipe',along:length*.92,bottom:.14,outward:.07,size:[.075,height.value-.23,.075]})
    }
    return {edge,heading:edgeInput?.heading??claim(Math.atan2(dn,dx)*180/Math.PI,geographic),
      material:edgeInput?.material??claim(wall,item.finish?inferred:regional),texture:edgeInput?.texture,trim:edgeInput?.trim,
      openings:edgeInput?.openings??claim(panes),attachments:edgeInput?.attachments??claim(fixtures)}
  })
  const roofAttachments:Attachment[]=roof.value.type==='flat'&&height.value>4.4&&n(13)>.64?
    [{kind:'water-tank',position:[0,0,0],size:[.94,1.08,.94]}]:[]
  return {schemaVersion:1,geographicFeatureId:id,type,footprint:claim(item.ring,geographic),height,floors,roof,facades,
    roofAttachments:input?.roofAttachments??claim(roofAttachments),evidence:input?.evidence??regional}
}
