// Wires configuration, database, storage and services into one request
// handler. Layers: http (parsing, cookies, CSRF/CORS) → routes (this file)
// → services (rules) → repositories (SQL) / storage (files).
import { migrate, openDatabase } from './db/database.mjs'
import { AppError, unauthorized } from './http/errors.mjs'
import {
  clientIp, createRouter, parseCookies, readJson, readMultipart, securityHeaders, selfOrigin, sendError, sendJson, serializeCookie,
} from './http/core.mjs'
import { createStaticHandler } from './http/static.mjs'
import { createSessionRepository, createUserRepository } from './repositories/users.mjs'
import { createOrphanRepository, createPhotoRepository } from './repositories/photos.mjs'
import { createUserDataRepository } from './repositories/userData.mjs'
import { createAuthService } from './services/auth.mjs'
import { createImageProcessor } from './services/images.mjs'
import { createPhotoService } from './services/photos.mjs'
import { createRateLimiter } from './services/rateLimit.mjs'
import { createUserDataService } from './services/userData.mjs'
import { createLocalDiskStorage } from './storage/localDisk.mjs'

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])
const DRAIN_LIMIT = 64 * 1024 * 1024

function drain(req) {
  if (req.complete || req.destroyed) return Promise.resolve()
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > DRAIN_LIMIT) return Promise.resolve()
  return new Promise(resolve => {
    let seen = 0
    const done = () => { clearTimeout(timer); resolve() }
    const timer = setTimeout(done, 20_000)
    req.unpipe()
    req.on('data', chunk => { seen += chunk.length; if (seen > DRAIN_LIMIT) { req.pause(); done() } })
    req.once('end', done).once('error', done).once('close', done)
    req.resume()
  })
}
/** Header every state-changing request must carry. Cross-site forms cannot set it, and cross-origin fetch needs a CORS preflight we refuse. */
export const CSRF_HEADER = 'x-saunter-request'
/**
 * The account a tab believes it is using. Tabs share one cookie, so after a login in another tab a stale tab
 * would otherwise write into the new account. Not an authorization input: ownership always comes from the session.
 */
export const ACCOUNT_HEADER = 'x-saunter-account'

