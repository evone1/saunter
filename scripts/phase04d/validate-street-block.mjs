// Phase 04D-1/2: validate StreetBlockRecipe / StreetBlockSurfaceLayer / StreetBlockRegionRules (proposal),
// and from 04D-2 the area set, the context recipe, SurfaceSemanticsTile, AuxiliaryLandCover and the module catalog schema.
//
// Schema: data-src/phase04d/schemas/street-block.schema.json, merged in memory with
// data-src/phase04/schemas/phase04.schema.json (for Evidence and Claim). Same JSON Schema subset as
// scripts/phase04/validate.mjs. phase04.schema.json and validate.mjs are NOT modified until the
// interface contract with Codex is confirmed.
//
// Gates (block = fail):
//   B1 references: every building / road ID exists in the tile; recipe IDs exist in the recipe set
//   B2 files: surface layer, class raster and feature raster exist and match sha256; raster size = bounds / resolution
//   B3 raster values: every class / source / rule id in the PNG is declared in the layer
//   B4 evidence: no 'measured' / 'photo-checked' anywhere; regional-template records are replaceable and <= 0.5 confidence;
//      manual-annotation needs a source of kind manual; official-survey needs a source with an allowed licence
//   B5 rules are generic: no OSM ID (7+ digit number or osm:type:id) inside rule parameters (6-digit survey codes are classes, allowed)
//   B6 region: regionProfileId exists; prop assetSlots exist in RegionProfile.streetFurniture[].where; species slots in RegionProfile.vegetation
//   B7 licences: every source licence is in data-src/phase04/policy/license-policy.json inputLicenses.allowed
//   B8 bounds: block bounds inside the listed tiles
//   B9 areas (04D-2, U-09): area set schema; core area = core recipe bounds; context contains core on the same 0.25 m grid;
//      the context recipe extends the core recipe (sha256), names the area set (sha256), repeats no core building or street
//   B10 tiles: SurfaceSemanticsTile schema; every referenced file exists with its sha256; rows/cols = PNG size; hint raster
//      only non-zero where the class is unknown; overlap reported aligned
//   B11 auxiliary land cover: schema; licence allowed; attribution present; its files match their sha256
//   B12 module catalog: schema (module-level checks are in validate-modules.mjs)
// Self-test: node scripts/phase04d/validate-street-block.mjs --self-test  (mutates copies in memory, expects each gate to fire;
//            also runs every runtime fixture in data-src/phase04d/fixtures against its expect.json)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..')
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const base = read('data-src/phase04/schemas/phase04.schema.json')
const block = read('data-src/phase04d/schemas/street-block.schema.json')
const SCHEMA = { $defs: { ...base.$defs, ...block.$defs } }
const POLICY = read('data-src/phase04/policy/license-policy.json')

const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
function check(value, schema, at, out) {
  if (schema.$ref) return check(value, SCHEMA.$defs[schema.$ref.split('/').pop()], at, out)
  if (schema.const !== undefined && value !== schema.const) return out.push(`${at}: expected ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.some(e => e === value)) return out.push(`${at}: ${JSON.stringify(value)} not in [${schema.enum.join(', ')}]`)
  if (schema.type) {
    const types = [].concat(schema.type), t = typeOf(value)
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return out.push(`${at}: expected ${types.join('|')}, got ${t}`)
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${at}: ${value} < ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${at}: ${value} > ${schema.maximum}`)
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) out.push(`${at}: ${value} <= ${schema.exclusiveMinimum}`)
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at}: "${value}" does not match ${schema.pattern}`)
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${at}: fewer than ${schema.minItems} items`)
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at}: more than ${schema.maxItems} items`)
    if (schema.items) value.forEach((v, i) => check(v, schema.items, `${at}[${i}]`, out))
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at}: missing required "${k}"`)
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) check(v, schema.properties[k], `${at}.${k}`, out)
      else if (schema.additionalProperties === false) out.push(`${at}: unknown property "${k}"`)
      else if (typeof schema.additionalProperties === 'object') check(v, schema.additionalProperties, `${at}.${k}`, out)
    }
  }
}

