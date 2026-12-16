// Phase 04A feasibility: street-level / aerial imagery coverage around Xiao Liuqiu.
// Research prototype only. Not imported by the app or the production build.
// Usage (from project root):  node experiments/phase04a/coverage/query-coverage.mjs [outFile]
// Optional: MAPILLARY_TOKEN in the environment (never commit it). Without it Mapillary is recorded as unverified.
import fs from 'node:fs'

const UA = 'SaunterFeasibility/0.1 (offline research prototype)'
const out = process.argv[2] ?? 'artifacts/phase04a/feasibility/imagery-coverage.json'
const RADII = [50, 100, 250, 500]
const AREAS = [
  { id: 'temple', name: '城隍廟（玉勅鳳邑琉球城隍廟）', lat: 22.35146, lon: 120.38476 },
  { id: 'baishawei-ferry', name: '白沙尾渡船碼頭', lat: 22.352728, lon: 120.384307 },
  { id: 'sanmin-road', name: '三民路（街景切片段）', lat: null, lon: null, twd97: [186719.4, 2472447.3] },
  { id: 'zhongzheng-blocks', name: '中正街廓（中正路段）', lat: 22.34001, lon: 120.370823 },
  { id: 'sunset-cape', name: '落日海岬（落日亭）', lat: 22.324806, lon: 120.353406 },
  { id: 'houshi-reef', name: '厚石裙礁', lat: 22.325272, lon: 120.36598 },
]

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function get(url, init = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(45000) })
      const text = await res.text()
      let json; try { json = JSON.parse(text) } catch { json = undefined }
      return { status: res.status, json, text: json ? undefined : text.slice(0, 300) }
    } catch (error) {
      if (attempt === 2) return { status: 0, error: String(error) }
      await sleep(1500)
    }
  }
}
const bbox = (lat, lon, r) => {
  const dLat = r / 111320, dLon = r / (111320 * Math.cos(lat * Math.PI / 180))
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat]
}

// ---- inverse TWD97 (Newton on the project's forward projection)
const { projectTwd97 } = await import(new URL('../../../scripts/project-twd97.mjs', import.meta.url))
function inv([E, N]) {
  let lon = 120.38, lat = 22.35
  for (let i = 0; i < 30; i++) {
    const [e, n] = projectTwd97([lon, lat]), [e2] = projectTwd97([lon + 1e-6, lat]), [, n2] = projectTwd97([lon, lat + 1e-6])
    lon += (E - e) / ((e2 - e) / 1e-6); lat += (N - n) / ((n2 - n) / 1e-6)
  }
  return [lon, lat]
}
for (const a of AREAS) if (a.twd97) { const [lon, lat] = inv(a.twd97); a.lon = +lon.toFixed(6); a.lat = +lat.toFixed(6) }

// ---- Wikimedia Commons
async function commons(a) {
  let r
  for (let attempt = 0; attempt < 4; attempt++) {
    r = await get(`https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=${a.lat}|${a.lon}&gsradius=500&gslimit=500&gsnamespace=6&format=json`)
    if (r.json?.query) break
    console.warn('commons retry', a.id, r.status, JSON.stringify(r.json?.error ?? r.text ?? r.error).slice(0, 200))
    await sleep(4000)
  }
  if (!r.json?.query) return { status: 'error', error: r.json?.error ?? r.text ?? r.error }
  const hits = r.json?.query?.geosearch ?? []
  const info = new Map()
  for (let i = 0; i < hits.length; i += 40) {
    const titles = hits.slice(i, i + 40).map(h => h.title).join('|')
    const q = await get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=size|mime|extmetadata|metadata&iimetadataversion=latest&titles=${encodeURIComponent(titles)}`)
    for (const p of Object.values(q.json?.query?.pages ?? {})) {
      const ii = p.imageinfo?.[0]; if (!ii) continue
      const m = ii.extmetadata ?? {}, exif = Object.fromEntries((ii.metadata ?? []).filter(x => typeof x.value !== 'object').map(x => [x.name, x.value]))
      const strip = s => s ? String(s).replace(/<[^>]+>/g, '').trim().slice(0, 120) : null
      info.set(p.title, {
        width: ii.width, height: ii.height, mime: ii.mime,
        license: m.LicenseShortName?.value ?? null, licenseUrl: m.LicenseUrl?.value ?? null,
        artist: strip(m.Artist?.value), dateOriginal: strip(m.DateTimeOriginal?.value),
        categories: strip(m.Categories?.value),
        cameraModel: exif.Model ?? null, focalLength: exif.FocalLength ?? null,
        gpsImgDirection: exif.GPSImgDirection ?? null,
      })
    }
    await sleep(400)
  }
  const files = hits.map(h => ({ title: h.title, dist: h.dist, lat: h.lat, lon: h.lon, ...info.get(h.title) }))
  return {
    status: r.status, totalWithin500: hits.length,
    byRadius: Object.fromEntries(RADII.map(R => [R, files.filter(f => f.dist <= R).length])),
    licenses: files.reduce((acc, f) => (acc[f.license ?? 'unknown'] = (acc[f.license ?? 'unknown'] ?? 0) + 1, acc), {}),
    files,
  }
}

// ---- KartaView (radius capped to 500 by API)
async function kartaview(a) {
  const byRadius = {}, samples = []
  for (const R of RADII) {
    const r = await get(`https://api.kartaview.org/2.0/photo/?lat=${a.lat}&lng=${a.lon}&radius=${R}&itemsPerPage=100`)
    const data = r.json?.result?.data ?? []
    byRadius[R] = r.status === 200 ? data.length + (r.json?.result?.hasMoreData ? '+' : '') : `HTTP ${r.status}`
    if (R === 500) samples.push(...data.slice(0, 5).map(d => ({ id: d.id, dateAdded: d.dateAdded, heading: d.heading, sequenceId: d.sequenceId, fieldOfView: d.fieldOfView })))
    await sleep(300)
  }
  return { byRadius, samples }
}

