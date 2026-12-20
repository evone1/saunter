<script setup lang="ts">
import {ref,watch,computed,onMounted} from 'vue'
import {meters,type RideGuide} from '../scene/rideGuide'
import type {XY,TravelMode} from '../navigation'
const props=defineProps<{guide:RideGuide}>()
const g=props.guide,u=g.ui,canvas=ref<HTMLCanvasElement>(),query=ref(''),searching=ref(false)
const center=ref<XY>(u.position),scale=ref(2),follow=ref(true)
const route=computed(()=>u.state?.route)
const items=computed(()=>g.results(query.value))
const remaining=computed(()=>Math.round((u.state?.remainingM??0)+(route.value?.walkLeg?.distanceM??0)+u.lead))
const minutes=computed(()=>Math.max(1,Math.ceil(((u.state?.remainingS??0)+(route.value?.walkLeg?.durationS??0)+u.lead/(u.planMode==='walk'?1.3:3))/60)))
const instruction=computed(()=>u.arrived?(g.parking?'請停車並按 R 下車，接續步行':'已抵達目的地附近'):u.paused?u.note:u.lead>0?'前往道路起點':u.state?.status==='off-route'?'已偏離路線':u.state?.nextStep?.instruction)
const point=(p:XY):XY=>[160+(p[0]-center.value[0])*scale.value,110-(p[1]-center.value[1])*scale.value]
let cache:{image:HTMLCanvasElement;x:number;y:number;k:number}|undefined
function draw(){
 const c=canvas.value,ctx=c?.getContext('2d')
 if(!ctx||!u.expanded)return
 ctx.setTransform(2,0,0,2,0,0);ctx.fillStyle='#b1d9dd';ctx.fillRect(0,0,320,220)
 const k=scale.value
 if(!cache||cache.k!==k||Math.abs(cache.x-center.value[0])*k>155||Math.abs(cache.y-center.value[1])*k>105){
   const image=document.createElement('canvas')
   image.width=1280;image.height=880
   const ink=image.getContext('2d')!
   ink.setTransform(2,0,0,2,0,0)
   ink.translate(320+(g.origin[0]-center.value[0])*k,220+(center.value[1]-g.origin[1])*k);ink.scale(k,-k)
   ink.lineJoin='round';ink.lineCap='round'
   const path=(rings:number[][][])=>{
     ink.beginPath()
     for(const ring of rings)ring.forEach(([x,y],i)=>i?ink.lineTo(x,y):ink.moveTo(x,y))
   }
   ink.fillStyle='#e5e6cc'
   for(const land of g.cell.land){path(land);ink.fill('evenodd')}
   ink.fillStyle='#c8bdab'
   for(const b of g.cell.buildings){path(b.geometry);ink.fill('evenodd')}
   for(const edge of [true,false]){
     ink.strokeStyle=edge?'#d3c9b4':'#fffaf0'
     for(const r of g.cell.roads){path(r.geometry);ink.lineWidth=Math.max(1.4/k,r.widthM||3)+(edge?1.3/k:0);ink.stroke()}
   }
   cache={image,x:center.value[0],y:center.value[1],k}
 }
 ctx.drawImage(cache.image,-160+(cache.x-center.value[0])*k,-110+(center.value[1]-cache.y)*k,640,440)

 ctx.lineJoin='round';ctx.lineCap='round'
 const trace=(points:XY[],color:string,dash=false)=>{
   ctx.beginPath()
   points.forEach((p,i)=>i?ctx.lineTo(...point(p)):ctx.moveTo(...point(p)))
   ctx.setLineDash(dash?[4,5]:[])
   ctx.lineWidth=7;ctx.strokeStyle='#fff9e8';ctx.stroke()
   ctx.lineWidth=4;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([])
 }
 const r=route.value
 if(r&&u.state){
   if(u.lead)trace([u.position,r.start.point],'#ac6419',true)
   const s=u.state.traveledM
   if(!u.arrived)trace([u.state.matched??r.start.point,...r.points.filter((_,i)=>r.cumulativeM[i]>s)],'#087d72')
   if(r.walkLeg)trace(r.walkLeg.points,'#467baf',true)
 }
 for(const p of g.list){
   const [x,y]=point(p.projected)
   if(x<0||x>320||y<0||y>220)continue
   const target=p.id===u.target?.id
   ctx.fillStyle=target?'#bd4d34':'#946641';ctx.beginPath();ctx.arc(x,y,target?6:2.5,0,Math.PI*2);ctx.fill()
   if(target||k>=4){
     ctx.font='bold 11px sans-serif';ctx.lineWidth=3;ctx.strokeStyle='#fffaef'
     ctx.strokeText(p.name.slice(0,9),x+6,y-4);ctx.fillText(p.name.slice(0,9),x+6,y-4)
   }
 }
 ctx.save()
 ctx.translate(...point(u.position));ctx.rotate(u.heading*Math.PI/180)
 ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(9,10);ctx.lineTo(0,6);ctx.lineTo(-9,10);ctx.closePath()
 ctx.fillStyle='#184c51';ctx.strokeStyle='white';ctx.lineWidth=3;ctx.stroke();ctx.fill();ctx.restore()
}
function locate(){follow.value=true;center.value=u.position;scale.value=2}
function zoom(f:number){scale.value=Math.max(.12,Math.min(10,scale.value*f))}
function fit(){
 const r=route.value
 if(!r)return
 const arr=[...r.points,...(r.walkLeg?.points??[]),u.position,u.target!.projected]
 const xs=arr.map(v=>v[0]),ys=arr.map(v=>v[1])
 const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys)
 follow.value=false;center.value=[(a+b)/2,(c+d)/2];scale.value=Math.min(4,265/(b-a+1),162/(d-c+1))
}
function choose(item:typeof g.list[number],mode:TravelMode){
 if(document.activeElement instanceof HTMLInputElement)document.activeElement.blur()
 searching.value=false;query.value='';g.preview(item,mode);fit()
}
function begin(auto:boolean){g.startGuide(auto);locate()}
let drag:{x:number;y:number;center:XY;id:number}|undefined
function blurButton(e:MouseEvent){(e.target as HTMLElement).closest('button')?.blur()}
function down(e:PointerEvent){
 canvas.value!.setPointerCapture(e.pointerId)
 drag={x:e.clientX,y:e.clientY,center:center.value,id:e.pointerId}
}
function move(e:PointerEvent){
 if(!drag||drag.id!==e.pointerId)return
 follow.value=false
 const k=320/canvas.value!.clientWidth/scale.value
 center.value=[drag.center[0]-(e.clientX-drag.x)*k,drag.center[1]+(e.clientY-drag.y)*k]
}
watch(()=>u.position,p=>{if(follow.value)center.value=p})
watch([center,scale,()=>u.state,()=>u.expanded,()=>u.heading],draw,{flush:'post'})
onMounted(draw)
</script>
<template>
 <Teleport to="body">
 <aside class="ride-guide" :class="{open:u.expanded}" aria-label="拾境導航" @pointerdown.stop @pointerup.stop @pointermove.stop @wheel.stop @click.stop="blurButton" @keydown.stop @keyup.stop @dblclick.stop>
   <button class="handle" @click="u.expanded=!u.expanded">
    <span>⌖　{{u.active?instruction:'拾境導航'}}</span>
    <small>{{u.active?(u.arrived&&!route?.walkLeg?'抵達':meters(remaining)):u.mode==='walk'?'步行':'機車'}}　{{u.expanded?'−':'＋'}}</small>
   </button>
   <div v-show="u.expanded" class="content">
    <div class="search">
     <input aria-label="搜尋目的地" placeholder="搜尋白沙港埠景點" v-model="query" @focus="g.pause();searching=true" @input="searching=true" @keydown.esc="searching=false"/>
     <button @click="searching=!searching">{{searching?'關閉':'搜尋'}}</button>
    </div>
    <div v-if="searching" class="results">
      <button v-for="p in items" :key="p.id" :disabled="!u.ready" @click="choose(p,u.mode)">{{p.name}} <small>{{meters(p.distanceM??0)}}</small></button>
      <p v-if="!items.length">沒有符合的景點</p>
    </div>
    <div class="map">
      <canvas ref="canvas" width="640" height="440" @pointerdown="down" @pointermove="move" @pointerup="drag=undefined" @pointercancel="drag=undefined" @wheel.prevent="zoom($event.deltaY>0 ? .8 : 1.25)"/>
      <div class="tools"><button aria-label="放大地圖" @click="zoom(1.4)">＋</button><button aria-label="縮小地圖" @click="zoom(1/1.4)">−</button><button aria-label="回到我的位置" @click="locate">◎</button></div>
      <small>© OpenStreetMap contributors</small>
    </div>
    <div v-if="u.target" class="details">
     <strong>{{u.target.name}}</strong>
     <div class="row" v-if="!u.active">
       <button v-for="mode in (['walk','scooter'] as const)" :key="mode" :class="{primary:u.planMode===mode}" @click="choose(u.target,mode)">{{mode==='walk'?'步行':'機車'}}</button>
     </div>
     <p v-if="route"><template v-if="!u.arrived||route.walkLeg">{{meters(remaining)}} · 約 {{minutes}} 分鐘</template><template v-else>已抵達附近</template>{{route.walkLeg?' · 含步行':''}} <button @click="fit">全程</button></p>
     <p v-if="u.active&&!u.arrived">{{meters(u.lead||u.state?.distanceToNextM||0)}}　{{instruction}}</p>
     <p v-if="u.preview&&u.planMode!==u.mode">請先按 R {{u.mode==='walk'?'上車':'下車'}}</p>
     <div class="row">
      <button v-if="u.preview" :disabled="u.planMode!==u.mode" @click="begin(false)" class="primary">開始導航</button>
      <button v-if="!u.arrived&&u.mode==='scooter'&&u.planMode==='scooter'&&route" class="primary" @click="u.auto?g.pause():begin(true)">{{u.auto?'暫停':u.paused?'繼續':'自動騎乘'}}</button>
      <button @click="g.cancel();locate()">取消</button>
     </div>
    </div>
    <p v-if="u.note||u.warning">{{u.warning||u.note}} <button v-if="!u.ready" @click="g.load()">重試</button></p>
   </div>
   <div v-if="!u.expanded&&(u.auto||u.paused)" class="row"><button @click="u.auto?g.pause():begin(true)">{{u.auto?'暫停':'繼續'}}</button><button @click="g.cancel()">取消</button></div>
 </aside>
 </Teleport>