// minimal PNG reader (8-bit RGB / 16-bit grey, non-interlaced) -> {w, h, channels, data}
function readPng(file) {
  const buf = fs.readFileSync(file)
  let p = 8, w, h, depth, ctype; const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); depth = body[8]; ctype = body[9]; if (body[12]) throw new Error('interlaced PNG') }
    if (type === 'IDAT') idat.push(body)
    p += 12 + len
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ctype], bpp = ch * depth / 8, stride = w * bpp
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c)
      out[y * stride + x] = (row[x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255
    }
  }
  return { w, h, channels: ch, depth, data: out }
}

const SPECIFIC = /\b\d{7,}\b|osm:(way|node|relation):/
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const issues = []
const block_ = (code, msg) => issues.push({ level: 'block', code, msg })

export function validate({ recipe, layer, rules, skipFiles = false }) {
  issues.length = 0
  const s = []
  check(recipe, SCHEMA.$defs.StreetBlockRecipe, 'recipe', s)
  check(layer, SCHEMA.$defs.StreetBlockSurfaceLayer, 'layer', s)
  check(rules, SCHEMA.$defs.StreetBlockRegionRules, 'rules', s)
  s.forEach(m => block_('schema', m))

  // B1 references
  for (const tid of recipe.tileIds) {
    const tile = read(`public/assets/scenes/liu-qiu/${tid}.json`)
    const bids = new Set(tile.buildings.map(b => `osm:way:${b.osmId}`)), rids = new Set(tile.roads.map(r => r.osmId))
    for (const b of recipe.buildings) {
      if (!bids.has(b.featureId)) block_('B1.building', `${b.featureId} not in ${tid}`)
      const set = read(b.recipe.set)
      if (!set.recipes[b.recipe.id]) block_('B1.recipe', `${b.recipe.id} not in ${b.recipe.set}`)
    }
    for (const r of recipe.streets) if (!rids.has(r.osmWayId)) block_('B1.road', `${r.osmWayId} not in ${tid}`)
    // B8 bounds
    const m = tid.match(/E(\d+)-N(\d+)/), [e, n] = [+m[1], +m[2]], [x0, y0, x1, y1] = recipe.boundsEPSG3826
    if (x0 < e || y0 < n || x1 > e + 1000 || y1 > n + 1000) block_('B8.bounds', `block bounds outside ${tid}`)
  }
  // B2 / B3 files and raster
  if (!skipFiles) {
    for (const [k, ref] of Object.entries(recipe.surface)) {
      const f = path.join(ROOT, ref.path)
      if (!fs.existsSync(f)) { block_('B2.missing', `${k}: ${ref.path}`); continue }
      if (sha(f) !== ref.sha256) block_('B2.sha256', `${k}: ${ref.path} changed since the recipe was built`)
    }
    const [x0, y0, x1, y1] = layer.boundsEPSG3826, cols = Math.round((x1 - x0) / layer.resolutionM), rows = Math.round((y1 - y0) / layer.resolutionM)
    const png = readPng(path.join(ROOT, recipe.surface.raster.path))
    if (png.w !== cols || png.h !== rows || png.channels !== 3) block_('B2.size', `class raster ${png.w}x${png.h}x${png.channels}, expected ${cols}x${rows}x3`)
    const cls = new Set(layer.classes.map(c => c.id)), src = new Set(layer.sources.map(c => c.id)), rul = new Set([0, ...layer.rules.map(r => r.id)])
    const seen = [new Set(), new Set(), new Set()]
    for (let i = 0; i < png.data.length; i += 3) for (let c = 0; c < 3; c++) seen[c].add(png.data[i + c])
    for (const v of seen[0]) if (!cls.has(v)) block_('B3.class', `class id ${v} in raster, not declared`)
    for (const v of seen[1]) if (!src.has(v)) block_('B3.source', `source id ${v} in raster, not declared`)
    for (const v of seen[2]) if (!rul.has(v)) block_('B3.rule', `rule id ${v} in raster, not declared`)
    const fpng = readPng(path.join(ROOT, recipe.surface.features.path))
    if (fpng.w !== cols || fpng.h !== rows || fpng.depth !== 16) block_('B2.size', `feature raster ${fpng.w}x${fpng.h} depth ${fpng.depth}`)
  }
  // B4 evidence
  const text = JSON.stringify({ recipe, layer })
  if (/"(measured|photo-checked)"/.test(text)) block_('B4.reality', 'measured / photo-checked evidence is not allowed in 04D-1 data')
  for (const f of [...layer.features, ...layer.lines]) {
    if (f.source === 'regional-template' && (!f.replaceable || f.confidence > 0.5)) block_('B4.template', `${f.id ?? f.class}: template must be replaceable and <= 0.5`)
    if (f.source === 'osm-mapped' && f.replaceable) block_('B4.mapped', `${f.id}: mapped feature marked replaceable`)
  }
  for (const b of recipe.buildings) for (const z of b.frontageZones ?? [])
    if (z.evidence === 'regional-template' && (z.confidence ?? 0) > 0.5) block_('B4.template', `${b.featureId} ${z.kind}: template zone confidence > 0.5`)
  const kinds = new Set(recipe.sources.map(x => x.kind))
  if (layer.features.some(f => f.source === 'manual-annotation') && !kinds.has('manual')) block_('B4.manual', 'manual-annotation features without a manual source')
  if (layer.features.some(f => f.source === 'official-survey') && !kinds.has('official-survey')) block_('B4.survey', 'official-survey features without a survey source')
  // B5 generic rules
  for (const r of layer.rules) if (SPECIFIC.test(JSON.stringify(r.parameters))) block_('B5.specific', `${r.key} parameters name a feature ID`)
  if (SPECIFIC.test(JSON.stringify(rules.surfaceRules))) block_('B5.specific', 'region rules name a feature ID')
  // B6 region
  const rp = path.join(ROOT, `data-src/phase04/region-profiles/${recipe.regionProfileId}.json`)
  if (!fs.existsSync(rp)) block_('B6.region', `region profile ${recipe.regionProfileId} missing`)
  else {
    const region = JSON.parse(fs.readFileSync(rp, 'utf8'))
    const where = new Set((region.streetFurniture ?? []).map(f => f.where)), veg = new Set(Object.keys(region.vegetation ?? {}))
    for (const p of recipe.props) {
      const pool = p.assetSlot.startsWith('module-pool:') ? p.assetSlot.slice(12) : null
      if (pool ? !Array.isArray(rules.modulePools?.[pool]) : !where.has(p.assetSlot)) block_('B6.slot', `${p.slot}: asset slot ${p.assetSlot} not in ${pool ? 'region rules modulePools' : 'RegionProfile.streetFurniture'}`)
    }
    for (const g of recipe.vegetation) if (!veg.has(g.speciesSlot)) block_('B6.species', `${g.id}: species slot ${g.speciesSlot} not in RegionProfile.vegetation`)
    if (rules.regionProfileId !== recipe.regionProfileId) block_('B6.rules', `rules are for ${rules.regionProfileId}`)
  }
  // B7 licences
  for (const x of recipe.sources) if (!POLICY.inputLicenses.allowed.includes(x.license)) block_('B7.license', `${x.id}: ${x.license} not allowed`)
  return [...issues]
}

