// Phase 04E: download the individual photos of chosen candidate rows through the official API, with source and licence records.
//   node scripts/phase04e/fetch-images.mjs <row-id> [<row-id> ...]
// Files go to the private store (.data/phase04e/images), never into the repo. Runs only while data-src/phase04e/rights/mapillary.json allows viewing.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { validateRecords } from './lib/gate.mjs'
import { fromMapillary } from './lib/import.mjs'
import { ROOT } from './lib/registry.mjs'
import { privateDir, writeJson } from './lib/store.mjs'
import { loadRecords } from './validate.mjs'

export const MAX_PER_RUN = 60
export const imageFile = id => path.join(privateDir(), `images/mapillary-${id}.jpg`)
/** Address of the original and the contributor's public name, which CC BY-SA asks us to keep for attribution. */
export async function lookUp(id, { token, fetcher = fetch }) {
  if (!/^\d+$/.test(id)) throw Error('image id must be a number')
  const r = await fetcher(`https://graph.mapillary.com/${id}?fields=id,thumb_original_url,creator`, { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw Error(`Mapillary HTTP ${r.status} for image ${id}`)
  const j = await r.json(), url = new URL(j.thumb_original_url); if (url.protocol !== 'https:' || !/(^|\.)(fbcdn\.net|mapillary\.com)$/.test(url.hostname)) throw Error(`unexpected download host ${url.hostname}`)
  return { url: url.href, creator: j.creator?.username ?? null }
}
/** Imported record plus what the downloaded file really is. */
export const withFile = (record, { width, height, sha256, creator, at }) => ({ ...record, retrievedAt: at, ...(creator && { author: creator }), storagePath: `images/mapillary-${record.id.replace('img-mapillary-', '')}.jpg`, spaces: [{ id: 'original', kind: 'original', width, height, sha256 }] })

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = process.argv.slice(2), token = process.env.MAPILLARY_TOKEN?.trim(), rights = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src/phase04e/rights/mapillary.json'), 'utf8'))
  if (!rows.length || !token) { console.error(token ? 'usage: fetch-images.mjs <row-id> ...' : 'MAPILLARY_TOKEN is not set'); process.exit(2) }
  if (rights.status !== 'active' || rights.purposes.view !== 'yes') { console.error('the rights record does not allow viewing'); process.exit(1) }
  const packs = JSON.parse(fs.readFileSync(path.join(privateDir(), 'review/candidates.json'), 'utf8')), chosen = rows.map(id => packs.find(p => p.id === id) ?? (() => { throw Error(`${id} is not a candidate`) })())
  const ids = [...new Map(chosen.flatMap(p => p.images.map(i => [i.id, p.area])))]; if (ids.length > MAX_PER_RUN) throw Error(`${ids.length} images; at most ${MAX_PER_RUN} in one run`)
  const raw = Object.fromEntries([...new Set(chosen.map(p => p.area))].map(a => [a, new Map(JSON.parse(fs.readFileSync(path.join(privateDir(), `raw/mapillary-${a}.json`), 'utf8')).images.map(i => [i.id, i]))]))
  const store = 'records/images.json', stored = new Map(loadRecords(path.join(privateDir(), store)).map(r => [`${r.$type}|${r.id}`, r])); if (stored.get('RightsRecord|rights-mapillary')?.status === 'withdrawn') throw Error('Mapillary images were withdrawn in the private store')
  stored.set('RightsRecord|rights-mapillary', rights); let got = 0, had = 0, bytes = 0
  for (const [id, area] of ids) {
    const key = `EvidenceImage|img-mapillary-${id}`, old = stored.get(key), file = imageFile(id); if (old?.status === 'withdrawn') { console.log(`skip ${id}: withdrawn`); continue }
    if (old?.spaces[0].sha256 && fs.existsSync(file) && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === old.spaces[0].sha256) { had++; continue }
    const { url, creator } = await lookUp(id, { token }), r = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw Error(`download of ${id} failed: HTTP ${r.status}`)
    const data = Buffer.from(await r.arrayBuffer()), m = await sharp(data).metadata(), item = raw[area].get(id), at = new Date().toISOString()
    if (Math.abs(m.width / m.height - item.width / item.height) > .01 || (m.orientation ?? 1) > 1) console.log(`warning ${id}: file is ${m.width}x${m.height} (orientation ${m.orientation ?? 1}), metadata says ${item.width}x${item.height}`)
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); got++; bytes += data.length
    for (const rec of fromMapillary([item], at).records) if (rec.$type === 'EvidenceImage') stored.set(key, withFile({ ...rec, allowsAIProcessing: rights.purposes.aiProcess }, { width: m.width, height: m.height, sha256: createHash('sha256').update(data).digest('hex'), creator, at }))
    writeJson(store, { records: [...stored.values()] })
  }
  const blocked = validateRecords([...stored.values()]).filter(i => i.level === 'block'); for (const i of blocked) console.log(`BLOCK ${i.code} ${i.id}: ${i.message}`)
  console.log(`${got} downloaded (${(bytes / 1e6).toFixed(0)} MB), ${had} already there, ${blocked.length} blocking issue(s)`); process.exitCode = blocked.length ? 1 : 0
}
