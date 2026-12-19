// Phase 04F-0: classifies every catalogued POI for the hybrid reconstruction plan. Planning data only; nothing reads it at runtime.
// Usage: node scripts/phase04f/classify-pois.mjs [--check]
import fs from 'node:fs'
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), geo = 'src/data/geography/'
const pois = read(geo + 'liuqiu-pois.json'), { cells } = read(geo + 'liuqiu-grid-scenes.json')
const plan = read('data-src/phase04f/poi-decisions.v1.json')
const GROUPS = { S: '專屬模型', A: '逐棟外觀', E: '環境景觀', R: '廟宇樣板', P: '程序化', X: '併入或僅標記' }
const KINDS = { nature: '自然', viewpoint: '觀景', heritage: '文化', harbor: '港口', food: '餐廳', cafe: '咖啡', shop: '商店', lodging: '住宿' }
const PHOTOS = { none: '不需要', few: '1–3 張', set: '10–30 張', full: '40 張以上' }

const buildings = new Map()
for (const c of cells) for (const b of c.buildings) if (!buildings.has(b.osmId))
  buildings.set(b.osmId, b.geometry[0].map(([e, n]) => [e + c.properties.gridEasting, n + c.properties.gridNorthing]))
const inside = (p, r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit } return hit }
const area = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2)

const unused = new Set(Object.keys(plan.pois))
const rows = pois.map(p => {
  unused.delete(p.id)
  const [group, importance, recognition, difficulty, official, batch, note] = plan.pois[p.id] ??
    (p.kind === 'heritage' ? ['R', 1, 1, 1, false, '', ''] : ['P', 1, 1, 1, false, '', ''])
  const way = p.id.startsWith('osm:way:') && buildings.has(+p.id.slice(8)) ? +p.id.slice(8) : [...buildings].find(([, r]) => inside(p.projected, r))?.[0]
  const photos = 'SA'.includes(group) ? (difficulty === 3 ? 'full' : 'set') : 'ER'.includes(group) ? 'few' : 'none'
  return { id: p.id, name: p.name, kind: p.kind, tileId: p.tileId, group, importance, recognition, difficulty, photos, official, batch,
    footprint: way ? `osm:way:${way}` : null, footprintM2: way ? Math.round(area(buildings.get(way))) : null, note }
})
if (unused.size) throw Error('Decisions for unknown POIs: ' + [...unused])
if (new Set(rows.map(r => r.id)).size !== pois.length) throw Error('Duplicate POI ids')
const count = (key, list = rows) => list.reduce((o, r) => ({ ...o, [r[key]]: (o[r[key]] ?? 0) + 1 }), {})
const order = Object.keys(GROUPS), rank = r => [order.indexOf(r.group), r.batch || '9', -r.importance, r.kind, r.id]
rows.sort((a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0 })
const commercial = rows.filter(r => ['food', 'cafe', 'shop', 'lodging'].includes(r.kind))
const summary = { total: rows.length, groups: count('group'), photos: count('photos'), kinds: count('kind'), withFootprint: rows.filter(r => r.footprint).length,
  commercial: commercial.length, commercialWithFootprint: commercial.filter(r => r.footprint).length, buildings: buildings.size,
  poiBuildings: new Set(rows.map(r => r.footprint).filter(Boolean)).size }
const json = JSON.stringify({ $type: 'PoiClassification', schemaVersion: 1, status: plan.status, source: geo + 'liuqiu-pois.json', summary, pois: rows }, null, 1) + '\n'
const cell = s => String(s).replace(/\|/g, '／')
const md = ['# Phase 04F-0：221 個 POI 分類表', '', '由 `node scripts/phase04f/classify-pois.mjs` 產生，請勿手動修改。判斷依據在 `data-src/phase04f/poi-decisions.v1.json`，說明見[規劃](phase-04f-0-landmark-plan.md)。', '',
  '重要性、辨識度、難度為 1（低）到 3（高），是規劃判斷，不是量測值。餐廳、咖啡、商店、住宿與未列名的廟宇一律使用預設值 1。']
for (const g of order) {
  const list = rows.filter(r => r.group === g)
  md.push('', `## ${GROUPS[g]}（${list.length}）`, '', '| 名稱 | 類別 | 重要性 | 辨識度 | 難度 | 所需照片 | 批次 | 足印 | 備註 | ID |', '|---|---|---:|---:|---:|---|---|---|---|---|',
    ...list.map(r => `| ${cell(r.name)}${r.official ? ' ★' : ''} | ${KINDS[r.kind]} | ${r.importance} | ${r.recognition} | ${r.difficulty} | ${PHOTOS[r.photos]} | ${r.batch} | ${r.footprint ? `${r.footprint.slice(8)}（${r.footprintM2} m²）` : '無'} | ${cell(r.note)} | \`${r.id}\` |`))
}
md.push('', '★ 對應觀光主管機關的小琉球熱門景點清單。', '')
for (const [file, text] of [['artifacts/phase04f/poi-classification.json', json], ['docs/phase-04f-0-poi-table.md', md.join('\n')]]) {
  if (process.argv.includes('--check')) { if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) throw Error(`${file} is stale`) }
  else fs.writeFileSync(file, text)
}
console.log(JSON.stringify(summary))
