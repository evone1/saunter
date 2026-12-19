<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from 'vue'
import {capeDay,preview} from '../scene/capeSun'

defineProps<{ready:boolean}>()
defineEmits<{back:[]}>()
const expanded=ref(false),chart=ref(false)
const clock=ref(Date.now())
const timer=setInterval(()=>clock.value=Date.now(),10000)
const day=computed(()=>capeDay(clock.value))
const minute=computed(()=>preview.minute??day.value.minute)
const pad=(v:number)=>String(v).padStart(2,'0')
function time(m:number){
  const t=Math.round(m)
  return pad(Math.floor(t/60))+':'+pad(t%60)
}
const x=(m:number)=>24+m/6
const y=(m:number)=>55-day.value.at(m).altitude*.5
const curve=computed(()=>Array.from({length:145},(_,i)=>x(i*10)+','+y(i*10)).join(' '))
const presets=computed(()=>[900,Math.round(day.value.sunset)-24,Math.round(day.value.sunset)+19])
type Hourly=Record<string,(number|null)[]>
const weather=ref<Hourly>(),updated=ref(''),loading=ref(false)
let request:AbortController|undefined
watch([chart,()=>day.value.date],async([open,date],previous)=>{
  if(previous[1]!==date)weather.value=undefined
  if(!open||weather.value||loading.value)return
  loading.value=true
  request=new AbortController()
  const timeout=setTimeout(()=>request?.abort(),6500)
  try{
    const response=await fetch('https://api.open-meteo.com/v1/forecast?latitude=22.325&longitude=120.35343&timezone=Asia%2FTaipei&forecast_days=1&wind_speed_unit=ms&hourly=cloud_cover,precipitation_probability,wind_direction_10m,wind_speed_10m',{signal:request.signal})
    if(!response.ok)return
    const {hourly}=await response.json()
    if(hourly.time?.[0]?.startsWith(day.value.date)&&hourly.time.length===24){
      weather.value=hourly
      updated.value=time(capeDay().minute)
    }
  }catch{weather.value=undefined}
  finally{clearTimeout(timeout);loading.value=false}
})
function value(key:string,suffix:string){
  const v=weather.value?.[key]?.[Math.floor(minute.value/60)]
  return v==null?'—':v+suffix
}
onUnmounted(()=>{clearInterval(timer);request?.abort()})
</script>

