<script setup lang="ts">
// 旅行冊 › 旅行照片: the signed-in user's photos grouped by region, then POI.
// Same markup and classes as the other journal tabs (拾起的風景、我的旅程):
// region groups fold with .place-group-toggle, POIs are .saved-item rows that
// fold their thumbnails. Same API and store as the POI card (no second copy
// of the data). Real travel memories only: never reads or changes exploration progress.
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
const openRegion = ref('')
const openPois = ref(new Set<string>())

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
const photoCount = computed(() => store.album.usage?.photos ?? store.album.items.length)
/** Only near the limit (server-configured threshold) is storage mentioned at all. */
const nearQuota = computed(() => { const u = store.album.usage; return u && u.warnAtBytes > 0 && u.bytes >= u.warnAtBytes ? u : null })

function toggleRegion(id: string) { openRegion.value = openRegion.value === id ? '' : id }
function togglePoi(key: string) { const next = new Set(openPois.value); if (next.has(key)) next.delete(key); else next.add(key); openPois.value = next }

onMounted(() => { if (auth.user && !store.album.loadedAt) void store.loadAlbum() })
watch(() => auth.user?.id, id => { viewing.value = null; openRegion.value = ''; openPois.value = new Set(); if (id) void store.loadAlbum() })
</script>

<template>
  <section class="journal-content journal-photos">
    <div class="section-heading"><span>旅行照片</span><i v-if="auth.signedIn">{{ photoCount }} PHOTOS</i></div>
    <div v-if="!auth.signedIn" class="empty-state">
      <p>在景點留下的旅行照片，會依地點收在這裡。</p>
      <button type="button" @click="auth.openDialog('login')">登入查看我的旅行照片</button>
    </div>
    <template v-else>
      <p v-if="nearQuota" class="journal-photo-quota" role="status">照片空間快用完了：已使用 {{ formatBytes(nearQuota.bytes) }}，上限 {{ formatBytes(nearQuota.quotaBytes) }}。可以刪除一些照片騰出空間。</p>
      <div v-if="store.album.error" class="empty-state" role="alert"><p>{{ store.album.error }}</p><button type="button" @click="store.loadAlbum()">重試</button></div>
      <div v-else-if="store.album.loading && !store.album.items.length" class="empty-state"><p>翻開相簿中…</p></div>
      <div v-else-if="!groups.length" class="empty-state"><p>還沒有留下旅行照片。走過某個景點時，打開它的介紹，按 ＋ 留下一張旅行記憶吧。</p></div>
      <div v-else class="journal-place-groups">
        <section v-for="region in groups" :key="region.id" class="favorite-place-group">
          <button class="place-group-toggle" :aria-expanded="openRegion === region.id" @click="toggleRegion(region.id)"><span>{{ region.name }}</span><small>{{ region.count }} 張照片</small><b>{{ openRegion === region.id ? '-' : '+' }}</b></button>
          <div v-show="openRegion === region.id" class="journal-place-body">
            <div class="saved-list">
              <template v-for="group in region.pois" :key="group.key">
                <article class="saved-item journal-photo-poi">
                  <span class="saved-symbol" aria-hidden="true">&#8961;</span>
                  <button type="button" class="journal-photo-poi-toggle" :aria-expanded="openPois.has(group.key)" @click="togglePoi(group.key)"><b>{{ group.name }}</b><small>{{ group.photos.length }} 張 · {{ region.name }} · {{ openPois.has(group.key) ? '收合照片' : '展開照片' }}</small></button>
                  <button v-if="group.poiId" type="button" :aria-label="`回到${group.name}`" @click="emit('openPoi', group.poiId)">&#8599;</button>
                </article>
                <ul v-if="openPois.has(group.key)" class="journal-photo-thumbs">
                  <li v-for="photo in group.photos" :key="photo.id">
                    <button type="button" class="journal-photo-thumb" @click="viewing = { poiKey: group.key, id: photo.id }">
                      <img :src="thumbSrc(photo)" :alt="photo.description || `${group.name}的旅行照片`" loading="lazy" decoding="async">
                      <span class="journal-photo-badge" :aria-label="photo.visibility === 'public' ? '公開' : '私人'" v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />
                    </button>
                  </li>
                </ul>
              </template>
            </div>
          </div>
        </section>
        <div v-if="store.album.nextCursor" class="empty-state"><button type="button" :disabled="store.album.loading" @click="store.loadAlbum(true)">{{ store.album.loading ? '載入中…' : '載入更多照片' }}</button></div>
      </div>
    </template>
    <PhotoLightbox v-if="viewing && viewingList.length" :photos="viewingList" :start-id="viewing.id" @close="viewing = null" />
  </section>
</template>

<style scoped>
.journal-photo-quota{margin:0 0 10px;padding:8px 10px;border-radius:6px;background:#f6efe2;color:#7d5b3e;font-size:11.5px;line-height:1.6}
/* The POI row is a .saved-item; its middle part is the fold button (same type as the other tabs). */
.journal-photo-poi-toggle{flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.journal-photo-poi-toggle b,.journal-photo-poi-toggle small{display:block}
.journal-photo-poi-toggle:hover b{color:#2f463d}
.journal-photo-thumbs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0;padding:10px 0 12px 40px;border-bottom:1px solid #e5e6df;list-style:none}
.journal-photo-thumb{position:relative;display:block;width:100%;aspect-ratio:1;padding:3px 3px 8px;border:1px solid #e4e1d4;border-radius:2px;background:#fffdf7;box-shadow:0 2px 5px rgba(41,60,52,.12);cursor:zoom-in;transition:transform var(--ui-dur) var(--ui-ease)}
.journal-photo-thumb:hover{transform:translateY(-2px)}
.journal-photo-thumb img{display:block;width:100%;height:100%;object-fit:cover;background:#ecebe2}
.journal-photo-badge{position:absolute;right:5px;bottom:10px;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:rgba(253,252,247,.92);color:#5b6f64}
.journal-photo-badge :deep(svg){width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
</style>
