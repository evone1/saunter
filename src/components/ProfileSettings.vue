<script setup lang="ts">
// Lightweight profile dialog. Edits are staged locally: nothing reaches the
// shared profile until 保存; 取消 / Escape / backdrop discard the draft.
// Preview object URLs are revoked whenever they are replaced or the dialog closes.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { AVATAR_TYPES, prepareAvatar, useProfileStore } from '../stores/profile'
import { ApiError } from '../services/api'
import { useAuthStore } from '../stores/auth'

const emit=defineEmits<{close:[];saved:[]}>()
const profile=useProfileStore(),auth=useAuthStore()
const name=ref(profile.name)
// undefined: unchanged · null: remove · Blob: new image
const pending=ref<Blob|null|undefined>(undefined)
const previewUrl=ref(''),error=ref(''),busy=ref(false),saving=ref(false)
const fileInput=ref<HTMLInputElement>(),nameInput=ref<HTMLInputElement>(),dialog=ref<HTMLElement>()

const shownAvatar=computed(()=>pending.value===null?'':previewUrl.value||profile.avatarUrl)
const previewInitial=computed(()=>{const text=name.value.trim()||auth.user?.displayName||'';return text?Array.from(text)[0].toUpperCase():'S'})
const dirty=computed(()=>name.value.trim()!==profile.name.trim()||pending.value!==undefined)

function setPreview(blob:Blob|null){if(previewUrl.value)URL.revokeObjectURL(previewUrl.value);previewUrl.value=blob?URL.createObjectURL(blob):''}
async function onFile(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0]
  input.value=''
  if(!file)return
  error.value='';busy.value=true
  try{const blob=await prepareAvatar(file);pending.value=blob;setPreview(blob)}
  catch(reason){error.value=reason instanceof Error?reason.message:'上傳失敗，請再試一次。'}
  finally{busy.value=false}
}
function removeAvatar(){pending.value=null;setPreview(null);error.value=''}
async function save(){
  if(saving.value)return
  saving.value=true;error.value=''
  try{await profile.save({name:name.value,avatar:pending.value});emit('saved');emit('close')}
  catch(reason){console.error('[Saunter] profile save failed',reason);error.value=reason instanceof ApiError?reason.message:profile.signedIn?'保存失敗，請稍後再試。':'保存失敗，瀏覽器可能封鎖了這個分頁的儲存空間。'}
  finally{saving.value=false}
}
function trapTab(event:KeyboardEvent){
  if(event.key==='Escape'){event.preventDefault();emit('close');return}
  if(event.key!=='Tab'||!dialog.value)return
  const items=[...dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([type=file])')]
  const first=items[0],last=items.at(-1)
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
}
onMounted(()=>void nextTick(()=>nameInput.value?.focus({preventScroll:true})))
onBeforeUnmount(()=>setPreview(null))
</script>

<template>
  <div class="profile-backdrop" @click.self="emit('close')">
    <section ref="dialog" class="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title" @keydown="trapTab">
      <header class="profile-dialog-head">
        <div><span class="eyebrow">TRAVELER PROFILE</span><h2 id="profile-title">個人設定</h2></div>
        <button type="button" class="close" aria-label="關閉個人設定" @click="emit('close')">×</button>
      </header>
      <div class="profile-avatar-row">
        <span class="profile-avatar-preview" :class="{'is-busy':busy}">
          <img v-if="shownAvatar" :src="shownAvatar" alt="頭貼預覽">
          <b v-else aria-hidden="true">{{previewInitial}}</b>
        </span>
        <div class="profile-avatar-actions">
          <p>頭貼</p>
          <div>
            <button type="button" class="profile-small-button" :disabled="busy" @click="fileInput?.click()">{{shownAvatar?'更換頭貼':'上傳頭貼'}}</button>
            <button v-if="shownAvatar" type="button" class="profile-small-button is-quiet" :disabled="busy" @click="removeAvatar">移除</button>
          </div>
          <small>PNG、JPEG 或 WebP，8 MB 以內。會裁成圓形 256 × 256。</small>
          <input ref="fileInput" class="profile-file" type="file" :accept="AVATAR_TYPES.join(',')" tabindex="-1" aria-hidden="true" @change="onFile">
        </div>
      </div>
      <label class="profile-field">
        <span>旅人名稱</span>
        <input ref="nameInput" v-model="name" maxlength="24" :placeholder="auth.user?.displayName||'旅人'" autocomplete="nickname" @keydown.enter.prevent="save">
        <small>會顯示在右上角、個人選單與旅程票券上。</small>
      </label>
      <p v-if="error" class="profile-error" role="alert">{{error}}</p>
      <p class="profile-local-note">{{profile.signedIn?'登入期間的設定會保存在你的帳號，換裝置登入也看得到。':'訪客模式下只保存在這個分頁，關閉分頁後就會清空。登入後可以保存在帳號裡。'}}</p>
      <footer class="profile-dialog-actions">
        <button type="button" class="ui-button ui-button--secondary" @click="emit('close')">取消</button>
        <button type="button" class="ui-button ui-button--primary" :disabled="!dirty||saving||busy" @click="save">{{saving?'保存中…':'保存'}}</button>
      </footer>
    </section>
  </div>
</template>
