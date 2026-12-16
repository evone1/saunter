// Phase 04C-C1: captures the dev-only arcade preview (v1 / v2, aerial / street) with Chrome CDP.
// Needs the dev server (SAUNTER_DEV_URL, default 5190) and Chrome CDP (SAUNTER_CDP_PORT, default 9310).
import { openTab, BASE } from '../phase04a/cdp.mjs'
const OUT = 'artifacts/phase04c/04c-c1/shots'
const tab = await openTab({ width: 1280, height: 760 })
const info = []
for (const shot of ['street', 'aerial']) for (const v of ['v1', 'v2']) {
  await tab.send('Page.navigate', { url: `${BASE}scripts/phase04c/arcade-preview/index.html?v=${v}&shot=${shot}` })
  await tab.until('window.__ready===true', 120000)
  await new Promise(r => setTimeout(r, 400))
  info.push(await tab.run('window.__info'))
  await tab.capture(`${OUT}/${shot}-${v}.jpg`)
}
console.log(JSON.stringify(info), 'errors', JSON.stringify(tab.errors))
await tab.close()