export function createApp(config, { log = console.error } = {}) {
  const db = openDatabase(config.dbPath)
  const applied = migrate(db)
  const storage = createLocalDiskStorage(config.storageDir)
  const limiter = createRateLimiter()
  const auth = createAuthService({ users: createUserRepository(db), sessions: createSessionRepository(db), limiter, config })
  const orphans = createOrphanRepository(db)
  const images = createImageProcessor(config.photos)
  const photoService = createPhotoService({ photos: createPhotoRepository(db), orphans, storage, images, config, log })
  const userData = createUserDataService({ repo: createUserDataRepository(db), orphans, storage, images, limiter, config, log })
  const serveStatic = config.serveStatic && config.staticDir ? createStaticHandler(config.staticDir) : null
  const { cookieName } = config.session

  const setSession = (res, session) => res.setHeader('Set-Cookie', serializeCookie(cookieName, session.token,
    { maxAge: session.maxAge, secure: config.session.cookieSecure, sameSite: config.session.sameSite }))
  const clearSession = res => res.setHeader('Set-Cookie', serializeCookie(cookieName, '',
    { maxAge: 0, secure: config.session.cookieSecure, sameSite: config.session.sameSite }))
  const requireUser = ctx => { if (!ctx.user) throw unauthorized(); return ctx.user }

  const router = createRouter()
  router.get('/api/health', async () => {
    db.get('SELECT 1 AS ok')
    await storage.check()
    return { status: 200, body: { status: 'ok', database: 'ok', storage: 'ok', time: new Date().toISOString() } }
  })

  router.post('/api/auth/register', async ctx => {
    const { user, session } = await auth.register(await readJson(ctx.req), ctx.ip)
    setSession(ctx.res, session)
    return { status: 201, body: { user } }
  })
  router.post('/api/auth/login', async ctx => {
    const { user, session } = await auth.login(await readJson(ctx.req), ctx.ip)
    setSession(ctx.res, session)
    return { body: { user } }
  })
  router.post('/api/auth/logout', async ctx => {
    auth.logout(ctx.token)
    clearSession(ctx.res)
    return { body: { ok: true } }
  })
  router.get('/api/auth/me', async ctx => {
    if (ctx.token && !ctx.user) clearSession(ctx.res)
    return { body: { user: ctx.user } }
  })

  // Account-bound traveller data (exploration record, 旅人名稱, avatar). Owner = session user, always.
  router.get('/api/me/travel-state', async ctx => ({ body: userData.getState(requireUser(ctx)) }))
  router.put('/api/me/travel-state', async ctx => {
    const user = requireUser(ctx)
    return { body: userData.putState(await readJson(ctx.req, config.userData.maxStateBytes + 1024), user) }
  })
  router.get('/api/me/profile', async ctx => ({ body: userData.getProfile(requireUser(ctx)) }))
  router.patch('/api/me/profile', async ctx => {
    const user = requireUser(ctx)
    return { body: userData.updateProfile(await readJson(ctx.req), user) }
  })
  router.put('/api/me/avatar', async ctx => {
    const user = requireUser(ctx)
    const form = await readMultipart(ctx.req, config.userData.avatarMaxUploadBytes + 64 * 1024)
    return { body: await userData.setAvatar(form, user) }
  })
  router.delete('/api/me/avatar', async ctx => ({ body: await userData.removeAvatar(requireUser(ctx)) }))
  router.get('/api/me/avatar', async ctx => {
    const object = await userData.openAvatar(requireUser(ctx))
    ctx.res.writeHead(200, {
      'Content-Type': 'image/webp', 'Content-Length': object.size, 'Cache-Control': 'private, no-store', Vary: 'Cookie',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline',
    })
    if (ctx.req.method === 'HEAD') ctx.res.end()
    else object.stream().on('error', () => ctx.res.destroy()).pipe(ctx.res)
    return { handled: true }
  })

  router.get('/api/pois/:poiKey/photos', async ctx => ({ body: photoService.listPublic(ctx.params.poiKey, ctx.query, ctx.user) }))
  router.get('/api/pois/:poiKey/photos/mine', async ctx => ({ body: photoService.listMineAtPoi(ctx.params.poiKey, requireUser(ctx)) }))
  router.post('/api/pois/:poiKey/photos', async ctx => {
    const user = requireUser(ctx) // before reading the body: anonymous uploads are never parsed
    const form = await readMultipart(ctx.req, config.photos.maxUploadBytes + 64 * 1024)
    return { status: 201, body: { photo: await photoService.upload(ctx.params.poiKey, form, user) } }
  })
  router.get('/api/me/photos', async ctx => ({ body: photoService.listMine(ctx.query, requireUser(ctx)) }))
  router.get('/api/me/photo-usage', async ctx => ({ body: photoService.usage(requireUser(ctx)) }))
  router.patch('/api/photos/:id', async ctx => {
    const user = requireUser(ctx)
    return { body: { photo: photoService.update(ctx.params.id, await readJson(ctx.req), user) } }
  })
  router.delete('/api/photos/:id', async ctx => {
    await photoService.remove(ctx.params.id, requireUser(ctx))
    return { status: 204 }
  })
  router.get('/api/photos/:id/image', async ctx => {
    const { object, etag, isPublic } = await photoService.openImage(ctx.params.id, ctx.query.size || 'thumb', ctx.user)
    const headers = {
      'Content-Type': 'image/webp', ETag: etag, Vary: 'Cookie',
      // Public: caches must revalidate every time, so a switch to private takes effect on the next request.
      // Private: never stored anywhere, so nothing is left behind after logout or an account switch.
      'Cache-Control': isPublic ? 'public, no-cache' : 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline',
    }
    if (isPublic && ctx.req.headers['if-none-match'] === etag) { ctx.res.writeHead(304, headers); ctx.res.end(); return { handled: true } }
    ctx.res.writeHead(200, { ...headers, 'Content-Length': object.size })
    if (ctx.req.method === 'HEAD') ctx.res.end()
    else object.stream().on('error', () => ctx.res.destroy()).pipe(ctx.res)
    return { handled: true }
  })

  function applyCors(req, res, origin, self) {
    if (!origin || origin === self) return true
    if (!config.allowedOrigins.includes(origin)) return false
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
    return true
  }

  async function handleApi(req, res, url) {
    const self = selfOrigin(req, config.trustProxy)
    const origin = req.headers.origin ? String(req.headers.origin).replace(/\/$/, '') : ''
    const originAllowed = applyCors(req, res, origin, self)
    if (req.method === 'OPTIONS') {
      if (!originAllowed || !origin) return sendJson(res, 403, { error: { code: 'origin_forbidden', message: '不允許的來源。' } })
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Allow-Headers': `content-type, ${CSRF_HEADER}, ${ACCOUNT_HEADER}`,
        'Access-Control-Max-Age': '600',
      })
      return res.end()
    }
    if (MUTATING.has(req.method)) {
      if (!originAllowed) throw new AppError(403, 'origin_forbidden', '不允許的來源。')
      if (req.headers[CSRF_HEADER] !== '1') throw new AppError(403, 'csrf_rejected', '請求驗證失敗，請重新整理頁面。')
    }
    const match = router.match(req.method, url.pathname)
    if (!match) throw new AppError(404, 'not_found', '找不到這個 API。')
    if (match.methodNotAllowed) throw new AppError(405, 'method_not_allowed', '不支援這個操作。')
    const token = parseCookies(req.headers.cookie)[cookieName] || ''
    const ctx = {
      req, res, url, params: match.params, query: Object.fromEntries(url.searchParams),
      ip: clientIp(req, config.trustProxy), token, user: auth.authenticate(token),
    }
    const expected = req.headers[ACCOUNT_HEADER]
    if (expected && !url.pathname.startsWith('/api/auth/') && expected !== (ctx.user?.id ?? 'guest')) {
      throw new AppError(409, 'account_changed', '帳號已在其他分頁切換，畫面會改成目前登入的帳號。')
    }
    const result = await match.handler(ctx)
    if (result?.handled) return
    if (result?.status === 204) { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end() }
    sendJson(res, result?.status || 200, result?.body ?? {})
  }

  async function handler(req, res) {
    securityHeaders(res, config.production)
    let url
    try { url = new URL(req.url || '/', 'http://localhost') } catch { return sendJson(res, 400, { error: { code: 'bad_request', message: '請求格式不正確。' } }) }
    try {
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return await handleApi(req, res, url)
      if (serveStatic && await serveStatic(req, res, url.pathname)) return
      sendJson(res, 404, { error: { code: 'not_found', message: '找不到這個頁面。' } })
    } catch (error) {
      if (res.headersSent) { log(error); res.destroy(); return }
      // A rejected upload may still be streaming in. Answering mid-upload makes many clients report a
      // network error instead of our message, so read and discard the rest (bounded), then close.
      await drain(req)
      res.setHeader('Connection', 'close')
      sendError(res, error, log)
    }
  }

  const timers = []
  async function maintenance() {
    try {
      auth.purgeExpired()
      await photoService.sweepOrphans()
      await userData.sweepOrphans()
    } catch (error) { log(error) }
  }
  return {
    handler, migrationsApplied: applied, maintenance,
    startMaintenance(intervalMs = 6 * 3600e3) { timers.push(setInterval(maintenance, intervalMs).unref()); return maintenance() },
    db, storage,
    close() { timers.forEach(clearInterval); db.close() },
  }
}
