// Phase 04F tile 11: inventory of every clickable POI, grouped into buildable units.
//   node scripts/phase04f/tile11/inventory.mjs [--check]
// Sources: the POI catalogue, GIS footprints, decisions.v1.json (hand-made), photos.v1.json and the asset records.
// Status is derived from files, so nobody edits the table by hand.
import fs from 'node:fs'
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), DIR = 'data-src/phase04f/tile11/'
const plan = read(DIR + 'decisions.v1.json'), photos = read(DIR + 'photos.v1.json').photos
const pois = read('src/data/geography/liuqiu-pois.json').filter(p => p.tileId === plan.tileId)
const buildings = read('src/data/geography/liuqiu-grid-scenes.json').cells.find(c => c.id === plan.tileId).buildings
const KINDS = { nature: '自然', heritage: '廟宇', harbor: '交通', food: '餐廳', cafe: '咖啡', shop: '商店', lodging: '住宿' }
const METHODS = { landmark: '專屬地標', temple: '專屬廟宇', harbour: '港區設施', vessel: '船舶', building: '整棟外觀', storefront: '店面外觀' }
const IMAGES = { accepted: '已完成', front: '有正面照', partial: '部分可用', none: '無合法影像' }
const STATUS = { accepted: '已驗收', review: '待驗收', building: '製作中', ready: '待製作', identify: '待確認身分' }
const LEVEL = { A: 'A 專屬', B: 'B 基本', C: 'C 推估' }
const OWNER = { claude: 'Claude Code', copilot: 'GitHub Copilot' }

const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
const inside = (p, r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit } return hit }
const area = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2)
const origin = [186000, 2472000]
/** Footprint by own id, then by containment; otherwise only the nearest one is named, never assumed. */
function footprint(p) {
  const q = p.projected.map((v, i) => v - origin[i]), own = p.id.startsWith('osm:way:') && buildings.find(b => b.osmId === +p.id.slice(8)), hit = own || buildings.find(b => inside(q, b.geometry[0]))
  if (hit) return { relation: own ? 'same-object' : 'contains', id: hit.osmId, areaM2: Math.round(area(hit.geometry[0])) }
  const [d, b] = buildings.map(b => { const r = b.geometry[0]; return [Math.min(...r.map((a, i) => seg(q, a, r[(i + 1) % r.length]))), b] }).sort((a, b) => a[0] - b[0])[0]
  return { relation: d <= 5 ? 'nearest-unconfirmed' : 'none', id: d <= 5 ? b.osmId : null, distanceM: +d.toFixed(1), areaM2: d <= 5 ? Math.round(area(b.geometry[0])) : null }
}

const seen = new Set(), units = new Map()
for (const p of pois) {
  seen.add(p.id); const id = plan.poiUnits[p.id] ?? p.id.replace(/^osm:(node|way):/, '$1-')
  if (!units.has(id)) units.set(id, { unit: id, pois: [] })
  units.get(id).pois.push({ id: p.id, name: p.name, kind: p.kind, local: p.projected.map((v, i) => +(v - origin[i]).toFixed(1)), footprint: footprint(p) })
}
for (const id of [...Object.keys(plan.poiUnits), ...Object.values(plan.ownerOverrides).flat()]) if (!seen.has(id)) throw Error('Unknown POI ' + id)
for (const id of Object.keys(plan.units)) if (!units.has(id)) throw Error('Unknown unit ' + id)
for (const p of photos) for (const u of p.shows) if (!units.has(u)) throw Error(`${p.id}: unknown unit ${u}`)

