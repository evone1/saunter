// End-to-end backend tests with real HTTP requests and two accounts (A, B)
// plus an anonymous guest. Every server runs as its own process on a fresh
// temp data dir. Usage: node scripts/poi-photos/test-api.mjs [--json out.json]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { client, createReporter, expect, expectStatus, jpeg, png, root, startServer, tempDir } from './lib.mjs'

const { test, results } = createReporter()
const KEY_A = 'osm:node:10777496102'
const KEY_B = 'liu-qiu:cave'
const KEY_EMPTY = 'osm:way:999999999'
const enc = encodeURIComponent
const publicList = (c, key, q = '') => c.get(`/api/pois/${enc(key)}/photos${q}`)
const mineAt = (c, key) => c.get(`/api/pois/${enc(key)}/photos/mine`)
const ids = res => (res.data?.items || []).map(item => item.id)
const storageFiles = dir => {
  const out = []
  const walk = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out.push(f) } }
  walk(path.join(dir, 'storage', 'photos'))
  return out
}
const avatarFiles = dir => fs.existsSync(path.join(dir, 'storage', 'avatars')) ? fs.readdirSync(path.join(dir, 'storage', 'avatars')) : []
const avatarForm = file => { const form = new FormData(); form.set('file', new Blob([file.data], { type: file.type }), file.name); return form }
const STATE_A = { schemaVersion: 3, visited: ['harbor'], visitedSegments: [], poiVisits: [{ poiId: 'port', visitedAt: '2026-12-01T00:00:00.000Z' }],
  completed: [], completedGridIds: ['3826-E186000-N2472000'], gridCompletedAt: {}, gridRoadVisits: {}, favorites: ['rock'],
  notes: [{ poiId: 'port', content: 'A 的筆記 <img src=x onerror=alert(1)>', updatedAt: '2026-12-02T00:00:00.000Z' }],
  itineraries: [{ id: 't1', name: 'A 的旅程', poiIds: ['port'], mode: 'walking' }], activeTab: '足跡', lastDestinationId: 'xiaoliuqiu' }
const servers = []
async function server(opts) { const s = await startServer(opts); servers.push(s); return s }

