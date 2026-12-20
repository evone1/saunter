import * as T from 'three'
import { shallowReactive, markRaw } from 'vue'
import { loadLiuqiuNavigator, pointAt, destinationsFromPois, searchDestinations, type Destination, type NavigationSession, type Navigator, type NavState, type NavRoute, type XY, type TravelMode } from '../navigation'
import type {GridSceneCell} from './geography'
import {pois} from '../data/places'
import type {createScooters} from './scooters'
import {navigationSample} from './vehicleNavigation'

type Fleet=ReturnType<typeof createScooters>
const distance=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const meters=(n:number)=>n>=1000?(n/1000).toFixed(1)+' km':Math.round(n)+' m'

export function createRideGuide(fleet:Fleet,cell:GridSceneCell,origin:XY,parent:T.Object3D,ground:(x:number,z:number)=>number){
 let nav:Navigator|undefined,session:NavigationSession|undefined,closed=false,clock=0,next=0,roadNext=0
 let previous:NavRoute|undefined,stall=0,joined=false,planStart:XY=[0,0],walkPending=false
 const sample=()=>navigationSample(fleet.getState(),origin,clock)
 const start=sample()
 const ui=shallowReactive({
   expanded:false,ready:false,active:false,auto:false,paused:false,preview:false,
   target:null as Destination|null,planMode:start.mode,mode:start.mode,
   state:null as NavState|null,position:start.update.position,heading:start.update.headingDeg,
   lead:0,warning:'',note:'',arrived:false,reroutes:0,revision:0
 })
 const list=destinationsFromPois(pois).filter(p=>p.tileId===cell.id)
 const results=(q:string)=>searchDestinations(list,q,{near:ui.position,limit:12})
 function load(){
   loadLiuqiuNavigator().then(n=>{if(!closed){nav=n;ui.ready=true;ui.note=''}})
    .catch(()=>{if(!closed)ui.note='道路資料載入失敗，請重試'})
 }
 load()
 const lines=new T.Group()
 lines.name='05C • route';parent.add(lines)
 const materials=[0x16857f,0xe29642,0x518ec4].map(color=>new T.MeshBasicMaterial({color,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3,depthWrite:false}))
 const ranges:{mesh:T.Mesh;ends:number[]}[]=[]
 function clear(){
   for(const {mesh} of ranges)mesh.geometry.dispose()
   ranges.length=0;lines.clear()
 }
 // Scene-local ribbons, subdivided before projection to follow changes in grade.
 function ribbon(points:XY[],style:number){
   const xyz:number[]=[],ends:number[]=[]
   let length=0
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],d=distance(a,b)
     if(d<.001)continue
     const count=Math.ceil(d/.8),dx=(b[0]-a[0])/count,dn=(b[1]-a[1])/count
     const w=(style===0 ? .23 : .135)*count/d
     const pair=(j:number)=>{
       const x=a[0]-origin[0]+j*dx,z=origin[1]-a[1]-j*dn
       if(x<0||z>0||x>cell.properties.widthMeters||-z>cell.properties.heightMeters)return null
       const y=ground(x,z)+.075
       return [[x+dn*w,y,z+dx*w],[x-dn*w,y,z-dx*w]]
     }
     let left=pair(0)
     for(let j=1;j<=count;j++){
       const right=pair(j)
       length+=d/count
       if(left&&right&&(!style||j%3!==0)){
         xyz.push(...left[0],...left[1],...right[0],...right[0],...left[1],...right[1])
         ends.push(length)
       }
       left=right
     }
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
   const mesh=new T.Mesh(g,materials[style]);lines.add(mesh);ranges.push({mesh,ends})
 }
 function accept(s:NavState){
   ui.state=s
   const r=s.route
   if(!r){clear();previous=undefined;ui.note='這裡找不到可行路線';ui.auto=ui.active=ui.preview=false;return}
   if(previous!==r){
     clear();previous=r;ui.revision++
     planStart=ui.position
     joined=r.start.distanceM<3
     ribbon(r.points,0);ribbon([planStart,r.start.point],1)
     if(r.walkLeg)ribbon(r.walkLeg.points,2)
     if(s.events.includes('rerouted')){ui.reroutes++;ui.note='已更新路線'}
   }
   if(distance(ui.position,r.start.point)<3||s.offsetM<2.5)joined=true
   ui.lead=joined?0:distance(ui.position,r.start.point)
   const done=ui.active&&s.status==='arrived'&&joined
   ui.arrived=done
   if(done&&ui.auto){fleet.stop();ui.auto=false}
   if(done&&r.walkLeg)walkPending=true
   for(const [i,{mesh,ends}] of ranges.entries()){
     const passed=i===0?(done?Infinity:s.traveledM):i===1?(joined?Infinity:distance(planStart,r.start.point)-ui.lead):0
     const j=ends.findIndex(d=>d>=passed)
     mesh.geometry.setDrawRange(j<0?ends.length*6:j*6,j<0?0:Infinity)
   }
 }
 function cancel(){
   if(ui.auto||ui.paused)fleet.stop()
   session?.stop();session=undefined;previous=undefined;clear()
   ui.auto=ui.paused=ui.active=ui.preview=ui.arrived=walkPending=false
   ui.state=ui.target=null;ui.note='';ui.lead=0;ui.reroutes=0;stall=0
 }
 function preview(target:Destination,mode:TravelMode){
   if(!nav)return
   cancel();ui.target=target;ui.planMode=mode;ui.preview=true
   const now=sample();ui.position=now.update.position
   session=nav.createSession({mode,to:target.projected,destinationName:target.name,arriveM:mode==='scooter'?2:5})
   accept(session.start(now.update))
 }
 function startGuide(auto:boolean){
   if(!session||!ui.state?.route||ui.planMode!==ui.mode||auto&&ui.mode!=='scooter')return
   if(auto&&ui.state.route.tiles.some(t=>t.tileId!==cell.id)){ui.note='跨幅路線僅供預覽';return}
   ui.active=true;ui.preview=false;ui.auto=auto;ui.paused=false;ui.note='';stall=0
   const now=sample();ui.position=now.update.position
   accept(session.start(now.update))
 }
 function pause(reason='已暫停'){
   if(!ui.auto)return
   ui.auto=false;ui.paused=true;ui.note=reason;fleet.stop()
 }
 const pauseOnBlur=()=>pause('視窗失焦，已暫停')
 window.addEventListener('blur',pauseOnBlur)
 function takeover(){
   if(ui.auto||ui.paused){
     ui.auto=ui.paused=false;ui.note='已切換手動導航'
   }
 }
 function tick(dt:number,enabled:boolean){
   lines.visible=enabled
   if(!enabled){pause();return}
   clock+=dt*1000
   const now=sample(),p=now.update.position
   if(clock>=next||ui.mode!==now.mode){
     next=clock+150
     if(distance(ui.position,p)>.001)ui.position=p
     ui.heading=now.update.headingDeg
     const changed=ui.mode!==now.mode
     ui.mode=now.mode
     if(changed&&ui.active&&session){
       takeover();ui.planMode=now.mode;walkPending=false;ui.note=''
       accept(session.setMode(now.mode,now.update))
     }else if(ui.active&&session&&!ui.paused){
       if(ui.arrived&&previous&&distance(p,previous.end.point)>14){
         walkPending=false;accept(session.start(now.update))
       }else if(!ui.arrived)accept(session.update(now.update))
     }
     if(!ui.preview&&!ui.active)ui.planMode=now.mode
     if(clock>=roadNext||changed){
       roadNext=clock+600
       const info=nav?.roadAt(p,now.mode,fleet.getState().speedMps>.4?ui.heading:undefined)
       ui.warning=info?.status==='closed'?'地圖標示禁行':info?.status==='wrong-way'?'地圖標示逆向':''
     }
   }
   const s=ui.state,r=s?.route
   if(!ui.auto||!r||!s||!fleet.riding)return
   if(r.tiles.some(t=>t.tileId!==cell.id)||ui.warning){pause(ui.warning||'即將離開圖幅');return}
   const speed=fleet.getState().speedMps
   const look=Math.min(7,3+speed*.55)
   const offset=joined?s.traveledM:0
   // Turn across the shoulder early enough to miss parked vehicles at the entry.
   const entering=joined||distance(p,r.start.point)<Math.max(7,look)
   const station=Math.min(r.distanceM,offset+look)
   const aim:XY=entering?[...pointAt(r.points,r.cumulativeM,station)]:[...r.start.point]
   if(entering){
     const back=pointAt(r.points,r.cumulativeM,Math.max(0,station-2))
     const span=distance(aim,back)
     if(span>.05){
       // Keep right of the road axis. Some pier supports lie directly on it.
       const dx=(aim[1]-back[1])/span,dn=(back[0]-aim[0])/span
       for(const width of [1.15,.8,0]){
         const x=aim[0]+dx*width,y=aim[1]+dn*width
         if(fleet.canPass(x-origin[0],origin[1]-y,Math.atan2(-dn,-dx))){
           aim[0]=x;aim[1]=y;break
         }
       }
     }
   }
   const delta=Math.atan2(aim[0]-p[0],p[1]-aim[1])-fleet.riding.yaw
   const error=Math.atan2(Math.sin(delta),Math.cos(delta))
   const curvature=2*Math.sin(error)/Math.max(1,distance(p,aim))
   const turn=Math.abs(error)>1.55?Math.sign(error):T.MathUtils.clamp(Math.atan(1.276*curvature)/(.52/(1+speed*.16)),-1,1)
   const limit=(r.segments.find(v=>v.toM>=offset)?.speedKmh??18)/3.6
   const target=Math.min(joined?Math.min(limit,7):3.8,Math.max(1.1,6.8/(1+4*Math.abs(error))),
     Math.sqrt(6*Math.max(.12,distance(p,r.end.point)-1)))
   stall=speed<.1?stall+dt:0
   if(stall>1.1){pause('前方受阻，請手動接管');return}
   return {speed:target,side:-turn}
 }
 return markRaw({ui,cell,origin,list,results,load,preview,cancel,startGuide,pause,takeover,tick,
   get leadFrom(){return planStart},get parking(){return walkPending},
   dispose(){closed=true;window.removeEventListener('blur',pauseOnBlur);cancel();lines.removeFromParent();materials.forEach(m=>m.dispose())}})
}
export type RideGuide=ReturnType<typeof createRideGuide>
