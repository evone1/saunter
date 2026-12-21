import * as T from 'three'
import {batchScooter} from './scooterBatches'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import type {Traveler} from '../data/characters/vrmTraveler'

type Road={id:string;a:number[];b:number[];width:number}
type Place={osmId:number;tags:{amenity?:string};center:number[]}
type Bike={id:string;x:number;z:number;yaw:number;spin:number;root:T.Group;lod:number}
type Vrm=Traveler['vrm']
const V=T.Vector3,Q=T.Quaternion
const clamp=T.MathUtils.clamp
const axle=new V(1,0,0),up=new V(0,1,0)
const pos=(o:T.Object3D)=>o.getWorldPosition(new V())
// Parts belong to a particular LOD clone. Never retain a detached model.
const partCache=new WeakMap<T.Object3D,Map<string,T.Object3D>>()
function part(root:T.Object3D,name:string){
 let map=partCache.get(root)
 if(!map){map=new Map();partCache.set(root,map)}
 let node=map.get(name)
 if(!node){node=root.getObjectByName(name)!;map.set(name,node)}
 return node
}
const at=(b:Bike,n:string)=>pos(part(b.root,n))
const chunk=(x:number,z:number)=>'3826-c125-E'+(186000+125*Math.floor(x/125))+'-N'+(2472000+125*Math.floor(-z/125))

