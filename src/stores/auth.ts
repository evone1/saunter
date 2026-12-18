// Server account state. Guest mode is the default and fully usable: the
// globe, 3D scenes, POIs and public photos never wait on this store. Login
// is only requested when an action needs it (requireLogin).
//
// This is separate from the local traveller profile (stores/profile.ts) and
// from the localStorage exploration state: logging in or out never reads,
// migrates or clears either of them.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, ApiError } from '../services/api'

export type AccountUser = { id: string; username: string; displayName: string }
type DialogState = { mode: 'login' | 'register'; reason: string }

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AccountUser | null>(null)
  const ready = ref(false)
  /** False when the backend could not be reached; guest browsing still works. */
  const online = ref(true)
  const dialog = ref<DialogState | null>(null)
  let waiters: ((ok: boolean) => void)[] = []

  async function refresh() {
    try {
      const res = await api<{ user: AccountUser | null }>('/api/auth/me')
      user.value = res.user
      online.value = true
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) online.value = false
      user.value = null
    } finally { ready.value = true }
  }

  function settle(ok: boolean) { const list = waiters; waiters = []; list.forEach(resolve => resolve(ok)) }

  async function login(username: string, password: string) {
    const res = await api<{ user: AccountUser }>('/api/auth/login', { method: 'POST', json: { username, password } })
    user.value = res.user; online.value = true
    dialog.value = null; settle(true)
  }
  async function register(username: string, password: string, displayName: string) {
    const res = await api<{ user: AccountUser }>('/api/auth/register', { method: 'POST', json: { username, password, displayName } })
    user.value = res.user; online.value = true
    dialog.value = null; settle(true)
  }
  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }) } finally { user.value = null }
  }

  /** Resolves true once signed in (opening the dialog if needed), false if the dialog is dismissed. */
  function requireLogin(reason = '登入後就能留下自己的旅行記憶。'): Promise<boolean> {
    if (user.value) return Promise.resolve(true)
    dialog.value = { mode: 'login', reason }
    return new Promise(resolve => waiters.push(resolve))
  }
  function openDialog(mode: 'login' | 'register' = 'login') { dialog.value = { mode, reason: '' } }
  function closeDialog() { dialog.value = null; settle(Boolean(user.value)) }

  void refresh()
  return { user, ready, online, dialog, signedIn: computed(() => Boolean(user.value)), refresh, login, register, logout, requireLogin, openDialog, closeDialog }
})