// ---- Panoramax federated catalogue
async function panoramax(a) {
  const byRadius = {}
  for (const R of RADII) {
    const r = await get(`https://api.panoramax.xyz/api/search?bbox=${bbox(a.lat, a.lon, R).join(',')}&limit=100`)
    byRadius[R] = r.status === 200 ? (r.json?.features?.length ?? 0) : `HTTP ${r.status}`
    await sleep(300)
  }
  return { byRadius, note: 'bbox (square) approximation of radius' }
}

// ---- OpenAerialMap
async function oam(a) {
  const r = await get(`https://api.openaerialmap.org/meta?bbox=${bbox(a.lat, a.lon, 500).join(',')}&limit=50`)
  return { status: r.status, found: r.json?.meta?.found ?? null, results: (r.json?.results ?? []).map(x => ({ title: x.title, gsd: x.gsd, acquisition_end: x.acquisition_end, license: x.properties?.license })) }
}

// ---- Mapillary (token required)
async function mapillary(a) {
  const token = process.env.MAPILLARY_TOKEN
  if (!token) return { status: 'unverified', reason: 'MAPILLARY_TOKEN not set; Graph API returned 190 Invalid OAuth token without one' }
  const byRadius = {}
  for (const R of RADII) {
    const r = await get(`https://graph.mapillary.com/images?fields=id,captured_at,compass_angle,camera_type,sequence,is_pano,width,height&bbox=${bbox(a.lat, a.lon, R).join(',')}&limit=2000`, { headers: { Authorization: `OAuth ${token}` } })
    byRadius[R] = r.status === 200 ? r.json?.data?.length ?? 0 : `HTTP ${r.status}`
    await sleep(300)
  }
  return { byRadius }
}

const started = new Date().toISOString()
const result = { queriedAt: started, userAgent: UA, radiiMeters: RADII, areas: [] }
for (const a of AREAS) {
  console.log('area', a.id)
  const entry = { ...a }
  entry.wikimediaCommons = await commons(a)
  entry.kartaview = await kartaview(a)
  entry.panoramax = await panoramax(a)
  entry.openAerialMap = await oam(a)
  entry.mapillary = await mapillary(a)
  result.areas.push(entry)
}
// Control query proving the KartaView endpoint returns data where coverage exists.
const control = await get('https://api.kartaview.org/2.0/photo/?lat=46.7712&lng=23.6236&radius=300&itemsPerPage=5')
result.kartaviewControl = { place: 'Cluj-Napoca, RO (46.7712, 23.6236, r=300 m)', status: control.status, count: control.json?.result?.data?.length ?? null }
fs.mkdirSync(out.replace(/[\\/][^\\/]+$/, ''), { recursive: true })
fs.writeFileSync(out, JSON.stringify(result, null, 1))
console.log('saved', out)
for (const a of result.areas) console.log(a.id, 'commons', JSON.stringify(a.wikimediaCommons.byRadius), 'kv', JSON.stringify(a.kartaview.byRadius), 'pano', JSON.stringify(a.panoramax.byRadius), 'oam', a.openAerialMap.found, 'mly', a.mapillary.status ?? JSON.stringify(a.mapillary.byRadius))
