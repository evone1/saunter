<script setup lang="ts">
// Travel-themed loading layer for 3D tile entry. The aeroplane's position on the
// route follows the real, stage-based loading progress reported by SceneCanvas;
// nothing here advances on a timer. Pure SVG + CSS, no WebGL.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props=defineProps<{
  status:'loading'|'ready'|'error'
  progress:number
  stage:number
  stageCount:number
  label:string
  island:string
  place:string
  number?:string
  error?:string
}>()
const emit=defineEmits<{retry:[];back:[]}>()

const route=ref<SVGPathElement>()
const shown=ref(0)
const plane=ref({x:16,y:74,angle:-40})
const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches
let frame=0,length=0

function placePlane(p:number){
  const path=route.value
  if(!path)return
  length||=path.getTotalLength()
  const at=Math.max(0,Math.min(1,p))*length
  const a=path.getPointAtLength(Math.max(0,at-1)),b=path.getPointAtLength(Math.min(length,at+1)),c=path.getPointAtLength(at)
  plane.value={x:c.x,y:c.y,angle:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI}
}
function tick(){
  const target=props.status==='ready'?1:props.progress
  // Ease toward the reported progress; never run ahead of it.
  shown.value+=reduced?target-shown.value:(target-shown.value)*.085
  if(Math.abs(target-shown.value)<.0005)shown.value=target
  placePlane(shown.value)
  frame=requestAnimationFrame(tick)
}
onMounted(()=>{placePlane(0);frame=requestAnimationFrame(tick)})
onBeforeUnmount(()=>cancelAnimationFrame(frame))
watch(()=>props.status,status=>{if(status==='loading'&&props.progress<shown.value)shown.value=props.progress})

const travelled=computed(()=>`${(length||1)*shown.value} ${(length||1)*2}`)
const title=computed(()=>props.status==='error'?'這段航程遇到了亂流':`正在前往${props.island}`)
</script>