try {
  // ───────────────────────── main server ─────────────────────────
  const dataDir = tempDir('photos-main')
  let main = await server({ dataDir })
  let A = client(main.base), B = client(main.base), guest = client(main.base)
  let userA, userB

  await test('H01', '健康檢查 API', async () => {
    const res = await guest.get('/api/health')
    expectStatus(res, 200)
    expect(res.data.database === 'ok' && res.data.storage === 'ok', JSON.stringify(res.data))
  })

  // ── accounts
  await test('A01', '註冊 A、B：201，HttpOnly／SameSite Cookie', async () => {
    const ra = await A.post('/api/auth/register', { json: { username: 'traveler_a', password: 'correct horse A', displayName: '旅人甲' } })
    expectStatus(ra, 201, 'A')
    const cookie = ra.headers.getSetCookie().join(';')
    expect(/HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie) && /Path=\//.test(cookie), `cookie flags: ${cookie}`)
    const rb = await B.post('/api/auth/register', { json: { username: 'traveler_b', password: 'correct horse B' } })
    expectStatus(rb, 201, 'B')
    userA = ra.data.user; userB = rb.data.user
    expect(userA.displayName === '旅人甲' && userB.displayName === 'traveler_b', JSON.stringify([userA, userB]))
  })
  await test('A02', '帳號名稱重複（不分大小寫）：409', async () => {
    expectStatus(await guest.post('/api/auth/register', { json: { username: 'TRAVELER_A', password: 'whatever123' } }), 409)
  })
  await test('A03', '帳號名稱或密碼格式錯誤：400', async () => {
    expectStatus(await guest.post('/api/auth/register', { json: { username: 'ab', password: 'whatever123' } }), 400, 'short name')
    expectStatus(await guest.post('/api/auth/register', { json: { username: '<script>', password: 'whatever123' } }), 400, 'bad chars')
    expectStatus(await guest.post('/api/auth/register', { json: { username: 'okname', password: 'short' } }), 400, 'short pw')
  })
  await test('A04', '登入：錯誤密碼 401、正確 200', async () => {
    const c = client(main.base)
    expectStatus(await c.post('/api/auth/login', { json: { username: 'traveler_a', password: 'wrong password' } }), 401, 'wrong')
    expectStatus(await c.post('/api/auth/login', { json: { username: 'nobody_here', password: 'wrong password' } }), 401, 'unknown user')
    const ok = await c.post('/api/auth/login', { json: { username: 'Traveler_A', password: 'correct horse A' } })
    expectStatus(ok, 200, 'correct')
    expect(ok.data.user.id === userA.id, 'logged in as A')
  })
  await test('A05', '/api/auth/me：登入者回傳使用者、訪客回傳 null', async () => {
    const me = await A.get('/api/auth/me'); expectStatus(me, 200)
    expect(me.data.user?.id === userA.id, JSON.stringify(me.data))
    const g = await guest.get('/api/auth/me'); expect(g.data.user === null, JSON.stringify(g.data))
  })
  await test('A06', '登出後舊 session 失效', async () => {
    const c = client(main.base)
    await c.post('/api/auth/login', { json: { username: 'traveler_b', password: 'correct horse B' } })
    const stolen = new Map(c.jar)
    expectStatus(await c.post('/api/auth/logout'), 200)
    const replay = client(main.base); for (const [k, v] of stolen) replay.jar.set(k, v)
    expect((await replay.get('/api/auth/me')).data.user === null, 'old cookie still valid')
    expectStatus(await mineAt(replay, KEY_A), 401, 'mine with old cookie')
  })
  await test('A07', '密碼與 session token 不以明文存入資料庫', async () => {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(path.join(dataDir, 'saunter.db'), { readOnly: true })
    const rows = db.prepare('SELECT password_hash FROM users').all()
    const tokens = db.prepare('SELECT token_hash FROM sessions').all().map(r => r.token_hash)
    db.close()
    expect(rows.every(r => r.password_hash.startsWith('scrypt$') && !r.password_hash.includes('correct horse')), 'password hash format')
    const cookieToken = [...A.jar.values()][0]
    expect(!tokens.includes(cookieToken), 'raw session token found in database')
  })
  await test('A08', 'CSRF：缺少驗證標頭或來源不符的寫入請求被拒', async () => {
    expectStatus(await A.post('/api/auth/logout', { csrf: false }), 403, 'no header')
    expectStatus(await A.post('/api/auth/logout', { headers: { origin: 'https://evil.example' } }), 403, 'foreign origin')
    const pre = await fetch(`${main.base}/api/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } })
    expect(pre.status === 403 && !pre.headers.get('access-control-allow-origin'), `preflight ${pre.status}`)
    expect((await A.get('/api/auth/me')).data.user?.id === userA.id, 'A still logged in after rejected logouts')
  })

  // ── photos
  let pubA, privA
  await test('T16', '未登入使用者上傳：401（要求登入）', async () => {
    const res = await guest.upload(KEY_A, await jpeg(), { visibility: 'public' })
    expectStatus(res, 401)
    expect(res.data.error.code === 'login_required', res.data.error.code)
    expect(storageFiles(dataDir).length === 0, 'files written for anonymous upload')
  })
  await test('T15', '沒有照片的景點：空列表', async () => {
    const res = await publicList(guest, KEY_EMPTY); expectStatus(res, 200)
    expect(res.data.items.length === 0 && res.data.nextCursor === null, JSON.stringify(res.data))
  })
  await test('T01', 'A 上傳公開照片：A、B、訪客都看得到', async () => {
    const res = await A.upload(KEY_A, await jpeg(), { visibility: 'public', description: '白沙港的早晨', capturedOn: '2026-08-02' })
    expectStatus(res, 201); pubA = res.data.photo
    expect(pubA.visibility === 'public' && pubA.mine && pubA.ownerName === '旅人甲', JSON.stringify(pubA))
    for (const [name, c] of [['A', A], ['B', B], ['guest', guest]]) expect(ids(await publicList(c, KEY_A)).includes(pubA.id), `${name} cannot see public photo`)
    const fromB = (await publicList(B, KEY_A)).data.items.find(i => i.id === pubA.id)
    expect(!fromB.mine && fromB.visibility === undefined && fromB.bytes === undefined && !('userId' in fromB), `B sees owner-only fields: ${JSON.stringify(fromB)}`)
  })
  await test('T02', 'A 上傳私人照片（未指定時預設私人）：只有 A 看得到', async () => {
    const res = await A.upload(KEY_A, await jpeg(), { description: '只給自己' })
    expectStatus(res, 201); privA = res.data.photo
    expect(privA.visibility === 'private', `default visibility ${privA.visibility}`)
    expect(ids(await mineAt(A, KEY_A)).includes(privA.id), 'A mine misses private')
    for (const [name, c] of [['A', A], ['B', B], ['guest', guest]]) expect(!ids(await publicList(c, KEY_A)).includes(privA.id), `${name} public list leaks private`)
    const mineAll = await A.get('/api/me/photos'); expect(ids(mineAll).includes(privA.id) && ids(mineAll).includes(pubA.id), 'A /me/photos')
  })
  await test('T03', 'B 直接請求 A 的私人照片 API：拒絕或看不到', async () => {
    expect(!ids(await mineAt(B, KEY_A)).includes(privA.id), 'B mine shows A photo')
    expect(!ids(await B.get('/api/me/photos')).includes(privA.id), 'B /me/photos shows A photo')
    expectStatus(await mineAt(guest, KEY_A), 401, 'guest mine')
    expectStatus(await guest.get('/api/me/photos'), 401, 'guest /me/photos')
    expectStatus(await B.patch(`/api/photos/${privA.id}`, { json: {} }), 404, 'B probe via PATCH')
  })
  await test('T04', 'B／訪客取得 A 的私人原圖或縮圖：404；A 本人 200 且 no-store', async () => {
    for (const size of ['thumb', 'full']) {
      const url = `/api/photos/${privA.id}/image?size=${size}&v=1`
      expectStatus(await B.get(url, { raw: true }), 404, `B ${size}`)
      expectStatus(await guest.get(url, { raw: true }), 404, `guest ${size}`)
      const own = await A.get(url, { raw: true })
      expectStatus(own, 200, `A ${size}`)
      expect(own.headers.get('cache-control') === 'private, no-store', `cache-control ${own.headers.get('cache-control')}`)
      expect(own.headers.get('content-type') === 'image/webp', own.headers.get('content-type'))
    }
    expectStatus(await guest.get(`/api/photos/${privA.id}/image?size=../../saunter.db`, { raw: true }), 400, 'bad size param')
  })
  await test('T17', '訪客瀏覽公開照片與縮圖：200', async () => {
    const thumb = await guest.get(pubA.thumbUrl, { raw: true }); expectStatus(thumb, 200, 'thumb')
    const full = await guest.get(pubA.fullUrl, { raw: true }); expectStatus(full, 200, 'full')
    expect(thumb.headers.get('cache-control') === 'public, no-cache', `public cache ${thumb.headers.get('cache-control')}`)
    expect(thumb.data.length < full.data.length, 'thumbnail not smaller than full image')
  })
  await test('T05', 'A 將私人照片改為公開：B 看得到', async () => {
    const res = await A.patch(`/api/photos/${privA.id}`, { json: { visibility: 'public' } })
    expectStatus(res, 200)
    expect(res.data.photo.visibility === 'public', 'not public')
    expect(ids(await publicList(B, KEY_A)).includes(privA.id), 'B cannot see after publish')
    expectStatus(await B.get(res.data.photo.thumbUrl, { raw: true }), 200, 'B thumb')
  })
  await test('T06', 'A 將公開照片改為私人：B 無法再取得（含舊網址與快取驗證）', async () => {
    const before = await B.get(pubA.thumbUrl, { raw: true }); expectStatus(before, 200, 'before')
    const etag = before.headers.get('etag')
    const res = await A.patch(`/api/photos/${pubA.id}`, { json: { visibility: 'private' } })
    expectStatus(res, 200)
    expect(res.data.photo.updatedAt >= pubA.updatedAt && res.data.photo.thumbUrl !== pubA.thumbUrl, 'version not bumped')
    expect(!ids(await publicList(B, KEY_A)).includes(pubA.id), 'still in B list')
    expectStatus(await B.get(pubA.thumbUrl, { raw: true }), 404, 'old thumb url')
    expectStatus(await B.get(pubA.fullUrl, { raw: true }), 404, 'old full url')
    expectStatus(await B.get(pubA.thumbUrl, { raw: true, headers: { 'if-none-match': etag } }), 404, 'conditional revalidation')
    expectStatus(await guest.get(res.data.photo.thumbUrl, { raw: true }), 404, 'guest new url')
  })
  await test('T07', 'B 編輯 A 的照片：拒絕（404），內容不變', async () => {
    const res = await B.patch(`/api/photos/${pubA.id}`, { json: { description: 'hacked', visibility: 'public' } })
    expectStatus(res, 404)
    const own = (await mineAt(A, KEY_A)).data.items.find(i => i.id === pubA.id)
    expect(own.description === '白沙港的早晨' && own.visibility === 'private', JSON.stringify(own))
    expectStatus(await guest.patch(`/api/photos/${pubA.id}`, { json: { description: 'x' } }), 401, 'guest')
  })
  await test('T08', 'B 刪除 A 的照片：拒絕（404），照片仍在', async () => {
    expectStatus(await B.del(`/api/photos/${pubA.id}`), 404)
    expectStatus(await guest.del(`/api/photos/${pubA.id}`), 401, 'guest')
    expect(ids(await mineAt(A, KEY_A)).includes(pubA.id), 'photo gone')
  })
  await test('S01', '上傳時偽造 userId 欄位無效，擁有者仍是登入者', async () => {
    const res = await B.upload(KEY_A, await jpeg(), { visibility: 'public', userId: userA.id, user_id: userA.id })
    expectStatus(res, 201)
    expect(!ids(await mineAt(A, KEY_A)).includes(res.data.photo.id) && ids(await mineAt(B, KEY_A)).includes(res.data.photo.id), 'owner spoofed')
    await B.del(`/api/photos/${res.data.photo.id}`)
  })
  await test('S02', '照片描述原樣以 JSON 文字回傳（不轉成 HTML）、控制字元移除、長度限制', async () => {
    const payload = '<img src=x onerror=alert(1)>\u0000‮ 測試'
    const res = await A.patch(`/api/photos/${pubA.id}`, { json: { description: payload } })
    expectStatus(res, 200)
    expect(res.data.photo.description === '<img src=x onerror=alert(1)> 測試', JSON.stringify(res.data.photo.description))
    expect(res.headers.get('content-type').startsWith('application/json') && res.headers.get('x-content-type-options') === 'nosniff', 'headers')
    expectStatus(await A.patch(`/api/photos/${pubA.id}`, { json: { description: '字'.repeat(501) } }), 400, '501 chars')
    expectStatus(await A.patch(`/api/photos/${pubA.id}`, { json: { capturedOn: '2999-01-01' } }), 400, 'future date')
    expectStatus(await A.patch(`/api/photos/${pubA.id}`, { json: { capturedOn: '2026-02-30' } }), 400, 'invalid date')
    expectStatus(await A.patch(`/api/photos/${pubA.id}`, { json: { visibility: 'friends' } }), 400, 'bad visibility')
    const ok = await A.patch(`/api/photos/${pubA.id}`, { json: { description: '白沙港的早晨', capturedOn: '2026-08-03' } })
    expect(ok.data.photo.capturedOn === '2026-08-03', 'date update')
  })
  await test('T14', '不同景點分別上傳：照片不會錯誤關聯', async () => {
    const res = await A.upload(KEY_B, await jpeg(), { visibility: 'public' })
    expectStatus(res, 201)
    const listA = ids(await publicList(guest, KEY_A)), listB = ids(await publicList(guest, KEY_B))
    expect(listB.includes(res.data.photo.id) && !listA.includes(res.data.photo.id), 'cross-linked')
    expect(!listB.includes(privA.id), 'KEY_A photo in KEY_B')
    expect(res.data.photo.regionId === 'liu-qiu', `region ${res.data.photo.regionId}`)
  })
  await test('T20', 'GPS EXIF：儲存與提供的圖片不含 EXIF／GPS，方向正確', async () => {
    const input = await jpeg({ width: 400, height: 200, orientation: 6,
      exif: { IFD0: { Make: 'LeakyCam', Model: 'GPS-Test' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '22/1 20/1 24/1', GPSLongitudeRef: 'E', GPSLongitude: '120/1 22/1 12/1' } } })
    const inMeta = await sharp(input.data).metadata()
    expect(inMeta.exif && inMeta.orientation === 6, 'test input lacks EXIF')
    const res = await A.upload(KEY_B, input, { visibility: 'public' })
    expectStatus(res, 201)
    const photo = res.data.photo
    expect(photo.width === 200 && photo.height === 400, `orientation not applied: ${photo.width}x${photo.height}`)
    const files = storageFiles(dataDir).filter(f => f.includes(photo.id))
    expect(files.length === 2, `expected 2 stored files, got ${files.length}`)
    const served = [(await guest.get(photo.fullUrl, { raw: true })).data, (await guest.get(photo.thumbUrl, { raw: true })).data]
    for (const buf of [...files.map(f => fs.readFileSync(f)), ...served]) {
      const meta = await sharp(buf).metadata()
      expect(meta.format === 'webp', `format ${meta.format}`)
      expect(!meta.exif && !meta.xmp && !meta.iptc && !meta.orientation, 'metadata present')
      expect(!buf.includes(Buffer.from('EXIF')) && !buf.includes(Buffer.from('Exif')) && !buf.includes(Buffer.from('LeakyCam')), 'EXIF bytes present')
    }
    const thumbMeta = await sharp(served[1]).metadata()
    expect(thumbMeta.height > thumbMeta.width, 'thumbnail orientation')
    return `輸入 400×200 orientation=6 含 GPS → 輸出 ${photo.width}×${photo.height} WebP，無 EXIF／XMP／IPTC`
  })
  await test('T10', '不支援的檔案：拒絕並回傳提示', async () => {
    const cases = [
      ['text as .jpg', { data: Buffer.from('hello, not an image'), type: 'image/jpeg', name: 'fake.jpg' }, 415],
      ['GIF', { data: await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).gif().toBuffer(), type: 'image/gif', name: 'a.gif' }, 415],
      ['SVG', { data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), type: 'image/svg+xml', name: 'a.svg' }, 415],
      ['HTML disguised as PNG', { data: Buffer.from('<html><script>alert(1)</script></html>'), type: 'image/png', name: 'x.png' }, 415],
      ['truncated JPEG', { data: (await jpeg()).data.subarray(0, 400), type: 'image/jpeg', name: 'cut.jpg' }, 422],
    ]
    for (const [label, file, status] of cases) {
      const res = await A.upload(KEY_A, file, { visibility: 'public' })
      expectStatus(res, status, label)
      expect(typeof res.data.error.message === 'string' && res.data.error.message.length > 3, `${label} message`)
    }
    expectStatus(await A.request('POST', `/api/pois/${enc(KEY_A)}/photos`, { json: { file: 'x' } }), 415, 'json body')
  })
  await test('T11', '超過限制的圖片：15 MB 與 4000 萬像素', async () => {
    const big = { data: Buffer.concat([(await jpeg()).data, Buffer.alloc(15 * 1024 * 1024 + 10)]), type: 'image/jpeg', name: 'big.jpg' }
    const r1 = await A.upload(KEY_A, big, {})
    expectStatus(r1, 413, '>15MB')
    const huge = { data: await sharp({ create: { width: 8000, height: 5001, channels: 3, background: '#9ab' } }).png({ compressionLevel: 9 }).toBuffer(), type: 'image/png', name: 'huge.png' }
    const r2 = await A.upload(KEY_A, huge, {})
    expectStatus(r2, 413, '>40MP')
    expect(r2.data.error.code === 'too_many_pixels', r2.data.error.code)
    const largeOk = await A.upload(KEY_A, await png({ width: 4000, height: 3000 }), { visibility: 'private' })
    expectStatus(largeOk, 201, '12MP png')
    expect(Math.max(largeOk.data.photo.width, largeOk.data.photo.height) === 2048, `long edge ${largeOk.data.photo.width}x${largeOk.data.photo.height}`)
    await A.del(`/api/photos/${largeOk.data.photo.id}`)
    return `15 MB+ → 413 file_too_large/payload_too_large；8000×5001 → 413 too_many_pixels；4000×3000 → 存為 2048×1536`
  })
  await test('S03', '分頁：公開列表 keyset cursor，無重複無遺漏', async () => {
    const made = []
    for (let i = 0; i < 3; i++) made.push((await B.upload(KEY_EMPTY, await jpeg({ width: 120, height: 90 }), { visibility: 'public' })).data.photo.id)
    const p1 = await publicList(guest, KEY_EMPTY, '?limit=2')
    expect(p1.data.items.length === 2 && p1.data.nextCursor, 'page 1')
    const p2 = await publicList(guest, KEY_EMPTY, `?limit=2&cursor=${p1.data.nextCursor}`)
    expect(p2.data.items.length === 1 && p2.data.nextCursor === null, 'page 2')
    const all = [...ids(p1), ...ids(p2)]
    expect(new Set(all).size === 3 && made.every(id => all.includes(id)), 'mismatch')
    expectStatus(await publicList(guest, KEY_EMPTY, '?cursor=garbage'), 400, 'bad cursor')
    for (const id of made) await B.del(`/api/photos/${id}`)
  })
  await test('S04', '不合法的景點代碼與路徑：400／404', async () => {
    expectStatus(await publicList(guest, 'Not A Key'), 400, 'spaces')
    expectStatus(await publicList(guest, '../../etc'), 400, 'dots')
    expectStatus(await guest.get('/api/photos/..%2F..%2Fsaunter.db/image'), 404, 'traversal id')
    expectStatus(await A.upload('osm:node:0', await jpeg(), {}), 400, 'osm zero')
  })
  let deletedFiles
  await test('T09', 'A 刪除自己的照片：列表與儲存檔案正確更新', async () => {
    const before = storageFiles(dataDir).filter(f => f.includes(privA.id))
    expect(before.length === 2, `expected 2 files before, got ${before.length}`)
    expectStatus(await A.del(`/api/photos/${privA.id}`), 204)
    deletedFiles = storageFiles(dataDir).filter(f => f.includes(privA.id))
    expect(deletedFiles.length === 0 && !fs.existsSync(path.dirname(before[0])), 'files left behind')
    expect(!ids(await mineAt(A, KEY_A)).includes(privA.id) && !ids(await publicList(B, KEY_A)).includes(privA.id), 'still listed')
    expectStatus(await A.get(privA.thumbUrl, { raw: true }), 404, 'image after delete')
    expectStatus(await A.del(`/api/photos/${privA.id}`), 404, 'second delete')
  })
  await test('Q01', '容量統計＝實際保存的大圖＋縮圖位元組', async () => {
    const usage = await A.get('/api/me/photo-usage'); expectStatus(usage, 200)
    const mine = (await A.get('/api/me/photos?limit=60')).data.items
    let disk = 0
    for (const photo of mine) for (const f of storageFiles(dataDir).filter(f => f.includes(photo.id))) disk += fs.statSync(f).size
    expect(usage.data.bytes === disk && disk > 0, `usage ${usage.data.bytes} vs disk ${disk}`)
    expect(usage.data.quotaBytes === 500 * 1024 * 1024 && usage.data.uploadsPerHour === 30, JSON.stringify(usage.data))
    return `${mine.length} 張，${disk} bytes`
  })

  // ── account-bound traveller data (exploration record, 旅人名稱, avatar)
  let stateRevA = 0
  await test('D01', '訪客讀寫帳號探索紀錄／個人資料／頭貼：401', async () => {
    expectStatus(await guest.get('/api/me/travel-state'), 401, 'GET state')
    expectStatus(await guest.put('/api/me/travel-state', { json: { state: STATE_A, revision: 0 } }), 401, 'PUT state')
    expectStatus(await guest.get('/api/me/profile'), 401, 'GET profile')
    expectStatus(await guest.get('/api/me/avatar', { raw: true }), 401, 'GET avatar')
  })
  await test('D02', 'A 保存探索紀錄後可讀回；新帳號 B 是空白紀錄（帳號隔離）', async () => {
    const empty = await A.get('/api/me/travel-state'); expectStatus(empty, 200)
    expect(empty.data.state === null && empty.data.revision === 0, JSON.stringify(empty.data))
    const put = await A.put('/api/me/travel-state', { json: { state: STATE_A, revision: 0 } }); expectStatus(put, 200)
    stateRevA = put.data.revision
    const back = await A.get('/api/me/travel-state')
    expect(JSON.stringify(back.data.state) === JSON.stringify(STATE_A) && back.data.revision === stateRevA, 'A read-back differs')
    const b = await B.get('/api/me/travel-state')
    expect(b.data.state === null && b.data.revision === 0, `B sees ${JSON.stringify(b.data).slice(0, 120)}`)
  })
  await test('D03', 'B 寫入自己的紀錄不影響 A；請求內容無法指定其他帳號', async () => {
    const stateB = { ...STATE_A, favorites: ['cave'], notes: [], itineraries: [], userId: userA.id }
    expectStatus(await B.put('/api/me/travel-state', { json: { state: stateB, revision: 0, userId: userA.id } }), 200, 'B put')
    const a = await A.get('/api/me/travel-state')
    expect(JSON.stringify(a.data.state.favorites) === '["rock"]' && a.data.revision === stateRevA, 'A changed by B')
    const b = await B.get('/api/me/travel-state')
    expect(JSON.stringify(b.data.state.favorites) === '["cave"]', 'B not saved')
  })
  await test('D04', '過期版本寫入：409（多分頁衝突），正確版本：200', async () => {
    expectStatus(await A.put('/api/me/travel-state', { json: { state: { ...STATE_A, favorites: [] }, revision: stateRevA - 1 } }), 409, 'stale')
    expectStatus(await A.put('/api/me/travel-state', { json: { state: STATE_A, revision: 0 } }), 409, 'insert over existing')
    const ok = await A.put('/api/me/travel-state', { json: { state: { ...STATE_A, favorites: ['rock', 'port'] }, revision: stateRevA } })
    expectStatus(ok, 200, 'current'); stateRevA = ok.data.revision
  })
  await test('D05', '探索紀錄格式與大小驗證、CSRF：400／413／403', async () => {
    expectStatus(await A.put('/api/me/travel-state', { json: { state: [1, 2], revision: stateRevA } }), 400, 'array')
    expectStatus(await A.put('/api/me/travel-state', { json: { state: STATE_A, revision: -1 } }), 400, 'revision')
    expectStatus(await A.put('/api/me/travel-state', { json: { state: { blob: 'x'.repeat(600 * 1024) }, revision: stateRevA } }), 413, 'too large')
    expectStatus(await A.put('/api/me/travel-state', { json: { state: STATE_A, revision: stateRevA }, csrf: false }), 403, 'no csrf header')
    const after = await A.get('/api/me/travel-state')
    expect(after.data.revision === stateRevA, 'rejected writes changed the record')
  })
  await test('D06', '旅人名稱：A 修改只影響 A；控制字元移除、長度限制', async () => {
    // 28 visible characters with a control character inside: trimmed, cleaned, cut to 24.
    const r = await A.patch('/api/me/profile', { json: { travelerName: '  海風\u0007旅人甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥天地  ' } }); expectStatus(r, 200)
    expect(r.data.travelerName === '海風旅人甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉', JSON.stringify(r.data))
    expect((await B.get('/api/me/profile')).data.travelerName === '', 'B sees A name')
    expectStatus(await A.patch('/api/me/profile', { json: { travelerName: 42 } }), 400, 'non-string')
  })
  await test('D07', '頭貼：重新編碼為 256×256 WebP、移除 EXIF／GPS、只有本人能取得、no-store', async () => {
    const gps = await jpeg({ width: 900, height: 600, exif: { IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '22/1 20/1 24/1', GPSLongitudeRef: 'E', GPSLongitude: '120/1 22/1 12/1' } } })
    const put = await A.request('PUT', '/api/me/avatar', { form: avatarForm(gps) }); expectStatus(put, 200)
    expect(/^\/api\/me\/avatar\?v=\d+$/.test(put.data.avatarUrl), JSON.stringify(put.data))
    const img = await A.get('/api/me/avatar', { raw: true }); expectStatus(img, 200)
    const meta = await sharp(img.data).metadata()
    expect(meta.format === 'webp' && meta.width === 256 && meta.height === 256 && !meta.exif, JSON.stringify({ f: meta.format, w: meta.width, h: meta.height, exif: !!meta.exif }))
    expect(img.headers.get('cache-control') === 'private, no-store', img.headers.get('cache-control'))
    expectStatus(await B.get('/api/me/avatar', { raw: true }), 404, 'B gets own (none), never A')
    expectStatus(await B.get(`/api/me/avatar?user=${userA.id}`, { raw: true }), 404, 'query cannot pick A')
    expectStatus(await A.request('PUT', '/api/me/avatar', { form: avatarForm({ data: Buffer.from('not an image'), type: 'image/png', name: 'x.png' }) }), 415, 'fake png')
    return `${img.data.length} bytes`
  })
  await test('D08', '更換頭貼刪除舊檔；移除頭貼刪除檔案並回傳 404', async () => {
    const before = avatarFiles(dataDir)
    expectStatus(await A.request('PUT', '/api/me/avatar', { form: avatarForm(await png()) }), 200, 'replace')
    const after = avatarFiles(dataDir)
    expect(before.length === 1 && after.length === 1 && before[0] !== after[0], `${before} -> ${after}`)
    expectStatus(await A.del('/api/me/avatar'), 200, 'remove')
    expect(avatarFiles(dataDir).length === 0, 'file left behind')
    expectStatus(await A.get('/api/me/avatar', { raw: true }), 404, 'after remove')
    expectStatus(await A.request('PUT', '/api/me/avatar', { form: avatarForm(await png()) }), 200, 'set again for restart test')
  })
  await test('D09', '登出後同一個 Cookie 不能再讀寫探索紀錄', async () => {
    const c = client(main.base)
    await c.post('/api/auth/login', { json: { username: 'traveler_b', password: 'correct horse B' } })
    expectStatus(await c.get('/api/me/travel-state'), 200, 'logged in')
    const stolen = new Map(c.jar)
    await c.post('/api/auth/logout')
    const replay = client(main.base); for (const [k, v] of stolen) replay.jar.set(k, v)
    expectStatus(await replay.get('/api/me/travel-state'), 401, 'GET after logout')
    expectStatus(await replay.put('/api/me/travel-state', { json: { state: STATE_A, revision: 1 } }), 401, 'PUT after logout')
  })
  await test('D10', '過期分頁防護：分頁宣告的帳號與 session 不符時 409，不寫入', async () => {
    const before = (await A.get('/api/me/travel-state')).data.revision
    const stale = await A.put('/api/me/travel-state', { json: { state: STATE_A, revision: before }, headers: { 'x-saunter-account': userB.id } })
    expectStatus(stale, 409, 'mismatch'); expect(stale.data.error.code === 'account_changed', JSON.stringify(stale.data))
    expect((await A.get('/api/me/travel-state')).data.revision === before, 'stale tab wrote')
    expectStatus(await A.get(`/api/pois/${enc(KEY_A)}/photos/mine`, { headers: { 'x-saunter-account': userB.id } }), 409, 'read mine with B hint')
    expectStatus(await guest.get(`/api/pois/${enc(KEY_A)}/photos`, { headers: { 'x-saunter-account': userA.id } }), 409, 'logged out elsewhere')
    expectStatus(await A.get('/api/me/travel-state', { headers: { 'x-saunter-account': userA.id } }), 200, 'matching hint')
    expectStatus(await A.get('/api/auth/me', { headers: { 'x-saunter-account': userB.id } }), 200, 'auth routes exempt')
  })
  await test('Q04', '容量提示門檻：usage 回傳 warnAtBytes（預設上限 90%）', async () => {
    const u = (await A.get('/api/me/photo-usage')).data
    expect(u.warnAtBytes === Math.floor(u.quotaBytes * 0.9), JSON.stringify(u))
    const album = (await A.get('/api/me/photos?limit=1')).data.usage
    expect(album.warnAtBytes === u.warnAtBytes && album.photos >= 1, JSON.stringify(album))
  })

  // ── persistence across restart
  const keep = { pub: pubA.id, cookieA: new Map(A.jar) }
  await test('T12', '重新啟動後端：照片、帳號、session、探索紀錄與頭貼仍然存在', async () => {
    await main.stop()
    main = await server({ dataDir, port: main.port })
    A = client(main.base); for (const [k, v] of keep.cookieA) A.jar.set(k, v)
    B = client(main.base); guest = client(main.base)
    expect((await A.get('/api/auth/me')).data.user?.id === userA.id, 'session lost after restart')
    expect(ids(await mineAt(A, KEY_A)).includes(keep.pub), 'photo row lost')
    expectStatus(await A.get(`/api/photos/${keep.pub}/image?size=full`, { raw: true }), 200, 'image file lost')
    const state = await A.get('/api/me/travel-state')
    expect(state.data.revision === stateRevA && JSON.stringify(state.data.state.favorites) === '["rock","port"]', 'travel state lost')
    expect((await A.get('/api/me/profile')).data.travelerName.startsWith('海風旅人'), 'profile lost')
    expectStatus(await A.get('/api/me/avatar', { raw: true }), 200, 'avatar lost')
    const relog = await B.post('/api/auth/login', { json: { username: 'traveler_b', password: 'correct horse B' } })
    expectStatus(relog, 200, 'B re-login')
  })
  await test('T13', '離開景點後重新進入（重複請求）：結果一致', async () => {
    const first = ids(await publicList(guest, KEY_B)), second = ids(await publicList(guest, KEY_B))
    expect(first.length >= 2 && JSON.stringify(first) === JSON.stringify(second), `${first} vs ${second}`)
    return 'API 層；介面層見 qa-ui'
  })
  await test('T19', '同一景點的穩定鍵：前端 poiKey 與分區無關，舊鍵經 alias 仍可取得', async () => {
    const { poiKey } = await import(pathToFileURL(path.join(root, 'src/features/poiPhotos/poiKey.ts')).href)
    const curated = { id: 'cave', regionId: 'liu-qiu', tileId: '3826-E185000-N2472000', name: '美人洞' }
    const moved = { ...curated, tileId: '3826-E999000-N1000000', name: '美人洞（更新名稱）' }
    expect(poiKey(curated) === 'liu-qiu:cave' && poiKey(moved) === 'liu-qiu:cave', 'curated key depends on tile/name')
    expect(poiKey({ id: KEY_A, regionId: 'other-region', tileId: 'x' }) === KEY_A, 'osm key must ignore region')
    expect(poiKey({ id: 'tea', isDemo: true }) === null && poiKey({ id: 'port' }) === null, 'demo/no-region must be null')
    const before = ids(await publicList(guest, KEY_B))
    const oldKey = 'osm:node:2406735953'
    // Simulate an OSM id change: photos saved under oldKey, then aliased to the new key.
    const old = await A.upload(oldKey, await jpeg(), { visibility: 'public' })
    expectStatus(old, 201)
    execFileSync(process.execPath, [path.join(root, 'server/scripts/poi-alias.mjs'), oldKey, KEY_B, 'test: OSM element merged into curated key'],
      { env: { ...process.env, SAUNTER_DATA_DIR: dataDir }, stdio: 'pipe' })
    const viaNew = ids(await publicList(guest, KEY_B)), viaOld = ids(await publicList(guest, oldKey))
    expect(viaNew.includes(old.data.photo.id) && before.every(id => viaNew.includes(id)), 'photo not moved to new key')
    expect(JSON.stringify(viaOld) === JSON.stringify(viaNew), 'old key does not resolve to new key')
    return 'tileId／名稱變動不影響鍵；alias 後新舊鍵回傳同一組照片'
  })

  // ── backup & restore
  await test('B01', '備份與還原：還原後資料與圖片可用', async () => {
    const backupRoot = tempDir('photos-backup')
    const out = execFileSync(process.execPath, [path.join(root, 'server/scripts/backup.mjs'), backupRoot],
      { env: { ...process.env, SAUNTER_DATA_DIR: dataDir }, encoding: 'utf8' }).trim()
    expect(fs.existsSync(path.join(out, 'saunter.db')) && fs.existsSync(path.join(out, 'manifest.json')), 'backup incomplete')
    const restoredDir = tempDir('photos-restored')
    execFileSync(process.execPath, [path.join(root, 'server/scripts/restore.mjs'), out, '--yes'],
      { env: { ...process.env, SAUNTER_DATA_DIR: restoredDir }, encoding: 'utf8' })
    const restored = await server({ dataDir: restoredDir })
    const c = client(restored.base)
    expectStatus(await c.post('/api/auth/login', { json: { username: 'traveler_a', password: 'correct horse A' } }), 200, 'login on restored')
    expect(ids(await mineAt(c, KEY_A)).includes(keep.pub), 'photo missing after restore')
    expectStatus(await c.get(`/api/photos/${keep.pub}/image?size=full`, { raw: true }), 200, 'image missing after restore')
    await restored.stop()
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'))
    return `${manifest.storageFiles} 個檔案`
  })
  await main.stop()

  // ───────────────────────── limit servers ─────────────────────────
  await test('A09', 'Session 到期後失效（TTL 2 秒）', async () => {
    const s = await server({ dataDir: tempDir('photos-ttl'), env: { SAUNTER_SESSION_TTL_SECONDS: '2' } })
    const c = client(s.base)
    expectStatus(await c.post('/api/auth/register', { json: { username: 'ttl_user', password: 'password123' } }), 201)
    expect((await c.get('/api/auth/me')).data.user, 'not logged in right away')
    await new Promise(r => setTimeout(r, 2600))
    const me = await c.get('/api/auth/me')
    expect(me.data.user === null, 'session survived expiry')
    expect(c.jar.size === 0, 'expired cookie not cleared')
    expectStatus(await c.upload(KEY_A, await jpeg(), {}), 401, 'upload after expiry')
    await s.stop()
  })
  await test('A10', '登入頻率限制：連續失敗後 429（含正確密碼）', async () => {
    const s = await server({ dataDir: tempDir('photos-login'), env: { SAUNTER_LOGIN_MAX_FAILURES_ACCOUNT: '3' } })
    const c = client(s.base)
    await c.post('/api/auth/register', { json: { username: 'locked_user', password: 'password123' } })
    for (let i = 0; i < 3; i++) expectStatus(await c.post('/api/auth/login', { json: { username: 'locked_user', password: 'nope-nope' } }), 401, `fail ${i}`)
    const blocked = await c.post('/api/auth/login', { json: { username: 'locked_user', password: 'password123' } })
    expectStatus(blocked, 429, 'blocked')
    expect(Number(blocked.headers.get('retry-after')) > 0, 'Retry-After missing')
    await s.stop()
  })
  await test('Q02', '上傳頻率限制：每小時上限後 429；刪除不會退回額度', async () => {
    const dir = tempDir('photos-rate')
    const s = await server({ dataDir: dir, env: { SAUNTER_PHOTO_UPLOADS_PER_HOUR: '3' } })
    const c = client(s.base)
    await c.post('/api/auth/register', { json: { username: 'rate_user', password: 'password123' } })
    const made = []
    for (let i = 0; i < 3; i++) { const r = await c.upload(KEY_A, await jpeg({ width: 100, height: 80 }), {}); expectStatus(r, 201, `upload ${i}`); made.push(r.data.photo.id) }
    const fourth = await c.upload(KEY_A, await jpeg({ width: 100, height: 80 }), {})
    expectStatus(fourth, 429, '4th')
    expect(fourth.data.error.code === 'upload_rate_limited' && Number(fourth.headers.get('retry-after')) > 0, 'code/Retry-After')
    await c.del(`/api/photos/${made[0]}`)
    expectStatus(await c.upload(KEY_A, await jpeg({ width: 100, height: 80 }), {}), 429, 'after delete')
    expect(storageFiles(dir).length === 4, `rejected uploads left files: ${storageFiles(dir).length}`)
    await s.stop()
  })
  await test('Q03', '容量上限：超過後 413，拒絕的上傳不留下檔案', async () => {
    const dir = tempDir('photos-quota')
    const s = await server({ dataDir: dir, env: { SAUNTER_PHOTO_USER_QUOTA_BYTES: String(150 * 1024) } })
    const c = client(s.base)
    await c.post('/api/auth/register', { json: { username: 'quota_user', password: 'password123' } })
    let accepted = 0, rejected
    for (let i = 0; i < 12 && !rejected; i++) {
      const r = await c.upload(KEY_A, await jpeg({ width: 320, height: 240 }), {})
      if (r.status === 201) accepted++; else rejected = r
    }
    expect(rejected && accepted > 0, `quota never reached or nothing accepted (${accepted})`)
    expectStatus(rejected, 413, 'quota')
    expect(rejected.data.error.code === 'quota_exceeded', rejected.data.error.code)
    const usage = (await c.get('/api/me/photo-usage')).data
    const disk = storageFiles(dir).reduce((sum, f) => sum + fs.statSync(f).size, 0)
    expect(usage.bytes <= usage.quotaBytes && usage.bytes === disk && storageFiles(dir).length === accepted * 2, `usage ${usage.bytes} disk ${disk} files ${storageFiles(dir).length}`)
    await s.stop()
    return `接受 ${accepted} 張（${usage.bytes} bytes）後拒絕`
  })
  await test('S05', '孤立檔清理：沒有資料列的檔案與失敗刪除紀錄在啟動時清除', async () => {
    const dir = tempDir('photos-orphan')
    const first = await server({ dataDir: dir })
    const c = client(first.base)
    await c.post('/api/auth/register', { json: { username: 'orphan_user', password: 'password123' } })
    const kept = (await c.upload(KEY_A, await jpeg(), {})).data.photo
    await first.stop()
    const stray = path.join(dir, 'storage', 'photos', '00000000-0000-4000-8000-000000000000', 'full.webp')
    fs.mkdirSync(path.dirname(stray), { recursive: true }); fs.writeFileSync(stray, 'orphan')
    const old = new Date(Date.now() - 2 * 3600e3); fs.utimesSync(stray, old, old)
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(path.join(dir, 'saunter.db'))
    const failed = path.join(dir, 'storage', 'photos', '11111111-1111-4111-8111-111111111111', 'thumb.webp')
    fs.mkdirSync(path.dirname(failed), { recursive: true }); fs.writeFileSync(failed, 'x')
    db.prepare("INSERT INTO storage_orphans (storage_key, reason, created_at) VALUES ('photos/11111111-1111-4111-8111-111111111111/thumb.webp', 'delete-failed', ?)").run(new Date().toISOString())
    db.close()
    const second = await server({ dataDir: dir })
    await new Promise(r => setTimeout(r, 500))
    expect(!fs.existsSync(stray) && !fs.existsSync(failed), 'orphans not removed')
    const c2 = client(second.base)
    await c2.post('/api/auth/login', { json: { username: 'orphan_user', password: 'password123' } })
    expectStatus(await c2.get(`/api/photos/${kept.id}/image?size=full`, { raw: true }), 200, 'referenced file removed')
    await second.stop()
  })
  await test('A11', 'CORS：只有設定的來源取得 Allow-Origin＋Credentials', async () => {
    const s = await server({ dataDir: tempDir('photos-cors'), env: { SAUNTER_ALLOWED_ORIGINS: 'https://saunter.example' } })
    const pre = await fetch(`${s.base}/api/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://saunter.example', 'access-control-request-method': 'POST' } })
    expect(pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'https://saunter.example' && pre.headers.get('access-control-allow-credentials') === 'true', `allowed preflight ${pre.status}`)
    const c = client(s.base, { origin: 'https://saunter.example' })
    expectStatus(await c.post('/api/auth/register', { json: { username: 'cors_user', password: 'password123' } }), 201, 'allowed origin write')
    const evil = client(s.base, { origin: 'https://evil.example' })
    expectStatus(await evil.post('/api/auth/register', { json: { username: 'cors_evil', password: 'password123' } }), 403, 'other origin write')
    await s.stop()
  })
  await test('A12', '正式環境：缺少 SESSION_SECRET 拒絕啟動；設定後 Cookie 為 Secure＋__Host-', async () => {
    let refused = false
    try { await startServer({ dataDir: tempDir('photos-prod'), env: { NODE_ENV: 'production', SAUNTER_SESSION_SECRET: '' } }) } catch { refused = true }
    expect(refused, 'production started without secret')
    const s = await server({ dataDir: tempDir('photos-prod2'), env: { NODE_ENV: 'production', SAUNTER_SESSION_SECRET: 'x'.repeat(40), SAUNTER_SERVE_STATIC: 'false' } })
    const c = client(s.base)
    const res = await c.post('/api/auth/register', { json: { username: 'prod_user', password: 'password123' } })
    expectStatus(res, 201)
    const cookie = res.headers.getSetCookie().join(';')
    expect(/^__Host-saunter_sid=/.test(cookie) && /Secure/.test(cookie) && /HttpOnly/.test(cookie), cookie)
    expect(res.headers.get('strict-transport-security'), 'HSTS missing')
    await s.stop()
  })
} finally {
  for (const s of servers) await s.stop().catch(() => {})
}

const pass = results.filter(r => r.status === 'PASS').length
console.log(`\n${pass}/${results.length} passed`)
const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex > 0) fs.writeFileSync(process.argv[jsonIndex + 1], JSON.stringify({ ranAt: new Date().toISOString(), node: process.version, results }, null, 2))
process.exit(pass === results.length ? 0 : 1)
