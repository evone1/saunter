// Browser QA for POI photo memories and account-bound traveller data: guest
// mode (tab-only record), login, upload, lightbox, edit, visibility, delete,
// account switch and isolation, stale-tab guard, card layout, journal tab,
// pre-account local data left untouched.
// Needs: Vite on SAUNTER_DEV_URL (default http://127.0.0.1:5192/, proxying
// /api to 5191) and Chrome with CDP on SAUNTER_CDP_PORT (default 9312).
// Starts its own backend on 5191 with a temporary data directory.
// Usage: node scripts/poi-photos/qa-ui.mjs [--json out.json]
import fs from 'node:fs'
import path from 'node:path'
process.env.SAUNTER_DEV_URL ??= 'http://127.0.0.1:5192/'
process.env.SAUNTER_CDP_PORT ??= '9312'
const { openTab, BASE, wait } = await import('../phase04a/cdp.mjs')
const { createReporter, expect, jpeg, startServer, tempDir } = await import('./lib.mjs')

const shots = 'artifacts/poi-photos/qa'
const { test, results } = createReporter()
const backend = await startServer({ dataDir: tempDir('photos-ui'), port: Number(process.env.SAUNTER_API_PORT || 5191) })
const files = tempDir('photos-ui-files')
const gpsJpeg = path.join(files, 'harbor-gps.jpg')
fs.writeFileSync(gpsJpeg, (await jpeg({ width: 1200, height: 800, exif: { IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '22/1 20/1 24/1', GPSLongitudeRef: 'E', GPSLongitude: '120/1 22/1 12/1' } } })).data)
const second = path.join(files, 'second.jpg')
fs.writeFileSync(second, (await jpeg({ width: 800, height: 1000 })).data)
const textFile = path.join(files, 'notes.txt')
fs.writeFileSync(textFile, 'not an image')

