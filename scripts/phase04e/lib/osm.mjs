// Phase 04E: OSM building footprints for places outside the registry (technical validation only). Cached in the private store; never mixed into the island data.
import fs from 'node:fs'
import path from 'node:path'
import { runtimeRing, wgs84ToTwd97 } from './geometry.mjs'
import { privateDir, writeJson } from './store.mjs'

export async function osmFootprints(name, [w, s, e, n]) {
  const file = `raw/osm-${name}.json`, full = path.join(privateDir(), file)
  if (!fs.existsSync(full)) {
    const query = `[out:json][timeout:90];way["building"](${s},${w},${n},${e});out geom;`
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'footprint-coverage-check/1.0' }, signal: AbortSignal.timeout(120000) })
    if (!r.ok) throw Error(`Overpass HTTP ${r.status}`)
    writeJson(file, { retrievedAt: new Date().toISOString(), query, licence: 'ODbL 1.0, © OpenStreetMap contributors', elements: (await r.json()).elements })
  }
  return JSON.parse(fs.readFileSync(full, 'utf8')).elements.filter(x => x.geometry?.length > 3).map(x => ({ id: `osm-way-${x.id}`, ring: runtimeRing(x.geometry.map(p => wgs84ToTwd97(p.lon, p.lat))) }))
}
