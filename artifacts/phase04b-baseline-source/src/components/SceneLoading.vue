<script setup lang="ts">
// Boarding-pass loader shared by both directions of travel (island → 3D tile,
// 3D tile / globe → island puzzle map). Everything shown comes from props:
// route, traveller, tile and the real loading stage reported by SceneCanvas.
// The bar is split into one equal segment per real stage; the in-stage share
// only comes from counted work (e.g. texture uploads), so "5 / 6" always sits
// inside the fifth segment. Nothing advances on a timer. Pure SVG + CSS.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props=withDefaults(defineProps<{
  status:'loading'|'arrived'|'error'
  stage:number
  stageCount:number
  stageFraction?:number
  label:string
  direction?:'outbound'|'return'
  from:string
  to:string
  title:string
  subtitle:string
  number?:string
  tileId?:string
  image?:string
  artLabel?:string
  traveler:string
  mode:string
  error?:string
  backLabel?:string
}>(),{stageFraction:0,direction:'outbound',backLabel:'返回地理拼圖'})
const emit=defineEmits<{retry:[];back:[]}>()

const route=ref<SVGPathElement>()
const shown=ref(0)
const plane=ref({x:16,y:62,angle:-40})
const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches
let frame=0,length=0

const target=computed(()=>{
  if(props.status==='arrived')return 1
  const count=Math.max(1,props.stageCount),done=Math.max(0,Math.min(count,props.stage)-1)
  return Math.min(1,(done+Math.max(0,Math.min(1,props.stageFraction)))/count)
})
function placePlane(p:number){
  const path=route.value
  if(!path)return
  length||=path.getTotalLength()
  const at=Math.max(0,Math.min(1,p))*length
  const a=path.getPointAtLength(Math.max(0,at-1)),b=path.getPointAtLength(Math.min(length,at+1)),c=path.getPointAtLength(at)
  plane.value={x:c.x,y:c.y,angle:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI}
}
function tick(){
  // Ease toward the reported progress; never run ahead of it. On arrival the
  // plane closes the remaining gap quickly while the ticket fades.
  const goal=target.value,rate=props.status==='arrived'?.22:.085
  shown.value+=reduced?goal-shown.value:(goal-shown.value)*rate
  if(Math.abs(goal-shown.value)<.0005)shown.value=goal
  placePlane(shown.value)
  frame=requestAnimationFrame(tick)
}
onMounted(()=>{placePlane(0);frame=requestAnimationFrame(tick)})
onBeforeUnmount(()=>cancelAnimationFrame(frame))
watch(()=>props.status,status=>{if(status==='loading'&&target.value<shown.value)shown.value=target.value})

const travelled=computed(()=>`${(length||1)*shown.value} ${(length||1)*2}`)
const today=new Date()
const date=`${today.getFullYear()}.${String(today.getMonth()+1).padStart(2,'0')}.${String(today.getDate()).padStart(2,'0')}`
const stageText=computed(()=>props.status==='arrived'?`${props.stageCount} / ${props.stageCount}`:`${Math.max(1,Math.min(props.stage,props.stageCount))} / ${props.stageCount}`)
// Decorative barcode: bar widths come from the tile number and date only.
const bars=computed(()=>{
  const seed=`${props.number??''}${props.tileId??''}${date}`
  let h=2166136261
  const out:{x:number;w:number}[]=[]
  let x=0
  for(let i=0;x<118;i++){
    h=Math.imul(h^seed.charCodeAt(i%Math.max(1,seed.length))^i,16777619)>>>0
    const w=1+(h%3),gap=1+((h>>>3)%3)
    out.push({x,w});x+=w+gap
  }
  return out
})
</script>

