// Test helpers: start a real server process on a temp data dir, and an HTTP
// client with its own cookie jar (one per test account).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export function tempDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `saunter-${label}-`))
}

let nextPort = 5260
export async function startServer({ dataDir, env = {}, port = nextPort++ } = {}) {
  const child = spawn(process.execPath, [path.join(root, 'server/index.mjs')], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development', PORT: String(port), HOST: '127.0.0.1', SAUNTER_DATA_DIR: dataDir, ...env },
  })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', chunk => { output += chunk })
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output}`)
    try { if ((await fetch(`${base}/api/health`)).ok) break } catch { /* not up yet */ }
    await new Promise(resolve => setTimeout(resolve, 100))
    if (i === 99) throw new Error(`server did not start:\n${output}`)
  }
  return {
    base, port, dataDir, child, output: () => output,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = new Promise(resolve => child.once('exit', resolve))
      child.kill('SIGTERM')
      await exited
    },
  }
}

export function client(base, { origin = base } = {}) {
  const jar = new Map()
  async function request(method, url, { json, form, headers = {}, csrf = true, raw = false } = {}) {
    const h = { ...headers }
    if (jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    if (method !== 'GET' && method !== 'HEAD' && csrf) h['x-saunter-request'] = '1'
    if (origin && method !== 'GET' && method !== 'HEAD' && !('origin' in h)) h.origin = origin
    let body
    if (json !== undefined) { body = JSON.stringify(json); h['content-type'] = 'application/json' }
    if (form) body = form
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' })
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';')
      const index = pair.indexOf('=')
      const name = pair.slice(0, index), value = pair.slice(index + 1)
      if (!value || /Max-Age=0/i.test(cookie)) jar.delete(name); else jar.set(name, value)
    }
    let data = null
    if (raw) data = Buffer.from(await res.arrayBuffer())
    else if ((res.headers.get('content-type') || '').includes('json')) data = await res.json()
    else await res.arrayBuffer()
    return { status: res.status, headers: res.headers, data }
  }
  return {
    jar, request,
    get: (url, opts) => request('GET', url, opts),
    post: (url, opts) => request('POST', url, opts),
    patch: (url, opts) => request('PATCH', url, opts),
    put: (url, opts) => request('PUT', url, opts),
    del: (url, opts) => request('DELETE', url, opts),
    upload(poiKey, file, fields = {}, opts) {
      const form = new FormData()
      form.set('file', new Blob([file.data], { type: file.type }), file.name)
      for (const [key, value] of Object.entries(fields)) form.set(key, value)
      return request('POST', `/api/pois/${encodeURIComponent(poiKey)}/photos`, { form, ...opts })
    },
  }
}

let seed = 0
/** A small noisy JPEG (noise keeps re-encoded sizes realistic). */
export async function jpeg({ width = 640, height = 480, exif, orientation } = {}) {
  seed++
  const channels = 3
  const raw = Buffer.alloc(width * height * channels)
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 31 + seed * 97 + ((i / width) | 0) * 7) & 255
  let image = sharp(raw, { raw: { width, height, channels } })
  if (exif) image = image.withExif(exif)
  if (orientation) image = image.withMetadata({ orientation })
  return { data: await image.jpeg({ quality: 85 }).toBuffer(), type: 'image/jpeg', name: `photo-${seed}.jpg` }
}
export async function png({ width = 320, height = 240 } = {}) {
  return { data: await sharp({ create: { width, height, channels: 3, background: '#88aa99' } }).png().toBuffer(), type: 'image/png', name: 'flat.png' }
}

export function createReporter() {
  const results = []
  return {
    results,
    async test(id, title, fn) {
      try {
        const note = await fn()
        results.push({ id, title, status: 'PASS', note: note || '' })
        console.log(`PASS ${id} ${title}${note ? ` — ${note}` : ''}`)
      } catch (error) {
        results.push({ id, title, status: 'FAIL', note: error.message })
        console.log(`FAIL ${id} ${title} — ${error.message}`)
      }
    },
  }
}
export function expect(condition, message) { if (!condition) throw new Error(message) }
export function expectStatus(res, status, label = '') {
  if (res.status !== status) throw new Error(`${label} expected HTTP ${status}, got ${res.status} ${JSON.stringify(res.data)?.slice(0, 200)}`)
}
