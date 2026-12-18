<script setup lang="ts">
// Full-size viewer. The large image is requested only here, one at a time.
// Owners can edit the date and description, switch visibility and delete
// (with a confirmation step). Lists update in place through the store.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ApiError } from '../../services/api'
import { fullSrc } from './api'
import { formatCapturedOn, globeIcon, lockIcon } from './PhotoIcons'
import { usePoiPhotoStore } from './store'
import { PHOTO_LIMITS, type PoiPhoto } from './types'

const props = defineProps<{ photos: PoiPhoto[]; startId: string; poiName?: string }>()
const emit = defineEmits<{ close: []; openPoi: [poiKey: string] }>()
const store = usePoiPhotoStore()

const currentId = ref(props.startId)
const index = computed(() => Math.max(0, props.photos.findIndex(photo => photo.id === currentId.value)))
const photo = computed(() => props.photos[index.value])
const imageState = ref<'loading' | 'ready' | 'error'>('loading')
const mode = ref<'view' | 'edit' | 'confirm-delete'>('view')
const draftDate = ref(''), draftText = ref(''), busy = ref(false), error = ref(''), notice = ref('')
const dialog = ref<HTMLElement>(), closeButton = ref<HTMLButtonElement>()
const today = new Date().toISOString().slice(0, 10)
let lastFocus: HTMLElement | null = null

watch(() => photo.value?.id, () => { imageState.value = 'loading'; mode.value = 'view'; error.value = ''; notice.value = '' })
// The photo vanished from the list (deleted, or made private by its owner elsewhere): close or move on.
watch(() => props.photos.length, () => { if (!props.photos.some(p => p.id === currentId.value)) { if (props.photos.length) currentId.value = props.photos[Math.min(index.value, props.photos.length - 1)].id; else emit('close') } })

function go(step: number) {
  if (props.photos.length < 2 || mode.value !== 'view') return
  currentId.value = props.photos[(index.value + step + props.photos.length) % props.photos.length].id
}
function startEdit() { draftDate.value = photo.value.capturedOn ?? ''; draftText.value = photo.value.description; mode.value = 'edit'; error.value = '' }
async function run(task: () => Promise<unknown>, done: string) {
  busy.value = true; error.value = ''; notice.value = ''
  try { await task(); notice.value = done; mode.value = 'view' }
  catch (reason) { error.value = reason instanceof ApiError ? reason.message : '操作失敗，請稍後再試。' }
  finally { busy.value = false }
}
const saveEdit = () => run(() => store.update(photo.value, { capturedOn: draftDate.value || null, description: draftText.value.trim() }), '已更新照片資訊')
const toggleVisibility = () => {
  const next = photo.value.visibility === 'public' ? 'private' : 'public'
  return run(() => store.update(photo.value, { visibility: next }), next === 'public' ? '已公開，其他旅人也看得到了' : '已改為私人，只有你看得到')
}
async function confirmDelete() {
  const target = photo.value
  await run(() => store.remove(target), '')
}

