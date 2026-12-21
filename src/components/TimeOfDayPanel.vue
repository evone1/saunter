<script setup lang="ts">
// Time of day for every tile. The selection lives in Pinia (timeOfDay), so it
// survives tile switches and overview / third-person changes. Weather is
// optional: the slider and presets work without it.
import {computed,ref,watch} from 'vue'
import {storeToRefs} from 'pinia'
import {useTimeOfDay} from '../stores/timeOfDay'
import {hourlyWeather,type Hourly} from '../services/weather'

const time=useTimeOfDay()
const {day,minute,selected,following}=storeToRefs(time)
const open=ref(false)
const pad=(v:number)=>String(v).padStart(2,'0')
function clock(m:number){const t=Math.round(m);return pad(Math.floor(t/60))+':'+pad(t%60)}
const x=(m:number)=>24+240*(m-day.value.first)/(day.value.last-day.value.first)
const y=(m:number)=>99-day.value.at(m).altitude
const curve=computed(()=>Array.from({length:121},(_,i)=>{
  const m=day.value.first+i*(day.value.last-day.value.first)/120
  return x(m)+','+y(m)
}).join(' '))
const hours=computed(()=>Array.from({length:24},(_,h)=>h).filter(h=>h*60<=day.value.last&&(h+1)*60>day.value.first))
const left=(h:number)=>x(Math.max(day.value.first,h*60))
const span=(h:number)=>x(Math.min(day.value.last,(h+1)*60))-left(h)
const weather=ref<Hourly>(),updated=ref(''),loading=ref(false)
watch([open,()=>day.value.date],async([visible,date])=>{
  if(!visible)return
  loading.value=true
  const entry=await hourlyWeather(date)
  loading.value=false
  if(entry.date!==day.value.date)return
  weather.value=entry.hourly
  updated.value=entry.hourly?new Date(entry.at+8*3600000).toISOString().slice(11,16):''
},{immediate:true})
function value(key:string,suffix:string){
  const v=weather.value?.[key]?.[Math.floor(minute.value/60)]
  return v==null?'—':v+suffix
}
</script>

<template>
  <div class="time-of-day" @wheel.stop @pointerdown.stop>
    <button class="sun-toggle" type="button" :aria-expanded="open" @click="open=!open">
      <span>☼ {{clock(minute)}}<em>{{following?'現在':'預覽'}}</em></span><strong>{{open?'−':'＋'}}</strong>
    </button>
    <div v-if="open" class="chart">
      <small>{{day.date}}　日出 {{clock(day.sunrise)}} · 落日 {{clock(day.sunset)}} · 方位 {{day.at(day.sunset).azimuth.toFixed(1)}}°</small>
      <svg :viewBox="weather?'0 0 274 155':'0 0 274 121'" role="img" aria-label="太陽高度與當地時間，虛線為目前，圓點為落日">
        <path d="M24 10V100 M24 100H264" stroke="#a9b7b1" fill="none"/>
        <text x="0" y="15">90°</text><text x="6" y="101">0°</text>
        <text v-for="h in [8,10,12,14,16]" :key="h" :x="x(h*60)" y="115" text-anchor="middle">{{pad(h)}}</text>
        <polyline :points="curve" fill="none" stroke="#bd6a38" stroke-width="1.8"/>
        <line v-if="day.daylight" :x1="x(day.minute)" :x2="x(day.minute)" y1="7" y2="100" stroke="#476c71" stroke-dasharray="3 2"/>
        <circle cx="264" cy="100" r="4" fill="#e68a44"/>
        <line :x1="x(minute)" :x2="x(minute)" y1="7" y2="100" stroke="#264b48"/>
        <circle :cx="x(minute)" :cy="y(minute)" r="4" fill="#264b48"/>
        <g v-if="weather">
          <g v-for="h in hours" :key="h" :transform="'translate('+left(h)+' 0)'">
            <rect y="123" :width="Math.max(0,span(h)-1)" height="6" fill="#516875" :opacity="(weather.cloud_cover[h]??0)/100"/>
            <rect y="132" :width="Math.max(0,span(h)-1)" height="6" fill="#167caa" :opacity="(weather.precipitation_probability[h]??0)/100"/>
            <path v-if="span(h)>8&&weather.wind_direction_10m[h]!=null" d="M0 4V-4M-2 1L0 4L2 1" stroke="#436a58" fill="none"
              :transform="'translate(4 147) rotate('+weather.wind_direction_10m[h]+') scale('+Math.min(1,.48+(weather.wind_speed_10m[h]??0)/18)+')'"/>
          </g>
          <text x="6" y="129">雲</text><text x="6" y="140">雨</text><text x="6" y="151">風</text>
          <rect :x="left(Math.floor(minute/60))" y="121" :width="span(Math.floor(minute/60))" height="32" stroke="#934924" fill="none"/>
        </g>
      </svg>
      <input :value="minute" @input="time.select(Number(($event.target as HTMLInputElement).value))" aria-label="選擇當地時間" :aria-valuetext="clock(minute)" type="range" :min="day.first" :max="day.last">
      <div class="reading">{{following?'現在':'情境預覽'}} {{clock(minute)}} · 太陽高度 {{day.at(minute).altitude.toFixed(1)}}° <button v-if="selected!==null" type="button" @click="time.select(null)">回到現在</button></div>
      <div class="periods">
        <button v-for="(p,i) in day.presets" :key="p.key" type="button" :aria-pressed="selected===p.minute" :title="'快捷鍵 '+(i+1)" @click="time.preset(i)">{{p.label}}</button>
      </div>
      <template v-if="weather">
        <small>{{pad(Math.floor(minute/60))}} 時預報　雲量 {{value('cloud_cover','%')}} · 降雨機率 {{value('precipitation_probability','%')}}</small>
        <small>風向 {{value('wind_direction_10m','°')}} · 風速 {{value('wind_speed_10m',' m/s')}}</small>
        <small><a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · {{updated}} 取得 · 情境光照非預報</small>
      </template>
      <small v-else>{{loading?'讀取逐時氣象中…':'氣象資料暫時無法取得，時段調整不受影響'}}</small>
      <small class="keys">鍵盤：1 日出 · 2 午後 · 3 日落前 · 4 日落 · 0 回到現在</small>
    </div>
  </div>
