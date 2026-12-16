import {inLand,inRing,type Geography,type Point} from './geography'
import type {Structure} from './structure'

export type Surface='asphalt'|'concrete'|'tile'|'grass'|'soil'|'sand'|'rock'|'gravel'|'water'
type Ground={surface:Surface;source:'mapped'|'regional';featureId?:string}

function mappedSurface(surface:string):Surface|undefined{
  if(/asphalt/.test(surface))return 'asphalt'
  if(/paving_stones|sett|plates/.test(surface))return 'tile'
  if(/concrete/.test(surface))return 'concrete'
  if(/fine_gravel|gravel|compacted|shingle/.test(surface))return 'gravel'
  if(/bare_rock|rock|stone/.test(surface))return 'rock'
  if(/sand/.test(surface))return 'sand'
  if(/earth|dirt|ground/.test(surface))return 'soil'
  if(/grass/.test(surface))return 'grass'
}

export function createSurfaceClassification(geo:Geography,structure:Pick<Structure,'coastDistance'|'harborDistance'>){
  const [e0,n0]=geo.manifest.sceneOrigin
  const areas=geo.landUse.map(area=>{
    const ring=area.ring.map(([e,n])=>[e-e0,n-n0])
    const bounds=ring.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],
      [Infinity,Infinity,-Infinity,-Infinity])
    const explicit=mappedSurface(area.surface??'')??(/sand|beach/.test(area.kind)?'sand':
      /bare_rock|shingle|grassland/.test(area.kind)?mappedSurface(area.kind):undefined)
    return {...area,ring,bounds,explicit}
  }).sort((a,b)=>Number(!!b.explicit)-Number(!!a.explicit)||
    (a.bounds[2]-a.bounds[0])*(a.bounds[3]-a.bounds[1])-(b.bounds[2]-b.bounds[0])*(b.bounds[3]-b.bounds[1]))
  // Phase 04A: bucket areas by a 40 m grid. Buckets keep the sorted order, so
  // the first match is the same area `areas.find` would return.
  const SIZE=40,buckets=new Map<number,number[]>(),key=(x:number,y:number)=>(x+32768)*65536+(y+32768)
  areas.forEach(({bounds:[a,b,c,d]},i)=>{
    if(!Number.isFinite(a))return
    const x0=Math.floor(a/SIZE),x1=Math.floor(c/SIZE),y0=Math.floor(b/SIZE),y1=Math.floor(d/SIZE)
    if((x1-x0+1)*(y1-y0+1)>40000)return void (buckets.get(-1)??buckets.set(-1,[]).get(-1)!).push(i)
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=key(x,y);let list=buckets.get(k);if(!list)buckets.set(k,list=[]);list.push(i)}
  })
  const huge=buckets.get(-1)??[]
  const findArea=(point:Point)=>{
    const [x,n]=point,local=buckets.get(key(Math.floor(x/SIZE),Math.floor(n/SIZE)))??[]
    let li=0,hi=0
    // merge the (ascending) local and oversized lists to preserve sorted order
    while(li<local.length||hi<huge.length){
      const i=hi>=huge.length||(li<local.length&&local[li]<huge[hi])?local[li++]:huge[hi++]
      const {bounds:[a,b,c,d],ring}=areas[i]
      if(x>=a&&x<=c&&n>=b&&n<=d&&inRing(point,ring))return areas[i]
    }
    return undefined
  }
  return (point:Point,checkWater=true):Ground=>{
    if(checkWater&&!inLand(point,geo.cell.land))return {surface:'water',source:'mapped'}
    const [x,n]=point
    const area=findArea(point)
    if(area?.explicit)return {surface:area.explicit,source:'mapped',featureId:area.id}
    if((structure.harborDistance(point)<15&&geo.height(x,n)<5&&!/wood|forest|scrub/.test(area?.kind??''))||
      /harbour|industrial|commercial/.test(area?.kind??''))return {surface:'concrete',source:'regional'}
    if(/orchard|farmland/.test(area?.kind??''))return {surface:'soil',source:'regional',featureId:area?.id}
    if(structure.coastDistance(point)<30&&!/wood|forest/.test(area?.kind??''))return {surface:'rock',source:'regional'}
    return {surface:'grass',source:'regional',featureId:area?.id}
  }
}

