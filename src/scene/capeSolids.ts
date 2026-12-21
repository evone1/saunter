import {fuAnHallId} from './fuAnTemple'
import type {Building} from './structure'

// Walk and ride blockers for the props fuAnTemple.ts places outside the OSM
// footprint (the hall itself already collides as a building). Same frame as
// fuAn(): origin at the middle of ring[3]→ring[4], u along that edge, v away
// from the hall. Sizes follow the props, plus the traveller's shoulder.
const PAD=.3
type Box={u:number;v:number;hu:number;hv:number}
const boxes:Box[]=[
  {u:6.9,v:-.38,hu:1.12,hv:1.05},                      // side altar
  ...[[5.25,2.89],[6.16,3.12],[7.15,3.35]].map(([u,v])=>({u,v,hu:.3,hv:.84})), // parked scooters
]
const posts:[number,number,number][]=[
  ...[-1.44,1.44].flatMap(du=>[-1.44,1.44].map(dv=>[12.05+du,-2.92+dv,.09] as [number,number,number])), // shelter posts
  [-7.4,5.5,.35],[17.4,8.5,.35],                        // temple trees
]
const rail={u0:9,v0:-5.3,u1:9+32*.56,v1:-5.3-.04*32,half:.04}   // seaside railing

export function capeSolids(buildings:readonly Building[]){
  const item=buildings.find(b=>b.id===fuAnHallId)
  if(!item||item.ring.length<5)return undefined
  const a=item.ring[3],b=item.ring[4]
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),cos=Math.cos(angle),sin=Math.sin(angle)
  const e=(a[0]+b[0])/2,n=(a[1]+b[1])/2
  const du=rail.u1-rail.u0,dv=rail.v1-rail.v0,len2=du*du+dv*dv
  return (east:number,north:number)=>{
    const x=east-e,y=north-n
    if(x*x+y*y>40*40)return false
    const u=x*cos+y*sin,v=x*sin-y*cos
    for(const q of boxes)if(Math.abs(u-q.u)<q.hu+PAD&&Math.abs(v-q.v)<q.hv+PAD)return true
    for(const [pu,pv,r] of posts)if(Math.hypot(u-pu,v-pv)<r+PAD)return true
    const t=Math.max(0,Math.min(1,((u-rail.u0)*du+(v-rail.v0)*dv)/len2))
    return Math.hypot(u-rail.u0-t*du,v-rail.v0-t*dv)<rail.half+PAD
  }
}
