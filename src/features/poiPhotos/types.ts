export type PhotoVisibility = 'public' | 'private'

/** One photo as the API returns it. Owner-only fields are present only when `mine` is true. */
export type PoiPhoto = {
  id: string
  poiKey: string
  regionId: string | null
  ownerName: string
  description: string
  capturedOn: string | null
  createdAt: string
  width: number
  height: number
  thumbUrl: string
  fullUrl: string
  mine: boolean
  visibility?: PhotoVisibility
  updatedAt?: string
  bytes?: number
}

export type PhotoPage = { items: PoiPhoto[]; nextCursor: string | null }

export type PhotoUsage = {
  photos: number; bytes: number; quotaBytes: number; warnAtBytes: number
  uploadsLastHour: number; uploadsPerHour: number
  maxUploadBytes: number; maxInputPixels: number; acceptedTypes: string[]
}

export type PhotoDraft = { file: File; visibility: PhotoVisibility; description: string; capturedOn: string; regionId?: string }
export type PhotoPatch = Partial<{ description: string; capturedOn: string | null; visibility: PhotoVisibility }>

/** Client-side pre-checks; the server enforces the same limits authoritatively. */
export const PHOTO_LIMITS = {
  acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  maxBytes: 15 * 1024 * 1024,
  descriptionMax: 500,
}
