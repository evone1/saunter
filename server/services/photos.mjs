// POI photo business rules. Ownership always comes from the session user;
// request bodies never carry a user id.
import { randomUUID } from 'node:crypto'
import { AppError, notFound, unauthorized } from '../http/errors.mjs'

export const POI_KEY = /^(?:osm:(?:node|way|relation):[1-9]\d{0,15}|[a-z][a-z0-9-]{1,31}:[a-z0-9][a-z0-9_-]{0,63})$/
const REGION = /^[a-z][a-z0-9-]{1,31}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function parsePoiKey(value) {
  if (typeof value !== 'string' || value.length > 96 || !POI_KEY.test(value)) throw new AppError(400, 'invalid_poi', '景點代碼不正確。')
  return value
}
function parseVisibility(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  if (value !== 'public' && value !== 'private') throw new AppError(400, 'invalid_visibility', '公開權限只能是公開或私人。')
  return value
}
export function cleanDescription(value, max) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new AppError(400, 'invalid_description', '照片描述格式不正確。')
  const text = value.normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '').trim()
  if ([...text].length > max) throw new AppError(400, 'description_too_long', `照片描述最多 ${max} 個字。`)
  return text
}
function parseCapturedOn(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !DATE.test(value)) throw new AppError(400, 'invalid_date', '拍攝日期格式不正確。')
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new AppError(400, 'invalid_date', '拍攝日期格式不正確。')
  // One day of slack for time zones ahead of UTC.
  if (date.getTime() > Date.now() + 36 * 3600e3 || value < '1900-01-01') throw new AppError(400, 'invalid_date', '拍攝日期不能晚於今天。')
  return value
}
function decodeCursor(value) {
  if (!value) return null
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8'))
    if (typeof createdAt === 'string' && typeof id === 'string') return { createdAt, id }
  } catch { /* fall through */ }
  throw new AppError(400, 'invalid_cursor', '分頁參數不正確。')
}
const encodeCursor = cursor => cursor ? Buffer.from(JSON.stringify([cursor.createdAt, cursor.id])).toString('base64url') : null

/** Lets at most n image jobs run at once; sharp is memory-hungry. */
function semaphore(n) {
  let active = 0
  const queue = []
  return async fn => {
    if (active >= n) await new Promise(resolve => queue.push(resolve))
    active++
    try { return await fn() } finally { active--; queue.shift()?.() }
  }
}