const CORE = 'data-src/phase04d/pilot/baisha-pilot-01.street-block.json'
const CONTEXT = 'data-src/phase04d/context/baisha-pilot-01.context.street-block.json'
const AREAS = 'data-src/phase04d/pilot/areas.json'
const TILES = ['data-src/phase04d/tiles/core.surface-tile.json', 'data-src/phase04d/tiles/context.surface-tile.json']
const AUX = 'data-src/phase04d/worldcover/liu-qiu.worldcover-v200.json'
const CATALOG = 'data-src/phase04d/modules/street-modules.catalog.json'

function load(file = CORE) {
  const recipe = read(file)
  const layer = read(recipe.surface.layer.path)
  const rules = read(layer.regionRules)
  return { recipe, layer, rules }
}

const fileOk = (ref, code, what, out) => {
  const f = path.join(ROOT, ref.path)
  if (!fs.existsSync(f)) out.push({ level: 'block', code, msg: `${what}: ${ref.path} missing` })
  else if (sha(f) !== ref.sha256) out.push({ level: 'block', code, msg: `${what}: ${ref.path} sha256 differs` })
}

/** B9: area set, and the context recipe against the core recipe. */
export function validateAreas({ areas, core, context }) {
  const out = [], b = (code, msg) => out.push({ level: 'block', code, msg })
  const s = []; check(areas, SCHEMA.$defs.StreetBlockAreaSet, 'areas', s); s.forEach(m => b('schema', m))
  const a = Object.fromEntries(areas.areas.map(x => [x.role, x]))
  if (!a.core || !a.context) { b('B9.roles', 'area set needs one core and one context area'); return out }
  if (JSON.stringify(a.core.boundsEPSG3826) !== JSON.stringify(core.boundsEPSG3826)) b('B9.core-bounds', 'core area bounds differ from the core recipe (the comparison baseline must not move)')
  const [c0, c1, c2, c3] = a.core.boundsEPSG3826, [x0, x1, x2, x3] = a.context.boundsEPSG3826
  if (!(x0 <= c0 && x1 <= c1 && x2 >= c2 && x3 >= c3)) b('B9.contain', 'context does not contain core')
  const step = 0.25, off = [(c0 - x0) / step, (x3 - c3) / step]
  if (off.some(v => Math.abs(v - Math.round(v)) > 1e-6)) b('B9.grid', `context grid not aligned to core (offsets ${off.join(', ')} px)`)
  if (context) {
    if (context.areaRole !== 'context') b('B9.role', 'context recipe areaRole is not context')
    if (JSON.stringify(context.boundsEPSG3826) !== JSON.stringify(a.context.boundsEPSG3826)) b('B9.context-bounds', 'context recipe bounds differ from the context area')
    if (!context.extends || context.extends.path !== CORE) b('B9.extends', 'context recipe must extend the core recipe')
    else fileOk(context.extends, 'B9.extends', 'extends', out)
    if (!context.areaSet || context.areaSet.path !== AREAS) b('B9.area-set', 'context recipe must name the area set')
    else fileOk(context.areaSet, 'B9.area-set', 'areaSet', out)
    if (context.moduleCatalog) fileOk(context.moduleCatalog, 'B9.catalog', 'moduleCatalog', out)
    const cb = new Set(core.buildings.map(x => x.featureId)), cs = new Set(core.streets.map(x => x.osmWayId))
    for (const x of context.buildings) if (cb.has(x.featureId)) b('B9.disjoint', `${x.featureId} is in both recipes`)
    for (const x of context.streets) if (cs.has(x.osmWayId)) b('B9.disjoint', `street ${x.osmWayId} is in both recipes`)
  }
  return out
}

