// Phase 04D-2 module Gate (contract C8, docs/phase-04d-2-contract-sync.md §2.4).
//
//   node scripts/phase04d/validate-modules.mjs              check the catalog, every module GLB, region module pools and recipe module IDs
//   node scripts/phase04d/validate-modules.mjs --self-test  run the negative cases (each must fail with the expected code)
//
// It adds module-specific checks on top of the Asset Gate (scripts/phase04/validate.mjs), which still runs on the
// ReconstructionAsset records. Nothing here relaxes the Asset Gate: the pivot rule is the same, the triangle caps are
// tighter than the prop budget, and textures are not allowed at all.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectGlb } from '../phase04/validate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const CATALOG = 'data-src/phase04d/modules/street-modules.catalog.json'
const RULES_DIR = 'data-src/phase04d/region-rules'
const RECIPES = ['data-src/phase04d/pilot/baisha-pilot-01.street-block.json', 'data-src/phase04d/context/baisha-pilot-01.context.street-block.json']
const PIVOT_TOL = 0.25            // data-src/phase04/policy/license-policy.json geometry.pivotToleranceM
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))

/** MatKey union parsed from the Kit source, so the catalog cannot drift from the runtime. */
export function kitMatKeys() {
  const src = fs.readFileSync(path.join(ROOT, 'src/scene/phase04b/kit.ts'), 'utf8')
  const m = src.match(/export type MatKey\s*=\s*([^\n]+)/)
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) : []
}

const IDENTITY = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] }
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) <= e)

/** Checks one module GLB against its catalog entry. Returns [{code, msg}]. */
export function checkModule(mod, buf, matKeys) {
  const out = [], err = (code, msg) => out.push({ code, msg: `${mod.assetId}: ${msg}` })
  const info = inspectGlb(buf)
  for (const e of info.errors) err('glb.invalid', e)
  const g = info.gltf
  if (!g) return out
  if ((g.images ?? []).length || (g.textures ?? []).length || (g.samplers ?? []).length) err('module.textures', 'GLB contains images/textures (modules take colour from the Kit tint)')
  for (const mat of g.materials ?? []) {
    if (!matKeys.includes(mat.name)) err('module.material-key', `material "${mat.name}" is not a Kit MatKey`)
    else if (!mod.materialRoles.includes(mat.name)) err('module.material-role', `material "${mat.name}" is not declared in materialRoles`)
    if (mat.pbrMetallicRoughness?.baseColorTexture || mat.normalTexture || mat.emissiveTexture) err('module.textures', `material "${mat.name}" references a texture`)
  }
  for (const mesh of g.meshes ?? []) for (const p of mesh.primitives ?? []) {
    const a = p.attributes ?? {}
    if (a.COLOR_0 !== undefined) err('module.vertex-colour', 'COLOR_0 present (tint comes from the Kit)')
    if (!a.NORMAL && a.NORMAL !== 0) err('module.normals', 'primitive without NORMAL')
  }
  const nodes = g.nodes ?? []
  const meshNodes = nodes.filter(n => n.mesh !== undefined)
  if (meshNodes.length !== 1) err('module.mesh-count', `${meshNodes.length} mesh nodes (need exactly 1)`)
  for (const n of meshNodes) {
    if (n.matrix && !near(n.matrix, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])) err('module.mesh-transform', `mesh node "${n.name}" has a matrix`)
    for (const k of ['translation', 'rotation', 'scale']) if (n[k] && !near(n[k], IDENTITY[k])) err('module.mesh-transform', `mesh node "${n.name}" ${k} ${JSON.stringify(n[k])} (origin must be the main anchor, identity transform)`)
    if (n.children?.length) err('module.mesh-children', `mesh node "${n.name}" has children: anchors must be top-level nodes`)
  }
  const names = new Set(nodes.map(n => n.name))
  for (const a of [...mod.anchors, ...mod.sockets]) if (!names.has(a)) err('module.anchor-missing', `node "${a}" missing`)
  for (const n of nodes) if (n.mesh === undefined && !/^(anchor|socket):/.test(n.name ?? '')) err('module.stray-node', `node "${n.name}" is neither the mesh nor an anchor/socket`)
  if (info.triangles > mod.triangleCap) err('module.triangle-cap', `${info.triangles} tris > cap ${mod.triangleCap}`)
  const { min, max } = info.bounds, size = max.map((v, i) => v - min[i])
  mod.sizeM.forEach((s, i) => { if (Math.abs(size[i] - s) > Math.max(0.02, s * 0.05)) err('module.size', `size ${size.map(v => v.toFixed(3)).join('×')} vs catalog ${mod.sizeM.join('×')}`) })
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2
  if (Math.abs(min[1]) > 0.01 || Math.hypot(cx, cz) > PIVOT_TOL) err('module.pivot', `origin not at bottom centre (minY ${min[1].toFixed(3)}, centre ${cx.toFixed(3)}, ${cz.toFixed(3)})`)
  return out
}

