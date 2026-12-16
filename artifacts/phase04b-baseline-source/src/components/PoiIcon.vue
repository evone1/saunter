<script setup lang="ts">
import type { PoiKind } from '../types'
defineProps<{kind?:PoiKind|'saved'|'visited'}>()
const paths: Record<PoiKind|'saved'|'visited',string>={
  food:'M4 3v6a2 2 0 0 0 4 0V3M6 3v18M16 21V3c-3 2-4 5-4 8h4',
  cafe:'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2M3 22h16M8 3v3m4-3v3',
  nature:'m2 19 7-12 4 7m-2 5 5-10 6 10zM6 12l3 1 2-2',
  viewpoint:'M3 7h4l2-3h6l2 3h4v13H3zM16 13.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  heritage:'m2 8 10-5 10 5H2Zm3 3v7m5-7v7m4-7v7m5-7v7M3 21h18',
  shop:'M5 8h14l2 13H3zM9 10V6a3 3 0 0 1 6 0v4',
  lodging:'M3 20V7m18 13v-8a2 2 0 0 0-2-2H9v6m-6 0h18M8 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  harbor:'M12 7v14M4 13v2a8 6 0 0 0 16 0v-2M1 16l3-3 3 3m10 0 3-3 3 3M8 10h8m-2-5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  park:'m12 2 6 7h-3l5 6h-5l3 4H6l3-4H4l5-6H6zM12 19v3',
  other:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  saved:'M6 3h12v18l-6-4-6 4z',visited:'m5 12 4 4 10-9',
}
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[kind ?? 'other']" />
  </svg>
</template>
