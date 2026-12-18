<script setup lang="ts">
// Photo section inside the POI card: 旅人的視角 (public photos of everyone)
// and 我的旅行記憶 (the signed-in user's photos here, public and private).
// Loads only while the card is open; requests are cancelled when it closes.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '../../stores/auth'
import type { Poi } from '../../types'
import { thumbSrc } from './api'
import { cameraIcon, globeIcon, lockIcon } from './PhotoIcons'
import { poiKey } from './poiKey'
import { usePoiPhotoStore } from './store'
import type { PoiPhoto } from './types'
import PhotoLightbox from './PhotoLightbox.vue'
import PhotoUploadDialog from './PhotoUploadDialog.vue'

const props = defineProps<{ poi: Poi }>()
const auth = useAuthStore()
const store = usePoiPhotoStore()
const key = computed(() => poiKey(props.poi))
const tab = ref<'public' | 'mine'>('public')
const uploading = ref(false)
const viewing = ref<{ list: 'public' | 'mine'; id: string } | null>(null)
const brokenThumbs = ref(new Set<string>())

const publicList = computed(() => key.value ? store.publicOf(key.value) : null)
const mineList = computed(() => key.value ? store.mineOf(key.value) : null)
const shown = computed(() => tab.value === 'public' ? publicList.value : mineList.value)
const viewingList = computed<PoiPhoto[]>(() => viewing.value ? (viewing.value.list === 'public' ? publicList.value?.items : mineList.value?.items) ?? [] : [])

watch(key, (next, previous) => {
  if (previous) store.release(previous)
  viewing.value = null; uploading.value = false; tab.value = 'public'
  if (next) store.open(next)
}, { immediate: true })
watch(() => auth.user?.id, () => { viewing.value = null; if (key.value) store.open(key.value, true) })
onBeforeUnmount(() => { if (key.value) store.release(key.value) })

async function startUpload() {
  if (!await auth.requireLogin('登入後，就能把在這裡拍下的照片留在這個景點。')) return
  uploading.value = true
}
function onUploaded() { tab.value = 'mine' }
function view(list: 'public' | 'mine', photo: PoiPhoto) { viewing.value = { list, id: photo.id } }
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
    </div>

    <div class="poi-photos-body" role="tabpanel" :aria-busy="shown?.loading">
      <template v-if="tab === 'mine' && !auth.signedIn">
        <p class="photo-empty"><b>這裡會收著你的旅行記憶</b>登入後，可以把在這裡拍下的照片留在這個景點，自己決定要不要分享。</p>
      </template>
      <template v-else-if="shown">
        <p v-if="shown.error" class="photo-error" role="alert">{{ shown.error }} <button type="button" @click="retry">重試</button></p>
        <div v-else-if="shown.loading && !shown.items.length" class="photo-grid is-loading" aria-label="照片載入中"><i v-for="n in 3" :key="n" /></div>
        <p v-else-if="!shown.items.length && tab === 'public'" class="photo-empty"><b>這裡還沒有旅人留下的照片</b>成為第一位留下這片風景的人吧。</p>
        <p v-else-if="!shown.items.length" class="photo-empty"><b>還沒有在這裡留下照片</b>走過這裡的話，帶一張風景回來吧。</p>
        <ul v-else class="photo-grid">
          <li v-for="photo in shown.items" :key="photo.id">
            <button type="button" class="photo-thumb" :title="tab === 'public' ? `${photo.ownerName} 留下的照片` : (photo.visibility === 'public' ? '公開' : '私人')" @click="view(tab, photo)">
              <img v-if="!brokenThumbs.has(photo.id)" :src="thumbSrc(photo)" :alt="photo.description || `${poi.name}的旅行照片`" loading="lazy" decoding="async" @error="brokenThumbs.add(photo.id)">
              <span v-else class="photo-broken">無法載入</span>
              <span v-if="tab === 'mine'" class="photo-badge" :class="photo.visibility" :aria-label="photo.visibility === 'public' ? '公開' : '私人'" v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />
            </button>
          </li>
        </ul>
        <button v-if="tab === 'public' && shown.nextCursor && !shown.error" type="button" class="photo-more" :disabled="shown.loading" @click="store.loadPublic(key, true)">{{ shown.loading ? '載入中…' : '看更多照片' }}</button>
      </template>
    </div>

    <button type="button" class="photo-add" @click="startUpload"><span v-html="cameraIcon" />留下一張旅行記憶</button>

    <PhotoUploadDialog v-if="uploading" :poi="poi" :poi-key="key" @close="uploading = false" @uploaded="onUploaded" />
    <PhotoLightbox v-if="viewing && viewingList.length" :photos="viewingList" :start-id="viewing.id" :poi-name="poi.name" @close="viewing = null" />
  </section>