for (const u of units.values()) {
  const d = plan.units[u.unit] ?? {}, first = [...u.pois].sort((a, b) => (b.footprint.areaM2 ?? 0) - (a.footprint.areaM2 ?? 0))[0], kind = first.kind, fp = first.footprint
  const file = `${DIR}units/${u.unit}/unit.json`, spec = fs.existsSync(file) ? read(file) : null
  u.owner = d.status === 'accepted' ? 'claude' : d.owner ?? Object.keys(plan.ownerOverrides).find(o => u.pois.some(p => plan.ownerOverrides[o].includes(p.id))) ?? plan.ownerByKind[kind]
  u.kind = kind; u.method = d.method ?? (kind === 'lodging' || fp.areaM2 ? 'building' : 'storefront')
  u.images = d.status === 'accepted' ? 'accepted' : d.images ?? 'none'; u.photos = photos.filter(p => p.shows.includes(u.unit)).map(p => p.id)
  u.difficulty = d.difficulty ?? (u.method === 'storefront' ? 1 : (fp.areaM2 ?? 0) > 200 ? 3 : 2)
  u.level = u.images === 'accepted' ? 'A' : spec?.level ?? { front: 'A', partial: 'B', none: 'C' }[u.images]          // A: clear front photo; B: partial photo; C: no photo, estimated from GIS and rules
  u.basicAllowed = u.images === 'none' || d.status === 'identify'                                                   // level C may be built: no photo shows the place itself, or its identity is open
  u.status = spec?.status ?? d.status ?? 'ready'
  if (!STATUS[u.status]) throw Error(`${u.unit}: unknown status ${u.status}`)
  u.assets = d.assets ?? spec?.assets ?? []; u.note = d.note ?? (fp.relation === 'none' ? 'GIS 沒有足印，需照片才能確認是哪一棟' : fp.relation === 'nearest-unconfirmed' ? '只有鄰近足印，需確認是否同一棟' : '')
}
const OK = ['accepted', 'review', 'building', 'ready', 'identify'], list = [...units.values()].sort((a, b) => OK.indexOf(a.status) - OK.indexOf(b.status) || a.owner.localeCompare(b.owner) || b.difficulty - a.difficulty || a.kind.localeCompare(b.kind) || a.unit.localeCompare(b.unit))
const tally = (xs, f) => xs.reduce((o, x) => ({ ...o, [f(x)]: (o[f(x)] ?? 0) + 1 }), {}), open = list.filter(u => u.status !== 'accepted')
const load = o => { const l = open.filter(u => u.owner === o); return { units: l.length, pois: l.reduce((s, u) => s + u.pois.length, 0), points: l.reduce((s, u) => s + u.difficulty, 0), built: l.filter(u => u.status === 'review').length } }
const all = list.flatMap(u => u.pois), summary = { pois: all.length, units: list.length, poiStatus: tally(list.flatMap(u => u.pois.map(() => u)), u => u.status), unitStatus: tally(list, u => u.status), levels: tally(list, u => u.level), kinds: tally(all, p => p.kind), footprints: tally(all, p => p.footprint.relation), workload: { claude: load('claude'), copilot: load('copilot') } }
const json = JSON.stringify({ $type: 'Tile11Inventory', schemaVersion: 1, tileId: plan.tileId, tileNumber: plan.tileNumber, tileName: plan.tileName, summary, units: list }, null, 1) + '\n'

const esc = s => String(s).replace(/\|/g, '／'), fpText = f => f.relation === 'none' ? `無（最近 ${f.distanceM} m）` : f.relation === 'nearest-unconfirmed' ? `未確認：${f.id}（距 ${f.distanceM} m）` : `${f.id}（${f.areaM2} m²）`
const rows = us => us.flatMap(u => u.pois.map((p, i) => `| ${esc(p.name)} | ${KINDS[p.kind]} | \`${p.id}\` | \`${u.unit}\`${i ? '（共用）' : ''} | ${METHODS[u.method]} | ${fpText(p.footprint)} | ${IMAGES[u.images]}${u.photos.length ? '：' + u.photos.join('、') : ''} | ${u.difficulty} | ${LEVEL[u.level]} | ${STATUS[u.status]} | ${esc(u.note)} |`))
const head = ['| 名稱 | 類型 | POI ID | 製作單元 | 重建方式 | 建物足印 | 影像 | 難度 | 等級 | 狀態 | 備註 |', '|---|---|---|---|---|---|---|---:|---|---|---|']
const md = [`# Phase 04F 圖幅 11「${plan.tileName}」：全部 POI 清單`, '', '由 `node scripts/phase04f/tile11/inventory.mjs` 產生，**請勿手動修改**。', '', '- 人工判斷：`data-src/phase04f/tile11/decisions.v1.json`；影像來源與授權：`data-src/phase04f/tile11/photos.v1.json`。', '- 進度來自各單元的 `data-src/phase04f/tile11/units/<單元>/unit.json`。', '- 規範與分工見 [圖幅 11 重建規劃](phase-04f-3-tile11-plan.md)。難度 1（低）到 5（高）是規劃判斷，不是量測值。', '',
  '## 摘要', '', '| 狀態 | POI | 製作單元 |', '|---|---:|---:|', ...OK.filter(s => summary.unitStatus[s]).map(s => `| ${STATUS[s]} | ${summary.poiStatus[s]} | ${summary.unitStatus[s]} |`), `| **合計** | **${summary.pois}** | **${summary.units}** |`, '',
  '| 等級 | 單元 | 依據 |', '|---|---:|---|', `| A 專屬重建 | ${summary.levels.A ?? 0} | 有清楚的正面照 |`, `| B 基本重建 | ${summary.levels.B ?? 0} | 只有局部或遠景照片，其餘推估 |`, `| C 推估基本模型 | ${summary.levels.C ?? 0} | 沒有合法照片；輪廓與位置依 GIS，外觀全部為推估 |`, '',
  '| 負責 | 未驗收單元 | POI | 工作量點數 | 已建模 |', '|---|---:|---:|---:|---:|', ...Object.entries(summary.workload).map(([o, w]) => `| ${OWNER[o]} | ${w.units} | ${w.pois} | ${w.points} | ${w.built} |`)]