<template>
  <div class="scene-loading" :class="[`is-${status}`,{'is-reduced':reduced}]" role="status" aria-live="polite"
    :aria-busy="status==='loading'">
    <div class="scene-loading-sky" aria-hidden="true">
      <svg class="scene-loading-lanes" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
        <path d="M-40 560 C 240 360, 520 300, 1240 140"/><path d="M-40 640 C 360 520, 760 520, 1240 380"/><path d="M80 -20 C 260 200, 300 420, 180 720"/>
      </svg>
      <svg class="scene-loading-cloud cloud-a" viewBox="0 0 120 40"><path d="M14 32c-8 0-10-10-2-12 0-9 12-12 17-5 4-10 20-10 23 0 6-4 15 0 13 7 9 0 9 10 1 10z"/></svg>
      <svg class="scene-loading-cloud cloud-b" viewBox="0 0 120 40"><path d="M14 32c-8 0-10-10-2-12 0-9 12-12 17-5 4-10 20-10 23 0 6-4 15 0 13 7 9 0 9 10 1 10z"/></svg>
      <svg class="scene-loading-cloud cloud-c" viewBox="0 0 120 40"><path d="M14 32c-8 0-10-10-2-12 0-9 12-12 17-5 4-10 20-10 23 0 6-4 15 0 13 7 9 0 9 10 1 10z"/></svg>
    </div>
    <section class="scene-loading-card">
      <div class="pass-main">
        <p class="scene-loading-kicker"><span>BOARDING PASS</span><em>Saunter · 拾境</em></p>
        <div class="pass-route">
          <div class="pass-port"><small>FROM</small><b>{{island}}</b><span>出發</span></div>
          <svg class="scene-loading-route" viewBox="0 0 260 96" aria-hidden="true">
            <defs>
              <mask id="saunter-route-travelled" maskUnits="userSpaceOnUse">
                <path d="M16 74 C 70 14, 186 8, 240 58" fill="none" stroke="#fff" stroke-width="6" :stroke-dasharray="travelled"/>
              </mask>
            </defs>
            <path ref="route" class="route-base" d="M16 74 C 70 14, 186 8, 240 58"/>
            <path class="route-done" d="M16 74 C 70 14, 186 8, 240 58" mask="url(#saunter-route-travelled)"/>
            <g class="route-origin"><circle cx="16" cy="74" r="5"/><circle cx="16" cy="74" r="1.8"/></g>
            <g class="route-destination" :class="{arrived:status==='ready'}">
              <path d="M240 42c-6 0-10 4.2-10 9.5 0 7.1 10 16 10 16s10-8.9 10-16c0-5.3-4-9.5-10-9.5z"/>
              <circle cx="240" cy="51.6" r="3.1"/>
            </g>
            <g class="route-plane" :transform="`translate(${plane.x} ${plane.y}) rotate(${plane.angle})`">
              <g class="route-plane-body">
                <path d="M12 0 L-8 -9.5 L-4.5 0 L-8 9.5 Z"/>
                <path class="plane-fold" d="M12 0 L-4.5 0 L-8 9.5"/>
              </g>
            </g>
          </svg>
          <div class="pass-port is-dest"><small>TO</small><b>{{place}}</b><span>目的地</span></div>
        </div>
        <h2>{{title}}</h2>
        <p class="scene-loading-next" v-if="status!=='error'">下一站，{{place}}。</p>
        <template v-if="status!=='error'">
          <p class="scene-loading-stage">{{label}}</p>
          <div class="scene-loading-progress" role="progressbar" :aria-valuenow="stage" aria-valuemin="0" :aria-valuemax="stageCount"
            :aria-valuetext="`${label}（第 ${stage} / ${stageCount} 階段）`">
            <i><b :style="{transform:`scaleX(${Math.max(.02,shown)})`}"></b></i>
            <span>{{Math.min(stage,stageCount)}} / {{stageCount}}</span>
          </div>
        </template>
        <template v-else>
          <p class="scene-loading-error">這段航程暫時中斷了，場景資料沒有順利抵達。可以重新載入，或先回到地理拼圖。</p>
          <small v-if="error" class="scene-loading-error-detail">{{error}}</small>
          <div class="scene-loading-actions">
            <button type="button" class="ui-button ui-button--primary" @click="emit('retry')">重新載入</button>
            <button type="button" class="ui-button ui-button--secondary" @click="emit('back')">返回地理拼圖</button>
          </div>
        </template>
      </div>
      <aside class="pass-stub" aria-hidden="true">
        <small>NO.</small>
        <b class="pass-no">{{number||'—'}}</b>
        <dl>
          <dt>島嶼</dt><dd>{{island}}</dd>
          <dt>圖幅</dt><dd>{{place}}</dd>
          <dt>航段</dt><dd>{{Math.min(stage,stageCount)}} / {{stageCount}}</dd>
        </dl>
        <span class="pass-stamp"><b>拾境</b><i>SAUNTER</i></span>
      </aside>
    </section>
  </div>
</template>

