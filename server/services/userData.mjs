// Account-bound traveller data: the exploration record (足跡、拼圖、收藏、筆記、
// 旅程, stored as one JSON document) and the profile (旅人名稱、頭貼).
// The owner always comes from the session; nothing here accepts a user id
// from the request. Guests never reach this service: their record stays in
// their own browser tab.
import { randomUUID } from 'node:crypto'
import { AppError, unauthorized } from '../http/errors.mjs'
import { cleanDisplayName } from './auth.mjs'

export function createUserDataService({ repo, orphans, storage, images, limiter, config, log }) {
  const limits = config.userData
  const avatarUrl = row => row?.avatar_storage_key ? `/api/me/avatar?v=${row.avatar_version}` : null

  function profileDto(user) {
    const row = repo.getProfile(user.id)
    return { travelerName: row?.traveler_name ?? '', avatarUrl: avatarUrl(row), updatedAt: row?.updated_at ?? null }
  }
  async function removeObject(key, reason) {
    try { await storage.remove(key) } catch (error) { log?.(error); orphans.add(key, reason, new Date().toISOString()) }
  }

  return {
    getState(user) {
      if (!user) throw unauthorized()
      const row = repo.getState(user.id)
      if (!row) return { state: null, revision: 0, updatedAt: null }
      let state = null
      try { state = JSON.parse(row.state_json) } catch { log?.(new Error(`unreadable travel state for user ${user.id}`)) }
      return { state, revision: row.revision, updatedAt: row.updated_at }
    },

    /** body: { state: object, revision: number } — revision is the one the client last read (0 if none). */
    putState(body, user) {
      if (!user) throw unauthorized()
      const { state, revision } = body
      if (!state || typeof state !== 'object' || Array.isArray(state)) throw new AppError(400, 'invalid_state', '探索紀錄格式不正確。')
      if (!Number.isInteger(revision) || revision < 0) throw new AppError(400, 'invalid_revision', '探索紀錄版本不正確。')
      const json = JSON.stringify(state)
      if (Buffer.byteLength(json) > limits.maxStateBytes) throw new AppError(413, 'state_too_large', '探索紀錄太大，無法保存。')
      const now = new Date().toISOString()
      const next = repo.putState(user.id, json, revision, now)
      // Another tab or device saved first. The client re-reads, merges and retries.
      if (next === null) throw new AppError(409, 'state_conflict', '探索紀錄已在其他分頁更新。')
      return { revision: next, updatedAt: now }
    },

    getProfile(user) {
      if (!user) throw unauthorized()
      return profileDto(user)
    },

    updateProfile(body, user) {
      if (!user) throw unauthorized()
      if (typeof body.travelerName !== 'string') throw new AppError(400, 'invalid_name', '旅人名稱格式不正確。')
      const name = cleanDisplayName(body.travelerName).slice(0, limits.travelerNameMaxLength)
      const now = new Date().toISOString()
      repo.transaction(() => { repo.ensureProfile(user.id, now); repo.setTravelerName(user.id, name, now) })
      return profileDto(user)
    },

    async setAvatar(form, user) {
      if (!user) throw unauthorized()
      const file = form.get('file')
      if (!file || typeof file === 'string') throw new AppError(400, 'file_required', '請選擇一張圖片。')
      const rateKey = `avatar:${user.id}`
      const wait = limiter.retryAfter(rateKey, limits.avatarUploadsPerHour, 3600e3)
      if (wait) throw new AppError(429, 'avatar_rate_limited', '頭貼更換太頻繁，請稍後再試。', { retryAfter: wait })
      const data = await images.processAvatar(Buffer.from(await file.arrayBuffer()), { maxBytes: limits.avatarMaxUploadBytes, size: limits.avatarSize })
      limiter.hit(rateKey)
      const key = `avatars/${randomUUID()}.webp`
      await storage.put(key, data)
      const now = new Date().toISOString()
      let previous
      try {
        repo.transaction(() => {
          repo.ensureProfile(user.id, now)
          previous = repo.getProfile(user.id)?.avatar_storage_key
          repo.setAvatar(user.id, key, now)
        })
      } catch (error) { await removeObject(key, 'upload-failed'); throw error }
      if (previous) await removeObject(previous, 'avatar-replaced')
      return profileDto(user)
    },

    async removeAvatar(user) {
      if (!user) throw unauthorized()
      const now = new Date().toISOString()
      let previous
      repo.transaction(() => {
        repo.ensureProfile(user.id, now)
        previous = repo.getProfile(user.id)?.avatar_storage_key
        repo.setAvatar(user.id, null, now)
      })
      if (previous) await removeObject(previous, 'avatar-removed')
      return profileDto(user)
    },

    /** The caller's own avatar only; other accounts' avatars are never served. */
    async openAvatar(user) {
      if (!user) throw unauthorized()
      const row = repo.getProfile(user.id)
      const object = row?.avatar_storage_key ? await storage.open(row.avatar_storage_key) : null
      if (!object) throw new AppError(404, 'not_found', '找不到頭貼。')
      return object
    },

    /** Avatar files no profile points at (failed writes, crashes) are removed after the grace period. */
    async sweepOrphans() {
      const referenced = repo.allAvatarKeys()
      const cutoff = Date.now() - config.photos.orphanGraceSeconds * 1000
      let removed = 0
      for (const object of await storage.list('avatars')) {
        if (referenced.has(object.key) || object.mtimeMs > cutoff) continue
        try { await storage.remove(object.key); removed++ } catch (error) { log?.(error) }
      }
      return removed
    },
  }
}
