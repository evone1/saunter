// Small HTTP toolkit on top of node:http: routing, body parsing with hard
// limits, cookies, origin checks and security headers. No framework.
import { Readable, Transform } from 'node:stream'
import { AppError, notFound } from './errors.mjs'

export function createRouter() {
  const routes = []
  const add = (method, pattern, handler) => {
    const names = []
    const regex = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, name) => { names.push(name); return '([^/]+)' }) + '/?$')
    routes.push({ method, regex, names, handler })
  }
  return {
    get: (p, h) => add('GET', p, h), post: (p, h) => add('POST', p, h),
    put: (p, h) => add('PUT', p, h), patch: (p, h) => add('PATCH', p, h), delete: (p, h) => add('DELETE', p, h),
    /** { handler, params } | { methodNotAllowed: true } | null */
    match(method, pathname) {
      let pathMatched = false
      for (const route of routes) {
        const found = route.regex.exec(pathname)
        if (!found) continue
        pathMatched = true
        if (route.method !== method && !(method === 'HEAD' && route.method === 'GET')) continue
        const params = {}
        route.names.forEach((name, i) => {
          try { params[name] = decodeURIComponent(found[i + 1]) } catch { throw notFound() }
        })
        return { handler: route.handler, params }
      }
      return pathMatched ? { methodNotAllowed: true } : null
    },
  }
}

export function parseCookies(header) {
  const out = {}
  for (const part of (header || '').split(';')) {
    const index = part.indexOf('=')
    if (index < 1) continue
    const name = part.slice(0, index).trim()
    if (!(name in out)) { try { out[name] = decodeURIComponent(part.slice(index + 1).trim()) } catch { /* ignore malformed */ } }
  }
  return out
}

export function serializeCookie(name, value, { maxAge, secure, sameSite, httpOnly = true }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `SameSite=${sameSite}`]
  if (httpOnly) parts.push('HttpOnly')
  if (secure) parts.push('Secure')
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`)
  if (maxAge === 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT')
  return parts.join('; ')
}

/** Client address; X-Forwarded-For is only honoured behind a trusted proxy. */
export function clientIp(req, trustProxy) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    if (forwarded) return forwarded
  }
  return req.socket.remoteAddress || 'unknown'
}

/** The origin this request was addressed to, as the browser sees it. */
export function selfOrigin(req, trustProxy) {
  const proto = trustProxy && req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']).split(',')[0].trim() : (req.socket.encrypted ? 'https' : 'http')
  const host = (trustProxy && req.headers['x-forwarded-host'] ? String(req.headers['x-forwarded-host']).split(',')[0].trim() : req.headers.host) || ''
  return `${proto}://${host}`
}

/** Reads at most limit bytes; rejects with 413 past it. */
function limited(req, limit) {
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > limit) throw new AppError(413, 'payload_too_large', '上傳的內容太大。')
  let seen = 0
  return req.pipe(new Transform({
    transform(chunk, _encoding, callback) {
      seen += chunk.length
      if (seen > limit) callback(new AppError(413, 'payload_too_large', '上傳的內容太大。'))
      else callback(null, chunk)
    },
  }))
}

export async function readJson(req, limit = 16 * 1024) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new AppError(415, 'json_required', '請以 JSON 傳送資料。')
  }
  const chunks = []
  for await (const chunk of limited(req, limit)) chunks.push(chunk)
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
    return value
  } catch { throw new AppError(400, 'invalid_json', '資料格式不正確。') }
}

/** multipart/form-data through the WHATWG parser, with the byte limit enforced while streaming. */
export async function readMultipart(req, limit) {
  const type = String(req.headers['content-type'] || '')
  if (!type.toLowerCase().startsWith('multipart/form-data')) throw new AppError(415, 'multipart_required', '請以表單上傳圖片。')
  const body = Readable.toWeb(limited(req, limit))
  try {
    return await new Request('http://local/upload', { method: 'POST', headers: { 'content-type': type }, body, duplex: 'half' }).formData()
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error?.cause instanceof AppError) throw error.cause
    throw new AppError(400, 'invalid_form', '上傳的表單格式不正確。')
  }
}

export function securityHeaders(res, production) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  if (production) res.setHeader('Strict-Transport-Security', 'max-age=15552000')
}

export function sendJson(res, status, body, headers = {}) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text), ...headers })
  res.end(res.req.method === 'HEAD' ? undefined : text)
}

export function sendError(res, error, log) {
  if (error instanceof AppError) {
    const headers = error.extra?.retryAfter ? { 'Retry-After': String(error.extra.retryAfter) } : {}
    return sendJson(res, error.status, { error: { code: error.code, message: error.message } }, headers)
  }
  log?.(error)
  sendJson(res, 500, { error: { code: 'internal_error', message: '伺服器發生錯誤，請稍後再試。' } })
}
