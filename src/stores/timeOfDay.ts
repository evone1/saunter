// Selected time of day, shared by all 11 tiles. Lives for the whole app, so
// switching tiles or between overview and third-person never resets it.
//   minute === null → follow the local clock (15:00 when it is night)
// `?time=HH:MM` pins a start time for reviews and screenshots.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { solarDay } from '../scene/time/solar'

function fromQuery(){
  if(typeof location==='undefined')return null
  const match=/^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('time')??'')
  return match?Number(match[1])*60+Number(match[2]):null
}

export const useTimeOfDay = defineStore('timeOfDay', () => {
  const selected = ref<number|null>(fromQuery())
  const clock = ref(Date.now())
  if(typeof window!=='undefined')window.setInterval(()=>{clock.value=Date.now()},20000)
  const day = computed(()=>solarDay(clock.value))
  /** Minute actually lit, clamped to today's sunrise–sunset. */
  const minute = computed(()=>day.value.display(selected.value))
  const following = computed(()=>selected.value===null&&day.value.daylight)
  function select(value:number|null){selected.value=value===null?null:day.value.display(value)}
  function preset(index:number){const p=day.value.presets[index];if(p)select(p.minute)}
  return { selected, day, minute, following, select, preset }
})