/** B10: SurfaceSemanticsTile descriptors. */
export function validateTiles(tiles) {
  const out = [], b = (code, msg) => out.push({ level: 'block', code, msg })
  for (const t of tiles) {
    const s = []; check(t, SCHEMA.$defs.SurfaceSemanticsTile, t.tileId ?? 'tile', s); s.forEach(m => b('schema', m))
    for (const [k, ref] of [['areaSet', t.areaSet], ...Object.entries(t.layers ?? {}), ...(t.auxiliary ?? []).flatMap(x => [['aux.meta', x.meta], ['aux.hint', x.hintRaster]])]) if (ref) fileOk(ref, 'B10.sha256', `${t.tileId} ${k}`, out)
    const [x0, y0, x1, y1] = t.boundsEPSG3826
    if (t.rows !== Math.round((y1 - y0) / t.resolutionM) || t.cols !== Math.round((x1 - x0) / t.resolutionM)) b('B10.size', `${t.tileId}: rows/cols do not match bounds`)
    const f = path.join(ROOT, t.layers.classes.path)
    if (fs.existsSync(f)) {
      const png = readPng(f)
      if (png.w !== t.cols || png.h !== t.rows) b('B10.size', `${t.tileId}: class raster ${png.w}x${png.h}`)
      const layer = read(t.layers.semantics.path), unknown = layer.classes.find(c => c.key === 'unknown').id
      for (const aux of t.auxiliary) {
        const hf = path.join(ROOT, aux.hintRaster.path)
        if (!fs.existsSync(hf)) continue
        const h = readPng(hf)
        if (h.w !== t.cols || h.h !== t.rows) { b('B10.size', `${t.tileId}: hint raster ${h.w}x${h.h}`); continue }
        let leak = 0
        for (let i = 0; i < h.data.length; i++) if (h.data[i] && png.data[i * 3] !== unknown) leak++
        if (leak) b('B10.aux-scope', `${t.tileId}: hint raster has ${leak} px outside unknown ground`)
        if (!POLICY.inputLicenses.allowed.includes(aux.license)) b('B11.license', `${aux.id}: ${aux.license}`)
      }
    }
    for (const o of t.overlap ?? []) if (!o.aligned) b('B10.overlap', `${t.tileId}: not aligned with ${o.withArea}`)
  }
  return out
}

