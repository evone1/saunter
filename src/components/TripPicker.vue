<script setup lang="ts">
// Custom listbox for "加入旅程". The menu floats over the panel (absolute),
// closes on outside click / Escape, and supports arrow keys, Home/End, Enter.
// Trips that already hold the POI are shown checked and cannot be re-added.
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

const props=defineProps<{trips:{id:string;name:string;added:boolean}[];placeholder?:string;status?:boolean}>()
const emit=defineEmits<{pick:[id:string];create:[]}>()
const open=ref(false),active=ref(-1),root=ref<HTMLElement>(),trigger=ref<HTMLButtonElement>(),list=ref<HTMLElement>()
const id=`trip-${useId()}`
// Option rows: trips then the "create" row.
const rows=computed(()=>[...props.trips.map(trip=>({key:trip.id,disabled:trip.added})),{key:'__create',disabled:false}])
const firstEnabled=(from:number,step:number)=>{for(let i=from;i>=0&&i<rows.value.length;i+=step)if(!rows.value[i].disabled)return i;return active.value}

function show(focusIndex?:number){
  open.value=true
  active.value=focusIndex??firstEnabled(0,1)
  document.addEventListener('pointerdown',outside,true)
  void nextTick(()=>list.value?.focus({preventScroll:true}))
}
function hide(returnFocus=true){
  if(!open.value)return
  open.value=false
  document.removeEventListener('pointerdown',outside,true)
  if(returnFocus)trigger.value?.focus({preventScroll:true})
}
function outside(event:PointerEvent){if(!root.value?.contains(event.target as Node))hide(false)}
function choose(index:number){
  const row=rows.value[index]
  if(!row||row.disabled)return
  hide()
  if(row.key==='__create')emit('create');else emit('pick',row.key)
}
function onTriggerKey(event:KeyboardEvent){
  if(['ArrowDown','ArrowUp','Enter',' '].includes(event.key)){event.preventDefault();show(event.key==='ArrowUp'?firstEnabled(rows.value.length-1,-1):undefined)}
}
function onListKey(event:KeyboardEvent){
  const k=event.key
  if(k==='Escape'){event.preventDefault();event.stopPropagation();hide();return}
  if(k==='Tab'){hide(false);return}
  if(k==='ArrowDown'){event.preventDefault();active.value=firstEnabled(active.value+1,1)}
  else if(k==='ArrowUp'){event.preventDefault();active.value=firstEnabled(active.value-1,-1)}
  else if(k==='Home'){event.preventDefault();active.value=firstEnabled(0,1)}
  else if(k==='End'){event.preventDefault();active.value=firstEnabled(rows.value.length-1,-1)}
  else if(k==='Enter'||k===' '){event.preventDefault();choose(active.value)}
}
watch(()=>props.trips.map(trip=>trip.id).join(),()=>{if(open.value)active.value=firstEnabled(0,1)})
onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside,true))
defineExpose({hide})
</script>

<template>
  <div ref="root" class="trip-picker" :class="{'is-open':open}">
    <button ref="trigger" type="button" class="trip-picker-trigger" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="id"
      @click="open?hide():show()" @keydown="onTriggerKey">
      <span :class="{'trip-picker-status':status}" :role="status?'status':undefined">{{placeholder||'選擇想加入的旅程'}}</span>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 4.4 6 7.8l3.4-3.4"/></svg>
    </button>
    <Transition name="trip-menu">
      <div v-if="open" :id="id" ref="list" class="trip-picker-menu" role="listbox" tabindex="-1" aria-label="選擇旅程"
        :aria-activedescendant="active>=0?`${id}-${active}`:undefined" @keydown="onListKey">
        <p v-if="!trips.length" class="trip-picker-empty">這座島還沒有旅程。</p>
        <div v-for="(trip,index) in trips" :id="`${id}-${index}`" :key="trip.id" role="option" class="trip-picker-option"
          :class="{'is-active':active===index,'is-added':trip.added}" :aria-selected="trip.added" :aria-disabled="trip.added"
          @pointerenter="!trip.added&&(active=index)" @click="choose(index)">
          <span class="trip-picker-name">{{trip.name}}</span>
          <span v-if="trip.added" class="trip-picker-added"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 6.3 2.3 2.3 4.7-5"/></svg>已加入</span>
        </div>
        <div :id="`${id}-${trips.length}`" role="option" class="trip-picker-option trip-picker-create" :class="{'is-active':active===trips.length}"
          :aria-selected="false" @pointerenter="active=trips.length" @click="choose(trips.length)">
          <span>＋ 建立新旅程</span>
        </div>
      </div>
    </Transition>
  </div>
</template>
