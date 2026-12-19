import { api, apiUrl, uploadForm } from '../../services/api'
import type { PhotoDraft, PhotoPage, PhotoPatch, PhotoUsage, PoiPhoto } from './types'

const poiPath = (key: string) => `/api/pois/${encodeURIComponent(key)}/photos`

export const photoApi = {
  listPublic: (key: string, cursor: string | null, signal?: AbortSignal) =>
    api<PhotoPage>(poiPath(key) + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''), { signal }),
  listMineAt: (key: string, signal?: AbortSignal) => api<{ items: PoiPhoto[] }>(poiPath(key) + '/mine', { signal }),
  listMine: (cursor: string | null, signal?: AbortSignal) =>
    api<PhotoPage & { usage: Pick<PhotoUsage, 'photos' | 'bytes' | 'quotaBytes' | 'warnAtBytes'> }>('/api/me/photos?limit=60' + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''), { signal }),
  usage: () => api<PhotoUsage>('/api/me/photo-usage'),
  upload(key: string, draft: PhotoDraft, onProgress?: (ratio: number) => void, signal?: AbortSignal) {
    const form = new FormData()
    form.set('visibility', draft.visibility)
    if (draft.description) form.set('description', draft.description)
    if (draft.capturedOn) form.set('capturedOn', draft.capturedOn)
    if (draft.regionId) form.set('regionId', draft.regionId)
    form.set('file', draft.file, draft.file.name)
    return uploadForm<{ photo: PoiPhoto }>(poiPath(key), form, { onProgress, signal }).then(res => res.photo)
  },
  update: (id: string, patch: PhotoPatch) => api<{ photo: PoiPhoto }>(`/api/photos/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch }).then(res => res.photo),
  remove: (id: string) => api<void>(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export const thumbSrc = (photo: PoiPhoto) => apiUrl(photo.thumbUrl)
export const fullSrc = (photo: PoiPhoto) => apiUrl(photo.fullUrl)
