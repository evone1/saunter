import { Raycaster, Vector3, type Camera, type Mesh } from 'three'
import type { Poi } from '../types'
import { inRing, type HeightSampler } from './geography'
import type { Building } from './structure'

export const poiSettings = {
  near:20, middle:80, far:150, hysteresis:3, visit:12, dwellMs:850,
  refreshMs:125, screenLimit:10, bucketSize:100,
}
type Tier='hidden'|'far'|'middle'|'near'
type Entry={poi:Poi; anchor:Vector3; approach:Vector3; tier:Tier; reachable:boolean}
export type PoiMarker={poi:Poi;x:number;y:number;distance:number;tier:Tier|'overview';primary:boolean;labelLeft:boolean}

export function createPoiInteraction(options:{
  modelMarker?:(id:string,ok:(p:number[])=>boolean)=>{point:number[];reachable:boolean;anchor:Vector3}|undefined;
  records:Poi[]; regionId:string; tileId:string; adjacentTiles:string[]; origin:number[];
  buildings:Building[]; blockers:Mesh[]; height:HeightSampler;
  walkable:(point:number[])=>boolean; discovered:(id:string)=>void; visited:(id:string)=>void;
}){
  const {tileId,adjacentTiles,regionId,origin,buildings,blockers,height,walkable}=options
  const buckets=new Map<string,Entry[]>(),entries:Entry[]=[]
  const size=poiSettings.bucketSize
  for(const poi of options.records){
    if(poi.isDemo||poi.regionId!==regionId||!poi.tileId||!poi.projected||
      (poi.tileId!==tileId&&!adjacentTiles.includes(poi.tileId)))continue
    const [east,north]=poi.projected.map((value,i)=>value-origin[i])
    const inside=buildings.find(building=>inRing([east,north],building.ring))
    let point=[east,north],reachable=poi.tileId===tileId&&walkable(point)
    let approachFallback=Infinity
    if(inside){
      for(let i=0;i<inside.ring.length;i++){
        const [ax,an]=inside.ring[i],[bx,bn]=inside.ring[(i+1)%inside.ring.length]
        const dx=bx-ax,dn=bn-an,length=Math.hypot(dx,dn)
        if(length<.1)continue
        const t=Math.max(.05,Math.min(.95,((east-ax)*dx+(north-an)*dn)/(length*length)))
        const candidate=[ax+t*dx+dn/length*1.1,an+t*dn-dx/length*1.1]
        if(!walkable(candidate))continue
        const score=Math.hypot(candidate[0]-east,candidate[1]-north)-(inside.front?.index===i?3:0)
        if(score<approachFallback){point=candidate;approachFallback=score;reachable=true}
      }
    }else if(!reachable&&poi.tileId===tileId){
      for(const radius of [2,4,7,10]){
        for(let i=0;i<8&&!reachable;i++){
          const candidate=[east+Math.cos(i*Math.PI/4)*radius,north+Math.sin(i*Math.PI/4)*radius]
          if(walkable(candidate)){point=candidate;reachable=true}
        }
        if(reachable)break
      }
    }
    const model=poi.tileId===tileId?options.modelMarker?.(poi.id,walkable):undefined
    if(model){point=model.point;reachable=model.reachable}
    const [x,n]=point, y=height(x,n)
    const entry:Entry={poi,approach:new Vector3(x,y+.8,-n),
      anchor:model?.anchor??new Vector3(x,inside&&!reachable?Math.max(y+2.6,inside.base+inside.height+.8):y+2.6,-n),
      reachable,tier:'hidden'}
    entries.push(entry)
    const key=`${Math.floor(x/size)}/${Math.floor(n/size)}`
    const bucket=buckets.get(key)??[]
    bucket.push(entry)
    buckets.set(key,bucket)
  }

  const ray=new Raycaster(), direction=new Vector3(), eye=new Vector3(), screen=new Vector3()
  const hits:ReturnType<Raycaster['intersectObjects']>=[]
  const seen=new Set<string>(),visited=new Set<string>(), dwell=new Map<string,number>()
  let refreshAt=-Infinity, lastOverview=false,lastShow=true,lastPaused=false, visible:Entry[]=[], primary:Entry|undefined
  const clearLine=(from:Vector3,to:Vector3)=>{
    direction.subVectors(to,from)
    const distance=direction.length()
    if(distance<.4)return true
    ray.set(from,direction.multiplyScalar(1/distance))
    ray.far=distance-.28
    hits.length=0
    return ray.intersectObjects(blockers,false,hits).length===0
  }
  const distance=(position:Vector3,anchor:Vector3)=>Math.hypot(position.x-anchor.x,position.z-anchor.z)
  function candidates(position:Vector3){
    const search:Entry[]=[]
    const x=Math.floor(position.x/size), n=Math.floor(-position.z/size)
    const range=Math.ceil(poiSettings.far/size)
    for(let i=x-range;i<=x+range;i++)for(let j=n-range;j<=n+range;j++)search.push(...(buckets.get(`${i}/${j}`)??[]))
    return search
  }
  function tierAt(metres:number,previous:Tier):Tier{
    const {near,middle,far,hysteresis:h}=poiSettings
    if(metres<=near+(previous==='near'?h:previous==='hidden'?0:-h))return 'near'
    if(metres<=middle+(previous==='near'||previous==='middle'?h:previous==='hidden'?0:-h))return 'middle'
    if(metres<=far+(previous==='hidden'?0:h))return 'far'
    return 'hidden'
  }
  const importance=(entry:Entry)=>['viewpoint','nature','harbor','heritage','park'].includes(entry.poi.kind??'')?1:0
  function update(now:number,camera:Camera,position:Vector3,width:number,heightPx:number,
    settings:{overview:boolean;show:boolean;paused:boolean;grounded:boolean;selected:string;route:ReadonlyMap<string,number>}):PoiMarker[]{
    const {overview,show,paused,grounded,selected,route}=settings
    if(paused){primary=undefined;dwell.clear()}
    camera.updateMatrixWorld()
    if(now-refreshAt>=poiSettings.refreshMs||overview!==lastOverview||show!==lastShow||paused!==lastPaused){
      lastOverview=overview;lastShow=show;lastPaused=paused;refreshAt=now
      const pool=overview?entries.filter(entry=>entry.poi.tileId===tileId):candidates(position)
      const previous=new Set(dwell.keys())
      primary=undefined
      visible=[]
      eye.copy(position).y+=1.35
      const sorted=pool.map(entry=>({entry,metres:distance(position,entry.approach)})).sort((a,b)=>
        Number(b.entry.poi.id===selected)-Number(a.entry.poi.id===selected)||
        (overview?Number(route.has(b.entry.poi.id))-Number(route.has(a.entry.poi.id))||importance(b.entry)-importance(a.entry):0)||
        a.metres-b.metres||importance(b.entry)-importance(a.entry))
      let checked=0
      for(const {entry,metres} of sorted){
        if(!overview){
          entry.tier=tierAt(metres,entry.tier)
          if(entry.tier==='hidden')continue
          if(!paused&&entry.reachable&&metres<=poiSettings.near&&clearLine(eye,entry.approach)){
            if(!primary)primary=entry
            if(grounded&&metres<=poiSettings.visit&&!visited.has(entry.poi.id)){
              const since=dwell.get(entry.poi.id)??now
              dwell.set(entry.poi.id,since);previous.delete(entry.poi.id)
              if(now-since>=poiSettings.dwellMs){
                visited.add(entry.poi.id);dwell.delete(entry.poi.id);options.visited(entry.poi.id)
              }
            }
          }
        }
        if(!show)continue
        screen.copy(entry.anchor).project(camera)
        if(Math.abs(screen.x)>1.07||Math.abs(screen.y)>1.12||screen.z<-1||screen.z>1)continue
        if(!overview&&(checked++>=22||!clearLine(camera.position,entry.anchor)))continue
        visible.push(entry)
      }
      for(const id of previous)dwell.delete(id)
    }
    if(!show)return []
    const markers:PoiMarker[]=[]
    const occupied:{left:number;right:number;y:number}[]=[]
    const limit=overview?Math.min(poiSettings.screenLimit,Math.max(4,Math.round(width/125))):poiSettings.screenLimit
    for(const entry of visible){
      screen.copy(entry.anchor).project(camera)
      const x=(screen.x+1)*width*.5,y=(1-screen.y)*heightPx*.5
      if(screen.z<-1||screen.z>1||x<26||x>width-26||y<72||y>heightPx-45)continue
      const labelled=!overview&&entry.tier!=='far'
      const labelWidth=labelled?Math.min(180,width*.29,Math.max(83,entry.poi.name.length*12+20)):0
      const labelLeft=x>width-220
      const left=x-22-(labelLeft?labelWidth:0),right=x+22+(labelLeft?0:labelWidth)
      const overlaps=occupied.some(bounds=>Math.abs(bounds.y-y)<42&&bounds.left<right&&bounds.right>left)
      if(overlaps)continue
      const id=entry.poi.id
      if(!seen.has(id)){seen.add(id);options.discovered(id)}
      markers.push({poi:entry.poi,x,y,distance:Math.round(distance(position,entry.approach)),
        tier:overview?'overview':entry.tier,primary:entry===primary,labelLeft})
      occupied.push({left,right,y})
      if(markers.length>=limit)break
    }
    return markers
  }
  return { update, nearby:()=>lastShow?primary?.poi.id:undefined,
    distanceTo:(id:string,position:Vector3)=>{const entry=entries.find(item=>item.poi.id===id);return entry?Math.round(distance(position,entry.approach)):undefined},
    entries,
  }
}
