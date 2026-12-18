<script setup lang="ts">
// 留下一張旅行記憶: pick → preview → details → visibility → upload.
// The preview is a local object URL (revoked on change and close); the server
// re-checks everything and strips location metadata before storing.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '../../services/api'
import { useAuthStore } from '../../stores/auth'
import type { Poi } from '../../types'
import { globeIcon, lockIcon } from './PhotoIcons'
import { usePoiPhotoStore } from './store'
import { PHOTO_LIMITS, type PhotoVisibility, type PoiPhoto } from './types'

const props = defineProps<{ poi: Poi; poiKey: string }>()
const emit = defineEmits<{ close: []; uploaded: [photo: PoiPhoto] }>()
const auth = useAuthStore()
const store = usePoiPhotoStore()

const file = ref<File | null>(null), previewUrl = ref(''), previewBroken = ref(false)
const capturedOn = ref(''), description = ref(''), visibility = ref<PhotoVisibility>('private')
const phase = ref<'edit' | 'uploading' | 'done'>('edit'), progress = ref(0), error = ref(''), dragging = ref(false)
const dialog = ref<HTMLElement>(), fileInput = ref<HTMLInputElement>(), pickButton = ref<HTMLButtonElement>()
let controller: AbortController | null = null, closeTimer = 0

const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
const descriptionCount = computed(() => [...description.value].length)
const canSubmit = computed(() => Boolean(file.value) && !previewBroken.value && phase.value === 'edit' && descriptionCount.value <= PHOTO_LIMITS.descriptionMax)

function setFile(next: File | null) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''; previewBroken.value = false; error.value = ''; file.value = null
  if (!next) return
  if (!PHOTO_LIMITS.acceptedTypes.includes(next.type)) {
    error.value = /heic|heif/i.test(next.type + next.name) ? 'HEIC 照片目前不支援，請先轉成 JPEG 再上傳。' : '只接受 JPEG、PNG 或 WebP 圖片。'
    return
  }
  if (next.size > PHOTO_LIMITS.maxBytes) { error.value = `這張圖片有 ${(next.size / 1048576).toFixed(1)} MB，超過 15 MB 上限。`; return }
  file.value = next
  previewUrl.value = URL.createObjectURL(next)
}
function onPick(event: Event) { const input = event.target as HTMLInputElement; setFile(input.files?.[0] ?? null); input.value = '' }
function onDrop(event: DragEvent) { dragging.value = false; const next = event.dataTransfer?.files?.[0]; if (next) setFile(next) }