/** Catalog, pools and recipe references. */
export function checkCatalog(cat, rulesList, recipes, matKeys) {
  const out = [], err = (code, msg) => out.push({ code, msg })
  const ids = new Set(), planned = new Set(cat.planned ?? [])
  for (const m of cat.modules) {
    if (ids.has(m.assetId)) err('catalog.duplicate', `${m.assetId} listed twice`)
    ids.add(m.assetId)
    for (const r of m.materialRoles) if (!matKeys.includes(r)) err('catalog.material-key', `${m.assetId}: role "${r}" is not a Kit MatKey`)
    if (!m.anchors.length) err('catalog.anchor', `${m.assetId}: no anchor`)
    if (/liu-?qiu|小琉球|baisha|白沙/i.test(JSON.stringify(m))) err('catalog.place-name', `${m.assetId}: module data names a place (keep places in region rules)`)
  }
  if (JSON.stringify(cat.matKeys) !== JSON.stringify(matKeys)) err('catalog.matkeys-drift', `catalog matKeys differ from kit.ts MatKey (${matKeys.join(',')})`)
  for (const m of cat.modules) for (const e of m.tiling?.ends ?? []) if (!ids.has(e)) err('catalog.tiling', `${m.assetId}: tiling end ${e} not in catalog`)
  // U-12: superseded modules stay on disk as evidence, but nothing may point at them any more
  const byId = new Map(cat.modules.map(m => [m.assetId, m]))
  const retired = new Set(cat.modules.filter(m => m.supersededBy).map(m => m.assetId))
  for (const m of cat.modules) {
    if (m.supersededBy && byId.get(m.supersededBy)?.supersedes !== m.assetId) err('catalog.supersede', `${m.assetId}: supersededBy ${m.supersededBy} does not point back`)
    if (m.supersedes && byId.get(m.supersedes)?.supersededBy !== m.assetId) err('catalog.supersede', `${m.assetId}: supersedes ${m.supersedes} which does not point forward`)
    for (const e of m.tiling?.ends ?? []) if (retired.has(e)) err('catalog.superseded-in-use', `${m.assetId}: tiling end ${e} is superseded`)
  }
  for (const [a, list] of Object.entries(cat.aliases ?? {})) for (const b of [].concat(list)) if (retired.has(b)) err('catalog.superseded-in-use', `alias ${a} → ${b} is superseded by ${byId.get(b).supersededBy}`)
  const known = id => ids.has(id) || planned.has(id)
  for (const [a, list] of Object.entries(cat.aliases ?? {})) for (const b of [].concat(list)) if (!known(b)) err('catalog.alias', `alias ${a} → ${b} resolves to nothing`)
  const resolve = id => known(id) || [].concat(cat.aliases?.[id] ?? []).some(known)
  const tagOf = id => (cat.modules.find(m => m.assetId === id)?.appliesTo ?? []).filter(t => t.startsWith('custom:'))
  for (const { file, rules } of rulesList) {
    const pools = rules.modulePools
    if (!pools) { err('pools.missing', `${file}: no modulePools`); continue }
    for (const [name, list] of Object.entries(pools)) {
      if (name === 'allowTags' || !Array.isArray(list)) continue
      for (const e of list) {
        if (!ids.has(e.assetId)) err('pools.unknown-module', `${file} ${name}: ${e.assetId} is not a built module`)
        if (retired.has(e.assetId)) err('catalog.superseded-in-use', `${file} ${name}: ${e.assetId} is superseded by ${byId.get(e.assetId).supersededBy}`)
        if (!(e.weight > 0)) err('pools.weight', `${file} ${name}: ${e.assetId} weight ${e.weight}`)
        for (const t of tagOf(e.assetId)) if (!(pools.allowTags ?? []).includes(t)) err('pools.tag-not-allowed', `${file} ${name}: ${e.assetId} needs ${t}, not in allowTags`)
      }
    }
  }
  for (const { file, recipe, frozen } of recipes) for (const b of recipe.buildings ?? []) for (const id of b.modules ?? []) {
    if (!resolve(id)) err('recipe.module-unknown', `${file} ${b.featureId}: module ${id} not in catalog, planned or aliases`)
    if (retired.has(id) && !frozen) err('catalog.superseded-in-use', `${file} ${b.featureId}: module ${id} is superseded by ${byId.get(id).supersededBy}`)
  }
  return out
}

