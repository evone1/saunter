// Phase 04E (U-18): data side of the validation case. Never downloads an image.
//   node scripts/phase04e/validation-case.mjs page                                     write the private review page (.data/phase04e/review/)
//   ... judge <judgements.json>                        apply the pass rule to exported judgements
//   ... features <row-id>                              footprints, facade ids, OSM attributes -> data-src/phase04e/validation/<row-id>.json
//   ... job <row-id> <judgements.json>                 private job file for annotate.html; one pass is held out
//   ... convert <row-id> <annotation.json ...>         annotations -> private observations and structures, all pending review, and the page to review them
//   ... accept <row-id> <reviews.json>                 reviews -> E4 where every observation behind a value was accepted
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { chunkIdFor } from '../phase04c/export-chunks.mjs'
import { applyReviews, fromAnnotation, fuseStructure } from './lib/annotate.mjs'
import { validateRecords } from './lib/gate.mjs'
import { footprintSha256, runtimeRing, signedArea } from './lib/geometry.mjs'
import { ROOT } from './lib/registry.mjs'
import { judgeRow } from './lib/review.mjs'
import { quaternionOf } from './lib/mapillary.mjs'
import { ASSUME, poseOf } from './lib/rows.mjs'
import { privateDir, writeJson } from './lib/store.mjs'
import { cropCamera, resample, wallOutline } from './lib/views.mjs'
import { loadRecords } from './validate.mjs'

const [cmd, ...args] = process.argv.slice(2), read = f => JSON.parse(fs.readFileSync(f, 'utf8')), priv = f => path.join(privateDir(), f)
const packs = () => read(priv('review/candidates.json'))
const packOf = id => { const p = packs().find(x => x.id === id); if (!p) throw Error(`${id} is not a candidate; see artifacts/phase04e/candidate-comparison.json`); return p }
function centroid(ring) { // relative to the first vertex, to keep precision
  const o = ring[0], r = ring.map(p => [p[0] - o[0], p[1] - o[1]]), A = signedArea(r) * 6
  return r.reduce((s, p, i) => { const q = r[(i + 1) % r.length], k = (p[0] * q[1] - q[0] * p[1]) / A; return [s[0] + (p[0] + q[0]) * k, s[1] + (p[1] + q[1]) * k] }, [...o])
}

const images = () => loadRecords(priv('records/images.json')), credit = r => `照片：${r.author}，Mapillary，CC BY-SA 4.0（${r.sourceUrl}）`, page = (name, values) => Object.entries(values).reduce((s, [k, v]) => { if (!s.includes(k)) throw Error(`${name}: ${k} missing`); return s.replace(k, () => v) }, fs.readFileSync(path.join(ROOT, 'scripts/phase04e/pages', name), 'utf8')), inline = v => JSON.stringify(v).replaceAll('<', '\\u003c')
/** Photo views with the predicted outline of each building. Panoramas become one flat crop per building (geometry only). */
async function addViews(pack, stored, raw, crops) {
  for (const i of pack.images) {
    const rec = stored.find(r => r.id === `img-mapillary-${i.id}`), file = rec?.storagePath && priv(rec.storagePath), item = raw.get(i.id); if (!file || rec.status === 'withdrawn' || !fs.existsSync(file)) continue
    const walls = pack.buildings.map((b, building) => ({ building, b, H: (Number(b.osmLevels) || ASSUME.defaultStoreys) * ASSUME.storeyM })), pose = poseOf(item), outlines = cam => walls.flatMap(w => { const points = wallOutline(cam, w.b, w.H); return points ? [{ building: w.building, points }] : [] })
    i.credit = credit(rec); if (!i.pano) { i.views = [{ file: `../${rec.storagePath}`, width: item.width, height: item.height, outlines: outlines(pose) }]; continue }
    if (!item.computed_rotation || Math.abs(item.width / item.height - 2) > .01) continue
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true }), pano = { ...pose, quaternion: quaternionOf(item) }; i.views = []
    for (const e of i.expects) {
      const w = walls[e.building], cam = cropCamera(pano, w.b, w.H, info.width), { width, height } = cam.intrinsics, name = `images/crop-${i.id}-${w.b.id.split(':')[2]}.jpg`
      await sharp(resample({ data, width: info.width, height: info.height, quaternion: pano.quaternion }, cam), { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toFile(priv(name)); i.views.push({ file: `../${name}`, width, height, outlines: outlines(cam) })
      crops.push({ key: `${i.id}:${e.building}:${pack.id}`, imageId: i.id, spaceId: `crop-${w.b.id.split(':')[2]}`, file: name, width, height, sha256: createHash('sha256').update(fs.readFileSync(priv(name))).digest('hex'), camera: cam })
    }
  }
}
/** Write a case after the gate: structures are always rebuilt from the observations. */
function saveCase(p, known, records) {
  const stored = images(), observations = records.filter(r => r.$type === 'FacadeObservation'), used = stored.filter(r => r.$type === 'EvidenceImage' && observations.some(o => o.imageId === r.id)), out = [...known.records, ...stored.filter(r => r.$type === 'RightsRecord'), ...used, ...records]
  for (const feature of known.records) { const facades = known.attributes.filter(x => x.id === feature.id && observations.some(o => o.facadeId === x.facadeId)); if (facades.length) out.push(fuseStructure({ feature, facades, observations, images: used })) }
  const blocked = validateRecords(out).filter(i => i.level === 'block'); for (const t of new Set(blocked.map(i => `${i.code}: ${i.message}`))) console.log('BLOCK', t)
  if (blocked.length) { console.log('nothing written'); process.exitCode = 1; return }
  const levels = {}; for (const s of out.filter(r => r.$type === 'BuildingStructure')) { for (const [, l] of JSON.stringify(s).matchAll(/"level":"(\w+)"/g)) levels[l] = (levels[l] ?? 0) + 1; if (s.conflicts.length) console.log(`${s.id}: ${s.conflicts.length} open conflict(s): ${s.conflicts.map(c => c.field).join(', ')}`) }
  console.log(writeJson(`records/case-${p.id}.json`, { records: out.filter(r => !['RightsRecord', 'EvidenceImage', 'FeatureRecord'].includes(r.$type)) }), JSON.stringify(levels))
  fs.writeFileSync(priv('review/accept.html'), page('accept.html', { "/*DATA*/{ id: '', observations: [], images: {} }": inline({ id: p.id, observations, images: Object.fromEntries(records.filter(r => r.$type === 'CameraPoseRecord').map(q => { const i = used.find(x => x.id === q.imageId), s = i.spaces.find(x => x.id === q.spaceId); return [q.id, { file: s.id === 'original' ? `../${i.storagePath}` : `../images/${s.id.replace('crop-', `crop-${i.id.replace('img-mapillary-', '')}-`)}.jpg`, width: s.width, height: s.height, date: i.capturedAt?.slice(0, 10), credit: credit(i) }] })) }) }))
}