</template>
<style scoped>
.ride-guide{position:fixed;left:18px;bottom:68px;z-index:18;max-width:calc(100vw - 36px);background:#fffaf0;color:#304c45;border-radius:21px;overflow:hidden;box-shadow:0 6px 28px #23382f35;font:14px system-ui;border:1px solid #fff9;overscroll-behavior:contain}
.open{width:316px}
button,input{font:inherit;color:inherit;border:0;border-radius:13px;padding:8px;background:#edf0e6;cursor:pointer}
button:hover{filter:brightness(.94)}button:disabled{opacity:.5}
.handle,.primary{color:#fffaf0;background:#34675c}
.handle,.results button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;text-align:left}
.handle{padding:12px 16px;border-radius:0}.handle span{max-width:195px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.content{max-height:clamp(180px,calc(100dvh - 485px),540px);overflow:auto;padding:10px;position:relative}
.search,.row{display:flex;gap:6px}.row button{flex:1}.search input{flex:1;min-width:0;cursor:text}
.map{margin-top:8px;position:relative}
canvas{display:block;width:100%;height:auto;touch-action:none;border-radius:12px;cursor:grab}
.tools{position:absolute;right:6px;top:6px;display:grid;gap:4px}.tools button{background:#fffdf5ee}
.map small{position:absolute;left:5px;bottom:4px;font-size:9px;background:#fffc}
.results{position:absolute;left:10px;right:10px;top:52px;max-height:185px;overflow:auto;z-index:2;background:#fffaf0}
.results button{margin-bottom:2px}.details strong{display:block;margin:8px 0}.details p,p{margin:6px 0}
@media(min-width:601px) and (max-height:820px){.open{left:278px;width:285px}.content{max-height:calc(100dvh - 210px)}}
@media(max-width:600px){.ride-guide{bottom:76px;left:10px}.open{width:min(288px,calc(100vw - 72px))}.content{max-height:clamp(132px,calc(100dvh - 485px),420px)}}
</style>