// Analytic two-link IK in world metres. Preserve the rig's own segment lengths.
function aim(a:T.Object3D,b:T.Object3D,target:T.Vector3){
 const p=pos(a),q=a.getWorldQuaternion(new Q())
 const delta=new Q().setFromUnitVectors(pos(b).sub(p).normalize(),target.clone().sub(p).normalize())
 a.quaternion.copy(a.parent!.getWorldQuaternion(new Q()).invert().multiply(delta).multiply(q))
}
function reach(a:T.Object3D,b:T.Object3D,c:T.Object3D,end:T.Vector3,pole:T.Vector3){
 const start=pos(a),middle=pos(b),l=start.distanceTo(middle),r=middle.distanceTo(pos(c))
 const dir=end.clone().sub(start),d=clamp(dir.length(),Math.abs(l-r)+.0001,l+r-.0001)
 dir.normalize()
 const t=(l*l-r*r+d*d)/(2*d)
 pole.addScaledVector(dir,-pole.dot(dir)).normalize()
 const joint=start.addScaledVector(dir,t).addScaledVector(pole,Math.sqrt(Math.max(0,l*l-t*t)))
 aim(a,b,joint);aim(b,c,end)
}
function pose(v:Vrm,b:Bike,dt:number){
 const h=v.humanoid
 h.resetNormalizedPose()
 const bone=(n:Parameters<typeof h.getNormalizedBoneNode>[0])=>h.getNormalizedBoneNode(n)!
 bone('spine').rotation.x=.29
 bone('chest')?.rotateX(.13)
 bone('neck')?.rotateX(-.26)
 bone('head').rotation.x=-.11
 const parent=v.scene.parent!
 v.scene.position.set(0,0,0)
 const hip=bone('hips')
 const parentRotation=parent.getWorldQuaternion(new Q())
 const seat=parent.worldToLocal(at(b,'SeatCenter')).add(new V(0,.105,.105))
 v.scene.position.copy(seat.sub(parent.worldToLocal(pos(hip))))
 for(const side of ['left','right'] as const){
   const left=side==='left',suffix=left?'L':'R'
   const pole=(x:number,y:number,z:number)=>new V(left?x:-x,y,z).applyQuaternion(parentRotation)
   const foot=bone(`${side}Foot`),rest=at(b,'Footrest'+suffix).add(pole(.045,.079,-.085))
   reach(bone(`${side}UpperLeg`),bone(`${side}LowerLeg`),foot,rest,pole(.24,.4,1))
   foot.quaternion.copy(foot.parent!.getWorldQuaternion(new Q()).invert().multiply(parentRotation))
   reach(bone(`${side}UpperArm`),bone(`${side}LowerArm`),bone(`${side}Hand`),at(b,'Grip'+suffix).add(pole(0,.025,-.065)),pole(.55,-1,-.3))
 }
 v.update(Math.min(dt,1/30))
}
function release(root:T.Object3D){
 const materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>()
 root.traverse(o=>{if(o instanceof T.Mesh){
   geometries.add(o.geometry)
   for(const m of [o.material].flat())materials.add(m)
 }})
 for(const g of geometries)g.dispose()
 for(const m of materials)m.dispose()
}
export function createScooters(parent:T.Object3D,player:T.Object3D,vrm:Vrm,roads:Road[],places:Place[],
 blocked:(point:number[])=>string,spawnYaw:number,height:(x:number,z:number)=>number,stateOf:(id:string)=>string|undefined,surface:(x:number,z:number)=>number){
 const bikes:Bike[]=[],models:T.Group[]=[],abort=new AbortController()
 let riding:Bike|undefined,speed=0,steer=0,roll=0,braking=false,backing=false
 let blockedDirection=0,clock=0
 let message='',expires=0,time=0
 const group=new T.Group()
 group.name='05A • scooter fleet'
 parent.add(group)
 const hud=document.createElement('div')
 hud.style.cssText='position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:12;background:#283e37e8;color:#fff8e9;border-radius:18px;padding:9px 16px;font:14px system-ui;pointer-events:none;max-width:80vw'
 hud.hidden=true;document.body.append(hud)
 const say=(s:string)=>{message=s;expires=performance.now()+1700}
 const dist=(b:Bike)=>Math.hypot(b.x-player.position.x,b.z-player.position.z)
 function clear(x:number,z:number,yaw:number,skip?:Bike){
   const sx=Math.sin(yaw),sz=Math.cos(yaw),y=height(x,z)
   for(const d of [0,.58,-.58]){
     const X=x+d*sx,Z=z+d*sz
     if(blocked([X,-Z])||(d!==0&&Math.abs(height(X,Z)-y)>.27))return false
     for(const o of bikes)if(o!==skip){
       // Conservative broad phase around the unchanged 0.58 m segment + 0.68 m radius.
       const dx=X-o.x,dz=Z-o.z
       if(Math.abs(dx)>1.27||Math.abs(dz)>1.27)continue
       const sin=Math.sin(o.yaw),cos=Math.cos(o.yaw)
       const a=clamp(dx*sin+dz*cos,-.58,.58)
       if(Math.hypot(dx-a*sin,dz-a*cos)<.68)return false
     }
   }
   return true
 }
 function ground(b:Bike,lean=0,dt=0){
   const h=(d:number)=>surface(b.x+d*Math.sin(b.yaw),b.z+d*Math.cos(b.yaw))
   const f=h(.64),r=h(-.636)
   const y=(f+r)/2,pitch=-Math.atan2(f-r,1.276)
   // Only filter the visual suspension. Collision probes always use terrain coordinates.
   const rideY=dt?clamp(T.MathUtils.damp(b.root.position.y,y,32,dt),y-.035,y+.035):y
   b.root.position.set(b.x,rideY,b.z)
   b.root.rotation.set(dt?T.MathUtils.damp(b.root.rotation.x,pitch,17,dt):pitch,b.yaw,lean,'YXZ')
 }
 function add(id:string,x:number,z:number,yaw:number){
   if(Math.hypot(x-player.position.x,z-player.position.z)<1.4||bikes.some(o=>Math.hypot(x-o.x,z-o.z)<7)||!clear(x,z,yaw))return false
   const root=new T.Group()
   group.add(root)
   const b={id,x,z,yaw,root,lod:-1,spin:0}
   bikes.push(b);return true
 }
 const lanes=roads.filter(r=>r.width>=3&&Math.hypot(r.a[0]-r.b[0],r.a[1]-r.b[1])>=6)
 const bearing=(r:Road)=>Math.atan2(r.b[0]-r.a[0],r.a[1]-r.b[1])
 function roadside(r:Road,id:string){
   const yaw=bearing(r)
   for(const side of [1,-1]){
     const w=side*(r.width/2+.42)
     const dx=r.b[0]-r.a[0],dn=r.b[1]-r.a[1],len=Math.hypot(dx,dn)
     const entry=bikes.find(o=>o.id==='port-terminal')
     // Leave the perpendicular apron-to-road approach clear of parked vehicles.
     const projection=entry?((entry.x-r.a[0])*dx+(-entry.z-r.a[1])*dn)/len:Infinity
     const shift=entry&&len>26&&Math.abs(projection-len/2)<6&&
       Math.hypot(entry.x-r.a[0]-projection*dx/len,-entry.z-r.a[1]-projection*dn/len)<50
     const t=shift?(projection>len/2 ? .25 : .75):.5
     if(add(id,r.a[0]+dx*t+w*Math.cos(yaw),-r.a[1]-dn*t-w*Math.sin(yaw),yaw))return true
   }
   return false
 }
 // Only offer a starter vehicle on the validated terminal approach, never at arbitrary spawns.
 if(new URLSearchParams(location.search).get('visit')==='harbour-terminal'&&Math.hypot(player.position.x-629.494,player.position.z+690.398)<24){
   const options=[]
   for(let i=0;i<8;i++){
     const a=spawnYaw+i*Math.PI/4
     const x=player.position.x+1.85*Math.sin(a),z=player.position.z+1.85*Math.cos(a)
     if(!clear(x,z,a))continue
     for(const yaw of [a,a+Math.PI/2,a-Math.PI/2]){
       let length=0
       while(length<10&&clear(x+length*Math.sin(yaw),z+length*Math.cos(yaw),yaw))length+=.5
       if(length>1)options.push({x,z,yaw,score:length+3*Math.cos(a-spawnYaw)})
     }
   }
   const best=options.sort((a,b)=>b.score-a.score)[0]
   if(best)add('port-terminal',best.x,best.z,best.yaw)
 }
 // Existing port and western access road IDs. Other stops derive from OSM places and roads.
 for(const id of ['232294168:11','232294171:5']){
   const lane=lanes.find(v=>v.id===id)
   if(lane)roadside(lane,'port-'+id)
 }
 for(const p of places.filter(p=>p.tags.amenity==='parking')){
   const [x,n]=p.center
   const closest=[...lanes].sort((a,b)=>Math.hypot(x-a.a[0],n-a.a[1])-Math.hypot(x-b.a[0],n-b.a[1]))[0]
   if(!closest)continue
   for(const dx of [0,2,-2,4,-4])if(add('parking-'+p.osmId,x+dx,-n,bearing(closest)))break
 }
 const distance=(r:Road)=>Math.hypot((r.a[0]+r.b[0])/2-player.position.x,(r.a[1]+r.b[1])/2+player.position.z)
 for(const r of lanes.sort((a,b)=>distance(a)-distance(b))){
   if(bikes.length>=15)break
   if(bikes.some(b=>Math.hypot(b.x-(r.a[0]+r.b[0])/2,b.z+(r.a[1]+r.b[1])/2)<(distance(r)<12?7:105)))continue
   roadside(r,'road-'+r.id)
 }
 function swap(b:Bike,lod:number){
   if(b.lod===lod||lod>=0&&!models[lod])return
   partCache.delete(b.root);b.root.clear();b.lod=lod
   if(lod>=0){b.root.add(models[lod].clone());ground(b)}
 }
 async function load(){
   for(const i of [0,1]){
     const res=await fetch('/.data/scooter/scooter-lod'+i+'.glb',{signal:abort.signal})
     if(!res.ok)throw Error('Scooter '+res.status)
     const {scene}=await new GLTFLoader().parseAsync(await res.arrayBuffer(),'')
     if(abort.signal.aborted){release(scene);return}
     batchScooter(scene,i===1)
     scene.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}})
     models[i]=scene
   }
 }
 void load().catch(e=>{if(!abort.signal.aborted){say('車輛載入失敗，仍可步行');console.warn(e)}})
 function parkedAt(x:number,z:number){
   return bikes.some(b=>{
     if(b.lod<0||b===riding)return false
     const dx=x-b.x,dz=z-b.z
     if(Math.abs(dx)>1.20||Math.abs(dz)>1.20)return false
     const s=Math.sin(b.yaw),c=Math.cos(b.yaw)
     return Math.hypot(dx*c-dz*s,Math.max(0,Math.abs(dx*s+dz*c)-.58))<.61
   })
 }
 function nearest(){return bikes.find(b=>b.lod>=0&&dist(b)<2.65&&Math.abs(player.position.y-b.root.position.y)<.6)}
 function toggle(){
   if(!riding){
     const b=nearest()
     if(!b||!models[0]){say('請靠近速克達');return false}
     if(!clear(b.x,b.z,b.yaw,b))return false
     for(let i=1;i<10;i++){
       const x=T.MathUtils.lerp(player.position.x,b.x,i/10),z=T.MathUtils.lerp(player.position.z,b.z,i/10)
       if(blocked([x,-z])||Math.abs(height(x,z)-player.position.y)>.6){say('請從車側靠近');return false}
     }
     swap(b,0);riding=b;expires=0
     player.position.copy(b.root.position);player.quaternion.copy(b.root.quaternion)
     pose(vrm,b,0);vrm.springBoneManager?.reset()
     return true
   }
   if(Math.abs(speed)>.05){say('請先按住空白鍵停車');return false}
   const b=riding
   for(const side of [1,-1])for(const offset of [0,-.5,.5]){
     const x=b.x+side*Math.cos(b.yaw)+offset*Math.sin(b.yaw),z=b.z-side*Math.sin(b.yaw)+offset*Math.cos(b.yaw)
     if([.25,.5,.75,1].some(t=>blocked([b.x+(x-b.x)*t,-b.z-(z-b.z)*t]))||Math.abs(height(x,z)-b.root.position.y)>.3)continue
     if(bikes.some(o=>o!==b&&Math.hypot(o.x-x,o.z-z)<1.25))continue
     riding=undefined;speed=steer=roll=0;braking=false
     ground(b);animateParts(b)
     player.position.set(x,height(x,z),z);player.rotation.set(0,b.yaw,0)
     vrm.scene.position.set(0,0,0);vrm.humanoid.resetNormalizedPose();vrm.update(0);vrm.springBoneManager?.reset()
     say('已停車');return true
   }
   say('兩側空間不足，請換個位置');return false
 }
 function animateParts(b:Bike){
   for(const name of ['FrontWheel','RearWheel','Steering']){
     const o=part(b.root,name)
     o.quaternion.copy(part(models[0],name).quaternion)
     o.rotateOnAxis(name==='Steering'?up:axle,name==='Steering'?steer:b.spin)
   }
 }
 function update(dt:number,walk:boolean,forward:number,side:number,paused:boolean,cruise?:number){
   group.visible=walk
   time-=dt
   if(time<=0){
     time=.2
     for(const b of bikes){
       const d=dist(b),state=stateOf(chunk(b.x,b.z))
       const unloaded=state==='idle'&&d>55
       swap(b,b===riding?0:!walk||unloaded||d>100?-1:d<(b.lod===0?29:23)?0:1)
     }
   }
   const b=riding
   if(b&&walk){
     const wanted=paused||braking||forward<0?0:cruise!==undefined?cruise:backing?-1.35:forward>0?10:0
     if(Math.sign(wanted)!==blockedDirection)blockedDirection=0
     const goal=blockedDirection?0:wanted
     clock=Math.min(clock+dt,.1)
     while(clock>=1/120){
       const step=1/120
       clock-=step
       const accel=braking?10:forward<0?6:cruise!==undefined?(speed>cruise?5:2.4):backing?2.2:forward>0?3.5:1.6
       speed=paused?0:speed+clamp(goal-speed,-accel*step,accel*step)
       steer=T.MathUtils.damp(steer,-side*.52/(1+Math.abs(speed)*.16),9,step)
       const steps=Math.max(1,Math.ceil(Math.abs(speed)*step/.13))
       for(let i=0;i<steps;i++){
         const d=speed*step/steps,yaw=b.yaw+d*Math.tan(steer)/1.276
         const x=b.x+d*Math.sin(yaw),z=b.z+d*Math.cos(yaw)
         if(d&&!clear(x,z,yaw,b)){
           blockedDirection=Math.sign(d)
           speed=0
           clock=0
           say(d>0?'前方受阻 · 按住 X 倒車':'後方受阻')
           break
         }
         b.x=x;b.z=z;b.yaw=yaw;b.spin=(b.spin+d/.248)%(Math.PI*2)
       }
       const target=-clamp(speed*speed*Math.tan(steer)/25,-.32,.32)
       roll+=clamp(T.MathUtils.damp(roll,target,7,step)-roll,-step*1.05,step*1.05)
     }
     ground(b,roll,dt);animateParts(b)
     player.position.copy(b.root.position);player.quaternion.copy(b.root.quaternion)
     pose(vrm,b,dt)
   }
   const text=performance.now()<expires?message:b?Math.round(speed*3.6)+' km/h　空白鍵 煞車 · X 倒車 · R 下車':nearest()?'R　騎乘速克達':''
   hud.hidden=!walk||paused||!text
   if(hud.textContent!==text)hud.textContent=text
 }
 function dispose(){
   abort.abort();hud.remove();group.removeFromParent()
   if(riding){vrm.scene.position.set(0,0,0);vrm.humanoid.resetNormalizedPose()}
   group.clear();models.forEach(release);models.length=0;bikes.length=0;riding=undefined
 }
 return {update,dispose,toggle,bikes,parkedAt,canPass:(x:number,z:number,yaw:number)=>clear(x,z,yaw,riding),get riding(){return riding},brake:(v:boolean)=>{braking=v},reverse:(v:boolean)=>{backing=v},
   stop:()=>{speed=clock=blockedDirection=0;braking=backing=false},getState:()=>({version:1,tileId:'3826-E186000-N2472000',mode:riding?'scooter':'walk',
     east:player.position.x,north:-player.position.z,headingRad:(Math.PI-(riding?.yaw??player.rotation.y)+Math.PI*2)%(Math.PI*2),
     speedMps:speed,vehicleId:riding?.id??null})}
}