if (cmd === 'page') {
  const dir = priv('review'), list = packs(), stored = images(), crops = []; fs.mkdirSync(dir, { recursive: true })
  for (const area of new Set(list.map(p => p.area))) { const raw = new Map(read(priv(`raw/mapillary-${area}.json`)).images.map(i => [i.id, i])); for (const p of list.filter(x => x.area === area)) await addViews(p, stored, raw, crops) }
  writeJson('review/crops.json', crops)
  fs.writeFileSync(path.join(dir, 'review.html'), page('review.html', { '/*DATA*/[]': inline(list), '/*JUDGE*/null': judgeRow.toString() })); fs.copyFileSync(path.join(ROOT, 'scripts/phase04e/pages/annotate.html'), path.join(dir, 'annotate.html'))
  console.log(path.join(dir, 'review.html')); for (const p of list) { const n = p.images.filter(i => i.views?.length).length; if (n) console.log(`${p.id}: ${n}/${p.images.length} photos with outlines`) }
} else if (cmd === 'judge') {
  const { rows } = read(args[0])
  for (const p of packs()) if (rows[p.id]) {
    const v = judgeRow(p, rows[p.id]); console.log(`${p.id} ${v.ok ? 'PASS' : v.run.length ? `PARTIAL: ${v.run.length} in a row` : 'FAIL'}`)
    for (const [k, b] of v.buildings.entries()) console.log(`   ${p.buildings[k].id}: ${b.ok ? 'ok' : b.reasons.join('、')}`)
  }
} else if (cmd === 'features') {
  const p = packOf(args[0]), revision = `osm-${read(priv(`raw/osm-${p.area}.json`)).retrievedAt.slice(0, 10)}`, none = { value: null, evidence: { level: 'none', method: 'none' } }
  const records = p.buildings.map(b => { const ring = runtimeRing(b.ring); return { $type: 'FeatureRecord', schemaVersion: 1, id: b.id, footprintRevision: revision, footprintSha256: footprintSha256(ring), ownerChunkId: chunkIdFor(...centroid(ring)), ring } })
  const attributes = p.buildings.map(b => ({ id: b.id, facadeId: b.facadeId, facadeLengthM: b.facadeLengthM, a: b.a, b: b.b, levels: b.osmLevels ? { value: Number(b.osmLevels), evidence: { level: 'E2', method: 'gis-tag', sourceRevision: revision } } : none,
    missing: ['heightM', 'storeyHeightsM', 'roofForm', 'roofColour', 'wallMaterial', 'wallColour', 'baseH', 'components'] }))
  const file = path.join(ROOT, `data-src/phase04e/validation/${p.id}.json`); fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ $type: 'ValidationCase', schemaVersion: 1, id: p.id, area: p.area, street: p.street, use: 'technical validation only; never part of the published region', licence: 'ODbL 1.0, © OpenStreetMap contributors', footprintRevision: revision, attributes, records }, null, 1) + '\n'); console.log(file)
} else if (cmd === 'job') {
  const p = packOf(args[0]), j = read(args[1]).rows[p.id], v = judgeRow(p, j); if (!v.run.length) throw Error(`${p.id} does not have three passing buildings in a row`)
  const fits = (i, k) => { const b = j.images[i.id]?.buildings?.[k]; return b?.match === 'yes' && ['none', 'some'].includes(b.occlusion) && ['full', 'partial'].includes(b.upper) }, crops = read(priv('review/crops.json'))
  const keep = p.images.filter(i => j.images[i.id]?.sharp === 'yes' && j.images[i.id].privacy === 'ok' && v.run.some(k => fits(i, k)))
  // Hold out the smallest pass that still leaves two images of every building to annotate.
  const size = s => keep.filter(i => i.pass === s).length, passes = [...new Set(keep.map(i => i.pass))].sort((a, b) => size(a) - size(b) || a - b), held = passes.find(s => v.run.every(k => keep.filter(i => i.pass !== s && fits(i, k)).length >= 2))
  if (held === undefined) console.log('warning: no pass can be held out; accuracy cannot be judged independently')
  console.log(writeJson(`review/job-${p.id}.json`, { $type: 'AnnotationJob', schemaVersion: 1, id: p.id, images: keep.flatMap(i => { const use = i.pass === held ? 'held-out' : 'fit'; return i.pano ? crops.filter(c => c.imageId === i.id && v.run.some(k => fits(i, k) && c.key === `${i.id}:${k}:${p.id}`)).map(c => ({ id: `${i.id}:${c.spaceId}`, imageId: i.id, spaceId: c.spaceId, file: path.basename(c.file), date: i.date, use })) : [{ id: i.id, imageId: i.id, spaceId: 'original', file: `mapillary-${i.id}.jpg`, date: i.date, use }] }), facades: v.run.map(k => { const { facadeId, facadeLengthM, a, b } = p.buildings[k]; return { facadeId, lengthM: facadeLengthM, a, b } }) }))
} else if (cmd === 'convert') {
  const p = packOf(args[0]), known = read(path.join(ROOT, `data-src/phase04e/validation/${p.id}.json`)), stored = images(), raw = new Map(read(priv(`raw/mapillary-${p.area}.json`)).images.map(i => [i.id, i])), records = [], crops = read(priv('review/crops.json'))
  for (const f of args.slice(1)) {
    const a = read(f), image = stored.find(r => r.$type === 'EvidenceImage' && r.id === `img-mapillary-${a.imageId}`); if (!image) throw Error(`image ${a.imageId} is not in the store; run fetch-images.mjs ${p.id}`)
    const crop = a.spaceId && a.spaceId !== 'original' ? crops.find(c => c.imageId === a.imageId && c.spaceId === a.spaceId) : null
    if (crop && !image.spaces.some(s => s.id === crop.spaceId)) { image.spaces.push({ id: crop.spaceId, kind: 'perspective-crop', parentId: 'original', width: crop.width, height: crop.height, sha256: crop.sha256 }); writeJson('records/images.json', { records: stored }) }
    const r = fromAnnotation(a, { image, facades: known.attributes, prior: crop?.camera ?? poseOf(raw.get(a.imageId)) }); for (const w of r.warnings) console.log('warning', w); records.push(...r.records.filter(x => x.$type !== 'EvidenceImage'))
  }
  saveCase(p, known, records)
} else if (cmd === 'accept') {
  const p = packOf(args[0]), known = read(path.join(ROOT, `data-src/phase04e/validation/${p.id}.json`)), now = loadRecords(priv(`records/case-${p.id}.json`)), review = read(args[1]); if (review.case !== p.id) throw Error(`these reviews belong to ${review.case}`)
  saveCase(p, known, [...now.filter(r => r.$type === 'CameraPoseRecord'), ...applyReviews(now.filter(r => r.$type === 'FacadeObservation'), review)])
} else { console.error('usage: page | judge <file> | features <row> | job <row> <judgements> | convert <row> <annotation...> | accept <row> <reviews>'); process.exitCode = 2 }