</template>

<style scoped>
.poi-photos-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.poi-photos-head .poi-section-label{margin:0}
.poi-photos-tabs{display:flex;gap:2px;padding:2px;border-radius:7px;background:#eef0e6}
.poi-photos-tabs button{height:26px;padding:0 9px;border:0;border-radius:5px;background:none;color:#687a70;font-size:11.5px;letter-spacing:.05em;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),color var(--ui-dur) var(--ui-ease)}
.poi-photos-tabs button:hover{color:#2f463d}
.poi-photos-tabs button.selected{background:#fdfcf7;color:#2f463d;box-shadow:0 1px 2px rgba(41,60,52,.12)}
.poi-photos-body{margin-top:10px}
.photo-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:0;padding:2px 2px 4px;list-style:none}
.photo-grid li:nth-child(3n+1) .photo-thumb{transform:rotate(-1.2deg)}
.photo-grid li:nth-child(3n+2) .photo-thumb{transform:rotate(.8deg)}
.photo-grid li:nth-child(3n) .photo-thumb{transform:rotate(-.4deg)}
.photo-thumb{position:relative;display:block;width:100%;aspect-ratio:1;padding:4px 4px 10px;border:1px solid #e4e1d4;border-radius:3px;background:#fffdf7;box-shadow:0 2px 6px rgba(41,60,52,.12);cursor:zoom-in;transition:transform var(--ui-dur) var(--ui-ease),box-shadow var(--ui-dur) var(--ui-ease)}
.photo-grid .photo-thumb:hover{transform:rotate(0) translateY(-2px);box-shadow:0 6px 14px rgba(41,60,52,.18)}
.photo-thumb img{display:block;width:100%;height:100%;object-fit:cover;border-radius:1px;background:#ecebe2}
.photo-broken{display:grid;place-items:center;height:100%;background:#efede4;color:#8a958e;font-size:10.5px}
.photo-badge{position:absolute;right:7px;bottom:13px;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:rgba(253,252,247,.92);color:#5b6f64;box-shadow:0 1px 3px rgba(41,60,52,.2)}
.photo-badge.public{color:#4c7563}
.photo-badge :deep(svg){width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.photo-grid.is-loading i{display:block;aspect-ratio:1;border-radius:3px;background:linear-gradient(100deg,#efede4 30%,#f7f5ee 50%,#efede4 70%) 0 0/300% 100%;animation:photo-shimmer 1.3s linear infinite}
@keyframes photo-shimmer{to{background-position:-150% 0}}
@media (prefers-reduced-motion:reduce){.photo-grid.is-loading i{animation:none}}
.photo-empty{margin:0;padding:12px 14px;border:1px dashed rgba(95,125,108,.35);border-radius:8px;background:rgba(255,253,247,.6);color:#6d7d74;font-size:11.5px;line-height:1.7}
.photo-empty b{display:block;margin-bottom:2px;color:#41594d;font:500 13px/1.6 var(--serif);letter-spacing:.05em}
.photo-error{margin:0;padding:8px 10px;border-radius:6px;background:#f8ece6;color:#8a4f3e;font-size:11.5px;line-height:1.6}
.photo-error button{margin-left:4px;border:0;background:none;color:#6d3f30;text-decoration:underline;cursor:pointer;font-size:inherit}
.photo-more{display:block;margin:8px auto 0;padding:4px 10px;border:0;background:none;color:#5f7d6c;font-size:11.5px;letter-spacing:.05em;cursor:pointer}
.photo-more:hover:not(:disabled){color:#2f463d;text-decoration:underline}
.photo-add{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:34px;margin-top:11px;border:1px solid rgba(95,125,108,.55);border-radius:6px;background:transparent;color:#4e6a5a;font-size:12.5px;letter-spacing:.06em;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),border-color var(--ui-dur) var(--ui-ease),color var(--ui-dur) var(--ui-ease)}
.photo-add:hover{background:#e7efe6;border-color:#5f7d6c;color:#1f3a30}
.photo-add :deep(svg){width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linejoin:round}
</style>
