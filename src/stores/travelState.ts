// Whose exploration record is on screen, and where it is kept.
//   pending  – the account check has not answered yet: an empty record, nothing saved
//   guest    – this tab's sessionStorage (kept on reload, gone when the tab closes)
//   <userId> – the account's server record (GET/PUT /api/me/travel-state)
// Switching account replaces the record entirely; nothing from one scope is
// ever written into another. Uploading photos never touches this record.
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { api, ApiError } from '../services/api'
import { emptyState, loadGuestState, mergeStates, normalizeState, saveGuestState } from '../services/storage'
import type { SaunterState } from '../types'
import { useAuthStore } from './auth'

type Remote = { state: unknown; revision: number; updatedAt: string | null }
const SAVE_DELAY = 700
const RETRY_DELAY = 8000
const plain = (state: SaunterState): SaunterState => JSON.parse(JSON.stringify(state))

export const useTravelStore = defineStore('travelState', () => {
  const auth = useAuthStore()
  const state = ref<SaunterState>(emptyState())
  const scope = ref('pending')
  /** Account record still loading, or failed to load (then nothing is written back). */
  const status = ref<'idle' | 'loading' | 'error'>('idle')
  const syncError = ref(false)

  let revision = 0
  let base: SaunterState = emptyState()   // last version known to be on the server
  let edits = 0, savedEdits = 0             // dirty = edits !== savedEdits
  let timer = 0, retryTimer = 0
  let pushing: Promise<void> | null = null
  let loadToken = 0

  const isAccount = () => scope.value !== 'guest' && scope.value !== 'pending'
  const dirty = () => isAccount() && status.value === 'idle' && edits !== savedEdits

  // Mutations keep the same object; a whole-record swap (account switch) does not and is not an edit.
  watch(state, (next, previous) => {
    if (next !== previous) return
    if (scope.value === 'guest') { saveGuestState(next); return }
    if (!isAccount() || status.value !== 'idle') return
    edits++
    schedule(SAVE_DELAY)
  }, { deep: true })

  function schedule(delay: number) {
    clearTimeout(timer)
    timer = window.setTimeout(() => { void push() }, delay)
  }

  async function push(keepalive = false): Promise<void> {
    if (pushing) { await pushing; if (!dirty()) return }
    if (!dirty()) return
    const owner = scope.value
    const run = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const mark = edits, snapshot = plain(state.value)
        try {
          const res = await api<{ revision: number }>('/api/me/travel-state', { method: 'PUT', json: { state: snapshot, revision }, keepalive })
          if (scope.value !== owner) return
          revision = res.revision; base = snapshot; savedEdits = mark; syncError.value = false
          return
        } catch (error) {
          if (scope.value !== owner) return
          if (error instanceof ApiError && error.code === 'account_changed') return // auth store re-checks; the record switches
          if (error instanceof ApiError && error.code === 'state_conflict') {
            // Saved first elsewhere: merge our edits into the newer copy and try again.
            const remote = await api<Remote>('/api/me/travel-state')
            if (scope.value !== owner) return
            const merged = mergeStates(base, plain(state.value), normalizeState(remote.state))
            base = normalizeState(remote.state); revision = remote.revision
            replaceContents(merged)
            continue
          }
          if (error instanceof ApiError && error.status === 401) { auth.sessionLost(); return }
          syncError.value = true
          clearTimeout(retryTimer)
          retryTimer = window.setTimeout(() => { if (scope.value === owner) void push() }, RETRY_DELAY)
          return
        }
      }
    })()
    pushing = run
    try { await run } finally { if (pushing === run) pushing = null }
  }

  /** Same object, new contents: Vue sees an edit, which is what a merge is. */
  function replaceContents(next: SaunterState) {
    const target = state.value as Record<string, unknown>
    for (const key of Object.keys(target)) if (!(key in next)) delete target[key]
    Object.assign(target, next)
  }

  async function loadAccount(userId: string) {
    const token = ++loadToken
    status.value = 'loading'
    try {
      const remote = await api<Remote>('/api/me/travel-state')
      if (token !== loadToken) return
      revision = remote.revision
      base = normalizeState(remote.state)
      state.value = normalizeState(remote.state)
      edits = savedEdits = 0
      status.value = 'idle'
    } catch (error) {
      if (token !== loadToken) return
      if (error instanceof ApiError && error.status === 401) { auth.sessionLost(); return }
      console.warn('[Saunter] account record unavailable', error)
      status.value = 'error'
      // Nothing is saved while the record is unknown, so an empty screen can never overwrite it.
      retryTimer = window.setTimeout(() => { if (scope.value === userId && token === loadToken) void loadAccount(userId) }, RETRY_DELAY)
    }
  }

  function switchTo(next: string) {
    clearTimeout(timer); clearTimeout(retryTimer)
    loadToken++
    scope.value = next
    revision = 0; edits = savedEdits = 0; syncError.value = false; status.value = 'idle'
    base = emptyState()
    if (next === 'guest') state.value = loadGuestState()
    else {
      state.value = emptyState()
      if (next !== 'pending') void loadAccount(next)
    }
  }

  /** Saves unsynced account edits now (before logout, when the tab is hidden). */
  async function flush(keepalive = false) { clearTimeout(timer); await push(keepalive) }

  auth.onBeforeLogout(() => flush())
  watch(() => auth.ready ? (auth.user?.id ?? 'guest') : 'pending', next => { if (next !== scope.value) switchTo(next) }, { immediate: true })
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(true) })
    window.addEventListener('pagehide', () => { void flush(true) })
  }

  return { state, scope, status, syncError, flush }
})
