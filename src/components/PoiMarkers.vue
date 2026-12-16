<script setup lang="ts">
import PoiIcon from './PoiIcon.vue'
import type { PoiMarker } from '../scene/poiInteraction'
defineProps<{markers:PoiMarker[]; favorites:string[]; visited:string[]; route:ReadonlyMap<string,number>; selected?:string}>()
defineEmits<{open:[id:string,distance?:number]}>()
</script>

<template>
  <div class="poi-markers" aria-label="場景景點">
    <button v-for="marker in markers" :key="marker.poi.id" type="button" class="poi-marker"
      :class="[`poi-marker--${marker.tier}`, `poi-marker--${marker.poi.kind}`,{'poi-marker--label-left':marker.labelLeft,'poi-marker--selected':marker.poi.id===selected}]"
      :style="{transform:`translate3d(${Math.round(marker.x)}px,${Math.round(marker.y)}px,0)`}"
      :aria-label="marker.poi.name" :aria-current="marker.poi.id===selected?'true':undefined" @pointerdown.stop @pointerup.stop @dblclick.stop @wheel.stop
      @click.stop="$emit('open',marker.poi.id,marker.tier==='overview'?undefined:marker.distance)">
      <span class="poi-emblem">
        <PoiIcon :kind="marker.poi.kind"/>
        <span v-if="route.has(marker.poi.id)" class="poi-marker-state" aria-label="旅程順序">{{route.get(marker.poi.id)}}</span>
        <span v-else-if="favorites.includes(marker.poi.id)" class="poi-marker-state" aria-label="已收藏"><PoiIcon kind="saved"/></span>
        <span v-else-if="visited.includes(marker.poi.id)" class="poi-marker-state" aria-label="已造訪"><PoiIcon kind="visited"/></span>
      </span>
      <span class="poi-marker-label">
        <b>{{marker.poi.name}}</b>
        <small v-if="marker.tier==='middle'">{{marker.distance}} m</small>
        <small v-else-if="marker.primary && marker.tier==='near'">E · 查看景點</small>
      </span>
    </button>
  </div>
</template>
