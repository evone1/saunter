// Production-mode checks without Docker: NODE_ENV=production, the Node
// server serving dist/ and /api on one origin behind a simulated reverse
// proxy. Requires `npm run build` first.
// Usage: node scripts/poi-photos/test-production.mjs [--json out.json]
import fs from 'node:fs'
import path from 'node:path'
import { createReporter, expect, expectStatus, jpeg, root, startServer, tempDir } from './lib.mjs'

const dist = path.join(root, 'dist')
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('dist/index.html missing: run npm run build'); process.exit(2) }
const { test, results } = createReporter()
const dataDir = tempDir('photos-prod')
const env = { NODE_ENV: 'production', SAUNTER_SESSION_SECRET: 'p'.repeat(48), SAUNTER_STATIC_DIR: dist, HOST: '127.0.0.1' }
let server = await startServer({ dataDir, env })
const proxied = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'saunter.example', 'x-forwarded-for': '203.0.113.7' }

try {
  await test('P01', '正式模式由同一服務提供前端：index.html no-cache、安全標頭', async () => {
    const res = await fetch(`${server.base}/`)
    expectStatus(res, 200)
    const html = await res.text()
    expect(html.includes('<div id="app">') && res.headers.get('cache-control') === 'no-cache', 'index')
    for (const h of ['x-content-type-options', 'strict-transport-security', 'referrer-policy', 'x-frame-options']) expect(res.headers.get(h), `missing ${h}`)
  })
  await test('P02', '雜湊資產 gzip 壓縮＋長效快取；未雜湊資產 1 小時', async () => {
    const html = await (await fetch(`${server.base}/`)).text()
    const js = html.match(/\/assets\/index-[\w-]+\.js/)[0]
    const res = await fetch(`${server.base}${js}`, { headers: { 'accept-encoding': 'gzip' } })
    expectStatus(res, 200)
    // undici transparently decompresses; check headers and size
    expect(res.headers.get('content-encoding') === 'gzip' && /immutable/.test(res.headers.get('cache-control')), `${res.headers.get('content-encoding')} ${res.headers.get('cache-control')}`)
    const raw = fs.statSync(path.join(dist, js)).size
    const body = Buffer.from(await res.arrayBuffer())
    expect(body.length === raw, 'decoded size mismatch')
    const r2 = await fetch(`${server.base}/assets/home/home-landscape.png`)
    expectStatus(r2, 200, 'public asset')
    expect(r2.headers.get('cache-control') === 'public, max-age=3600' && !r2.headers.get('content-encoding'), `${r2.headers.get('cache-control')} ${r2.headers.get('content-encoding')}`)
    return `${js} ${raw} bytes`
  })
  await test('P03', '單頁應用 fallback 只用於頁面導覽；缺少的資產回 404；不可跳出 dist', async () => {
    expectStatus(await fetch(`${server.base}/journal`, { headers: { accept: 'text/html' } }), 200, 'spa route')
    expectStatus(await fetch(`${server.base}/assets/nope.png`), 404, 'missing asset')
    expectStatus(await fetch(`${server.base}/..%2Fpackage.json`), 404, 'encoded traversal')
    expectStatus(await fetch(`${server.base}/%2e%2e/server/config.mjs`), 404, 'dot traversal')
  })
  await test('P04', '反向代理後（X-Forwarded-Proto/Host）：同源寫入通過、Cookie 為 Secure＋__Host-', async () => {
    const res = await fetch(`${server.base}/api/auth/register`, {
      method: 'POST', headers: { ...proxied, origin: 'https://saunter.example', 'content-type': 'application/json', 'x-saunter-request': '1' },
      body: JSON.stringify({ username: 'prod_traveler', password: 'production-pass' }),
    })
    expectStatus(res, 201)
    const cookie = res.headers.getSetCookie()[0]
    expect(/^__Host-saunter_sid=/.test(cookie) && /Secure/.test(cookie) && /HttpOnly/.test(cookie) && /SameSite=Lax/.test(cookie), cookie)
    const evil = await fetch(`${server.base}/api/auth/login`, {
      method: 'POST', headers: { ...proxied, origin: 'https://other.example', 'content-type': 'application/json', 'x-saunter-request': '1' },
      body: JSON.stringify({ username: 'prod_traveler', password: 'production-pass' }),
    })
    expectStatus(evil, 403, 'cross-origin')
    // upload through the proxy path
    const sid = cookie.split(';')[0]
    const form = new FormData()
    const img = await jpeg()
    form.set('file', new Blob([img.data], { type: img.type }), img.name)
    form.set('visibility', 'public')
    const up = await fetch(`${server.base}/api/pois/${encodeURIComponent('osm:node:10777496102')}/photos`, {
      method: 'POST', headers: { ...proxied, origin: 'https://saunter.example', 'x-saunter-request': '1', cookie: sid }, body: form,
    })
    expectStatus(up, 201, 'upload')
  })
  await test('P05', '重新啟動（模擬重新部署且掛載同一資料磁碟）：資料仍在', async () => {
    await server.stop()
    server = await startServer({ dataDir, env, port: server.port })
    const list = await (await fetch(`${server.base}/api/pois/${encodeURIComponent('osm:node:10777496102')}/photos`)).json()
    expect(list.items.length === 1, `items ${list.items.length}`)
    const img = await fetch(server.base + list.items[0].thumbUrl)
    expectStatus(img, 200, 'thumb')
  })
  await test('P06', '受限角色模型不在部署產物中時回 404（.dockerignore 排除）', async () => {
    const present = fs.existsSync(path.join(dist, 'assets/characters/traveler/traveler.vrm'))
    const res = await fetch(`${server.base}/assets/characters/traveler/traveler.vrm`)
    expect(present ? res.status === 200 : res.status === 404, `present=${present} status=${res.status}`)
    return present ? '本機 dist 含 VRM（本機 public 有副本）；容器建置會排除' : 'dist 不含 VRM'
  })
} finally { await server.stop() }

const pass = results.filter(r => r.status === 'PASS').length
console.log(`\n${pass}/${results.length} passed`)
const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex > 0) fs.writeFileSync(process.argv[jsonIndex + 1], JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2))
process.exit(pass === results.length ? 0 : 1)
