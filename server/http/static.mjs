// Serves the Vite build (dist/) in production so the site and the API share
// one origin: no CORS, first-party cookies. Text assets are gzip-compressed
// once and kept in memory; images and models are streamed as they are.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2', '.vrm': 'model/gltf-binary', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.gltf', '.txt', '.md', '.bin', '.wasm'])
// Only Vite's own output (dist/assets/<name>-<8-char hash>.<ext>) is content-hashed; files copied
// from public/ keep their names and may change, so they get a short cache.
const HASHED = /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/

export function createStaticHandler(dir) {
  const base = path.resolve(dir)
  const gzipCache = new Map()
  let cachedBytes = 0
  const CACHE_LIMIT = 96 * 1024 * 1024

  async function locate(pathname) {
    let decoded
    try { decoded = decodeURIComponent(pathname) } catch { return null }
    if (decoded.includes('\0')) return null
    const file = path.resolve(base, '.' + path.posix.normalize('/' + decoded))
    if (file !== base && !file.startsWith(base + path.sep)) return null
    const stat = await fsp.stat(file).catch(() => null)
    if (stat?.isFile()) return { file, stat }
    if (stat?.isDirectory()) {
      const index = path.join(file, 'index.html')
      const indexStat = await fsp.stat(index).catch(() => null)
      if (indexStat?.isFile()) return { file: index, stat: indexStat }
    }
    return null
  }

  return async function serve(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false
    let found = await locate(pathname)
    // SPA fallback for page navigations only; missing assets stay 404.
    if (!found && !path.extname(pathname) && String(req.headers.accept || '').includes('text/html')) found = await locate('/index.html')
    if (!found) return false
    const { file, stat } = found
    const ext = path.extname(file).toLowerCase()
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
    const headers = {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : HASHED.test(path.relative(base, file).split(path.sep).join('/')) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      ETag: etag,
    }
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true }
    const wantsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))
    if (COMPRESSIBLE.has(ext) && stat.size > 1024 && stat.size < 32 * 1024 * 1024) {
      headers.Vary = 'Accept-Encoding'
      if (wantsGzip) {
        let entry = gzipCache.get(file)
        if (!entry || entry.etag !== etag) {
          const data = gzipSync(await fsp.readFile(file), { level: 6 })
          entry = { etag, data }
          if (cachedBytes + data.length <= CACHE_LIMIT) { gzipCache.set(file, entry); cachedBytes += data.length }
        }
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': entry.data.length })
        res.end(req.method === 'HEAD' ? undefined : entry.data)
        return true
      }
    }
    res.writeHead(200, { ...headers, 'Content-Length': stat.size })
    if (req.method === 'HEAD') { res.end(); return true }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
    return true
  }
}