function runAll() {
  const cat = read(CATALOG), keys = kitMatKeys()
  const problems = []
  const rulesList = fs.readdirSync(path.join(ROOT, RULES_DIR)).filter(f => f.endsWith('.street-block.json')).sort().map(f => ({ file: f, rules: read(`${RULES_DIR}/${f}`) }))
  // the core recipe is frozen with its 04D-1 names (its output must stay byte-identical); a superseded name in it
  // resolves forward through supersededBy, the way a generic name resolves through aliases
  const recipes = RECIPES.filter(p => fs.existsSync(path.join(ROOT, p))).map(p => ({ file: path.basename(p), recipe: read(p), frozen: !p.includes('/context/') }))
  problems.push(...checkCatalog(cat, rulesList, recipes, keys))
  let tris = 0
  for (const m of cat.modules) {
    const p = path.join(ROOT, cat.output.dir, `${m.assetId}.glb`)
    if (!fs.existsSync(p)) { problems.push({ code: 'module.file-missing', msg: `${m.assetId}: ${p} missing` }); continue }
    const buf = fs.readFileSync(p)
    problems.push(...checkModule(m, buf, keys))
    tris += inspectGlb(buf).triangles
  }
  for (const p of problems) console.log(`BLOCK ${p.code}  ${p.msg}`)
  console.log(`${cat.modules.length} modules, ${tris} triangles in total, ${rulesList.length} region files, ${recipes.length} recipes: ${problems.length ? 'BLOCKED' : 'OK'}`)
  process.exitCode = problems.length ? 1 : 0
}

// ---------------------------------------------------------------- self-test
function repack(buf, edit) {
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const rest = buf.subarray(20 + jsonLen)
  edit(gltf)
  let j = Buffer.from(JSON.stringify(gltf), 'utf8')
  const pad = (4 - (j.length % 4)) % 4
  j = Buffer.concat([j, Buffer.alloc(pad, 0x20)])
  const head = Buffer.alloc(20)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + j.length + rest.length, 8)
  head.writeUInt32LE(j.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  return Buffer.concat([head, j, rest])
}

