<script setup lang="ts">
// Photo section inside the POI card: 旅人的視角 (public photos of everyone)
// and 我的旅行記憶 (the signed-in user's photos here, public and private).
// One fixed-height strip of thumbnails that scrolls sideways, so the card
// never grows with the number of photos; 全部 opens the full album.
// Loads only while the card is open; requests are cancelled when it closes.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '../../stores/auth'
import type { Poi } from '../../types'
import { thumbSrc } from './api'
import { globeIcon, lockIcon } from './PhotoIcons'
import { poiKey } from './poiKey'
import { usePoiPhotoStore } from './store'
import type { PoiPhoto } from './types'
import PhotoAlbumDialog from './PhotoAlbumDialog.vue'
import PhotoLightbox from './PhotoLightbox.vue'
import PhotoUploadDialog from './PhotoUploadDialog.vue'

const props = defineProps<{ poi: Poi }>()
const auth = useAuthStore()
const store = usePoiPhotoStore()
const key = computed(() => poiKey(props.poi))
const tab = ref<'public' | 'mine'>('public')
const uploading = ref(false)
const viewing = ref<{ list: 'public' | 'mine'; id: string } | null>(null)
const album = ref<'public' | 'mine' | null>(null)
const brokenThumbs = ref(new Set<string>())
const strip = ref<HTMLElement>()
const canScroll = ref({ back: false, forward: false })

const publicList = computed(() => key.value ? store.publicOf(key.value) : null)
const mineList = computed(() => key.value ? store.mineOf(key.value) : null)
const shown = computed(() => tab.value === 'public' ? publicList.value : mineList.value)
const viewingList = computed<PoiPhoto[]>(() => viewing.value ? (viewing.value.list === 'public' ? publicList.value?.items : mineList.value?.items) ?? [] : [])
/** "12" or "24+" when more public pages exist. */
const total = computed(() => shown.value ? `${shown.value.items.length}${tab.value === 'public' && shown.value.nextCursor ? '+' : ''}` : '0')

watch(key, (next, previous) => {
  if (previous) store.release(previous)
  viewing.value = null; album.value = null; uploading.value = false; tab.value = 'public'
  if (next) store.open(next)
}, { immediate: true })
watch(() => auth.user?.id, () => { viewing.value = null; album.value = null; if (key.value) store.open(key.value, true) })
onBeforeUnmount(() => { if (key.value) store.release(key.value) })

function measure() {
  const el = strip.value
  canScroll.value = el ? { back: el.scrollLeft > 2, forward: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 } : { back: false, forward: false }
}
watch(() => [tab.value, shown.value?.items.length], () => { void nextTick(() => { if (strip.value) strip.value.scrollLeft = 0; measure() }) }, { immediate: true })
function scrollStrip(direction: number) { strip.value?.scrollBy({ left: direction * strip.value.clientWidth * 0.8, behavior: 'smooth' }) }

async function startUpload() {
  if (!await auth.requireLogin('登入後，就能把在這裡拍下的照片留在這個景點。')) return
  uploading.value = true
}
function onUploaded() { tab.value = 'mine' }
function retry() { if (key.value) store.open(key.value, true) }
</script>

