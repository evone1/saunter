// Phase 04E: Mapillary coverage of building facades, from metadata only.
//   MAPILLARY_TOKEN=... node scripts/phase04e/mapillary-coverage.mjs                 Xiaoliuqiu, with the footprint registry
//   ... --bbox west,south,east,north --name <slug>                                   any other place, for technical validation only
//   ... --osm                                                                        with --bbox: score OSM building footprints too (Overpass, ODbL)
//   ... --cached                                                                     re-score the last download, no request
// Raw metadata stays in the private store (.data/phase04e/raw). artifacts/phase04e/ gets counts only.
import fs from 'node:fs'
import path from 'node:path'
import { CRITERIA, buildingIndex, facadeViews, groupsOf } from './lib/coverage.mjs'
import { cameraOf, searchImages } from './lib/mapillary.mjs'
import { osmFootprints } from './lib/osm.mjs'
import { ROOT, loadRegistry } from './lib/registry.mjs'
import { privateDir, writeJson } from './lib/store.mjs'

const arg = n => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined }
const custom = arg('bbox'), name = arg('name') ?? (custom ? 'area' : 'liu-qiu'), bbox = custom ? custom.split(',').map(Number) : [120.350, 22.315, 120.395, 22.360]
if (!/^[a-z0-9-]+$/.test(name) || bbox.length !== 4 || bbox.some(v => !Number.isFinite(v)) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw Error('usage: --bbox west,south,east,north --name slug')
const rawFile = `raw/mapillary-${name}.json`; let raw
if (process.argv.includes('--cached')) raw = JSON.parse(fs.readFileSync(path.join(privateDir(), rawFile), 'utf8'))
else {
  const token = process.env.MAPILLARY_TOKEN?.trim(); if (!token) { console.error('MAPILLARY_TOKEN is not set (docs/phase-04e-0-sources-and-models.md §2.4).'); process.exit(2) }
  let requests = 0; const images = await searchImages(bbox, { token, onRequest: () => requests++ })
  raw = { retrievedAt: new Date().toISOString(), bbox, requests, images }; writeJson(rawFile, raw)
}
const cams = raw.images.map(cameraOf).filter(Boolean), tally = f => Object.fromEntries(Object.entries(cams.reduce((m, c) => { const k = f(c); m[k] = (m[k] ?? 0) + 1; return m }, {})).sort())
const summary = { $type: 'ImageryCoverageReport', schemaVersion: 1, source: 'mapillary', name, retrievedAt: raw.retrievedAt, bbox, requests: raw.requests, criteria: CRITERIA,
  images: cams.length, sequences: new Set(cams.map(c => c.sequence)).size, refinedPosition: cams.filter(c => c.refined).length, cameraTypes: tally(c => c.type), years: tally(c => new Date(c.capturedAt).getUTCFullYear()),
  longSide: tally(c => c.longSide >= 4000 ? '4000+' : c.longSide >= 2048 ? '2048-3999' : '<2048') }
const footprints = custom ? process.argv.includes('--osm') ? await osmFootprints(name, bbox) : null : [...loadRegistry().values()]
if (footprints) {
  const all = footprints, near = buildingIndex(all), R = CRITERIA.distanceM[1] + 15
  const grid = new Map(); for (const c of cams) { const k = `${Math.floor(c.en[0] / 60)},${Math.floor(c.en[1] / 60)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c) }
  const around = ring => { const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), out = []; for (let x = Math.floor((Math.min(...xs) - R) / 60); x <= Math.floor((Math.max(...xs) + R) / 60); x++) for (let y = Math.floor((Math.min(...ys) - R) / 60); y <= Math.floor((Math.max(...ys) + R) / 60); y++) out.push(...grid.get(`${x},${y}`) ?? []); return out }
  const best = new Map(all.map(f => [f.id, facadeViews(f, around(f.ring), near)])), count = t => [...best.values()].filter(b => b && t(b)).length, pass = all.filter(f => best.get(f.id)?.passes)
  const groups = groupsOf(pass, near), recent = Date.now() - CRITERIA.recentYears * 365.25 * 864e5
  Object.assign(summary, { buildings: all.length, footprintSource: custom ? 'OpenStreetMap via Overpass (ODbL)' : 'footprint registry', buildingsSeen: count(b => b.views > 0), buildingsSeenSharp: count(b => b.sharp > 0), buildingsPassing: pass.length,
    passingGroups: Object.fromEntries([1, 2, 3, 4, 5].map(n => [n, groups.filter(g => g.length === n).length]).concat([['6+', groups.filter(g => g.length > 5).length]])),
    passingRecent: pass.filter(f => best.get(f.id).newest > recent).length,
    validationCandidates: groups.filter(g => g.length >= 3).slice(0, 20).map(g => ({ buildings: g.map(f => ({ id: f.id, ...best.get(f.id), newest: new Date(best.get(f.id).newest).toISOString().slice(0, 10), recent: best.get(f.id).newest > recent })) })),
    note: 'Geometric visibility from camera metadata. Image content, occlusion by trees or vehicles, blur and licence exceptions are not checked.' })
}
const out = path.join(ROOT, `artifacts/phase04e/mapillary-coverage-${name}.json`); fs.writeFileSync(out, JSON.stringify(summary, null, 1) + '\n')
console.log(JSON.stringify({ ...summary, criteria: undefined, validationCandidates: summary.validationCandidates?.slice(0, 6).map(c => c.buildings.map(b => `${b.id} pos${b.positions} front${b.frontal} ${b.newest}`)) }, null, 1))