function selfTest() {
  const cat = read(CATALOG), keys = kitMatKeys()
  const mod = cat.modules.find(m => m.assetId === 'window-frame-v1-1514')
  const good = fs.readFileSync(path.join(ROOT, cat.output.dir, `${mod.assetId}.glb`))
  const probe = path.join(ROOT, 'artifacts/phase04d/04d-1/blender-probe/window-frame-v1.glb')
  const cases = [
    ['good module passes', () => checkModule(mod, good, keys), null],
    ['04D-1 probe (mesh node offset from the anchor)', () => checkModule({ ...mod, materialRoles: ['metal', 'trim', 'glass'] }, fs.readFileSync(probe), keys), 'module.mesh-transform'],
    ['mesh node translated', () => checkModule(mod, repack(good, g => { g.nodes.find(n => n.mesh !== undefined).translation = [0, 0.1, 0] }), keys), 'module.mesh-transform'],
    ['material not a MatKey', () => checkModule(mod, repack(good, g => { g.materials[0].name = 'glossy-red' }), keys), 'module.material-key'],
    ['image embedded', () => checkModule(mod, repack(good, g => { g.images = [{ uri: 'x.png' }] }), keys), 'module.textures'],
    ['anchor missing', () => checkModule(mod, repack(good, g => { g.nodes.find(n => n.name === 'anchor:opening-bottom-centre').name = 'Empty' }), keys), 'module.anchor-missing'],
    ['triangle cap exceeded', () => checkModule({ ...mod, triangleCap: 10 }, good, keys), 'module.triangle-cap'],
    ['catalog size disagrees', () => checkModule({ ...mod, sizeM: [3, 1.57, 0.13] }, good, keys), 'module.size'],
    ['pool names an unbuilt module', () => checkCatalog(cat, [{ file: 'x', rules: { modulePools: { window: [{ assetId: 'window-frame-v9', weight: 1 }] } } }], [], keys), 'pools.unknown-module'],
    ['custom-tag module without allowTags', () => checkCatalog(cat, [{ file: 'x', rules: { modulePools: { life: [{ assetId: 'offering-table-v2', weight: 1 }] } } }], [], keys), 'pools.tag-not-allowed'],
    ['recipe module unknown', () => checkCatalog(cat, [], [{ file: 'r', recipe: { buildings: [{ featureId: 'f', modules: ['spaceship-v1'] }] } }], keys), 'recipe.module-unknown'],
    ['pool uses a superseded module', () => checkCatalog(cat, [{ file: 'x', rules: { modulePools: { awning: [{ assetId: 'rain-awning-v1-1200', weight: 1 }] } } }], [], keys), 'catalog.superseded-in-use'],
    ['recipe uses a superseded module', () => checkCatalog(cat, [], [{ file: 'r', recipe: { buildings: [{ featureId: 'f', modules: ['offering-table-v1'] }] } }], keys), 'catalog.superseded-in-use'],
    ['frozen core recipe may keep a superseded 04D-1 name', () => checkCatalog(cat, [], [{ file: 'r', frozen: true, recipe: { buildings: [{ featureId: 'f', modules: ['temple-bracket-v1'] }] } }], keys), null],
    ['supersede link one-way', () => checkCatalog({ ...cat, modules: cat.modules.map(m => m.assetId === 'gas-cylinder-v2' ? { ...m, supersedes: undefined } : m) }, [], [], keys), 'catalog.supersede'],
    ['place name inside a module', () => checkCatalog({ ...cat, modules: [...cat.modules, { ...mod, assetId: 'x-v1', note: '小琉球專用' }] }, [], [], keys), 'catalog.place-name'],
  ]
  let fail = 0
  for (const [name, fn, code] of cases) {
    const got = fn()
    const ok = code === null ? got.length === 0 : got.some(p => p.code === code)
    if (!ok) fail++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${code ? ` → ${code}` : ''}${ok ? '' : `  got ${JSON.stringify(got.map(p => p.code))}`}`)
  }
  console.log(`${cases.length - fail}/${cases.length} self-tests passed`)
  process.exitCode = fail ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest()
  else runAll()
}
