<script setup lang="ts">
// 旅行冊 › 旅行照片: the signed-in user's photos grouped by region, then POI.
// Same API and store as the POI card (no second copy of the data). Real
// travel memories only: this tab never reads or changes exploration progress.
import { computed, onMounted, ref, watch } from 'vue'
import { pois } from '../../data/places'
import { useAuthStore } from '../../stores/auth'
import { thumbSrc } from './api'
import { formatBytes, lockIcon, globeIcon } from './PhotoIcons'
import { findPoiByKey } from './poiKey'
import { regionLabel } from './regions'
import { usePoiPhotoStore } from './store'
import type { PoiPhoto } from './types'
import PhotoLightbox from './PhotoLightbox.vue'

const emit = defineEmits<{ openPoi: [poiId: string] }>()
const auth = useAuthStore()
const store = usePoiPhotoStore()
const viewing = ref<{ poiKey: string; id: string } | null>(null)

type PoiGroup = { key: string; name: string; poiId?: string; photos: PoiPhoto[] }
type RegionGroup = { id: string; name: string; pois: PoiGroup[]; count: number }
const groups = computed<RegionGroup[]>(() => {
  const regions = new Map<string, RegionGroup>()
  for (const photo of store.album.items) {
    const poi = findPoiByKey(pois, photo.poiKey)
    const regionId = photo.regionId ?? poi?.regionId ?? 'other'
    if (!regions.has(regionId)) regions.set(regionId, { id: regionId, name: regionLabel(regionId), pois: [], count: 0 })
    const region = regions.get(regionId)!
    let group = region.pois.find(g => g.key === photo.poiKey)
    if (!group) { group = { key: photo.poiKey, name: poi?.name ?? '尚未收錄的景點', poiId: poi?.id, photos: [] }; region.pois.push(group) }
    group.photos.push(photo); region.count++
  }
  return [...regions.values()]
})
const viewingList = computed(() => viewing.value ? groups.value.flatMap(r => r.pois).find(g => g.key === viewing.value!.poiKey)?.photos ?? [] : [])

onMounted(() => { if (auth.user && !store.album.loadedAt) void store.loadAlbum() })
watch(() => auth.user?.id, id => { viewing.value = null; if (id) void store.loadAlbum() })
</script>

<template>
  <section class="journal-content journal-photos">
    <div class="section-heading"><span>我的旅行照片</span><i v-if="auth.signedIn">{{ store.album.usage?.photos ?? store.album.items.length }} PHOTOS</i></div>
    <div v-if="!auth.signedIn" class="empty-state journal-photo-empty">
      <p>在景點留下的旅行照片，會依地點收在這裡。</p>
      <button type="button" class="trip-new-button" @click="auth.openDialog('login')">登入查看我的旅行照片</button>
    </div>
    <template v-else>
      <p v-if="store.album.usage" class="journal-photo-usage">已使用 {{ formatBytes(store.album.usage.bytes) }} / {{ formatBytes(store.album.usage.quotaBytes) }}</p>
      <p v-if="store.album.error" class="profile-error" role="alert">{{ store.album.error }} <button type="button" class="journal-photo-retry" @click="store.loadAlbum()">重試</button></p>
      <p v-else-if="store.album.loading && !store.album.items.length" class="journal-photo-loading">翻開相簿中…</p>
      <div v-else-if="!groups.length" class="empty-state"><p>還沒有留下旅行照片。走過某個景點時，打開它的介紹，留下一張旅行記憶吧。</p></div>
      <div v-else class="journal-photo-regions">
        <section v-for="region in groups" :key="region.id" class="journal-photo-region">
          <h3 class="journal-subheading">{{ region.name }} <small>{{ region.count }}</small></h3>
          <article v-for="group in region.pois" :key="group.key" class="journal-photo-poi">
            <header>
              <b>{{ group.name }}</b><small>{{ group.photos.length }} 張</small>
              <button v-if="group.poiId" type="button" :aria-label="`回到${group.name}`" @click="emit('openPoi', group.poiId)">↗</button>
            </header>
            <ul>
              <li v-for="photo in group.photos" :key="photo.id">
                <button type="button" class="journal-photo-thumb" @click="viewing = { poiKey: group.key, id: photo.id }">
                  <img :src="thumbSrc(photo)" :alt="photo.description || `${group.name}的旅行照片`" loading="lazy" decoding="async">
                  <span class="journal-photo-badge" :aria-label="photo.visibility === 'public' ? '公開' : '私人'" v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />
                </button>
              </li>
            </ul>
          </article>
        </section>
        <button v-if="store.album.nextCursor" type="button" class="trip-new-button" :disabled="store.album.loading" @click="store.loadAlbum(true)">{{ store.album.loading ? '載入中…' : '載入更多照片' }}</button>
      </div>
    </template>
    <PhotoLightbox v-if="viewing && viewingList.length" :photos="viewingList" :start-id="viewing.id" @close="viewing = null" />
  </section>
</template>

<style scoped>
.journal-photo-usage{margin:0 0 10px;color:#7c8a82;font-size:11px;letter-spacing:.04em}
.journal-photo-loading{color:#7c8a82;font-size:12px}
.journal-photo-retry{border:0;background:none;color:inherit;text-decoration:underline;cursor:pointer}
.journal-photo-empty{display:grid;justify-items:center;gap:10px}
.journal-photo-region+.journal-photo-region{margin-top:16px}
.journal-photo-poi{margin-top:10px;padding:10px 12px 12px;border:1px solid rgba(82,112,94,.15);border-radius:8px;background:rgba(255,253,247,.7)}
.journal-photo-poi header{display:flex;align-items:baseline;gap:8px}
.journal-photo-poi header b{font:500 14px var(--serif);letter-spacing:.04em;color:#2f463d}
.journal-photo-poi header small{color:#7c8a82;font-size:11px}
.journal-photo-poi header button{margin-left:auto;width:28px;height:28px;border:0;border-radius:6px;background:none;color:#5f7d6c;cursor:pointer}
.journal-photo-poi header button:hover{background:#e7efe6}
.journal-photo-poi ul{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:8px 0 0;padding:0;list-style:none}
.journal-photo-thumb{position:relative;display:block;width:100%;aspect-ratio:1;padding:3px 3px 8px;border:1px solid #e4e1d4;border-radius:2px;background:#fffdf7;box-shadow:0 2px 5px rgba(41,60,52,.12);cursor:zoom-in;transition:transform var(--ui-dur) var(--ui-ease)}
.journal-photo-thumb:hover{transform:translateY(-2px)}
.journal-photo-thumb img{display:block;width:100%;height:100%;object-fit:cover;background:#ecebe2}
.journal-photo-badge{position:absolute;right:5px;bottom:10px;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:rgba(253,252,247,.92);color:#5b6f64}
.journal-photo-badge :deep(svg){width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
</style>