md.push('', `## 已驗收`, '', ...head, ...rows(list.filter(u => u.status === 'accepted')))
for (const o of ['claude', 'copilot']) for (const [title, f] of [['已建模，待驗收', u => u.status === 'review'], ['尚未建模', u => u.status !== 'review']]) { const us = open.filter(u => u.owner === o && f(u)); if (us.length) md.push('', `## ${OWNER[o]}：${title}（${us.length} 個單元）`, '', ...head, ...rows(us)) }
md.push('')

// Photo checklist: what to photograph, walked from the pier (greedy nearest neighbour).
const need = open.filter(u => u.images !== 'front').map(u => ({ u, at: u.pois[0].local })), route = []; let here = [586, 741]
while (need.length) { need.sort((a, b) => Math.hypot(a.at[0] - here[0], a.at[1] - here[1]) - Math.hypot(b.at[0] - here[0], b.at[1] - here[1])); const x = need.shift(); route.push(x); here = x.at }
const { twd97ToWgs84 } = await import('../../../src/data/geography/liuqiu-projection.ts')
const shot = u => u.method === 'vessel' ? '停泊時的側面與船首' : u.method === 'harbour' ? '正面、兩側與全景' : u.method === 'temple' ? '正面平拍、兩側、屋頂、龍柱與門' : u.method === 'building' ? '正面平拍、左右斜角、招牌、一樓門面' : '店面正面平拍、左右鄰棟一起入鏡、招牌'
const md2 = [`# Phase 04F 圖幅 11：拍照清單`, '', '由 `node scripts/phase04f/tile11/inventory.mjs` 產生，請勿手動修改。順序從碼頭出發，每次走到最近的下一處；是直線距離，不是步行路線。', '', '## 拍攝方式', '', '1. 手機主鏡頭 1×，站在開放區域，保留原始檔，不要使用美顏或 AI 修圖。', '2. 每處至少三張：**正面平拍、左前、右前**。完整拍到屋頂與地面，左右鄰棟各露出一部分。', '3. 方便的話，請記下**一扇門的寬度與高度**，這是目前最缺的比例尺。', '4. 避開人臉與車牌；不拍室內，不進入私人土地。已歇業或改名的店請直接註明。', '5. 每批照片請附：拍攝日期、是否本人拍攝，以及是否允許**人工判讀、AI 判讀、製作衍生模型、公開衍生模型**。沒有標明允許 AI 判讀的照片，AI 不會開啟。', '', `## 清單（${route.length} 處）`, '', '- 優先「高」：廟宇、碼頭、船舶；「中」：占地 200 m² 以上；其餘為「低」。', '- 沒有照片時，這些景點先使用 C 級推估模型，不會空著。', '', '| 序 | 優先 | 名稱 | 類型 | 座標（WGS84） | 要拍的內容 | 要確認的事 |', '|---:|---|---|---|---|---|---|',
  ...route.map(({ u, at }, i) => { const [lng, lat] = twd97ToWgs84([at[0] + origin[0], at[1] + origin[1]]); return `| ${i + 1} | ${['temple', 'harbour', 'vessel'].includes(u.method) ? '高' : u.pois.some(p => p.footprint.areaM2 >= 200) ? '中' : '低'} | ${esc([...new Set(u.pois.map(p => p.name))].join('、'))} | ${KINDS[u.kind]} | ${lat.toFixed(5)}, ${lng.toFixed(5)} | ${shot(u)} | ${esc(u.note)} |` }), '']
for (const [file, text] of [['artifacts/phase04f/tile11/inventory.json', json], ['docs/phase-04f-3-tile11-inventory.md', md.join('\n')], ['docs/phase-04f-3-tile11-photo-list.md', md2.join('\n')]]) {
  if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) throw Error(`${file} is stale`) }
  else fs.writeFileSync(file, text)
}
console.log(JSON.stringify(summary))
