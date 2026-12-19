// Photo lists per POI key plus the signed-in user's album. Loaded only when a
// POI card or the journal asks; never touched by the 3D scene. Everything is
// dropped when the account changes, so one user's private photos are never
// shown to the next.
import { defineStore } from 'pinia'
import { reactive, watch } from 'vue'
import { useAuthStore } from '../../stores/auth'
import { ApiError } from '../../services/api'
import { photoApi } from './api'
import type { PhotoDraft, PhotoPatch, PoiPhoto } from './types'

type ListState = { items: PoiPhoto[]; nextCursor: string | null; loading: boolean; error: string; loadedAt: number }
const STALE_MS = 60_000
const MAX_CACHED_KEYS = 24
const blank = (): ListState => ({ items: [], nextCursor: null, loading: false, error: '', loadedAt: 0 })
const message = (error: unknown) => error instanceof ApiError ? error.message : '照片載入失敗，請稍後再試。'
const isAbort = (error: unknown) => (error as Error)?.name === 'AbortError'
const newestFirst = (a: PoiPhoto, b: PoiPhoto) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)

export const usePoiPhotoStore = defineStore('poiPhotos', () => {
  const auth = useAuthStore()
  const publicLists = reactive(new Map<string, ListState>())
  const mineLists = reactive(new Map<string, ListState>())
  const album = reactive<ListState & { usage: { photos: number; bytes: number; quotaBytes: number; warnAtBytes: number } | null }>({ ...blank(), usage: null })
  const controllers = new Map<string, AbortController>()

  const listOf = (map: Map<string, ListState>, key: string) => {
    if (!map.has(key)) {
      map.set(key, blank())
      if (map.size > MAX_CACHED_KEYS) map.delete(map.keys().next().value as string)
    }
    return map.get(key)!
  }
  function controllerFor(id: string) {
    controllers.get(id)?.abort()
    const controller = new AbortController()
    controllers.set(id, controller)
    return controller
  }
  function abortAll() { for (const controller of controllers.values()) controller.abort(); controllers.clear() }

  watch(() => auth.user?.id ?? null, () => {
    abortAll(); publicLists.clear(); mineLists.clear()
    Object.assign(album, blank(), { usage: null })
  })

  async function loadPublic(key: string, more = false) {
    const list = listOf(publicLists, key)
    if (more && !list.nextCursor) return
    const controller = controllerFor(`public:${key}`)
    list.loading = true; list.error = ''
    try {
      const page = await photoApi.listPublic(key, more ? list.nextCursor : null, controller.signal)
      list.items = more ? [...list.items, ...page.items.filter(item => !list.items.some(old => old.id === item.id))] : page.items
      list.nextCursor = page.nextCursor
      list.loadedAt = Date.now()
    } catch (error) { if (!isAbort(error)) list.error = message(error) }
    finally { if (controllers.get(`public:${key}`) === controller) { list.loading = false; controllers.delete(`public:${key}`) } }
  }
  async function loadMine(key: string) {
    if (!auth.user) return
    const list = listOf(mineLists, key)
    const controller = controllerFor(`mine:${key}`)
    list.loading = true; list.error = ''
    try {
      list.items = (await photoApi.listMineAt(key, controller.signal)).items
      list.loadedAt = Date.now()
    } catch (error) { if (!isAbort(error)) list.error = message(error) }
    finally { if (controllers.get(`mine:${key}`) === controller) { list.loading = false; controllers.delete(`mine:${key}`) } }
  }

  /** Called when a POI card opens: uses the cache when fresh, refetches when stale or forced. */
  function open(key: string, force = false) {
    const pub = publicLists.get(key)
    if (force || !pub || pub.error || Date.now() - pub.loadedAt > STALE_MS) void loadPublic(key)
    const mine = mineLists.get(key)
    if (auth.user && (force || !mine || mine.error || Date.now() - mine.loadedAt > STALE_MS)) void loadMine(key)
  }
  /** Called when the card closes or switches POI: cancels requests still in flight. */
  function release(key: string) {
    for (const id of [`public:${key}`, `mine:${key}`]) {
      const controller = controllers.get(id)
      if (!controller) continue
      controller.abort(); controllers.delete(id)
      for (const map of [publicLists, mineLists]) { const list = map.get(key); if (list) list.loading = false }
    }
  }

  function placeEverywhere(photo: PoiPhoto) {
    const mine = mineLists.get(photo.poiKey)
    if (mine) mine.items = [photo, ...mine.items.filter(item => item.id !== photo.id)].sort(newestFirst)
    const pub = publicLists.get(photo.poiKey)
    if (pub) {
      const rest = pub.items.filter(item => item.id !== photo.id)
      pub.items = photo.visibility === 'public' ? [photo, ...rest].sort(newestFirst) : rest
    }
    if (album.loadedAt) album.items = [photo, ...album.items.filter(item => item.id !== photo.id)].sort(newestFirst)
  }

  async function upload(key: string, draft: PhotoDraft, onProgress?: (ratio: number) => void, signal?: AbortSignal) {
    const photo = await photoApi.upload(key, draft, onProgress, signal)
    listOf(mineLists, key)
    placeEverywhere(photo)
    if (album.usage) { album.usage.photos++; album.usage.bytes += photo.bytes ?? 0 }
    return photo
  }
  async function update(photo: PoiPhoto, patch: PhotoPatch) {
    const next = await photoApi.update(photo.id, patch)
    placeEverywhere(next)
    return next
  }
  async function remove(photo: PoiPhoto) {
    await photoApi.remove(photo.id)
    for (const map of [publicLists, mineLists]) { const list = map.get(photo.poiKey); if (list) list.items = list.items.filter(item => item.id !== photo.id) }
    album.items = album.items.filter(item => item.id !== photo.id)
    if (album.usage) { album.usage.photos--; album.usage.bytes -= photo.bytes ?? 0 }
  }

  async function loadAlbum(more = false) {
    if (!auth.user) return
    if (more && !album.nextCursor) return
    const controller = controllerFor('album')
    album.loading = true; album.error = ''
    try {
      const page = await photoApi.listMine(more ? album.nextCursor : null, controller.signal)
      album.items = more ? [...album.items, ...page.items.filter(item => !album.items.some(old => old.id === item.id))] : page.items
      album.nextCursor = page.nextCursor; album.usage = page.usage; album.loadedAt = Date.now()
    } catch (error) { if (!isAbort(error)) album.error = message(error) }
    finally { if (controllers.get('album') === controller) { album.loading = false; controllers.delete('album') } }
  }

  return {
    publicOf: (key: string) => publicLists.get(key) ?? blank(),
    mineOf: (key: string) => mineLists.get(key) ?? blank(),
    album, open, release, loadPublic, loadMine, upload, update, remove, loadAlbum,
  }
})