<style scoped>
.scene-loading{
  position:absolute;inset:0;z-index:2;display:grid;place-items:center;padding:96px 24px 40px;overflow:hidden;
  background:radial-gradient(ellipse 70% 60% at 50% 46%,#f7f6ee 0%,#eef3ee 62%,#e5eeeb 100%);
  color:var(--ink,#293c3a);pointer-events:auto;
  --pass-bg:#fffdf7;--pass-line:#d9dccf;--pass-hole:#f3f4ec;
}
/* Faint flight lanes and a dotted chart texture so the backdrop is not empty. */
.scene-loading-sky{position:absolute;inset:0;pointer-events:none;
  background-image:radial-gradient(rgba(108,138,122,.13) .8px,transparent 1.1px);background-size:22px 22px;
  -webkit-mask-image:radial-gradient(ellipse 75% 70% at 50% 50%,#000 30%,transparent 85%);mask-image:radial-gradient(ellipse 75% 70% at 50% 50%,#000 30%,transparent 85%)}
.scene-loading-lanes{position:absolute;inset:0;width:100%;height:100%}
.scene-loading-lanes path{fill:none;stroke:#9fb3a6;stroke-width:1.2;stroke-dasharray:3 10;opacity:.45}
.scene-loading-cloud{position:absolute;width:150px;fill:#fffdf6;opacity:.85;filter:drop-shadow(0 4px 10px #6f8f8a14);animation:saunter-cloud linear infinite}
.cloud-a{top:22%;left:-12%;animation-duration:46s}
.cloud-b{top:66%;left:-18%;width:200px;opacity:.6;animation-duration:64s;animation-delay:-28s}
.cloud-c{top:40%;left:-10%;width:110px;opacity:.7;animation-duration:38s;animation-delay:-17s}
@keyframes saunter-cloud{to{transform:translateX(125vw)}}

/* --- The ticket ----------------------------------------------------------- */
.scene-loading-card{
  position:relative;display:grid;grid-template-columns:minmax(0,1fr) 148px;width:min(640px,100%);
  background:var(--pass-bg);border:1px solid var(--pass-line);border-radius:12px;
  box-shadow:0 14px 40px #2c4a4414,0 1px 4px #2c4a440d;
  background-image:radial-gradient(rgba(104,132,115,.05) .55px,transparent .7px),linear-gradient(180deg,rgba(255,255,255,.6),rgba(246,243,232,.35));
  background-size:5px 5px,100% 100%;
}
.pass-main{min-width:0;padding:22px 28px 24px;text-align:center}
.scene-loading-kicker{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 12px;padding-bottom:9px;border-bottom:1px solid #e6e7dc;color:#7f8f86;font:11px var(--english);letter-spacing:.24em}
.scene-loading-kicker em{font:italic 12px var(--english);letter-spacing:.06em;color:#8d9a92}
.pass-route{display:grid;grid-template-columns:minmax(72px,auto) minmax(0,1fr) minmax(72px,auto);align-items:center;gap:6px}
.pass-port{display:grid;justify-items:start;gap:1px;text-align:left;min-width:0}
.pass-port.is-dest{justify-items:end;text-align:right}
.pass-port small{font:10px var(--english);letter-spacing:.22em;color:#8c9a91}
.pass-port b{max-width:9em;font:500 19px/1.25 var(--serif);letter-spacing:.06em;color:#2f4640;overflow-wrap:anywhere}
.pass-port.is-dest b{color:#7c5644}
.pass-port span{font-size:11px;color:#7d8d84;letter-spacing:.08em}
.scene-loading-route{display:block;width:100%;height:auto;overflow:visible}
.route-base{fill:none;stroke:#b9c7bd;stroke-width:1.5;stroke-dasharray:4 6;stroke-linecap:round;animation:saunter-route 2.8s linear infinite}
.route-done{fill:none;stroke:#5f8574;stroke-width:1.8;stroke-dasharray:4 6;stroke-linecap:round}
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
.scene-loading h2{margin:14px 0 0;font:500 24px/1.45 var(--serif);letter-spacing:.08em;color:#2f4640}
.scene-loading-next{margin:3px 0 0;color:#5c6f66;font:14px var(--serif);letter-spacing:.06em}
.scene-loading-stage{min-height:1.6em;margin:16px 0 8px;padding-top:14px;border-top:1px dashed #d8dccf;color:#3f584e;font-size:13px;letter-spacing:.05em}
.scene-loading-progress{display:flex;align-items:center;gap:12px}
.scene-loading-progress>i{flex:1;height:5px;overflow:hidden;border-radius:99px;background:#dfe6df}
.scene-loading-progress>i>b{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#7ea08c,#5f8574);transform-origin:left center}
.scene-loading-progress>span{min-width:34px;color:#5f7268;font-size:12px;font-variant-numeric:tabular-nums;text-align:right}

/* Tear-off stub: perforation with two punched notches. */
.pass-stub{position:relative;display:grid;align-content:start;justify-items:center;gap:2px;padding:22px 14px 20px;border-left:1.5px dashed #cfd5c8;
  background:linear-gradient(180deg,rgba(241,239,227,.55),rgba(241,239,227,.25));border-radius:0 12px 12px 0;text-align:center}
.pass-stub::before,.pass-stub::after{content:"";position:absolute;left:-10px;width:18px;height:18px;border-radius:50%;background:var(--pass-hole);border:1px solid var(--pass-line)}
.pass-stub::before{top:-10px;clip-path:inset(50% 0 0 0)}
.pass-stub::after{bottom:-10px;clip-path:inset(0 0 50% 0)}
.pass-stub>small{font:10px var(--english);letter-spacing:.24em;color:#8c9a91}
.pass-no{font:italic 400 38px/1.05 var(--serif);font-synthesis-style:auto;color:#a8735c;letter-spacing:.02em}
.pass-stub dl{display:grid;grid-template-columns:auto auto;gap:4px 8px;margin:12px 0 0;font-size:11px;text-align:left}
.pass-stub dt{color:#8a978f;letter-spacing:.08em}
.pass-stub dd{margin:0;color:#3e564b;max-width:6.5em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.pass-stamp{display:grid;place-items:center;width:58px;height:58px;margin-top:14px;border:1.2px solid rgba(168,115,92,.55);border-radius:50%;color:rgba(168,115,92,.75);transform:rotate(-10deg);
  box-shadow:inset 0 0 0 3px rgba(255,253,247,.9),inset 0 0 0 4px rgba(168,115,92,.3)}
.pass-stamp b{font:500 13px/1 var(--serif);letter-spacing:.1em;margin-top:6px}
.pass-stamp i{font:7px var(--english);font-style:normal;letter-spacing:.18em;margin-top:-10px}

.scene-loading-error{margin:16px 0 18px;padding-top:14px;border-top:1px dashed #d8dccf;color:#8a4f3e;font-size:13px;line-height:1.7;overflow-wrap:anywhere}
.scene-loading-actions{display:flex;justify-content:center;gap:10px;flex-wrap:wrap}
.scene-loading.is-error .route-plane-body{animation:none}
.scene-loading.is-error .route-plane{opacity:.55}
.scene-loading-error-detail{display:block;max-width:100%;margin:-4px auto 12px;color:#8a7a6e;font-size:11px;line-height:1.5;overflow-wrap:anywhere;opacity:.8}
@media(max-width:760px){
  .scene-loading{padding-top:150px}
  .scene-loading-card{grid-template-columns:1fr}
  .pass-main{padding:18px 18px 20px}
  .pass-stub{grid-template-columns:auto auto 1fr auto;align-items:center;justify-items:start;gap:4px 12px;padding:14px 18px;border-left:0;border-top:1.5px dashed #cfd5c8;border-radius:0 0 12px 12px}
  .pass-stub::before,.pass-stub::after{top:-10px;bottom:auto;clip-path:none}
  .pass-stub::before{left:-10px;clip-path:inset(0 0 0 50%)}
  .pass-stub::after{left:auto;right:-10px;clip-path:inset(0 50% 0 0)}
  .pass-stub dl{margin:0}
  .pass-stamp{width:46px;height:46px;margin:0}
  .scene-loading h2{font-size:20px}
  .pass-port b{font-size:16px}
}
@media(prefers-reduced-motion:reduce){
  .scene-loading-cloud,.route-base,.route-plane-body{animation:none}
  .cloud-a{left:8%}.cloud-b{left:62%}.cloud-c{left:30%}
}
</style>
