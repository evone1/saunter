// Phase 04E: import image metadata into the private evidence store. Never downloads or copies an image.
//   node scripts/phase04e/import-images.mjs --mapillary <saved.json> [--ids id,id | --building osm:way:123 [--radius 40]] [--dry-run]
//   node scripts/phase04e/import-images.mjs --manifest <manifest.json> [--dry-run]       local files you hold the rights to; paths relative to the manifest
//   node scripts/phase04e/import-images.mjs --withdraw rights-id,img-id [--dry-run]      mark withdrawn and list what must be rebuilt
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { traceWithdrawal, validateRecords } from './lib/gate.mjs'
import { fromManifest, fromMapillary, mergeRecords, withdraw } from './lib/import.mjs'
import { wgs84ToTwd97 } from './lib/geometry.mjs'
import { loadRegistry } from './lib/registry.mjs'
import { privateDir, writeJson } from './lib/store.mjs'
import { loadRecords } from './validate.mjs'

const arg = n => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined }, dry = process.argv.includes('--dry-run'), now = new Date().toISOString()
const store = 'records/images.json', stored = loadRecords(path.join(privateDir(), store)), registry = loadRegistry()
const save = records => { if (!dry) writeJson(store, { records }); console.log(dry ? 'dry run: nothing written' : `written to the private store (${store})`) }
if (arg('withdraw')) {
  const ids = arg('withdraw').split(','), what = { rightsIds: ids.filter(i => stored.some(r => r.$type === 'RightsRecord' && r.id === i)), imageIds: ids.filter(i => !stored.some(r => r.$type === 'RightsRecord' && r.id === i)) }
  const next = withdraw(stored, what, now), all = loadRecords(path.join(privateDir(), 'records')), t = traceWithdrawal(all, what)
  console.log(`images ${t.images.length}, poses ${t.poses.length}, observations ${t.observations.length}, claims ${t.claims.length}\nbuildings to review: ${t.buildings.join(', ') || 'none'}\nchunks to rebuild: ${t.chunks.join(', ') || 'none'}`); save(next)
} else {
  let result
  if (arg('mapillary')) {
    const raw = JSON.parse(fs.readFileSync(arg('mapillary'), 'utf8')); let items = raw.images ?? raw.data
    if (arg('ids')) { const ids = new Set(arg('ids').split(',')); items = items.filter(i => ids.has(i.id)) }
    if (arg('building')) { const f = registry.get(arg('building')), R = Number(arg('radius') ?? 40); if (!f) throw Error(`${arg('building')} is not in the registry`); items = items.filter(i => { const p = wgs84ToTwd97(...(i.computed_geometry ?? i.geometry).coordinates); return f.ring.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= R) }) }
    result = fromMapillary(items, raw.retrievedAt ?? now)
  } else if (arg('manifest')) {
    const { default: sharp } = await import('sharp'), file = path.resolve(arg('manifest')), dir = path.dirname(file)
    result = await fromManifest(JSON.parse(fs.readFileSync(file, 'utf8')), now, async name => { const data = fs.readFileSync(path.resolve(dir, name)), m = await sharp(data).metadata(); return { width: m.width, height: m.height, sha256: createHash('sha256').update(data).digest('hex'), rotated: (m.orientation ?? 1) > 1, hasGps: !!m.exif?.includes(Buffer.from([0x88, 0x25])) || !!m.exif?.includes(Buffer.from([0x25, 0x88])) } })
  } else { console.error('usage: --mapillary file | --manifest file | --withdraw ids'); process.exit(2) }
  const { records, added, kept } = mergeRecords(stored, result.records), issues = validateRecords(records, { registry }), blocked = issues.filter(i => i.level === 'block')
  for (const n of result.notes.slice(0, 20)) console.log('note ', n); if (result.notes.length > 20) console.log(`... ${result.notes.length - 20} more notes`)
  for (const i of blocked) console.log(`BLOCK ${i.code}  ${i.id}: ${i.message}`)
  console.log(`${added} added, ${kept} already stored and left unchanged, ${blocked.length} blocking issue(s)`)
  if (blocked.length) { console.log('nothing written'); process.exitCode = 1 } else save(records)
}