function onKey(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key === 'Escape') { event.preventDefault(); if (mode.value !== 'view') mode.value = 'view'; else emit('close'); return }
  const typing = (event.target as HTMLElement)?.closest('input,textarea')
  if (!typing && event.key === 'ArrowRight') { event.preventDefault(); go(1); return }
  if (!typing && event.key === 'ArrowLeft') { event.preventDefault(); go(-1); return }
  if (event.key !== 'Tab' || !dialog.value) return
  const items = [...dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')]
  const first = items[0], last = items.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
onMounted(() => { lastFocus = document.activeElement as HTMLElement | null; void nextTick(() => closeButton.value?.focus({ preventScroll: true })) })
onBeforeUnmount(() => lastFocus?.focus?.({ preventScroll: true }))
</script>

<template>
  <Teleport to="body">
    <div class="photo-lightbox" role="dialog" aria-modal="true" aria-label="照片" @click.self="emit('close')" @keydown="onKey">
      <section v-if="photo" ref="dialog" class="photo-lightbox-card">
        <button ref="closeButton" type="button" class="close photo-lightbox-close" aria-label="關閉照片" @click="emit('close')">×</button>
        <figure class="photo-lightbox-figure" :style="{ aspectRatio: `${photo.width} / ${photo.height}` }">
          <img v-show="imageState !== 'error'" :key="photo.fullUrl" :src="fullSrc(photo)" :alt="photo.description || `${poiName ?? ''}的旅行照片`" decoding="async" @load="imageState = 'ready'" @error="imageState = 'error'">
          <span v-if="imageState === 'loading'" class="photo-lightbox-state">照片載入中…</span>
          <span v-else-if="imageState === 'error'" class="photo-lightbox-state">這張照片暫時無法載入。</span>
        </figure>
        <button v-if="photos.length > 1" type="button" class="photo-nav prev" aria-label="上一張" @click="go(-1)">‹</button>
        <button v-if="photos.length > 1" type="button" class="photo-nav next" aria-label="下一張" @click="go(1)">›</button>

        <div class="photo-lightbox-info">
          <template v-if="mode === 'edit'">
            <label class="profile-field"><span>拍攝日期</span><input v-model="draftDate" type="date" :max="today" min="1900-01-01" :disabled="busy"></label>
            <label class="profile-field"><span>照片描述或旅行心得</span><textarea v-model="draftText" rows="3" :maxlength="PHOTO_LIMITS.descriptionMax" :disabled="busy" /></label>
            <div class="photo-actions">
              <button type="button" class="profile-small-button is-quiet" :disabled="busy" @click="mode = 'view'">取消</button>
              <button type="button" class="ui-button ui-button--primary" :disabled="busy" @click="saveEdit">{{ busy ? '保存中…' : '保存' }}</button>
            </div>
          </template>
          <template v-else-if="mode === 'confirm-delete'">
            <p class="photo-confirm">確定要刪除這張照片嗎？刪除後無法復原。</p>
            <div class="photo-actions">
              <button type="button" class="profile-small-button" :disabled="busy" @click="mode = 'view'">保留</button>
              <button type="button" class="ui-button photo-danger" :disabled="busy" @click="confirmDelete">{{ busy ? '刪除中…' : '刪除照片' }}</button>
            </div>
          </template>
          <template v-else>
            <p class="photo-meta">
              <span class="photo-owner">{{ photo.mine ? '我' : photo.ownerName }}</span>
              <span v-if="photo.capturedOn">拍攝於 {{ formatCapturedOn(photo.capturedOn) }}</span>
              <span v-if="photo.mine" class="photo-visibility-tag" :class="photo.visibility"><i v-html="photo.visibility === 'public' ? globeIcon : lockIcon" />{{ photo.visibility === 'public' ? '公開' : '私人' }}</span>
            </p>
            <p v-if="photo.description" class="photo-description">{{ photo.description }}</p>
            <div v-if="photo.mine" class="photo-actions">
              <button type="button" class="profile-small-button" :disabled="busy" @click="startEdit">編輯</button>
              <button type="button" class="profile-small-button" :disabled="busy" @click="toggleVisibility">{{ photo.visibility === 'public' ? '改為私人' : '改為公開' }}</button>
              <button type="button" class="profile-small-button is-quiet" :disabled="busy" @click="mode = 'confirm-delete'">刪除</button>
            </div>
          </template>
          <p v-if="error" class="profile-error" role="alert">{{ error }}</p>
          <p v-if="notice" class="photo-notice" role="status">{{ notice }}</p>
          <small v-if="photos.length > 1" class="photo-index">{{ index + 1 }} / {{ photos.length }}</small>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.photo-lightbox{position:fixed;inset:0;z-index:36;display:grid;place-items:center;padding:24px;background:rgba(33,46,42,.62)}
.photo-lightbox-card{position:relative;display:grid;width:min(760px,100%);max-height:calc(100dvh - 48px);overflow:auto;padding:12px 12px 14px;border-radius:6px;background:#fffdf7;box-shadow:0 22px 60px rgba(20,32,28,.4);color:#2f463d}
.photo-lightbox-close{position:absolute;top:6px;right:8px;z-index:2;width:32px;height:32px;border-radius:50%;background:rgba(255,253,247,.9);font-size:22px;color:#4a5d53}
.photo-lightbox-figure{position:relative;display:grid;place-items:center;width:100%;max-height:calc(100dvh - 230px);margin:0;overflow:hidden;background:#ecebe2}
.photo-lightbox-figure img{display:block;width:100%;height:100%;object-fit:contain}
.photo-lightbox-state{position:absolute;color:#6d7d74;font-size:12.5px}
.photo-nav{position:absolute;top:40%;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,253,247,.88);color:#3f574c;font-size:24px;line-height:1;cursor:pointer;box-shadow:0 2px 8px rgba(41,60,52,.2)}
.photo-nav.prev{left:18px}.photo-nav.next{right:18px}
.photo-nav:hover{background:#fff}
.photo-lightbox-info{display:grid;gap:8px;padding:12px 6px 0}
.photo-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:0;color:#6d7d74;font-size:12px}
.photo-owner{color:#2f463d;font:500 14px var(--serif);letter-spacing:.05em}
.photo-visibility-tag{display:inline-flex;align-items:center;gap:4px;padding:1px 8px 1px 6px;border-radius:999px;background:#eef0e6;color:#5b6f64}
.photo-visibility-tag.public{background:#e3eee6;color:#3e6a55}
.photo-visibility-tag :deep(svg){width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.photo-description{margin:0;color:#3f574c;font:400 13.5px/1.8 var(--serif);white-space:pre-wrap;overflow-wrap:anywhere}
.photo-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
.photo-confirm{margin:0;color:#7a4c39;font-size:13px}
.photo-danger{border:1px solid #a4583f;background:#b0624a;color:#fff}
.photo-danger:hover:not(:disabled){background:#97513c}
.photo-notice{margin:0;color:#4c7563;font-size:12px}
.photo-index{justify-self:center;color:#8a958e;font-size:11px;letter-spacing:.1em}
.photo-lightbox-info textarea{padding:9px 12px;border:1px solid #d1d9cf;border-radius:6px;background:#fdfcf7;font:inherit;font-size:13.5px;line-height:1.6;color:#2f463d;resize:vertical}
</style>