<template>
  <section v-if="key" class="poi-section poi-photos" aria-label="旅行照片">
    <div class="poi-photos-head">
      <h3 class="poi-section-label">旅行照片</h3>
      <div class="poi-photos-tabs" role="tablist" aria-label="照片分類">
        <button type="button" role="tab" :aria-selected="tab === 'public'" :class="{ selected: tab === 'public' }" @click="tab = 'public'">旅人的視角</button>
        <button type="button" role="tab" :aria-selected="tab === 'mine'" :class="{ selected: tab === 'mine' }" @click="tab = 'mine'">我的旅行記憶</button>
      </div>
      <button type="button" class="photo-add" aria-label="留下一張旅行記憶" title="留下一張旅行記憶" @click="startUpload">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6" /></svg>
      </button>
    </div>

    <div class="poi-photos-body" role="tabpanel" :aria-busy="shown?.loading">
      <p v-if="tab === 'mine' && !auth.signedIn" class="photo-empty"><b>這裡會收著你的旅行記憶</b>登入後，按 ＋ 把在這裡拍下的照片留下來。</p>
      <template v-else-if="shown">
        <p v-if="shown.error" class="photo-empty photo-error" role="alert">{{ shown.error }} <button type="button" @click="retry">重試</button></p>
        <div v-else-if="shown.loading && !shown.items.length" class="photo-strip is-loading" aria-label="照片載入中"><i v-for="n in 4" :key="n" /></div>
        <p v-else-if="!shown.items.length && tab === 'public'" class="photo-empty"><b>這裡還沒有旅人留下的照片</b>成為第一位留下這片風景的人吧。</p>
        <p v-else-if="!shown.items.length" class="photo-empty"><b>還沒有在這裡留下照片</b>走過這裡的話，按 ＋ 帶一張風景回來吧。</p>
        <div v-else class="photo-strip-wrap">
          <ul ref="strip" class="photo-strip" @scroll.passive="measure">
            <li v-for="photo in shown.items" :key="photo.id">
              <button type="button" class="photo-thumb" :title="tab === 'public' ? `${photo.ownerName} 留下的照片` : (photo.visibility === 'public' ? '公開' : '私人')" @click="viewing = { list: tab, id: photo.id }">
                <img v-if="!brokenThumbs.has(photo.id)" :src="thumbSrc(photo)" :alt="photo.description || `${poi.name}的旅行照片`" loading="lazy" decoding="async" @load="measure" @error="brokenThumbs.add(photo.id)">
                <span v-else class="photo-broken">無法載入</span>
                <span v-if="tab === 'mine'" class="photo-badge" :class="photo.visibility" :aria-label="photo.visibility === 'public' ? '公開' : '私人'" v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />
              </button>
            </li>
            <li class="photo-strip-end">
              <button type="button" class="photo-album-open" :aria-label="`開啟完整相簿，共 ${total} 張`" @click="album = tab">全部<small>{{ total }} 張</small></button>
            </li>
          </ul>
          <button v-show="canScroll.back" type="button" class="photo-strip-nav is-back" aria-label="往前看" @click="scrollStrip(-1)">‹</button>
          <button v-show="canScroll.forward" type="button" class="photo-strip-nav is-forward" aria-label="往後看" @click="scrollStrip(1)">›</button>
        </div>
      </template>
    </div>

    <PhotoUploadDialog v-if="uploading" :poi="poi" :poi-key="key" @close="uploading = false" @uploaded="onUploaded" />
    <PhotoLightbox v-if="viewing && viewingList.length" :photos="viewingList" :start-id="viewing.id" :poi-name="poi.name" @close="viewing = null" />
    <PhotoAlbumDialog v-if="album" :list="album" :poi-key="key" :poi-name="poi.name" @close="album = null" />
  </section>
</template>

