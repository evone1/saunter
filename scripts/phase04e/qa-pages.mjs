// Phase 04E: drives the review and annotation pages in a headless Chrome that has NO network, so no photo is ever loaded.
//   node scripts/phase04e/qa-pages.mjs [screenshot-dir]      needs validation-case.mjs page to have run
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { judgeRow } from './lib/review.mjs'
import { privateDir } from './lib/store.mjs'

const chrome = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(p => fs.existsSync(p)); if (!chrome) throw Error('set CHROME_PATH')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saunter-04e-')), shots = process.argv[2], dir = path.join(privateDir(), 'review')
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${path.join(tmp, 'profile')}`, '--host-resolver-rules=MAP * ~NOTFOUND', '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let failed = 0
const test = async (name, fn) => { try { await fn(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message) } }
try {
  const port = await new Promise((ok, no) => { let s = ''; proc.stderr.on('data', d => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)/); if (m) ok(m[1]) }); proc.on('exit', () => no(Error('Chrome did not start'))) })
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'), ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(), events = [], errors = []; let n = 0
  await new Promise(ok => { ws.onopen = ok })
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const [ok, no] = waiting.get(m.id); m.error ? no(Error(m.error.message)) : ok(m.result) } else { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); for (const e of events.splice(0)) e(m) || events.push(e) } }
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value }
  const open = async file => { const loaded = new Promise(ok => events.push(m => m.method === 'Page.loadEventFired' && (ok(), true))); await send('Page.navigate', { url: pathToFileURL(path.join(dir, file)).href }); await loaded }
  const until = async expression => { for (let i = 0; i < 100; i++) { if (await run(expression)) return; await new Promise(ok => setTimeout(ok, 50)) } throw Error(`never true: ${expression}`) }
  const shot = async name => { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')) }
  const setFile = async (selector, file) => { const { root } = await send('DOM.getDocument'), { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId, files: [file] }) }
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable')
  // Catch exports instead of downloading them.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.saved=[];HTMLAnchorElement.prototype.click=function(){window.saved.push(fetch(this.href).then(r=>r.text()))}` })
  const packs = JSON.parse(fs.readFileSync(path.join(dir, 'candidates.json'), 'utf8'))

  await open('review.html')
  await test('review: all rows listed, nothing judged yet, no online viewer opened', async () => { assert.equal(await run(`document.querySelectorAll('#row option').length`), packs.length); assert.equal(await run(`document.querySelectorAll('#verdict .ok').length`), 0); assert.equal(await run(`document.getElementById('view').getAttribute('src')`), null) })
  const has = id => fs.existsSync(path.join(dir, `../images/mapillary-${id}.jpg`)), remote = packs.findIndex(p => !has(p.images[0].id))
  const choose = k => run(`(() => { const r = document.getElementById('row'); r.value = ${k}; r.dispatchEvent(new Event('change')); document.querySelector('#imgs button').click() })()`)
  if (remote >= 0) await test('review: a photo that is not on disk opens in the official viewer', async () => { await choose(remote); assert.equal(await run(`document.getElementById('view').src`), `https://www.mapillary.com/embed?style=photo&image_key=${packs[remote].images[0].id}`) })
  if (has(packs[0].images[0].id)) await test('review: every downloaded photo of the first row loads from disk with outlines and credit', async () => {
    await choose(0); for (let i = 0; i < packs[0].images.length; i++) { await run(`document.querySelectorAll('#imgs button')[${i}].click()`); await until(`[...document.querySelectorAll('#local img')].length > 0 && [...document.querySelectorAll('#local img')].every(i => i.naturalWidth > 0)`); assert.ok(await run(`document.querySelectorAll('#local polygon').length`) > 0); assert.match(await run(`document.getElementById('credit').textContent`), /CC BY-SA 4\.0/) }
    assert.equal(await run(`document.getElementById('view').getAttribute('src')`), null)
  })
  await choose(0)
  await test('review: answering every question passes the row; the export gives the same verdict', async () => {
    await run(`(() => { const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')) }
      for (let i = 0; i < ${packs[0].images.length}; i++) { document.querySelectorAll('#imgs button')[i].click(); const n = document.querySelectorAll('#form select').length
        for (let k = 0; k < n; k++) { const s = document.querySelectorAll('#form select')[k]; set(s, s.options[1].value) } } })()`)
    const shown = await run(`document.querySelectorAll('#verdict .ok').length`); await run(`document.getElementById('export').click()`)
    const out = JSON.parse(await run(`window.saved.at(-1)`)), v = judgeRow(packs[0], out.rows[packs[0].id]); assert.equal(shown, v.buildings.filter(b => b.ok).length); assert.equal(v.ok, true)
  })
  await test('review: answers survive a reload', async () => { await open('review.html'); assert.ok(await run(`document.querySelectorAll('#verdict .ok').length`) > 0) })

  const photo = path.join(tmp, 'grey.png'), job = path.join(tmp, 'job.json')
  await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#99a' } }).png().toFile(photo)
  fs.writeFileSync(job, JSON.stringify({ images: [{ id: '42', date: '2025-06-15', use: 'fit' }], facades: [{ facadeId: 'osm:way:1#f-0123456789', lengthM: 5, a: [0, 0], b: [5, 0] }] }))
  await open('annotate.html'); await setFile('#job', job); await until(`document.querySelectorAll('#facade option').length === 1`); await setFile('#file', photo); await until(`document.getElementById('c').width > 400`)
  const click = (x, y) => run(`(() => { const c = document.getElementById('c'), r = c.getBoundingClientRect(), z = c.width / 1200; c.dispatchEvent(new MouseEvent('click', { clientX: r.left + ${x} * z, clientY: r.top + ${y} * z })) })()`)
  await test('annotate: a component without an id is refused', async () => { await run(`(() => { const k = document.getElementById('kind'); k.value = 'window'; k.dispatchEvent(new Event('change')) })()`); await click(10, 10); assert.ok(await run(`document.getElementById('msg').textContent.length`) > 0); assert.equal(await run(`document.querySelectorAll('#list li').length`), 0) })
  await test('annotate: marks keep image pixels at any zoom; export holds hash, size and marks', async () => {
    await run(`document.getElementById('comp').value = 'c-window-1'`); for (const p of [[100, 400], [300, 400]]) await click(...p); await run(`document.getElementById('zin').click()`); for (const p of [[300, 200], [100, 200]]) await click(...p)
    await run(`document.getElementById('export').click()`); const a = JSON.parse(await run(`window.saved.at(-1)`)); assert.deepEqual([a.width, a.height, a.imageId], [1200, 900, '42']); assert.match(a.sha256, /^[0-9a-f]{64}$/); assert.equal(a.marks[0].componentId, 'c-window-1')
    for (const [i, p] of [[100, 400], [300, 400], [300, 200], [100, 200]].entries()) for (const k of [0, 1]) assert.ok(Math.abs(a.marks[0].pixels[i][k] - p[k]) < 1.5, JSON.stringify(a.marks[0].pixels))
  }); await shot('annotate')
  // Made-up observation on the grey picture: accept page.
  const obs = ['obs-1', 'obs-2'].map(id => ({ id, imageId: 'img-1', poseId: 'img-1', class: 'window', state: 'present', componentId: 'c-window-1', pixelPolygon: [[100, 400], [300, 400], [300, 200], [100, 200]], facadePolygon: [[1, 4], [2, 4], [2, 5.5], [1, 5.5]] })), acceptPage = path.join(tmp, 'accept.html')
  fs.writeFileSync(acceptPage, fs.readFileSync(new URL('./pages/accept.html', import.meta.url), 'utf8').replace("/*DATA*/{ id: '', observations: [], images: {} }", () => JSON.stringify({ id: 'qa', observations: obs, images: { 'img-1': { file: 'grey.png', width: 1200, height: 900, date: '2025-06-15', credit: 'test' } } })))
  await open(path.relative(dir, acceptPage)); await test('accept: decisions are exported with the reviewer role', async () => { for (const b of ['yes', 'no']) await run(`document.getElementById('${b}').click()`); await run(`document.getElementById('self').click(); document.getElementById('export').click()`); const r = JSON.parse(await run(`window.saved.at(-1)`)); assert.deepEqual(r.reviews, { 'obs-1': 'accepted', 'obs-2': 'rejected' }); assert.equal(r.selfReviewed, true); assert.equal(r.by, 'annotator-1'); await until(`document.querySelector('#fig img').naturalWidth > 0`) }); await shot('accept')
  await test('no script errors', () => assert.deepEqual(errors, [])); ws.close()
} finally { const gone = new Promise(ok => proc.on('exit', ok)); proc.kill(); await gone; try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) } catch { /* Chrome may still hold its profile */ } }
console.log(failed ? `${failed} failed` : 'all page checks passed'); process.exitCode = failed ? 1 : 0
