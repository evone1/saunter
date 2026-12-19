<script setup lang="ts">
// 完整相簿: every photo of one list (旅人的視角 or 我的旅行記憶) at one POI,
// opened from the strip in the POI card. Same store lists, no extra copy;
// thumbnails only, the full image loads in the lightbox.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { thumbSrc } from './api'
import { globeIcon, lockIcon } from './PhotoIcons'
import { usePoiPhotoStore } from './store'
import type { PoiPhoto } from './types'
import PhotoLightbox from './PhotoLightbox.vue'

const props = defineProps<{ list: 'public' | 'mine'; poiKey: string; poiName: string; startId?: string }>()
const emit = defineEmits<{ close: [] }>()
const store = usePoiPhotoStore()
const viewing = ref(props.startId ?? '')
const closeButton = ref<HTMLButtonElement>()
let lastFocus: HTMLElement | null = null

const state = computed(() => props.list === 'public' ? store.publicOf(props.poiKey) : store.mineOf(props.poiKey))
const photos = computed<PoiPhoto[]>(() => state.value?.items ?? [])
const title = computed(() => props.list === 'public' ? '旅人的視角' : '我的旅行記憶')

function onKey(event: KeyboardEvent) { if (event.key === 'Escape' && !viewing.value) { event.preventDefault(); event.stopPropagation(); emit('close') } }
onMounted(() => { lastFocus = document.activeElement as HTMLElement | null; void nextTick(() => closeButton.value?.focus({ preventScroll: true })) })
onBeforeUnmount(() => lastFocus?.focus?.({ preventScroll: true }))
</script>

<template>
  <Teleport to="body">
    <div class="profile-backdrop photo-album-backdrop" @click.self="emit('close')">
      <section class="profile-dialog photo-album" role="dialog" aria-modal="true" aria-labelledby="photo-album-title" @keydown="onKey">
        <header class="profile-dialog-head">
          <div><span class="eyebrow">TRAVEL ALBUM</span><h2 id="photo-album-title">{{ title }}</h2><p class="photo-album-place">{{ poiName }} · {{ photos.length }} 張</p></div>
          <button ref="closeButton" type="button" class="close" aria-label="關閉相簿" @click="emit('close')">×</button>
        </header>
        <ul class="photo-album-grid">
          <li v-for="photo in photos" :key="photo.id">
            <button type="button" class="photo-album-thumb" :title="list === 'public' ? `${photo.ownerName} 留下的照片` : (photo.visibility === 'public' ? '公開' : '私人')" @click="viewing = photo.id">
              <img :src="thumbSrc(photo)" :alt="photo.description || `${poiName}的旅行照片`" loading="lazy" decoding="async">
              <span v-if="list === 'mine'" class="photo-badge" :class="photo.visibility" :aria-label="photo.visibility === 'public' ? '公開' : '私人'" v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />
            </button>
          </li>
        </ul>
        <button v-if="list === 'public' && state?.nextCursor" type="button" class="photo-more" :disabled="state.loading" @click="store.loadPublic(poiKey, true)">{{ state.loading ? '載入中…' : '看更多照片' }}</button>
      </section>
    </div>
    <PhotoLightbox v-if="viewing && photos.length" :photos="photos" :start-id="viewing" :poi-name="poiName" @close="viewing = ''" />
  </Teleport>
</template>

<style scoped>
.photo-album-backdrop{z-index:34}
.photo-album{width:min(560px,100%);max-height:calc(100dvh - 48px);display:flex;flex-direction:column}
.photo-album-place{margin:2px 0 0;color:#6d7d74;font-size:12px;letter-spacing:.04em}
.photo-album-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:12px;margin:14px 0 0;padding:4px 2px 6px;overflow-y:auto;list-style:none}
.photo-album-thumb{position:relative;display:block;width:100%;aspect-ratio:1;padding:4px 4px 10px;border:1px solid #e4e1d4;border-radius:3px;background:#fffdf7;box-shadow:0 2px 6px rgba(41,60,52,.12);cursor:zoom-in;transition:transform var(--ui-dur) var(--ui-ease),box-shadow var(--ui-dur) var(--ui-ease)}
.photo-album-thumb:hover{transform:translateY(-2px);box-shadow:0 6px 14px rgba(41,60,52,.18)}
.photo-album-thumb img{display:block;width:100%;height:100%;object-fit:cover;background:#ecebe2}
.photo-badge{position:absolute;right:7px;bottom:13px;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:rgba(253,252,247,.92);color:#5b6f64;box-shadow:0 1px 3px rgba(41,60,52,.2)}
.photo-badge.public{color:#4c7563}
.photo-badge :deep(svg){width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.photo-more{display:block;margin:8px auto 0;padding:4px 10px;border:0;background:none;color:#5f7d6c;font-size:11.5px;letter-spacing:.05em;cursor:pointer}
.photo-more:hover:not(:disabled){color:#2f463d;text-decoration:underline}
</style>