async function submit() {
  if (!canSubmit.value || !file.value) return
  if (!auth.signedIn && !await auth.requireLogin()) return
  phase.value = 'uploading'; progress.value = 0; error.value = ''
  controller = new AbortController()
  try {
    const photo = await store.upload(props.poiKey, {
      file: file.value, visibility: visibility.value, description: description.value.trim(), capturedOn: capturedOn.value,
      regionId: props.poi.regionId,
    }, ratio => { progress.value = ratio }, controller.signal)
    phase.value = 'done'
    emit('uploaded', photo)
    closeTimer = window.setTimeout(() => emit('close'), 1100)
  } catch (reason) {
    phase.value = 'edit'
    if ((reason as Error)?.name === 'AbortError') return
    if (reason instanceof ApiError && reason.status === 401) { error.value = '登入已過期，請重新登入後再上傳。'; void auth.refresh(); return }
    error.value = reason instanceof ApiError ? reason.message : '上傳失敗，請稍後再試。'
    if (reason instanceof ApiError && reason.retryAfter) error.value += `（約 ${Math.ceil(reason.retryAfter / 60)} 分鐘後可再上傳）`
  } finally { controller = null }
}
function cancel() { controller?.abort(); emit('close') }
function onKey(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key === 'Escape') { event.preventDefault(); cancel(); return }
  if (event.key !== 'Tab' || !dialog.value) return
  const items = [...dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([type=file]):not(:disabled),textarea:not(:disabled)')]
  const first = items[0], last = items.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
onMounted(() => void nextTick(() => pickButton.value?.focus({ preventScroll: true })))
onBeforeUnmount(() => { controller?.abort(); clearTimeout(closeTimer); if (previewUrl.value) URL.revokeObjectURL(previewUrl.value) })
</script>

<template>
  <Teleport to="body">
    <div class="profile-backdrop photo-upload-backdrop" @click.self="phase !== 'uploading' && cancel()">
      <section ref="dialog" class="profile-dialog photo-upload" role="dialog" aria-modal="true" aria-labelledby="photo-upload-title" @keydown="onKey">
        <header class="profile-dialog-head">
          <div><span class="eyebrow">TRAVEL MEMORY</span><h2 id="photo-upload-title">留下一張旅行記憶</h2><p class="photo-upload-place">{{ poi.name }}</p></div>
          <button type="button" class="close" aria-label="關閉" @click="cancel">×</button>
        </header>

        <div v-if="phase === 'done'" class="photo-upload-done" role="status">
          <img :src="previewUrl" alt="">
          <p>已經把這片風景留在{{ poi.name }}了。</p>
        </div>
        <form v-else class="photo-upload-form" @submit.prevent="submit">
          <div class="photo-drop" :class="{ 'has-file': file, dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
            <img v-if="previewUrl && !previewBroken" :src="previewUrl" alt="選擇的照片預覽" @error="previewBroken = true; error = '這張圖片無法預覽，可能已損壞或格式不支援。'">
            <p v-else>把照片拖到這裡，或</p>
            <button ref="pickButton" type="button" class="profile-small-button" :disabled="phase === 'uploading'" @click="fileInput?.click()">{{ file ? '換一張' : '選擇照片' }}</button>
            <small>JPEG、PNG 或 WebP，15 MB 以內。</small>
            <input ref="fileInput" class="profile-file" type="file" :accept="PHOTO_LIMITS.acceptedTypes.join(',')" tabindex="-1" aria-hidden="true" @change="onPick">
          </div>

          <div class="photo-fields">
            <label class="profile-field">
              <span>拍攝日期（選填）</span>
              <input v-model="capturedOn" type="date" :max="today" min="1900-01-01" :disabled="phase === 'uploading'">
            </label>
            <label class="profile-field">
              <span>照片描述或旅行心得（選填）</span>
              <textarea v-model="description" rows="3" :maxlength="PHOTO_LIMITS.descriptionMax" placeholder="那天的風、光線，或想記住的一句話……" :disabled="phase === 'uploading'" />
              <small class="photo-count">{{ descriptionCount }} / {{ PHOTO_LIMITS.descriptionMax }}</small>
            </label>
          </div>

          <fieldset class="photo-visibility" :disabled="phase === 'uploading'">
            <legend>誰可以看到</legend>
            <label :class="{ selected: visibility === 'private' }">
              <input v-model="visibility" type="radio" name="visibility" value="private">
              <span class="photo-visibility-icon" v-html="lockIcon" />
              <span><b>私人</b><small>只留給自己的回憶</small></span>
            </label>
            <label :class="{ selected: visibility === 'public' }">
              <input v-model="visibility" type="radio" name="visibility" value="public">
              <span class="photo-visibility-icon" v-html="globeIcon" />
              <span><b>公開</b><small>與其他旅人分享這片風景</small></span>
            </label>
          </fieldset>
          <p class="profile-local-note">
            <template v-if="visibility === 'public'">公開的照片會顯示你的旅人名稱「{{ auth.user?.displayName }}」，之後隨時可以改回私人。</template>
            <template v-else>私人照片只有你自己看得到，之後也可以改成公開。</template>
            上傳時會移除照片中的拍攝地點等資訊。
          </p>

          <p v-if="error" class="profile-error" role="alert">{{ error }}</p>
          <div v-if="phase === 'uploading'" class="photo-progress" role="progressbar" :aria-valuenow="Math.round(progress * 100)" aria-valuemin="0" aria-valuemax="100">
            <i :style="{ transform: `scaleX(${Math.max(.04, progress)})` }" /><span>{{ progress < 1 ? `上傳中 ${Math.round(progress * 100)}%` : '整理照片中…' }}</span>
          </div>
          <footer class="profile-dialog-actions">
            <button type="button" class="ui-button ui-button--secondary" @click="cancel">取消</button>
            <button type="submit" class="ui-button ui-button--primary" :disabled="!canSubmit">{{ phase === 'uploading' ? '上傳中…' : '留下這張照片' }}</button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.photo-upload-backdrop{z-index:35}
.photo-upload{width:min(460px,100%)}
.photo-upload-place{margin:2px 0 0;color:#6d7d74;font-size:12px;letter-spacing:.04em}
.photo-upload-form{display:grid}
.photo-drop{display:grid;justify-items:center;gap:8px;margin-top:14px;padding:16px;border:1.5px dashed rgba(95,125,108,.4);border-radius:10px;background:#f6f5ee;text-align:center;transition:border-color var(--ui-dur) var(--ui-ease),background-color var(--ui-dur) var(--ui-ease)}
.photo-drop.dragging{border-color:#5f7d6c;background:#edf3ec}
.photo-drop.has-file{padding:10px;border-style:solid}
.photo-drop img{display:block;max-width:100%;max-height:220px;padding:6px 6px 14px;border:1px solid #e4e1d4;background:#fffdf7;box-shadow:0 3px 10px rgba(41,60,52,.15);transform:rotate(-.6deg)}
.photo-drop p{margin:0;color:#6d7d74;font-size:12.5px}
.photo-drop small{color:#7c8a82;font-size:11px}
.photo-fields{display:grid}
.photo-fields textarea{min-height:72px;padding:9px 12px;border:1px solid #d1d9cf;border-radius:6px;background:#fdfcf7;color:#2f463d;font:inherit;font-size:13.5px;line-height:1.6;resize:vertical}
.photo-fields textarea:focus{outline:none;border-color:#7c9a88;box-shadow:0 0 0 3px rgba(124,154,136,.16)}
.photo-count{justify-self:end}
.photo-visibility{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px 0 0;padding:0;border:0}
.photo-visibility legend{margin-bottom:6px;padding:0;font:500 13px var(--serif);letter-spacing:.06em;color:#3f574c}
.photo-visibility label{position:relative;display:flex;align-items:center;gap:8px;padding:10px;border:1px solid #d9ddd1;border-radius:8px;background:#fdfcf7;cursor:pointer;transition:border-color var(--ui-dur) var(--ui-ease),background-color var(--ui-dur) var(--ui-ease)}
.photo-visibility label.selected{border-color:#5f7d6c;background:#edf3ec;box-shadow:inset 0 0 0 1px #5f7d6c}
.photo-visibility label:focus-within{outline:2px solid #7c9a88;outline-offset:2px}
.photo-visibility input{position:absolute;opacity:0;pointer-events:none}
.photo-visibility b{display:block;font-size:13px;font-weight:500;color:#2f463d}
.photo-visibility small{color:#6d7d74;font-size:11px}
.photo-visibility-icon :deep(svg){width:18px;height:18px;fill:none;stroke:#5b6f64;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
.photo-progress{position:relative;margin-top:12px;height:26px;overflow:hidden;border-radius:6px;background:#eef0e6}
.photo-progress i{position:absolute;inset:0;background:#cfdccf;transform-origin:left;transition:transform 200ms linear}
.photo-progress span{position:relative;display:block;line-height:26px;text-align:center;color:#3f5a4c;font-size:12px}
.photo-upload-done{display:grid;justify-items:center;gap:10px;padding:18px 0 6px}
.photo-upload-done img{max-width:70%;max-height:200px;padding:6px 6px 16px;border:1px solid #e4e1d4;background:#fffdf7;box-shadow:0 4px 12px rgba(41,60,52,.16);transform:rotate(1deg);animation:photo-settle 420ms var(--ui-ease) both}
.photo-upload-done p{margin:0;color:#3f574c;font:400 14px/1.7 var(--serif);letter-spacing:.05em}
@keyframes photo-settle{from{opacity:0;transform:translateY(6px) rotate(-2deg)}to{opacity:1;transform:rotate(1deg)}}
@media (prefers-reduced-motion:reduce){.photo-upload-done img{animation:none}}
</style>
