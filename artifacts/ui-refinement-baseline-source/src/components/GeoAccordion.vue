<script setup lang="ts">
// In-card geography accordion shared by the island postcard and the 3D scene
// card. Collapses itself whenever the tile changes so no stale data remains.
import { ref, watch, useId } from 'vue'

const props=defineProps<{tileId:string;roads:number;buildings:number}>()
const open=ref(false)
const panelId=`geo-${useId()}`
watch(()=>props.tileId,()=>{open.value=false})
</script>

<template>
  <div class="geo-accordion">
    <button type="button" class="geo-accordion-toggle" :aria-expanded="open" :aria-controls="panelId" @click="open=!open">
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.2 2.4 7.8 6l-3.6 3.6"/></svg>
      <span>地理資訊</span>
    </button>
    <div :id="panelId" class="geo-accordion-panel" :class="{'is-open':open}" role="region" aria-label="地理資訊" :inert="!open">
      <div>
        <dl>
          <dt>圖幅編號</dt><dd>{{tileId}}</dd>
          <dt>OSM 道路</dt><dd>{{roads}} 條</dd>
          <dt>建築物</dt><dd>{{buildings}} 棟</dd>
        </dl>
      </div>
    </div>
  </div>
</template>
