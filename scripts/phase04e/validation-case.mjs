// Phase 04E (U-18): data side of the validation case. Never downloads an image.
//   node scripts/phase04e/validation-case.mjs page                                     write the private review page (.data/phase04e/review/)
//   ... judge <judgements.json>                        apply the pass rule to exported judgements
//   ... features <row-id>                              footprints, facade ids, OSM attributes -> data-src/phase04e/validation/<row-id>.json
//   ... job <row-id> <judgements.json>                 private job file for annotate.html; one pass is held out
//   ... convert <row-id> <annotation.json ...>         annotations -> private observations and structures, all pending review
import fs from 'node:fs'
import path from 'node:path'
import { chunkIdFor } from '../phase04c/export-chunks.mjs'
import { fromAnnotation, fuseStructure } from './lib/annotate.mjs'
import { validateRecords } from './lib/gate.mjs'
import { footprintSha256, runtimeRing, signedArea } from './lib/geometry.mjs'
import { ROOT } from './lib/registry.mjs'
import { judgeRow } from './lib/review.mjs'
import { poseOf } from './lib/rows.mjs'
import { privateDir, writeJson } from './lib/store.mjs'
import { loadRecords } from './validate.mjs'

const [cmd, ...args] = process.argv.slice(2), read = f => JSON.parse(fs.readFileSync(f, 'utf8')), priv = f => path.join(privateDir(), f)
const packs = () => read(priv('review/candidates.json'))
const packOf = id => { const p = packs().find(x => x.id === id); if (!p) throw Error(`${id} is not a candidate; see artifacts/phase04e/candidate-comparison.json`); return p }
function centroid(ring) { // relative to the first vertex, to keep precision
  const o = ring[0], r = ring.map(p => [p[0] - o[0], p[1] - o[1]]), A = signedArea(r) * 6
  return r.reduce((s, p, i) => { const q = r[(i + 1) % r.length], k = (p[0] * q[1] - q[0] * p[1]) / A; return [s[0] + (p[0] + q[0]) * k, s[1] + (p[1] + q[1]) * k] }, [...o])
}

if (cmd === 'page') {
  const dir = priv('review'), src = path.join(ROOT, 'scripts/phase04e/pages'); fs.mkdirSync(dir, { recursive: true })
  const html = fs.readFileSync(path.join(src, 'review.html'), 'utf8').replace('/*DATA*/[]', () => JSON.stringify(packs()).replaceAll('<', '\\u003c')).replace('/*JUDGE*/null', () => judgeRow.toString())
  fs.writeFileSync(path.join(dir, 'review.html'), html); fs.copyFileSync(path.join(src, 'annotate.html'), path.join(dir, 'annotate.html')); console.log(path.join(dir, 'review.html'))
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
  const fits = (i, k) => { const b = j.images[i.id]?.buildings?.[k]; return b?.match === 'yes' && ['none', 'some'].includes(b.occlusion) }
  const keep = p.images.filter(i => !i.pano && j.images[i.id]?.sharp === 'yes' && j.images[i.id].privacy === 'ok' && v.run.some(k => fits(i, k)))
  // Hold out the smallest pass that still leaves two images of every building to annotate.
  const size = s => keep.filter(i => i.pass === s).length, passes = [...new Set(keep.map(i => i.pass))].sort((a, b) => size(a) - size(b) || a - b), held = passes.find(s => v.run.every(k => keep.filter(i => i.pass !== s && fits(i, k)).length >= 2))
  if (held === undefined) console.log('warning: no pass can be held out; accuracy cannot be judged independently')
  console.log(writeJson(`review/job-${p.id}.json`, { $type: 'AnnotationJob', schemaVersion: 1, id: p.id, images: keep.map(i => ({ id: i.id, date: i.date, use: i.pass === held ? 'held-out' : 'fit' })), facades: v.run.map(k => { const { facadeId, facadeLengthM, a, b } = p.buildings[k]; return { facadeId, lengthM: facadeLengthM, a, b } }) }))
} else if (cmd === 'convert') {
  const p = packOf(args[0]), known = read(path.join(ROOT, `data-src/phase04e/validation/${p.id}.json`)), stored = loadRecords(priv('records/images.json')), raw = new Map(read(priv(`raw/mapillary-${p.area}.json`)).images.map(i => [i.id, i]))
  const out = [...known.records, ...stored.filter(r => r.$type === 'RightsRecord')]
  for (const f of args.slice(1)) {
    const a = read(f), image = stored.find(r => r.$type === 'EvidenceImage' && r.id === `img-mapillary-${a.imageId}`); if (!image) throw Error(`image ${a.imageId} is not in the store; run import-images.mjs --mapillary ... --ids ${a.imageId}`)
    const r = fromAnnotation(a, { image, facades: known.attributes, prior: poseOf(raw.get(a.imageId)) }); for (const w of r.warnings) console.log('warning', w); out.push(...r.records)
  }
  const observations = out.filter(r => r.$type === 'FacadeObservation'), images = out.filter(r => r.$type === 'EvidenceImage')
  for (const feature of known.records) { const facades = known.attributes.filter(x => x.id === feature.id && observations.some(o => o.facadeId === x.facadeId)); if (facades.length) out.push(fuseStructure({ feature, facades, observations, images })) }
  const blocked = validateRecords(out).filter(i => i.level === 'block'); for (const t of new Set(blocked.map(i => `${i.code}: ${i.message}`))) console.log('BLOCK', t)
  if (blocked.length) { console.log('nothing written'); process.exitCode = 1 } else console.log(writeJson(`records/case-${p.id}.json`, { records: out.filter(r => !['RightsRecord', 'EvidenceImage', 'FeatureRecord'].includes(r.$type)) }))
} else { console.error('usage: page | judge <file> | features <row> | job <row> <judgements> | convert <row> <annotation...>'); process.exitCode = 2 }