<template>
  <aside class="grid-scene-info-stack cape-map" aria-label="落日海岬地圖" @pointerdown.stop @wheel.stop>
    <header>
      <button aria-label="返回地理拼圖" @click="$emit('back')">← 返回</button>
      <button :aria-expanded="expanded" :disabled="!ready" @click="expanded=!expanded"><b>01</b> 落日海岬 <small v-if="(!expanded||!chart)&&preview.minute!=null">情境預覽 {{time(minute)}}</small> <span>{{expanded?'⌃':'⌄'}}</span></button>
    </header>
    <section v-show="expanded&&ready">
      <slot name="modes"/>
      <slot/>
      <button class="sun-toggle" :aria-expanded="chart" @click="chart=!chart">
        <span>☼　今日落日</span><strong>{{time(day.sunset)}}　{{chart?'−':'＋'}}</strong>
      </button>
      <div v-if="chart" class="chart">
        <small>{{day.date}}　台灣時間 · 落日方位 {{day.at(day.sunset).azimuth.toFixed(1)}}°</small>
        <svg :viewBox="weather?'0 0 274 155':'0 0 274 121'" role="img" aria-label="太陽高度與當地時間，虛線為目前，圓點為落日">
          <path d="M24 10V100 M24 55H264" stroke="#a9b7b1" fill="none"/>
          <text x="0" y="15">90°</text><text x="6" y="58">0°</text><text x="0" y="99">−90°</text>
          <text v-for="h in [0,6,12,18,24]" :key="h" :x="x(h*60)" y="115" text-anchor="middle">{{pad(h)}}</text>
          <polyline :points="curve" fill="none" stroke="#bd6a38" stroke-width="1.8"/>
          <line :x1="x(day.minute)" :x2="x(day.minute)" y1="7" y2="100" stroke="#476c71" stroke-dasharray="3 2"/>
          <circle :cx="x(day.sunset)" cy="55" r="4" fill="#e68a44"/>
          <line :x1="x(minute)" :x2="x(minute)" y1="7" y2="100" stroke="#264b48"/>
          <circle :cx="x(minute)" :cy="y(minute)" r="4" fill="#264b48"/>
          <g v-if="weather">
            <g v-for="(_,h) in weather.cloud_cover" :key="h" :transform="'translate('+x(h*60)+' 0)'">
              <rect y="123" width="9" height="6" fill="#516875" :opacity="(weather.cloud_cover[h]??0)/100"/>
              <rect y="132" width="9" height="6" fill="#167caa" :opacity="(weather.precipitation_probability[h]??0)/100"/>
              <path v-if="weather.wind_direction_10m[h]!=null" d="M0 4V-4M-2 1L0 4L2 1" stroke="#436a58" fill="none"
                :transform="'translate(4 147) rotate('+weather.wind_direction_10m[h]+') scale('+Math.min(1,.48+(weather.wind_speed_10m[h]??0)/18)+')'"/>
            </g>
            <text x="6" y="129">雲</text><text x="6" y="140">雨</text><text x="6" y="151">風</text>
            <rect :x="x(Math.floor(minute/60)*60)" y="121" width="10" height="32" stroke="#934924" fill="none"/>
          </g>
        </svg>
        <input :value="minute" @input="preview.minute=Number(($event.target as HTMLInputElement).value)" aria-label="預覽當地時間" :aria-valuetext="time(minute)" type="range" min="0" max="1439">
        <div class="reading">{{preview.minute==null?'現在':'情境預覽'}} {{time(minute)}} · {{day.at(minute).altitude.toFixed(1)}}° <button v-if="preview.minute!=null" @click="preview.minute=null">回到現在</button></div>
        <div class="periods">
          <button v-for="(label,i) in ['午後','日落前','暮光']" :key="label" :aria-pressed="preview.minute===presets[i]" @click="preview.minute=presets[i]">{{label}}</button>
        </div>
        <template v-if="weather">
          <small>{{pad(Math.floor(minute/60))}} 時預報　雲量 {{value('cloud_cover','%')}} · 降雨機率 {{value('precipitation_probability','%')}}</small>
          <small>風向 {{value('wind_direction_10m','°')}} · 風速 {{value('wind_speed_10m',' m/s')}}</small>
          <small><a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · {{updated}} 取得 · 情境光照非預報</small>
        </template>
        <small v-else>{{loading?'讀取逐時氣象中…':'氣象資料未提供'}}</small>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.grid-scene-info-stack.cape-map{display:block;width:max-content;max-width:calc(100vw - 74px);max-height:calc(100dvh - 110px);overflow:auto;background:#fffaf0f2;border:1px solid #fffdf8;border-radius:13px;box-shadow:0 3px 18px #18343818;color:#304744;pointer-events:auto;font-size:14px;font-variant-numeric:tabular-nums}
.cape-map header,.reading,.periods,.sun-toggle{display:flex;align-items:center;justify-content:space-between}
.cape-map button{min-height:42px;padding:0 12px;background:none;color:inherit;font:inherit;border:0;cursor:pointer}
header button+button{border-left:1px solid #cbd1c6!important;letter-spacing:.05em}
header small{display:block;font-size:11px;color:#945326}
header b{color:#96603a;margin-right:5px}
.cape-map section{width:min(300px,calc(100vw - 78px));padding:0 14px 6px;border-top:1px solid #deddd2}
.cape-map :deep(.grid-view-switch){display:flex;margin:0;gap:12px;background:none;padding:0;border:0;box-shadow:none}
.cape-map :deep(.grid-view-switch button){background:none;color:#495d56;box-shadow:none;border:0;border-radius:0;padding:9px 3px;min-height:42px;font-size:13px}
.cape-map :deep(.grid-view-switch button.active),.periods button[aria-pressed=true]{box-shadow:inset 0 -2px #a26337;color:#7d461f}
.cape-map :deep(.geo-accordion){margin:4px 0;padding:0}
.cape-map .sun-toggle{width:100%;padding:0;border-top:1px solid #deddd2}
.sun-toggle strong{color:#98592f}
.chart svg{width:100%;display:block;font-size:10px;fill:#47615d}
.chart input{display:block;width:87.6%;margin:1px 0 2px 8.76%;height:26px;accent-color:#a86030}
.chart small{display:block;font-size:12px;line-height:1.7}
.reading{font-size:13px;min-height:38px}
.reading button{font-size:12px;text-decoration:underline;padding:0}
.periods{border-block:1px solid #deddd2;margin-bottom:7px}
.periods button{flex:1;padding:0}
@media(max-width:370px){
  .cape-map header button{padding:0 7px}
  .cape-map section{padding-inline:9px}
  .chart small{font-size:11px}
}
</style>