const CURATED = 'cave', CURATED_KEY = 'liu-qiu:cave'
const t = await openTab({ width: 1440, height: 900 })
// A background headless tab does not advance CSS transitions, which makes screenshots show stale states.
await t.send('Page.bringToFront')
const q = sel => JSON.stringify(sel)
const exists = sel => t.run(`!!document.querySelector(${q(sel)})`)
const text = sel => t.run(`document.querySelector(${q(sel)})?.textContent?.trim()??''`)
const clickText = (sel, label) => t.run(`(()=>{const el=[...document.querySelectorAll(${q(sel)})].find(e=>e.textContent.includes(${q(label)}));if(!el)throw Error('no '+${q(label)});el.click();return true})()`)
async function fill(sel, value) { await t.run(`(()=>{const e=document.querySelector(${q(sel)});e.focus();e.select?.();return true})()`); await t.type(value) }
async function setFile(sel, file) {
  const { root } = await t.send('DOM.getDocument', { depth: -1, pierce: true })
  const { nodeId } = await t.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel })
  if (!nodeId) throw new Error(`no file input ${sel}`)
  await t.send('DOM.setFileInputFiles', { nodeId, files: [file] })
}
const exploration = `(()=>{const s=JSON.parse(localStorage.getItem('saunter.v1')||'{}');const pick=['visited','visitedSegments','poiVisits','completed','completedGridIds','gridCompletedAt','gridRoadVisits','favorites','notes','itineraries','lastDestinationId','poiMarkers'];return JSON.stringify(Object.fromEntries(pick.map(k=>[k,s[k]])))})()`
const localProfile = `new Promise(r=>{const name=localStorage.getItem('saunter.profile.v1');const q=indexedDB.open('saunter-profile',1);q.onupgradeneeded=()=>q.result.createObjectStore('files');q.onsuccess=()=>{const tx=q.result.transaction('files','readonly');const g=tx.objectStore('files').get('avatar');g.onsuccess=()=>{const b=g.result;r(JSON.stringify({name,avatar:b?b.size+':'+b.type:null}));q.result.close()}};q.onerror=()=>r('idb-error')})`
const seed = `(async()=>{const s={schemaVersion:3,visited:['harbor'],visitedSegments:['seg-1'],poiVisits:[{poiId:'port',visitedAt:'2026-12-01T00:00:00.000Z'}],poiDiscovered:{},poiViewed:{},poiMarkers:true,completed:['harbor'],completedGridIds:['3826-E183000-N2469000'],gridCompletedAt:{'3826-E183000-N2469000':'2026-12-10T08:00:00.000Z'},gridRoadVisits:{'3826-E186000-N2472000':{'r1':12.5}},favorites:['rock'],notes:[{poiId:'port',content:'舊筆記',updatedAt:'2026-12-02T00:00:00.000Z'}],itineraries:[{id:'t1',name:'環島',poiIds:['port','rock'],mode:'walking'}],activeTab:'足跡',lastDestinationId:'xiaoliuqiu'};localStorage.setItem('saunter.v1',JSON.stringify(s));localStorage.setItem('saunter.profile.v1',JSON.stringify({name:'本機旅人'}));await new Promise(r=>{const q=indexedDB.open('saunter-profile',1);q.onupgradeneeded=()=>q.result.createObjectStore('files');q.onsuccess=()=>{const tx=q.result.transaction('files','readwrite');tx.objectStore('files').put(new Blob([new Uint8Array(64)],{type:'image/webp'}),'avatar');tx.oncomplete=()=>{q.result.close();r()}}});return true})()`
const GUEST_KEY = 'saunter.guest.state.v1'
const guestRecord = `JSON.parse(sessionStorage.getItem('${GUEST_KEY}')||'null')`
const serverRecord = `fetch('/api/me/travel-state',{credentials:'same-origin'}).then(r=>r.json())`
const cardBox = `(()=>{const c=document.querySelector('.poi-card');const b=c.getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),height:Math.round(b.height),scrolls:c.scrollHeight>c.clientHeight+1,vh:innerHeight}})()`
const imageRequests = kind => t.run(`performance.getEntriesByType('resource').filter(e=>e.name.includes('/image?size=${kind}')).length`)
async function openPoiCard(id) {
  await t.run(`app.poiOpen=false;true`); await wait(200)
  await t.run(`app.openPoi(${q(id)});true`)
  await t.until(`!!document.querySelector('.poi-photos')`, 8000)
  await t.until(`!document.querySelector('.poi-photos .is-loading')`, 8000)
}
async function logoutViaMenu() {
  await t.until(`!document.querySelector('.veil,.drawer-backdrop')`, 4000)
  const r = await t.click('.profile-entry .avatar')
  try { await t.until(`!!document.querySelector('.profile-menu')`, 2000) } catch {
    const hit = await t.run(`(()=>{const e=document.elementFromPoint(${r.x + r.width / 2},${r.y + r.height / 2});return e?.className+'|'+e?.tagName})()`)
    throw new Error(`profile menu did not open; click landed on ${hit}`)
  }
  const label = await t.run(`[...document.querySelectorAll('.profile-menu-item')].at(-1).textContent.trim()`)
  if (label !== '登出') throw new Error(`logout item reads "${label}"`)
  await clickText('.profile-menu-item', '登出'); await t.until(`!app.auth.user`, 5000); await wait(300)
}