<template>
  <div class="scene-loading" :class="[`is-${status}`,`is-${direction}`,{'is-reduced':reduced}]" role="status" aria-live="polite"
    :aria-busy="status==='loading'">
    <div class="scene-loading-sky" aria-hidden="true">
      <svg class="scene-loading-lanes" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
        <path d="M-40 560 C 240 360, 520 300, 1240 140"/><path d="M-40 640 C 360 520, 760 520, 1240 380"/><path d="M80 -20 C 260 200, 300 420, 180 720"/>
      </svg>
      <svg class="scene-loading-cloud cloud-a" viewBox="0 0 120 40"><path d="M14 32c-8 0-10-10-2-12 0-9 12-12 17-5 4-10 20-10 23 0 6-4 15 0 13 7 9 0 9 10 1 10z"/></svg>
      <svg class="scene-loading-cloud cloud-b" viewBox="0 0 120 40"><path d="M14 32c-8 0-10-10-2-12 0-9 12-12 17-5 4-10 20-10 23 0 6-4 15 0 13 7 9 0 9 10 1 10z"/></svg>
    </div>
    <section class="scene-loading-card" :aria-label="`${from} 到 ${to} 的旅程票券`">
      <div class="pass-main">
        <header class="pass-head"><b class="pass-brand">Saunter <i>拾境</i></b><span>{{direction==='return'?'RETURN PASS':'BOARDING PASS'}}</span></header>
        <figure v-if="image" class="pass-art"><img :src="image" alt="" decoding="async"><figcaption v-if="artLabel">{{artLabel}}</figcaption></figure>
        <div class="pass-headline">
          <h2>{{status==='error'?'這段航程遇到了亂流':title}}</h2>
          <p v-if="status!=='error'">{{subtitle}}</p>
        </div>
        <div class="pass-route">
          <div class="pass-port"><small>FROM</small><b>{{from}}</b></div>
          <svg class="scene-loading-route" viewBox="0 0 260 80" aria-hidden="true">
            <defs>
              <mask :id="`saunter-route-${direction}`" maskUnits="userSpaceOnUse">
                <path d="M16 62 C 70 10, 186 6, 238 50" fill="none" stroke="#fff" stroke-width="6" :stroke-dasharray="travelled"/>
              </mask>
            </defs>
            <path ref="route" class="route-base" d="M16 62 C 70 10, 186 6, 238 50"/>
            <path class="route-done" d="M16 62 C 70 10, 186 6, 238 50" :mask="`url(#saunter-route-${direction})`"/>
            <g class="route-origin"><circle cx="16" cy="62" r="4.5"/><circle cx="16" cy="62" r="1.7"/></g>
            <g class="route-destination" :class="{arrived:status==='arrived'}">
              <path d="M238 35c-5.6 0-9.4 3.9-9.4 8.9 0 6.7 9.4 15 9.4 15s9.4-8.3 9.4-15c0-5-3.8-8.9-9.4-8.9z"/>
              <circle cx="238" cy="44" r="2.9"/>
            </g>
            <g class="route-plane" :transform="`translate(${plane.x} ${plane.y}) rotate(${plane.angle})`">
              <g class="route-plane-body">
                <path d="M11 0 L-7.5 -9 L-4 0 L-7.5 9 Z"/>
                <path class="plane-fold" d="M11 0 L-4 0 L-7.5 9"/>
              </g>
            </g>
          </svg>
          <div class="pass-port is-dest"><small>TO</small><b>{{to}}</b></div>
        </div>
        <dl class="pass-fields">
          <div><dt>TRAVELER</dt><dd>{{traveler}}</dd></div>
          <div><dt>DATE</dt><dd>{{date}}</dd></div>
          <div><dt>MODE</dt><dd>{{mode}}</dd></div>
          <div v-if="tileId" class="is-wide"><dt>TILE</dt><dd>{{tileId}}</dd></div>
        </dl>
        <div v-if="status!=='error'" class="pass-status">
          <p class="scene-loading-stage">{{status==='arrived'?'已抵達，祝旅途愉快。':label}}</p>
          <div class="scene-loading-progress" role="progressbar" :aria-valuenow="Math.min(stage,stageCount)" aria-valuemin="0" :aria-valuemax="stageCount"
            :aria-valuetext="`${label}（第 ${stageText} 段）`">
            <i><b :style="{transform:`scaleX(${Math.max(.015,shown)})`}"></b><span v-for="n in stageCount-1" :key="n" class="tick" :style="{left:`${n/stageCount*100}%`}"></span></i>
            <span>{{stageText}}</span>
          </div>
        </div>
        <template v-else>
          <p class="scene-loading-error">這段航程暫時中斷了，資料沒有順利抵達。可以重新載入，或先回到上一站。</p>
          <small v-if="error" class="scene-loading-error-detail">{{error}}</small>
          <div class="scene-loading-actions">
            <button type="button" class="ui-button ui-button--primary" @click="emit('retry')">重新載入</button>
            <button type="button" class="ui-button ui-button--secondary" @click="emit('back')">{{backLabel}}</button>
          </div>
        </template>
      </div>
      <aside class="pass-stub" aria-hidden="true">
        <span class="stub-kicker">TRAVEL PASS</span>
        <small>NO.</small>
        <b class="pass-no">{{number||'—'}}</b>
        <div class="stub-dest"><small>DESTINATION</small><b>{{to}}</b></div>
        <span class="pass-stamp"><b>拾境</b><i>{{date.slice(2)}}</i></span>
        <svg class="pass-barcode" viewBox="0 0 120 30" preserveAspectRatio="none"><rect v-for="(bar,i) in bars" :key="i" :x="bar.x" y="0" :width="bar.w" height="30"/></svg>
      </aside>
    </section>
  </div>
