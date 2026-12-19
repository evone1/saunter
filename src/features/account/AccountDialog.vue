<script setup lang="ts">
// Login / register dialog. Reuses the profile dialog styles so it reads as
// part of the same travel journal. No email, so no password recovery: the
// dialog says so before an account is created.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { ApiError } from '../../services/api'
import { useAuthStore } from '../../stores/auth'

const auth = useAuthStore()
const mode = ref<'login' | 'register'>(auth.dialog?.mode ?? 'login')
const username = ref(''), password = ref(''), displayName = ref('')
const error = ref(''), busy = ref(false)
const dialog = ref<HTMLElement>(), firstInput = ref<HTMLInputElement>()
const title = computed(() => mode.value === 'login' ? '登入' : '建立旅人帳號')

watch(mode, () => { error.value = ''; void nextTick(() => firstInput.value?.focus()) })

async function submit() {
  if (busy.value) return
  error.value = ''
  if (!username.value.trim() || !password.value) { error.value = '請填寫帳號名稱與密碼。'; return }
  busy.value = true
  try {
    if (mode.value === 'login') await auth.login(username.value.trim(), password.value)
    else await auth.register(username.value.trim(), password.value, displayName.value)
  } catch (reason) {
    error.value = reason instanceof ApiError ? reason.message : '暫時無法完成，請稍後再試。'
    if (reason instanceof ApiError && reason.retryAfter) error.value += `（約 ${Math.ceil(reason.retryAfter / 60)} 分鐘後）`
  } finally { busy.value = false }
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); auth.closeDialog(); return }
  if (event.key !== 'Tab' || !dialog.value) return
  const items = [...dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled),input')]
  const first = items[0], last = items.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
onMounted(() => void nextTick(() => firstInput.value?.focus({ preventScroll: true })))
</script>

<template>
  <div class="profile-backdrop account-backdrop" @click.self="auth.closeDialog()">
    <section ref="dialog" class="profile-dialog account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" @keydown="onKey">
      <header class="profile-dialog-head">
        <div><span class="eyebrow">SAUNTER TRAVELER</span><h2 id="account-title">{{ title }}</h2></div>
        <button type="button" class="close" aria-label="關閉" @click="auth.closeDialog()">×</button>
      </header>
      <p v-if="auth.dialog?.reason" class="account-reason">{{ auth.dialog.reason }}</p>
      <div class="account-switch" role="tablist" aria-label="登入或註冊">
        <button type="button" role="tab" :aria-selected="mode === 'login'" :class="{ selected: mode === 'login' }" @click="mode = 'login'">登入</button>
        <button type="button" role="tab" :aria-selected="mode === 'register'" :class="{ selected: mode === 'register' }" @click="mode = 'register'">註冊</button>
      </div>
      <form class="account-form" @submit.prevent="submit">
        <label class="profile-field">
          <span>帳號名稱</span>
          <input ref="firstInput" v-model="username" name="username" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false" required>
          <small v-if="mode === 'register'">3–24 個英文字母、數字或 . _ -，登入時使用。</small>
        </label>
        <label v-if="mode === 'register'" class="profile-field">
          <span>旅人名稱（選填）</span>
          <input v-model="displayName" name="displayName" maxlength="24" autocomplete="nickname" placeholder="分享照片時顯示的名字">
        </label>
        <label class="profile-field">
          <span>密碼</span>
          <input v-model="password" name="password" type="password" maxlength="128" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" required>
          <small v-if="mode === 'register'">至少 8 個字元。</small>
        </label>
        <p v-if="error" class="profile-error" role="alert">{{ error }}</p>
        <p class="profile-local-note account-note">
          目前不支援找回密碼，請妥善記下帳號名稱與密碼。<br>
          帳號只用於旅行照片；收藏、足跡、筆記與旅程仍保存在這台裝置上。
        </p>
        <footer class="profile-dialog-actions">
          <button type="button" class="ui-button ui-button--secondary" @click="auth.closeDialog()">取消</button>
          <button type="submit" class="ui-button ui-button--primary" :disabled="busy">{{ busy ? '請稍候…' : title }}</button>
        </footer>
      </form>
    </section>
  </div>
</template>

<style scoped>
.account-backdrop{z-index:40}
.account-reason{margin:14px 0 0;color:#5b6f64;font:400 13px/1.7 var(--serif);letter-spacing:.04em}
.account-switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:14px;padding:3px;border-radius:8px;background:#eef0e6}
.account-switch button{height:32px;border:0;border-radius:6px;background:none;color:#5f7268;font-size:13px;letter-spacing:.08em;cursor:pointer;transition:background-color var(--ui-dur) var(--ui-ease),color var(--ui-dur) var(--ui-ease)}
.account-switch button.selected{background:#fdfcf7;color:#2f463d;box-shadow:0 1px 3px rgba(41,60,52,.12)}
.account-form{display:grid}
.account-note{line-height:1.7}
</style>