export function createPhotoService({ photos, orphans, storage, images, config, log }) {
  const limits = config.photos
  const imageSlot = semaphore(2)
  const imageUrl = (row, size) => `/api/photos/${row.id}/image?size=${size}&v=${row.version}`

  function toDto(row, viewer) {
    const mine = Boolean(viewer && viewer.id === row.user_id)
    const dto = {
      id: row.id, poiKey: row.poi_key, regionId: row.region_id, ownerName: row.owner_name,
      description: row.description, capturedOn: row.captured_on, createdAt: row.created_at,
      width: row.width, height: row.height, thumbUrl: imageUrl(row, 'thumb'), fullUrl: imageUrl(row, 'full'), mine,
    }
    if (mine) Object.assign(dto, { visibility: row.visibility, updatedAt: row.updated_at, bytes: row.bytes })
    return dto
  }
  const canonical = key => photos.resolveAlias(parsePoiKey(key)) ?? key
  const pageLimit = value => {
    const n = Number(value)
    return Number.isInteger(n) && n > 0 ? Math.min(n, limits.maxPageSize) : limits.pageSize
  }
  const hourAgo = () => new Date(Date.now() - 3600e3).toISOString()
  const usageOf = userId => ({
    photos: photos.countOwned(userId), bytes: photos.usedBytes(userId), quotaBytes: limits.userQuotaBytes,
    warnAtBytes: Math.floor(limits.userQuotaBytes * Math.min(100, limits.quotaWarnPercent) / 100),
  })

  function checkRate(userId) {
    const since = hourAgo()
    if (photos.uploadsSince(userId, since) < limits.uploadsPerHour) return
    const oldest = photos.oldestUploadSince(userId, since)
    const retryAfter = oldest ? Math.max(1, Math.ceil((Date.parse(oldest) + 3600e3 - Date.now()) / 1000)) : 3600
    throw new AppError(429, 'upload_rate_limited', `每小時最多上傳 ${limits.uploadsPerHour} 張照片，請稍後再試。`, { retryAfter })
  }
  function checkQuota(userId, extra) {
    if (photos.usedBytes(userId) + extra > limits.userQuotaBytes) {
      throw new AppError(413, 'quota_exceeded', `照片儲存空間已滿（上限 ${Math.round(limits.userQuotaBytes / 1048576)} MB），請先刪除一些照片。`)
    }
  }

  async function removeObjects(keys, reason) {
    for (const key of keys) {
      try { await storage.remove(key) } catch (error) {
        log?.(error)
        orphans.add(key, reason, new Date().toISOString())
      }
    }
  }

  return {
    listPublic(poiKey, query, viewer) {
      const result = photos.listPublicByPoi(canonical(poiKey), { cursor: decodeCursor(query.cursor), limit: pageLimit(query.limit) })
      return { items: result.items.map(row => toDto(row, viewer)), nextCursor: encodeCursor(result.nextCursor) }
    },
    listMineAtPoi(poiKey, viewer) {
      if (!viewer) throw unauthorized()
      return { items: photos.listOwnedByPoi(viewer.id, canonical(poiKey)).map(row => toDto(row, viewer)) }
    },
    listMine(query, viewer) {
      if (!viewer) throw unauthorized()
      const result = photos.listOwned(viewer.id, { cursor: decodeCursor(query.cursor), limit: pageLimit(query.limit) })
      return {
        items: result.items.map(row => toDto(row, viewer)), nextCursor: encodeCursor(result.nextCursor),
        usage: usageOf(viewer.id),
      }
    },
    usage(viewer) {
      if (!viewer) throw unauthorized()
      const since = hourAgo()
      return {
        ...usageOf(viewer.id),
        uploadsLastHour: photos.uploadsSince(viewer.id, since), uploadsPerHour: limits.uploadsPerHour,
        maxUploadBytes: limits.maxUploadBytes, maxInputPixels: limits.maxInputPixels, acceptedTypes: limits.acceptedFormats.map(f => `image/${f}`),
      }
    },

    async upload(poiKeyParam, form, viewer) {
      if (!viewer) throw unauthorized()
      const poiKey = canonical(poiKeyParam)
      const file = form.get('file')
      if (!file || typeof file === 'string') throw new AppError(400, 'file_required', '請選擇一張照片。')
      const visibility = parseVisibility(form.get('visibility'), 'private')
      const description = cleanDescription(form.get('description') ?? '', limits.descriptionMaxLength)
      const capturedOn = parseCapturedOn(form.get('capturedOn'))
      let regionId = form.get('regionId') || null
      if (!poiKey.startsWith('osm:')) regionId = poiKey.slice(0, poiKey.indexOf(':'))
      if (regionId !== null && (typeof regionId !== 'string' || !REGION.test(regionId))) throw new AppError(400, 'invalid_region', '地區代碼不正確。')
      checkRate(viewer.id)
      checkQuota(viewer.id, 0)

      const buffer = Buffer.from(await file.arrayBuffer())
      const processed = await imageSlot(() => images.process(buffer))
      const id = randomUUID()
      const keys = { full: `photos/${id}/full.webp`, thumb: `photos/${id}/thumb.webp` }
      const bytes = processed.full.length + processed.thumb.length
      checkQuota(viewer.id, bytes)
      try {
        await storage.put(keys.full, processed.full)
        await storage.put(keys.thumb, processed.thumb)
        const now = new Date().toISOString()
        photos.transaction(() => {
          // Re-checked inside the transaction: parallel uploads cannot both slip under the limits.
          checkRate(viewer.id)
          checkQuota(viewer.id, bytes)
          photos.insert({ id, poiKey, regionId, userId: viewer.id, storageKey: keys.full, thumbStorageKey: keys.thumb,
            width: processed.width, height: processed.height, bytes, visibility, description, capturedOn, now })
          photos.logUpload(viewer.id, now)
        })
      } catch (error) {
        await removeObjects([keys.full, keys.thumb], 'upload-failed')
        throw error
      }
      return toDto(photos.findOwned(id, viewer.id), viewer)
    },

    update(id, body, viewer) {
      if (!viewer) throw unauthorized()
      const fields = {}
      if ('description' in body) fields.description = cleanDescription(body.description, limits.descriptionMaxLength)
      if ('capturedOn' in body) fields.captured_on = parseCapturedOn(body.capturedOn)
      if ('visibility' in body) fields.visibility = parseVisibility(body.visibility)
      // Someone else's photo and a missing photo answer the same way (no existence oracle).
      if (!photos.updateOwned(String(id), viewer.id, fields, new Date().toISOString())) throw notFound()
      return toDto(photos.findOwned(String(id), viewer.id), viewer)
    },

    async remove(id, viewer) {
      if (!viewer) throw unauthorized()
      const row = photos.findOwned(String(id), viewer.id)
      if (!row || !photos.deleteOwned(row.id, viewer.id)) throw notFound()
      await removeObjects([row.storage_key, row.thumb_storage_key], 'delete-failed')
    },

    /** Storage object for an image request, after the visibility check. */
    async openImage(id, size, viewer) {
      if (size !== 'thumb' && size !== 'full') throw new AppError(400, 'invalid_size', '圖片尺寸參數不正確。')
      const row = photos.findVisible(String(id), viewer?.id)
      if (!row) throw notFound()
      const object = await storage.open(size === 'thumb' ? row.thumb_storage_key : row.storage_key)
      if (!object) { log?.(new Error(`missing storage object for photo ${row.id} (${size})`)); throw notFound() }
      return { object, etag: `"${row.id}-${row.version}-${size}"`, isPublic: row.visibility === 'public' }
    },

    /** Retries failed deletions and removes files no row points at. */
    async sweepOrphans() {
      let removed = 0
      for (const orphan of orphans.list()) {
        try { await storage.remove(orphan.storage_key); orphans.remove(orphan.storage_key); removed++ } catch { orphans.bump(orphan.storage_key) }
      }
      const referenced = photos.allStorageKeys()
      const cutoff = Date.now() - limits.orphanGraceSeconds * 1000
      for (const object of await storage.list('photos')) {
        if (referenced.has(object.key) || object.mtimeMs > cutoff) continue
        try { await storage.remove(object.key); removed++ } catch (error) { log?.(error) }
      }
      await storage.cleanTemp(limits.orphanGraceSeconds * 1000)
      photos.pruneUploadLog(new Date(Date.now() - 2 * 3600e3).toISOString())
      return removed
    },
  }
}