let baseline, profileBaseline, photoA
try {
  await t.navigate(BASE); await t.run(seed); await t.navigate(BASE); await wait(1500)
  // Screenshots show final states: headless tabs may not advance CSS transitions (test tab only).
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important}';document.head.append(s)})` })
  await t.navigate(BASE); await wait(1000)
  baseline = await t.run(exploration)
  profileBaseline = await t.run(localProfile)

  await test('U01', '訪客模式：網站正常載入、未登入、個人選單提供登入入口', async () => {
    await t.until(`app.auth.ready`, 8000)
    expect(await t.run(`app.auth.user===null&&app.auth.online`), 'guest state')
    await t.click('.profile-entry .avatar'); await wait(250)
    const label = await t.run(`[...document.querySelectorAll('.profile-menu-item')].map(b=>b.textContent.trim()).join('|')`)
    await t.key('Escape')
    expect(label.includes('登入／註冊'), label)
  })
  await test('G01', '訪客：不讀取舊的本機紀錄；「上次造訪」只存在這個分頁，重新整理後保留', async () => {
    expect(!(await exists('.last-visit-card')), 'legacy localStorage record shown to guest')
    expect(await t.run(`app.state.favorites.length===0&&!app.state.lastDestinationId`), 'guest record not empty')
    await t.run(`app.enterIsland();true`); await wait(800); await t.run(`app.enterWorld();true`); await wait(600)
    expect(await exists('.last-visit-card'), 'last visit not shown after exploring')
    await t.run(`app.toggleFavorite('rock');true`); await wait(300)
    await t.run(`app.profile.save({name:'訪客小海'}).then(()=>1)`)
    const saved = await t.run(guestRecord)
    expect(saved?.lastDestinationId === 'xiaoliuqiu' && saved.favorites.includes('rock'), JSON.stringify(saved)?.slice(0, 200))
    await t.navigate(BASE); await t.until(`app.auth.ready`, 8000); await wait(600)
    expect(await exists('.last-visit-card') && await t.run(`app.state.favorites.includes('rock')&&app.profile.displayName==='訪客小海'`), 'not kept on reload')
    await t.capture(`${shots}/13-guest-last-visit.png`)
  })
  await test('G02', '訪客：關閉分頁後重新開啟（新分頁）不保留；舊的 localStorage 紀錄仍未改動', async () => {
    const t2 = await openTab({ width: 1440, height: 900 })
    try {
      await t2.send('Page.bringToFront'); await t2.navigate(BASE); await t2.until(`app.auth.ready`, 8000); await wait(600)
      const fresh = await t2.run(`({card:!!document.querySelector('.last-visit-card'),fav:app.state.favorites.length,name:app.profile.displayName,record:sessionStorage.getItem('${GUEST_KEY}')})`)
      expect(!fresh.card && fresh.fav === 0 && fresh.name === '旅人' && !fresh.record, JSON.stringify(fresh))
    } finally { await t2.close(); await t.send('Page.bringToFront') }
    expect(await t.run(exploration) === baseline, 'legacy record changed')
  })
  await test('U02/T15', '訪客開啟景點：公開照片空狀態、我的旅行記憶顯示引導（照片只在開卡時才請求）', async () => {
    const before = await t.run(`performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/pois/')).length`)
    expect(before === 0, `photo API called before any POI opened (${before})`)
    await openPoiCard(CURATED)
    const empty = await text('.poi-photos .photo-empty')
    expect(empty.includes('這裡還沒有旅人留下的照片'), empty)
    const calls = await t.run(`performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/pois/')).map(e=>decodeURIComponent(e.name))`)
    expect(calls.length >= 1 && calls.every(u => u.includes(CURATED_KEY)) && !calls.some(u => u.includes('/mine')), JSON.stringify(calls))
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(200)
    expect((await text('.poi-photos .photo-empty')).includes('登入後'), 'guest guidance')
    await t.capture(`${shots}/01-guest-empty.png`)
    return calls.join(', ')
  })
  await test('U03/T16', '訪客按「留下一張旅行記憶」：要求登入', async () => {
    await t.click('.photo-add'); await t.until(`!!document.querySelector('.account-dialog')`, 3000)
    expect((await text('.account-reason')).includes('登入'), 'reason')
    expect(await t.run(`sc?.props?.poiPaused??true`), 'scene not paused under dialog')
    await t.capture(`${shots}/02-account-dialog.png`)
  })
  await test('U04', '註冊 A 後直接進入上傳流程', async () => {
    await clickText('.account-switch button', '註冊'); await wait(150)
    await fill('.account-form input[name=username]', 'ui_traveler_a')
    await fill('.account-form input[name=displayName]', '海風旅人')
    await fill('.account-form input[name=password]', 'ui-password-a')
    await t.click('.account-form button[type=submit]')
    await t.until(`app.auth.user?.username==='ui_traveler_a'`, 8000)
    await t.until(`!!document.querySelector('.photo-upload')`, 3000)
  })
  await test('U05/T10', '上傳介面：不支援的檔案在前端被擋下並提示', async () => {
    await setFile('.photo-upload input[type=file]', textFile); await wait(300)
    expect((await text('.photo-upload .profile-error')).includes('JPEG'), await text('.photo-upload .profile-error'))
    expect(await t.run(`document.querySelector('.photo-upload button[type=submit]').disabled`), 'submit enabled')
  })
  await test('U06/T01', '上傳公開照片：預覽、描述、日期、公開；成功後出現在兩個分頁', async () => {
    await setFile('.photo-upload input[type=file]', gpsJpeg)
    await t.until(`document.querySelector('.photo-drop img')?.naturalWidth>0`, 5000)
    await t.run(`(()=>{const d=document.querySelector('.photo-upload input[type=date]');d.value='2026-08-02';d.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
    await fill('.photo-upload textarea', '傍晚的岩洞，潮水剛退。<b>不是 HTML</b>')
    await t.run(`document.querySelector('.photo-visibility input[value=public]').click();true`); await wait(400)
    expect(await t.run(`document.querySelector('.photo-visibility label.selected input')?.value`) === 'public', 'public card not highlighted')
    await t.capture(`${shots}/03-upload-form.png`)
    await t.click('.photo-upload button[type=submit]')
    await t.until(`!!document.querySelector('.photo-upload-done')`, 15000)
    await t.capture(`${shots}/04-upload-done.png`)
    await t.until(`!document.querySelector('.photo-upload')`, 4000)
    const mine = await t.run(`app.auth.user&&[...document.querySelectorAll('.poi-photos .photo-thumb')].length`)
    expect(mine === 1 && await exists('.poi-photos .photo-badge.public'), `mine tab ${mine}`)
    await clickText('.poi-photos-tabs button', '旅人的視角'); await wait(200)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 1, 'public tab')
    await t.until(`document.querySelector('.poi-photos .photo-thumb img')?.naturalWidth>0`, 5000)
    expect(await imageRequests('full') === 0, 'full image requested before opening lightbox')
    await t.capture(`${shots}/05-card-public.png`)
  })
  await test('U07', '放大瀏覽：此時才載入大圖；描述以純文字顯示', async () => {
    await t.click('.poi-photos .photo-thumb')
    await t.until(`document.querySelector('.photo-lightbox-figure img')?.naturalWidth>0`, 8000)
    expect(await imageRequests('full') === 1, 'full image count')
    const desc = await t.run(`(()=>{const p=document.querySelector('.photo-description');return {text:p.textContent,html:p.innerHTML,bold:!!p.querySelector('b')}})()`)
    expect(desc.text.includes('<b>不是 HTML</b>') && !desc.bold, JSON.stringify(desc))
    expect((await text('.photo-meta')).includes('2026 年 8 月 2 日'), await text('.photo-meta'))
    await t.capture(`${shots}/06-lightbox.png`)
  })
  await test('U08', '照片管理：編輯描述與日期、公開改私人', async () => {
    await clickText('.photo-actions button', '編輯'); await wait(150)
    await fill('.photo-lightbox-info textarea', '改過的心得')
    await clickText('.photo-actions button', '保存'); await t.until(`document.querySelector('.photo-description')?.textContent==='改過的心得'`, 5000)
    await clickText('.photo-actions button', '改為私人')
    // The photo leaves the public list it was opened from, so the viewer closes.
    await t.until(`!document.querySelector('.photo-lightbox')`, 5000)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 0, 'still in public tab')
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(200)
    expect(await exists('.poi-photos .photo-badge.private'), 'lock badge')
    photoA = await t.run(`app.auth.user&&document.querySelector('.poi-photos .photo-thumb img').getAttribute('src')`)
    await t.capture(`${shots}/07-card-mine-private.png`)
  })
  await test('U09', '刪除需確認，刪除後列表更新', async () => {
    await t.click('.photo-add'); await t.until(`!!document.querySelector('.photo-upload')`, 3000)
    await setFile('.photo-upload input[type=file]', second)
    await t.until(`document.querySelector('.photo-drop img')?.naturalWidth>0`, 5000)
    await t.click('.photo-upload button[type=submit]'); await t.until(`!document.querySelector('.photo-upload')`, 15000)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 2, 'two photos')
    await t.click('.poi-photos .photo-thumb'); await t.until(`!!document.querySelector('.photo-lightbox')`, 3000)
    await clickText('.photo-actions button', '刪除'); await wait(150)
    expect((await text('.photo-confirm')).includes('無法復原'), 'confirm')
    await t.capture(`${shots}/08-delete-confirm.png`)
    await clickText('.photo-actions button', '保留'); await wait(150)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 2, 'kept')
    await clickText('.photo-actions button', '刪除'); await wait(100)
    await clickText('.photo-actions button', '刪除照片')
    await t.until(`document.querySelectorAll('.poi-photos .photo-thumb').length===1`, 5000)
    await t.key('Escape'); await wait(200)
  })
  await test('C01', '景點卡片：不超出視窗、無垂直捲軸；＋圖示；單排固定高度縮圖可橫向切換並開啟完整相簿；筆記預設收合', async () => {
    for (let i = 0; i < 4; i++) {
      await t.run(`(async()=>{const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle='hsl(${i * 70},40%,60%)';x.fillRect(0,0,400,300);const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));const f=new FormData();f.append('file',b,'x.jpg');await fetch('/api/pois/${encodeURIComponent(CURATED_KEY)}/photos',{method:'POST',body:f,headers:{'X-Saunter-Request':'1'}});return 1})()`)
    }
    await t.run(`app.poiOpen=false;true`); await wait(200); await openPoiCard(CURATED)
    // Uploaded outside the UI: refetch like a later visit would (lists are cached for 60 s).
    await t.run(`(()=>{document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('poiPhotos').open('${CURATED_KEY}',true);return true})()`)
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await t.until(`document.querySelectorAll('.poi-photos .photo-thumb').length===5`, 5000); await wait(300)
    const box = await t.run(cardBox)
    const strip = await t.run(`(()=>{const s=document.querySelector('.photo-strip');const tops=new Set([...s.querySelectorAll('.photo-thumb')].map(e=>Math.round(e.getBoundingClientRect().top)));return {h:s.getBoundingClientRect().height,rows:tops.size,overflow:s.scrollWidth>s.clientWidth,next:!!document.querySelector('.photo-strip-nav.is-forward:not([style*="none"])')}})()`)
    const ui = await t.run(`({plus:document.querySelector('.photo-add').textContent.trim()===''&&!!document.querySelector('.photo-add svg'),noteCollapsed:!document.querySelector('.poi-note textarea')&&!!document.querySelector('.poi-note-preview'),trip:document.querySelector('.poi-trip').getBoundingClientRect().height})`)
    expect(!box.scrolls && box.top >= 0 && box.bottom <= box.vh, JSON.stringify(box))
    expect(strip.h <= 80 && strip.rows === 1 && strip.overflow && strip.next, JSON.stringify(strip))
    expect(ui.plus && ui.noteCollapsed && ui.trip < 50, JSON.stringify(ui))
    await t.capture(`${shots}/16-card-strip.png`)
    await t.click('.photo-strip-nav.is-forward'); await wait(500)
    expect(await t.run(`document.querySelector('.photo-strip').scrollLeft>0`), 'strip did not scroll')
    await t.run(`document.querySelector('.photo-strip').scrollLeft=9999;true`); await wait(200)
    await t.click('.photo-album-open'); await t.until(`!!document.querySelector('.photo-album')`, 3000)
    expect(await t.run(`document.querySelectorAll('.photo-album-thumb').length`) === 5, 'album count')
    await t.capture(`${shots}/17-album.png`)
    await t.click('.photo-album-thumb'); await t.until(`document.querySelector('.photo-lightbox-figure img')?.naturalWidth>0`, 8000)
    await t.key('Escape'); await wait(200); await t.key('Escape'); await t.until(`!document.querySelector('.photo-album')`, 3000)
    await t.click('.poi-note-preview'); await t.until(`document.activeElement?.tagName==='TEXTAREA'`, 2000)
    await t.type('卡片裡的筆記'); await clickText('.poi-note-actions button', '保存筆記'); await wait(200)
    expect(!(await exists('.poi-note textarea')) && (await text('.poi-note-preview')).includes('卡片裡的筆記'), 'note not saved/collapsed')
    // Back to the one-photo state the following steps expect.
    for (const p of (await t.run(`fetch('/api/pois/${encodeURIComponent(CURATED_KEY)}/photos/mine').then(r=>r.json()).then(d=>d.items.map(i=>i.id))`)).slice(0, 4)) await t.run(`fetch('/api/photos/${p}',{method:'DELETE',headers:{'X-Saunter-Request':'1'}}).then(r=>r.status)`)
    await t.run(`app.poiOpen=false;true`); await wait(200)
    await t.run(`(()=>{document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('poiPhotos').open('${CURATED_KEY}',true);return true})()`); await wait(300)
    return `card ${box.height}px (top ${box.top}, viewport ${box.vh})，縮圖列 ${strip.h}px 單排`
  })
  await test('U10/T13', '關閉景點後重新進入：照片仍在、狀態正確', async () => {
    await t.run(`app.poiOpen=false;true`); await wait(300)
    expect(!(await t.run(`sc?.props?.poiPaused`)), 'scene still paused after closing')
    await openPoiCard(CURATED)
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(300)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 1, 'mine after reopen')
  })
  await test('U11/T12', '重新整理頁面：登入狀態與照片仍在', async () => {
    await t.navigate(BASE); await t.until(`app.auth.ready`, 8000)
    expect(await t.run(`app.auth.user?.username`) === 'ui_traveler_a', 'session lost on reload')
    await openPoiCard(CURATED)
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(300)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 1, 'photo lost on reload')
  })
  await test('L01', '登入：探索紀錄與帳號綁定（不自動帶入訪客紀錄），重新整理後恢復', async () => {
    await t.run(`app.poiOpen=false;true`); await wait(200)
    expect(await t.run(`!app.state.favorites.includes('rock')`), 'guest favourite was bound to the account')
    await t.run(`app.toggleFavorite('cave');app.enterIsland();true`); await wait(800); await t.run(`app.enterWorld();true`)
    await t.run(`app.profile.save({name:'阿海'}).then(()=>1)`)
    await t.until(`fetch('/api/me/travel-state').then(r=>r.json()).then(d=>d.state&&d.state.favorites.includes('cave')&&d.state.lastDestinationId==='xiaoliuqiu')`, 6000)
    const server = await t.run(serverRecord)
    expect(JSON.stringify(server.state.favorites) === '["cave"]', JSON.stringify(server.state.favorites))
    expect((await t.run(guestRecord)).favorites.includes('rock'), 'guest tab record changed by login')
    await t.navigate(BASE); await t.until(`app.auth.ready&&app.travel.status==='idle'&&app.state.favorites.includes('cave')`, 8000); await wait(400)
    expect(await exists('.last-visit-card') && await t.run(`app.profile.displayName==='阿海'`), 'not restored after reload')
    return `revision ${server.revision}`
  })
  await test('U12', '旅行冊：無頭像列與頁尾；「旅行照片」依地區與景點分類可展開收合、只顯示照片數量、可回到景點', async () => {
    await t.run(`app.poiOpen=false;app.journal=true;true`); await wait(400)
    await clickText('.journal-tabs button', '旅行照片')
    await t.until(`!!document.querySelector('.journal-photos .place-group-toggle')`, 5000)
    const chrome = await t.run(`({owner:!!document.querySelector('.journal-owner'),footer:!!document.querySelector('.journal-drawer>footer'),usage:document.querySelector('.journal-photos').textContent.includes('已使用'),count:document.querySelector('.journal-photos .section-heading i')?.textContent.trim()})`)
    expect(!chrome.owner && !chrome.footer && !chrome.usage && chrome.count === '1 PHOTOS', JSON.stringify(chrome))
    expect(await t.run(`getComputedStyle(document.querySelector('.journal-photos .journal-place-body')).display==='none'`), 'region open by default')
    await t.click('.journal-photos .place-group-toggle'); await wait(200)
    const region = await t.run(`({label:document.querySelector('.journal-photos .place-group-toggle span').textContent,sign:document.querySelector('.journal-photos .place-group-toggle b').textContent,expanded:document.querySelector('.journal-photos .place-group-toggle').getAttribute('aria-expanded')})`)
    expect(region.label === '小琉球' && region.sign === '-' && region.expanded === 'true', JSON.stringify(region))
    await t.click('.journal-photo-poi-toggle'); await wait(300)
    const info = await t.run(`({poi:document.querySelector('.journal-photo-poi b')?.textContent,n:document.querySelectorAll('.journal-photo-thumb').length})`)
    expect(info.poi === '美人洞' && info.n === 1, JSON.stringify(info))
    // Same classes as 拾起的風景: the toggle's font, size and spacing are identical.
    const style = sel => `(()=>{const e=document.querySelector(${q(sel)});const c=getComputedStyle(e);return [c.fontFamily,c.fontSize,c.paddingTop,c.borderBottomWidth,c.borderBottomColor].join('|')})()`
    const photoToggle = await t.run(style('.journal-photos .place-group-toggle'))
    await t.capture(`${shots}/09-journal-photos.png`)
    await t.run(`app.state.activeTab='收藏';true`); await wait(300)
    const favToggle = await t.run(style('.journal-content .place-group-toggle'))
    expect(photoToggle === favToggle, `${photoToggle} vs ${favToggle}`)
    await t.capture(`${shots}/14-journal-favorites.png`)
    await clickText('.journal-tabs button', '旅行照片'); await t.until(`!!document.querySelector('.journal-photos .place-group-toggle')`, 3000)
    await t.click('.journal-photos .place-group-toggle'); await wait(200)
    await t.click('.journal-photo-poi>button:last-child')
    await t.until(`app.poiOpen&&app.selected==='cave'&&!app.journal`, 4000)
    return JSON.stringify(info)
  })
  await test('U13', '登出後：私人照片從畫面與記憶體清除，私人圖片網址無法再取得', async () => {
    await t.run(`app.poiOpen=false;true`); await wait(300)
    await logoutViaMenu()
    const after = await t.run(`({fav:[...app.state.favorites],name:app.profile.displayName,avatar:app.profile.avatarUrl})`)
    expect(!after.fav.includes('cave') && after.fav.includes('rock') && after.name === '訪客小海', `after logout ${JSON.stringify(after)}`)
    await openPoiCard(CURATED)
    const leaked = await t.run(`[...document.querySelectorAll('img')].some(i=>i.getAttribute('src')===${q(photoA)})`)
    expect(!leaked, 'private image still in DOM')
    const status = await t.run(`fetch(${q(photoA)},{credentials:'same-origin'}).then(r=>r.status)`)
    expect(status === 404, `private image after logout: ${status}`)
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(200)
    expect((await text('.poi-photos .photo-empty')).includes('登入後'), 'mine tab not reset')
  })
  await test('U14', '換成帳號 B：看不到 A 的私人照片；A 改公開後 B 看得到（含旅人名稱）', async () => {
    await t.run(`app.auth.openDialog('register');true`); await t.until(`!!document.querySelector('.account-dialog')`, 3000)
    await clickText('.account-switch button', '註冊'); await wait(100)
    await fill('.account-form input[name=username]', 'ui_traveler_b')
    await fill('.account-form input[name=password]', 'ui-password-b')
    await t.click('.account-form button[type=submit]'); await t.until(`app.auth.user?.username==='ui_traveler_b'`, 8000)
    await t.until(`app.travel.status==='idle'`, 5000)
    const b = await t.run(`({fav:app.state.favorites.length,last:!!app.state.lastDestinationId,name:app.profile.displayName,avatar:app.profile.avatarUrl})`)
    expect(b.fav === 0 && !b.last && b.name === 'ui_traveler_b' && !b.avatar, `B sees ${JSON.stringify(b)}`)
    await openPoiCard(CURATED)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 0, 'B sees A private photo')
    await clickText('.poi-photos-tabs button', '我的旅行記憶'); await wait(300)
    expect(await t.run(`document.querySelectorAll('.poi-photos .photo-thumb').length`) === 0, 'B mine shows A photo')
    // A publishes from another session (API), B reopens the card.
    const { client } = await import('./lib.mjs')
    const a = client(backend.base)
    await a.post('/api/auth/login', { json: { username: 'ui_traveler_a', password: 'ui-password-a' } })
    const mine = await a.get(`/api/pois/${encodeURIComponent(CURATED_KEY)}/photos/mine`)
    await a.patch(`/api/photos/${mine.data.items[0].id}`, { json: { visibility: 'public' } })
    await t.run(`app.poiOpen=false;true`); await wait(200)
    await t.run(`app.openPoi('cave');true`); await t.until(`!!document.querySelector('.poi-photos')`, 4000)
    await t.run(`document.querySelectorAll('.poi-photos-tabs button')[0].click();true`)
    // Cached list is fresh for 60 s; the store refetches on account change and when stale. Force like a later visit would.
    await t.run(`(()=>{const s=document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('poiPhotos');s.open('${CURATED_KEY}',true);return true})()`)
    await t.until(`document.querySelectorAll('.poi-photos .photo-thumb').length===1`, 5000)
    await t.click('.poi-photos .photo-thumb'); await t.until(`document.querySelector('.photo-lightbox-figure img')?.naturalWidth>0`, 8000)
    const owner = await text('.photo-owner')
    expect(owner === '海風旅人' && !(await exists('.photo-lightbox .photo-actions')), `owner ${owner}`)
    await t.capture(`${shots}/10-b-sees-a-public.png`)
    await t.key('Escape'); await wait(200)
  })
  await test('L02', 'A 在新分頁重新登入：恢復 A 的收藏、上次造訪與旅人名稱', async () => {
    const t2 = await openTab({ width: 1440, height: 900 })
    try {
      await t2.send('Page.bringToFront'); await t2.navigate(BASE); await t2.until(`app.auth.ready`, 8000)
      // Shares the cookie with tab 1, so it starts as B; log in as A like a returning traveller would.
      await t2.run(`app.auth.login('ui_traveler_a','ui-password-a').then(()=>1)`)
      await t2.until(`app.auth.user?.username==='ui_traveler_a'&&app.travel.status==='idle'&&app.state.favorites.includes('cave')`, 8000); await wait(500)
      const a = await t2.run(`({fav:[...app.state.favorites],card:!!document.querySelector('.last-visit-card'),name:app.profile.displayName})`)
      expect(a.card && a.name === '阿海' && !a.fav.includes('rock'), JSON.stringify(a))
      await t2.capture(`${shots}/15-relogin-restored.png`)
    } finally { await t2.close() } // tab 1 is brought back in L03, after its stale write
  })
  await test('L03', '過期分頁：分頁 1 仍顯示 B 時寫入被拒（409），自動改成目前帳號 A，A 的紀錄不受影響', async () => {
    // Two protections; whichever fires first: the visibility re-check (tab 1 already follows A) or the 409 on a stale write.
    const path = await t.run(`app.auth.user?.username`) === 'ui_traveler_b' ? '409 account_changed' : '回到分頁時重新確認登入狀態'
    await t.run(`app.toggleFavorite('port');true`)
    await t.until(`app.auth.user?.username==='ui_traveler_a'&&app.travel.status==='idle'`, 8000); await wait(500)
    const server = await t.run(serverRecord)
    if (path.startsWith('409')) expect(JSON.stringify(server.state.favorites) === '["cave"]', `A record changed: ${JSON.stringify(server.state.favorites)}`)
    const shown = await t.run(`JSON.stringify(app.state.favorites)`)
    await t.send('Page.bringToFront')
    if (path.startsWith('409')) expect(shown === '["cave"]', `tab shows stale record ${shown}`)
    else {
      // Already A: the toggle is A's own edit; undo it so later steps see A's original record.
      await t.run(`app.toggleFavorite('port');true`)
      await t.until(`fetch('/api/me/travel-state').then(r=>r.json()).then(d=>JSON.stringify(d.state.favorites)==='["cave"]')`, 8000)
    }
    return `觸發路徑：${path}`
  })
  await test('U15/T18', '開關照片介面不影響場景狀態與既有功能（場景暫停只在介面開啟期間）', async () => {
    await t.run(`app.poiOpen=false;true`); await wait(300)
    const paused = await t.run(`sc?.props?.poiPaused`)
    await t.run(`app.journal=true;true`); await wait(200)
    const journalPaused = await t.run(`sc?.props?.poiPaused`)
    await t.run(`app.journal=false;true`); await wait(200)
    expect(paused === false && journalPaused === true && (await t.run(`sc?.props?.poiPaused`)) === false, `paused ${paused}/${journalPaused}`)
    const errs = t.errors.filter(e => !/404/.test(e.text || ''))
    expect(errs.length === 0, JSON.stringify(errs).slice(0, 400))
    return '角色移動按鍵另以既有回歸腳本驗證'
  })
  await test('U16', '本機資料不受影響：探索進度、收藏、筆記、旅程、頭貼與名稱', async () => {
    const after = await t.run(exploration), profileAfter = await t.run(localProfile)
    expect(after === baseline, `exploration changed:\n${baseline}\n${after}`)
    expect(profileAfter === profileBaseline && profileAfter.includes('本機旅人') && profileAfter.includes('64:image/webp'), `profile changed ${profileBaseline} -> ${profileAfter}`)
    return '比對 saunter.v1 探索欄位、saunter.profile.v1 與 IndexedDB 頭貼'
  })
  await test('U17', '窄螢幕（390×844）版面', async () => {
    await t.size(390, 844, true, true); await wait(400)
    await openPoiCard(CURATED)
    await t.run(`document.querySelector('.poi-photos').scrollIntoView({block:'center'});true`); await wait(200)
    const overflow = await t.run(`(()=>{const r=document.querySelector('.poi-photos').getBoundingClientRect();return r.right>innerWidth+1||r.left<-1})()`)
    await t.capture(`${shots}/11-mobile-card.png`)
    await t.run(`app.poiOpen=false;app.journal=true;true`); await wait(400)
    await clickText('.journal-tabs button', '旅行照片'); await wait(400)
    const tabsOverflow = await t.run(`(()=>{const n=document.querySelector('.journal-tabs');return n.scrollWidth>n.clientWidth+1})()`)
    await t.capture(`${shots}/12-mobile-journal.png`)
    await t.size(1440, 900)
    expect(!overflow, 'photo section overflows')
    return tabsOverflow ? '旅行冊頁籤列在 390 px 需要橫向捲動（見已知限制）' : '無溢出'
  })
} finally {
  await t.close()
  await backend.stop()
}
const pass = results.filter(r => r.status === 'PASS').length
console.log(`\n${pass}/${results.length} passed`)
const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex > 0) fs.writeFileSync(process.argv[jsonIndex + 1], JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2))
process.exit(pass === results.length ? 0 : 1)