/** B11: auxiliary land cover metadata and files. */
export function validateAux(meta) {
  const out = [], b = (code, msg) => out.push({ level: 'block', code, msg })
  const s = []; check(meta, SCHEMA.$defs.AuxiliaryLandCover, 'aux', s); s.forEach(m => b('schema', m))
  if (!POLICY.inputLicenses.allowed.includes(meta.source?.license)) b('B11.license', `${meta.id}: ${meta.source?.license} not allowed`)
  if (!(meta.source?.attribution ?? '').trim()) b('B11.attribution', `${meta.id}: attribution missing`)
  for (const [k, f] of Object.entries(meta.files ?? {})) fileOk(f, 'B11.sha256', `${meta.id} ${k}`, out)
  return out
}

/** B12: module catalog schema. */
export function validateCatalogSchema(cat) {
  const s = []; check(cat, SCHEMA.$defs.StreetModuleCatalog, 'catalog', s)
  return s.map(m => ({ level: 'block', code: 'schema', msg: m }))
}

function load04d2() {
  return { areas: read(AREAS), core: read(CORE), context: read(CONTEXT), tiles: TILES.map(read), aux: read(AUX), catalog: read(CATALOG) }
}

if (process.argv.includes('--self-test')) {
  const clone = x => JSON.parse(JSON.stringify(x))
  const cases = [
    ['valid', d => d, null],
    ['unknown building', d => { d.recipe.buildings[0].featureId = 'osm:way:1'; return d }, 'B1.building'],
    ['unknown road', d => { d.recipe.streets[0].osmWayId = 1; return d }, 'B1.road'],
    ['measured claim', d => { d.recipe.buildings[0].frontEdge.evidence = 'measured'; return d }, 'B4.reality'],
    ['template too confident', d => { const f = d.layer.features.find(f => f.source === 'regional-template'); f.confidence = 0.9; return d }, 'B4.template'],
    ['mapped replaceable', d => { const f = d.layer.features.find(f => f.source === 'osm-mapped'); f.replaceable = true; return d }, 'B4.mapped'],
    ['ID in rule', d => { d.layer.rules[0].parameters.only = 727901180; return d }, 'B5.specific'],
    ['unknown prop slot', d => { d.recipe.props[0].assetSlot = 'vending-machine'; return d }, 'B6.slot'],
    ['bad licence', d => { d.recipe.sources[0].license = 'proprietary'; return d }, 'B7.license'],
    ['bounds outside tile', d => { d.recipe.boundsEPSG3826[2] = 187500; return d }, 'B8.bounds'],
    ['schema: wrong crs', d => { d.recipe.crs = 'EPSG:4326'; return d }, 'schema'],
    ['stale file', d => { d.recipe.surface.raster.sha256 = '0'.repeat(64); return d }, 'B2.sha256'],
  ]
  const data = load(); let ok = 0
  for (const [name, mutate, want] of cases) {
    const got = validate(mutate(clone(data)))
    const pass = want === null ? got.length === 0 : got.some(i => i.code === want)
    console.log(pass ? 'PASS' : 'FAIL', name, want ?? '(no issues)', pass ? '' : JSON.stringify(got.slice(0, 3)))
    ok += pass
  }
  // 04D-2 cases
  const d2 = load04d2(), ctx = load(CONTEXT)
  const all = x => [...validate(x.ctx), ...validateAreas(x), ...validateTiles(x.tiles), ...validateAux(x.aux), ...validateCatalogSchema(x.catalog)]
  const base2 = { ...d2, ctx }
  const cases2 = [
    ['04D-2 valid (context recipe, areas, tiles, aux, catalog)', d => d, null],
    ['core area moved', d => { d.areas.areas[0].boundsEPSG3826[0] += 1; return d }, 'B9.core-bounds'],
    ['context grid misaligned', d => { d.areas.areas[1].boundsEPSG3826[0] -= 0.1; return d }, 'B9.grid'],
    ['context repeats a core building', d => { d.context.buildings.push(d.core.buildings[0]); return d }, 'B9.disjoint'],
    ['core recipe changed under the context recipe', d => { d.context.extends.sha256 = '0'.repeat(64); return d }, 'B9.extends'],
    ['tile file stale', d => { d.tiles[0].layers.classes.sha256 = '0'.repeat(64); return d }, 'B10.sha256'],
    ['aux used beyond unknown', d => { d.tiles[1].auxiliary[0].appliesToClasses = ['vegetation-osm']; return d }, 'schema'],
    ['aux attribution missing', d => { d.aux.source.attribution = ' '; return d }, 'B11.attribution'],
    ['pool slot missing in region rules', d => { d.ctx.recipe.props.find(p => p.assetSlot.startsWith('module-pool:')).assetSlot = 'module-pool:nope'; return d }, 'B6.slot'],
    ['catalog module without anchors', d => { d.catalog.modules[0].anchors = []; return d }, 'schema'],
  ]
  for (const [name, mutate, want] of cases2) {
    const got = all(mutate(clone(base2)))
    const pass = want === null ? got.length === 0 : got.some(i => i.code === want)
    console.log(pass ? 'PASS' : 'FAIL', name, want ?? '(no issues)', pass ? '' : JSON.stringify(got.slice(0, 3)))
    ok += pass
  }
  cases.push(...cases2)
  // runtime fixtures (scripts/phase04d/fixtures.py): every tile.json must produce its expect.json gate
  const FIX = 'data-src/phase04d/fixtures'
  for (const name of fs.readdirSync(path.join(ROOT, FIX)).sort()) {
    const exp = read(`${FIX}/${name}/expect.json`), got = validateTiles([read(`${FIX}/${name}/tile.json`)])
    const pass = exp.gate === 'pass' ? got.length === 0 : got.some(i => i.code === exp.gate)
    console.log(pass ? 'PASS' : 'FAIL', `fixture ${name}`, exp.gate === 'pass' ? '(no issues)' : exp.gate, `→ runtime ${exp.runtime}${exp.reason ? ` (${exp.reason})` : ''}`, pass ? '' : JSON.stringify(got.slice(0, 3)))
    ok += pass; cases.push([name])
  }
  console.log(`${ok}/${cases.length}`)
  process.exit(ok === cases.length ? 0 : 1)
} else {
  const got = validate(load())
  const ctxFile = path.join(ROOT, CONTEXT)
  if (fs.existsSync(ctxFile)) {
    const d2 = load04d2()
    for (const i of validate(load(CONTEXT))) got.push({ ...i, msg: `[context] ${i.msg}` })
    got.push(...validateAreas(d2), ...validateTiles(d2.tiles), ...validateAux(d2.aux), ...validateCatalogSchema(d2.catalog))
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'data-src/phase04d/region-rules'))) {
    const out = []; check(read(`data-src/phase04d/region-rules/${f}`), SCHEMA.$defs.StreetBlockRegionRules, f, out)
    out.forEach(m => got.push({ level: 'block', code: 'schema', msg: m }))
    if (SPECIFIC.test(JSON.stringify(read(`data-src/phase04d/region-rules/${f}`).surfaceRules))) got.push({ level: 'block', code: 'B5.specific', msg: f })
  }
  for (const i of got) console.log(i.level.toUpperCase(), i.code, i.msg)
  console.log(got.length ? `BLOCKED (${got.length})` : 'OK: core and context recipes, surface layers, region rules, area set, surface tiles, auxiliary land cover and module catalog pass all gates')
  process.exit(got.length ? 1 : 0)
}