<style scoped>
.poi-photos-head{display:flex;align-items:center;gap:8px}
.poi-photos-head .poi-section-label{margin:0;flex:none}
.poi-photos-tabs{display:flex;gap:2px;margin-left:auto;padding:2px;border-radius:7px;background:#eef0e6}
.poi-photos-tabs button{height:24px;padding:0 8px;border:0;border-radius:5px;background:none;color:#687a70;font-size:11.5px;letter-spacing:.04em;white-space:nowrap;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),color var(--ui-dur) var(--ui-ease)}
.poi-photos-tabs button:hover{color:#2f463d}
.poi-photos-tabs button.selected{background:#fdfcf7;color:#2f463d;box-shadow:0 1px 2px rgba(41,60,52,.12)}
.photo-add{flex:none;display:grid;place-items:center;width:28px;height:28px;padding:0;border:1px solid rgba(95,125,108,.55);border-radius:50%;background:transparent;color:#4e6a5a;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),border-color var(--ui-dur) var(--ui-ease),color var(--ui-dur) var(--ui-ease),transform var(--ui-dur-fast) var(--ui-ease)}
.photo-add:hover{background:#e7efe6;border-color:#5f7d6c;color:#1f3a30}
.photo-add:active{transform:scale(.94)}
.photo-add svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round}
.poi-photos-body{margin-top:9px}
/* One fixed row: 70 px tiles, sideways scroll, no visible scrollbar (arrow buttons instead). */
.photo-strip-wrap{position:relative}
.photo-strip{display:flex;gap:8px;height:76px;margin:0 -2px;padding:2px 2px 0;overflow-x:auto;overflow-y:hidden;list-style:none;scroll-snap-type:x proximity;scrollbar-width:none;overscroll-behavior-x:contain}
.photo-strip::-webkit-scrollbar{display:none}
.photo-strip li{flex:none;scroll-snap-align:start}
.photo-thumb{position:relative;display:block;width:70px;height:70px;padding:3px 3px 8px;border:1px solid #e4e1d4;border-radius:3px;background:#fffdf7;box-shadow:0 1px 4px rgba(41,60,52,.12);cursor:zoom-in;transition:transform var(--ui-dur) var(--ui-ease),box-shadow var(--ui-dur) var(--ui-ease)}
.photo-strip li:nth-child(odd) .photo-thumb{transform:rotate(-.8deg)}
.photo-strip li:nth-child(even) .photo-thumb{transform:rotate(.6deg)}
.photo-strip .photo-thumb:hover{transform:rotate(0) translateY(-1px);box-shadow:0 4px 10px rgba(41,60,52,.18)}
.photo-thumb img{display:block;width:100%;height:100%;object-fit:cover;border-radius:1px;background:#ecebe2}
.photo-broken{display:grid;place-items:center;height:100%;background:#efede4;color:#8a958e;font-size:10px}
.photo-badge{position:absolute;right:5px;bottom:10px;display:grid;place-items:center;width:17px;height:17px;border-radius:50%;background:rgba(253,252,247,.92);color:#5b6f64;box-shadow:0 1px 3px rgba(41,60,52,.2)}
.photo-badge.public{color:#4c7563}
.photo-badge :deep(svg){width:10px;height:10px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.photo-album-open{display:grid;place-content:center;gap:1px;width:62px;height:70px;border:1px dashed rgba(95,125,108,.45);border-radius:4px;background:rgba(255,253,247,.6);color:#4e6a5a;font:500 12px/1.3 var(--serif);letter-spacing:.06em;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),border-color var(--ui-dur) var(--ui-ease)}
.photo-album-open small{font:10.5px 'Noto Sans TC',sans-serif;color:#7c8a82;letter-spacing:.02em}
.photo-album-open:hover{background:#e7efe6;border-color:#5f7d6c}
.photo-strip-nav{position:absolute;top:22px;display:grid;place-items:center;width:24px;height:24px;padding:0;border:1px solid #d5dcd2;border-radius:50%;background:rgba(253,252,247,.95);color:#4e6a5a;font-size:16px;line-height:1;box-shadow:0 1px 4px rgba(41,60,52,.18);cursor:pointer}
.photo-strip-nav:hover{background:#e7efe6}
.photo-strip-nav.is-back{left:-8px}
.photo-strip-nav.is-forward{right:-8px}
.photo-strip.is-loading i{flex:none;display:block;width:70px;height:70px;border-radius:3px;background:linear-gradient(100deg,#efede4 30%,#f7f5ee 50%,#efede4 70%) 0 0/300% 100%;animation:photo-shimmer 1.3s linear infinite}
@keyframes photo-shimmer{to{background-position:-150% 0}}
@media (prefers-reduced-motion:reduce){.photo-strip.is-loading i{animation:none}}
/* Empty, guest and error states use the strip's height, so switching tabs never moves the card. */
.photo-empty{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;height:76px;margin:0;padding:0 14px;border:1px dashed rgba(95,125,108,.35);border-radius:8px;background:rgba(255,253,247,.6);color:#6d7d74;font-size:11.5px;line-height:1.6}
.photo-empty b{display:block;color:#41594d;font:500 13px/1.6 var(--serif);letter-spacing:.05em}
.photo-error{display:block;padding-top:14px;border-style:solid;border-color:#ecd5ca;background:#f8ece6;color:#8a4f3e}
.photo-error button{margin-left:4px;border:0;background:none;color:#6d3f30;text-decoration:underline;cursor:pointer;font-size:inherit}
</style>