</template>

<style scoped>
.time-of-day{position:absolute;z-index:4;top:96px;right:18px;color:#304744;font-size:13px;font-variant-numeric:tabular-nums;padding:0 12px;background:#f7f5e9e6;border:1px solid #84978b66;border-radius:19px;box-shadow:0 6px 18px #2a403722;backdrop-filter:blur(9px)}
.time-of-day:has(.chart){z-index:20;width:min(300px,calc(100vw - 24px));border-radius:12px}
@media (max-width:760px){.time-of-day{top:78px;right:12px;padding:0 9px}}
.reading,.periods,.sun-toggle{display:flex;align-items:center;justify-content:space-between}
.time-of-day button{min-height:38px;background:none;color:inherit;font:inherit;border:0;cursor:pointer}
.periods button[aria-pressed=true]{box-shadow:inset 0 -2px #a26337}
.time-of-day .sun-toggle{width:100%;padding:0;gap:8px;min-height:36px}
.sun-toggle em{font-style:normal;font-size:11px;margin-left:6px;padding:1px 5px;border-radius:8px;background:#efe6d6;color:#8a5730}
.sun-toggle strong{color:#98592f;font-weight:600}
.chart svg{width:100%;display:block;font-size:10px;fill:#47615d}
.chart input{display:block;width:87.6%;margin:1px 0 2px 8.76%;height:26px;accent-color:#a86030}
.chart small{display:block;font-size:12px;line-height:1.7;white-space:normal}
.chart .keys{color:#6b7d79}
.reading{font-size:13px;min-height:38px}
.reading button{font-size:12px;text-decoration:underline;padding:0}
.periods{border-block:1px solid #deddd2;margin-bottom:7px}
.periods button{flex:1;padding:0}
.chart{max-height:min(40dvh,350px);overflow:auto}
/* Keep the compact trigger anchored above the scooter HUD. */
@media(max-width:760px){
  .time-of-day:has(.chart){width:auto;border-radius:19px}
  .time-of-day .chart{
    position:absolute;right:0;top:max(76px,calc(12dvh - 6px));
    width:min(316px,calc(100vw - 24px));box-sizing:border-box;
    max-height:min(48dvh,calc(100dvh - 174px));overscroll-behavior:contain;
    padding:10px 12px;background:#f7f5e9fa;border:1px solid #84978b66;
    border-radius:14px;box-shadow:0 6px 18px #2a403722
  }
}
</style>
