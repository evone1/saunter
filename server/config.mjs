// Central configuration. Every environment variable the server reads is
// listed here, nowhere else. Paths are resolved with node:path so the same
// values work on Linux containers and on Windows development machines.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function int(name, fallback, { min = 0 } = {}) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min) throw new Error(`${name} must be an integer >= ${min}`)
  return value
}
function bool(name, fallback) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase())
}
function list(name) {
  return (process.env[name] || '').split(',').map(item => item.trim().replace(/\/$/, '')).filter(Boolean)
}

export function loadConfig() {
  const env = process.env.NODE_ENV === 'production' ? 'production' : 'development'
  const production = env === 'production'
  const dataDir = path.resolve(process.env.SAUNTER_DATA_DIR || path.join(root, '.data'))
  const sessionSecret = process.env.SAUNTER_SESSION_SECRET || ''
  if (production && sessionSecret.length < 32) {
    throw new Error('SAUNTER_SESSION_SECRET must be set to at least 32 characters in production')
  }
  const sameSite = (process.env.SAUNTER_COOKIE_SAMESITE || 'Lax')
  if (!['Lax', 'Strict', 'None'].includes(sameSite)) throw new Error('SAUNTER_COOKIE_SAMESITE must be Lax, Strict or None')
  const cookieSecure = bool('SAUNTER_COOKIE_SECURE', production)
  if (sameSite === 'None' && !cookieSecure) throw new Error('SAUNTER_COOKIE_SAMESITE=None requires SAUNTER_COOKIE_SECURE=true')

  return Object.freeze({
    env,
    production,
    root,
    host: process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    port: int('PORT', 5191, { min: 1 }),
    /** Behind Render/Railway/Fly/nginx: trust X-Forwarded-For / -Proto from the proxy. */
    trustProxy: bool('SAUNTER_TRUST_PROXY', production),
    dataDir,
    dbPath: path.resolve(process.env.SAUNTER_DB_PATH || path.join(dataDir, 'saunter.db')),
    storageDir: path.resolve(process.env.SAUNTER_STORAGE_DIR || path.join(dataDir, 'storage')),
    /** Built frontend served by this process in production. Empty string disables it. */
    staticDir: process.env.SAUNTER_STATIC_DIR === '' ? '' : path.resolve(process.env.SAUNTER_STATIC_DIR || path.join(root, 'dist')),
    serveStatic: bool('SAUNTER_SERVE_STATIC', production),
    /** Extra origins allowed to call the API with credentials (split frontend hosting). Same origin is always allowed. */
    allowedOrigins: list('SAUNTER_ALLOWED_ORIGINS'),
    session: Object.freeze({
      // Development falls back to a fixed secret so local data survives restarts; production refuses to start without one.
      secret: sessionSecret || 'saunter-development-only-secret-do-not-use-in-production',
      cookieName: process.env.SAUNTER_COOKIE_NAME || (cookieSecure ? '__Host-saunter_sid' : 'saunter_sid'),
      ttlSeconds: int('SAUNTER_SESSION_TTL_SECONDS', 30 * 24 * 3600, { min: 1 }),
      cookieSecure,
      sameSite,
    }),
    auth: Object.freeze({
      loginWindowSeconds: int('SAUNTER_LOGIN_WINDOW_SECONDS', 15 * 60, { min: 1 }),
      loginMaxFailuresPerAccount: int('SAUNTER_LOGIN_MAX_FAILURES_ACCOUNT', 10, { min: 1 }),
      loginMaxFailuresPerIp: int('SAUNTER_LOGIN_MAX_FAILURES_IP', 30, { min: 1 }),
      registerPerIpPerHour: int('SAUNTER_REGISTER_PER_IP_PER_HOUR', 10, { min: 1 }),
    }),
    photos: Object.freeze({
      acceptedFormats: Object.freeze(['jpeg', 'png', 'webp']),
      maxUploadBytes: int('SAUNTER_PHOTO_MAX_UPLOAD_BYTES', 15 * 1024 * 1024, { min: 1 }),
      maxInputPixels: int('SAUNTER_PHOTO_MAX_INPUT_PIXELS', 40_000_000, { min: 1 }),
      fullMaxEdge: int('SAUNTER_PHOTO_FULL_MAX_EDGE', 2048, { min: 64 }),
      thumbMaxEdge: int('SAUNTER_PHOTO_THUMB_MAX_EDGE', 480, { min: 32 }),
      fullQuality: 84,
      thumbQuality: 76,
      uploadsPerHour: int('SAUNTER_PHOTO_UPLOADS_PER_HOUR', 30, { min: 1 }),
      userQuotaBytes: int('SAUNTER_PHOTO_USER_QUOTA_BYTES', 500 * 1024 * 1024, { min: 1 }),
      /** The journal only mentions storage once usage reaches this share of the quota. */
      quotaWarnPercent: int('SAUNTER_PHOTO_QUOTA_WARN_PERCENT', 90, { min: 1 }),
      descriptionMaxLength: 500,
      pageSize: 24,
      maxPageSize: 60,
      /** Files without a database row older than this are treated as orphans. */
      orphanGraceSeconds: int('SAUNTER_ORPHAN_GRACE_SECONDS', 3600, { min: 0 }),
    }),
    userData: Object.freeze({
      /** Largest exploration record (JSON) one account may store. */
      maxStateBytes: int('SAUNTER_STATE_MAX_BYTES', 512 * 1024, { min: 1024 }),
      avatarMaxUploadBytes: int('SAUNTER_AVATAR_MAX_UPLOAD_BYTES', 8 * 1024 * 1024, { min: 1 }),
      avatarSize: 256,
      avatarUploadsPerHour: int('SAUNTER_AVATAR_UPLOADS_PER_HOUR', 20, { min: 1 }),
      travelerNameMaxLength: 24,
    }),
  })
}