</template>

<style scoped>
.scene-loading{
  position:absolute;inset:0;z-index:3;display:grid;place-items:center;padding:92px 24px 32px;overflow-x:hidden;overflow-y:auto;
  background:radial-gradient(ellipse 70% 60% at 50% 46%,#f7f6ee 0%,#eef3ee 62%,#e5eeeb 100%);
  color:var(--ink,#293c3a);pointer-events:auto;
  --pass-bg:#fffdf7;--pass-line:#d9dccf;--pass-hole:#f1f3ec;
}
/* Arrived: the scene underneath is already usable, so clicks pass through
   while the plane lands and the ticket fades. */
.scene-loading.is-arrived{pointer-events:none}
.scene-loading-sky{position:absolute;inset:0;overflow:hidden;pointer-events:none;
  background-image:radial-gradient(rgba(108,138,122,.13) .8px,transparent 1.1px);background-size:22px 22px;
  -webkit-mask-image:radial-gradient(ellipse 75% 70% at 50% 50%,#000 30%,transparent 85%);mask-image:radial-gradient(ellipse 75% 70% at 50% 50%,#000 30%,transparent 85%)}
.scene-loading-lanes{position:absolute;inset:0;width:100%;height:100%}
.scene-loading-lanes path{fill:none;stroke:#9fb3a6;stroke-width:1.2;stroke-dasharray:3 10;opacity:.45}
.scene-loading-cloud{position:absolute;width:150px;fill:#fffdf6;opacity:.85;filter:drop-shadow(0 4px 10px #6f8f8a14);animation:saunter-cloud linear infinite}
.cloud-a{top:20%;left:-12%;animation-duration:46s}
.cloud-b{top:70%;left:-18%;width:200px;opacity:.6;animation-duration:64s;animation-delay:-28s}
.is-return .scene-loading-cloud{animation-direction:reverse}
@keyframes saunter-cloud{to{transform:translateX(125vw)}}

/* --- The ticket ----------------------------------------------------------- */
.scene-loading-card{
  position:relative;display:grid;grid-template-columns:minmax(0,1fr) 168px;width:min(720px,100%);
  background:var(--pass-bg);border:1px solid var(--pass-line);border-radius:12px;
  box-shadow:0 14px 40px #2c4a4414,0 1px 4px #2c4a440d;
  background-image:radial-gradient(rgba(104,132,115,.05) .55px,transparent .7px),linear-gradient(180deg,rgba(255,255,255,.6),rgba(246,243,232,.35));
  background-size:5px 5px,100% 100%;
  transition:transform .45s cubic-bezier(.22,.61,.36,1);
}
.is-arrived .scene-loading-card{transform:translateY(-6px)}
.pass-main{min-width:0;padding:16px 24px 18px}
.pass-head{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:9px;border-bottom:1px solid #e6e7dc}
.pass-brand{font:600 17px/1 var(--english);letter-spacing:.08em;color:#3a5248}
.pass-brand i{margin-left:6px;font:500 11px var(--serif);font-style:normal;letter-spacing:.2em;color:#8a9a90}
.pass-head span{font:11px var(--english);letter-spacing:.26em;color:#7f8f86}
.pass-art{position:relative;margin:12px 0 0;height:clamp(84px,15vh,126px);overflow:hidden;border-radius:4px;border:1px solid #e3e3d6;background:#eef1e8}
.pass-art img{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 58%}
.pass-art::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 52%,rgba(36,54,46,.42));pointer-events:none}
.pass-art figcaption{position:absolute;left:12px;bottom:8px;z-index:1;display:flex;align-items:baseline;gap:8px;color:#fffdf6;font:500 13px var(--serif);letter-spacing:.1em;text-shadow:0 1px 3px rgba(20,34,28,.35)}
.pass-headline{margin-top:12px;text-align:center}
.scene-loading h2{margin:0;font:500 22px/1.4 var(--serif);letter-spacing:.08em;color:#2f4640}
.pass-headline p{margin:2px 0 0;color:#5c6f66;font:13px/1.6 var(--serif);letter-spacing:.06em}
.pass-route{display:grid;grid-template-columns:minmax(70px,auto) minmax(0,1fr) minmax(70px,auto);align-items:center;gap:6px;margin-top:6px}
.pass-port{display:grid;justify-items:start;gap:1px;text-align:left;min-width:0}
.pass-port.is-dest{justify-items:end;text-align:right}
.pass-port small{font:10px var(--english);letter-spacing:.22em;color:#8c9a91}
.pass-port b{max-width:8em;font:500 17px/1.25 var(--serif);letter-spacing:.06em;color:#2f4640;overflow-wrap:anywhere}
.pass-port.is-dest b{color:#7c5644}
.scene-loading-route{display:block;width:100%;height:auto;max-height:70px;overflow:visible}
.route-base{fill:none;stroke:#c3cec5;stroke-width:1.5;stroke-dasharray:4 6;stroke-linecap:round;animation:saunter-route 2.8s linear infinite}
.route-done{fill:none;stroke:#5f8574;stroke-width:2;stroke-dasharray:4 6;stroke-linecap:round}
@keyframes saunter-route{to{stroke-dashoffset:-20}}
.route-origin circle:first-child{fill:#fffdf7;stroke:#6f8f80;stroke-width:1.3}
.route-origin circle:last-child{fill:#6f8f80}
.route-destination path{fill:#fffdf7;stroke:#b07a60;stroke-width:1.4;transition:fill .4s ease-out}
.route-destination circle{fill:#b07a60}
.route-destination.arrived path{fill:#f3e1d4}
/* The plane rides the real progress; this only adds a tiny bob and sway. */
.route-plane-body{animation:saunter-float 2.8s ease-in-out infinite;transform-origin:0 0}
.route-plane path{fill:#fffdf7;stroke:#3f5f53;stroke-width:1.3;stroke-linejoin:round}
.route-plane .plane-fold{fill:#dce7df}
@keyframes saunter-float{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-1.8px) rotate(-2.5deg)}}
.pass-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 14px;margin:10px 0 0;padding:10px 0 0;border-top:1px solid #e9e9df}
.pass-fields>div{min-width:0}
.pass-fields>.is-wide{grid-column:1/-1}
.pass-fields dt{font:9.5px var(--english);letter-spacing:.22em;color:#8c9a91}
.pass-fields dd{margin:1px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#344b41;font:500 13px/1.45 var(--serif);letter-spacing:.04em;font-variant-numeric:tabular-nums}
.pass-fields>.is-wide dd{font:12px/1.45 'Noto Sans TC',sans-serif;letter-spacing:.06em;color:#4d6358}
.pass-status{margin-top:10px;padding-top:10px;border-top:1px dashed #d8dccf}
.scene-loading-stage{min-height:1.5em;margin:0 0 7px;color:#3f584e;font-size:13px;letter-spacing:.05em}
.scene-loading-progress{display:flex;align-items:center;gap:12px}
.scene-loading-progress>i{position:relative;flex:1;height:5px;overflow:hidden;border-radius:99px;background:#dfe6df}
.scene-loading-progress>i>b{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#7ea08c,#5f8574);transform-origin:left center}
.scene-loading-progress .tick{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--pass-bg);opacity:.9}
.scene-loading-progress>span{min-width:34px;color:#5f7268;font-size:12px;font-variant-numeric:tabular-nums;text-align:right}

/* Tear-off stub: perforation with two punched notches. */
.pass-stub{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:18px 14px 18px;border-left:1.5px dashed #cfd5c8;
  background:linear-gradient(180deg,rgba(241,239,227,.55),rgba(241,239,227,.25));border-radius:0 12px 12px 0;text-align:center}
.pass-stub::before,.pass-stub::after{content:"";position:absolute;left:-10px;width:18px;height:18px;border-radius:50%;background:var(--pass-hole);border:1px solid var(--pass-line)}
.pass-stub::before{top:-10px;clip-path:inset(50% 0 0 0)}
.pass-stub::after{bottom:-10px;clip-path:inset(0 0 50% 0)}
.stub-kicker{margin-bottom:10px;padding-bottom:7px;border-bottom:1px solid #e3e3d6;font:10px var(--english);letter-spacing:.26em;color:#7f8f86}
.pass-stub>small,.stub-dest small{font:9.5px var(--english);letter-spacing:.24em;color:#8c9a91}
.pass-no{font:italic 400 40px/1.05 var(--serif);font-synthesis-style:auto;color:#a8735c;letter-spacing:.02em}
.stub-dest{display:grid;gap:1px;margin-top:10px}
.stub-dest b{max-width:8em;font:500 15px/1.35 var(--serif);letter-spacing:.06em;color:#2f4640;overflow-wrap:anywhere}
.pass-stamp{display:grid;place-items:center;width:58px;height:58px;margin-top:12px;border:1.2px solid rgba(168,115,92,.55);border-radius:50%;color:rgba(168,115,92,.78);transform:rotate(-10deg);
  box-shadow:inset 0 0 0 3px rgba(255,253,247,.9),inset 0 0 0 4px rgba(168,115,92,.3)}
.pass-stamp b{font:500 13px/1 var(--serif);letter-spacing:.1em;margin-top:6px}
.pass-stamp i{font:8px var(--english);font-style:normal;letter-spacing:.12em;margin-top:-10px}
.pass-barcode{width:112px;height:28px;margin-top:auto;padding-top:14px;box-sizing:content-box;fill:#5d7266;opacity:.72}

.scene-loading-error{margin:12px 0 14px;padding-top:12px;border-top:1px dashed #d8dccf;color:#8a4f3e;font-size:13px;line-height:1.7;overflow-wrap:anywhere;text-align:center}
.scene-loading-actions{display:flex;justify-content:center;gap:10px;flex-wrap:wrap}
.scene-loading.is-error .route-plane-body{animation:none}
.scene-loading.is-error .route-plane{opacity:.55}
.scene-loading-error-detail{display:block;max-width:100%;margin:-4px auto 12px;color:#8a7a6e;font-size:11px;line-height:1.5;overflow-wrap:anywhere;opacity:.8;text-align:center}
@media(max-height:760px){
  .scene-loading{padding-top:84px}
  .pass-art{height:clamp(70px,12vh,96px)}
  .pass-headline{margin-top:8px}
  .scene-loading h2{font-size:20px}
}
@media(max-width:760px){
  .scene-loading{padding-top:120px;place-items:start center}
  .scene-loading-card{grid-template-columns:1fr}
  .pass-main{padding:14px 16px 16px}
  .pass-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
  .pass-stub{display:grid;grid-template-columns:auto auto 1fr auto;align-items:center;justify-items:start;gap:4px 12px;padding:12px 16px;border-left:0;border-top:1.5px dashed #cfd5c8;border-radius:0 0 12px 12px}
  .pass-stub::before,.pass-stub::after{top:-10px;bottom:auto;clip-path:none}
  .pass-stub::before{left:-10px;clip-path:inset(0 0 0 50%)}
  .pass-stub::after{left:auto;right:-10px;clip-path:inset(0 50% 0 0)}
  .stub-kicker,.pass-barcode{display:none}
  .stub-dest{margin:0}
  .pass-stamp{width:46px;height:46px;margin:0}
  .scene-loading h2{font-size:19px}
  .pass-port b{font-size:15px}
}
@media(prefers-reduced-motion:reduce){
  .scene-loading-cloud,.route-base,.route-plane-body{animation:none}
  .cloud-a{left:8%}.cloud-b{left:62%}
  .scene-loading-card{transition:none}
  .is-arrived .scene-loading-card{transform:none}
}
</style>
