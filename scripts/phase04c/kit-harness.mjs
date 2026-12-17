// Phase 04C-C2 offline geometry harness: runs the REAL Phase 04B/04C-E builders (kit.ts, building.ts, temple.ts; read-only,
// owned by Codex) in Node with Three.js, and attributes every triangle to a component by the source line that emitted it.
// Painted mode reproduces src/scene/streaming/geometry.worker.ts (paintings registered with the 04C-E keys + window cells).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { ROOT } from './region-harness.mjs'

process.setSourceMapsEnabled(true)
const SRC = path.join(ROOT, 'src/scene/phase04b').replaceAll('\\', '/')
export const PAINT_KEYS = ['brick', 'tile-roof', 'plaster', 'tile', 'concrete', 'beam', 'ridge', 'window']

export async function loadKit() {
  // inside the project so the bundle resolves 'three' from node_modules (cache dir is git-ignored with node_modules)
  const dir = path.join(ROOT, 'node_modules/.cache/saunter-04c-kit')
  fs.mkdirSync(dir, { recursive: true })
  const entry = path.join(dir, 'entry.ts')
  fs.writeFileSync(entry, `export {Kit} from '${SRC}/kit'\nexport {buildTownhouse,buildShelter} from '${SRC}/building'\nexport {buildTemple} from '${SRC}/temple'\nexport {paintings} from '${SRC}/paint'\nexport {partyEdges} from '${SRC}/index'\n`)
  const out = path.join(dir, 'kit.bundle.mjs')
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, sourcemap: 'inline', external: ['three'], logLevel: 'silent' })
  return import(pathToFileURL(out).href)
}

// ---- component attribution from source sections (markers are read from the current source, not hard-coded lines)
function sections(file, rules) {
  const lines = fs.readFileSync(path.join(SRC, file), 'utf8').split('\n')
  const marks = rules.map(([name, re]) => [name, lines.findIndex(l => re.test(l)) + 1]).filter(([, n]) => n > 0).sort((a, b) => a[1] - b[1])
  return line => { let hit = 'other'; for (const [name, n] of marks) if (line >= n) hit = name; return hit }
}
const BUILDING = sections('building.ts', [
  ['walls', /^export function wallWithHoles/], ['window-reveal', /^function fillHole/], ['window-frame', /const frame=h\.kind==='glazing'/],
  ['window-sill', /if\(h\.kind==='window'\)\{\s*$/], ['grille', /if\(h\.grille\)\{/], ['door', /\}else if\(h\.kind==='door'\)/],
  ['shutter', /\}else if\(h\.kind==='shutter'\)/], ['open-bay', /\}else if\(h\.kind==='open'\)/], ['other', /^type Recipe=/],
  ['roof-pitched', /^function pitchedRoof/], ['other', /^export function buildTownhouse/], ['massing-low', /\/\/ --- low-detail massing/],
  ['walls', /\/\/ --- storeys/], ['pipes', /pipes and AC on side walls/], ['walls', /\/\/ --- floor bands/], ['bands-plinth', /for\(let s=1;s<S;s\+\+\)\{/],
  ['arcade', /\/\/ --- arcade/], ['balcony', /\/\/ --- balconies/], ['balcony-railing', /const o=along\(e,e\.len\/2,d-\.05\)/],
  ['awning', /\/\/ --- awning/], ['sign', /if\(r\.signFrame\.value&&S>1\)/], ['roof-flat', /\/\/ --- roof/], ['parapet', /for\(const e of E\)\{\s*$/],
  ['stair-housing', /if\(r\.rooftop\.value\.stairHousing/], ['roof-addition', /if\(rk==='flat-addition'&&box\.length>5\)/],
  ['water-tank', /for\(let i=0;i<r\.rooftop\.value\.waterTanks/], ['roof-pitched', /\}else if\(r\.module!=='shelter'\)/],
  ['aircon', /\/\/ --- air conditioners/], ['shelter', /^export function buildShelter/],
])
const TEMPLE = sections('temple.ts', [
  ['temple-other', /^export function buildTemple/], ['temple-platform', /\/\/ --- platform and steps/], ['temple-walls', /\/\/ --- hall walls/],
  ['temple-columns-beams', /\/\/ --- portico columns/], ['temple-roof', /\/\/ --- roofs:/], ['temple-swallowtail', /\/\/ swallowtail ridge:/],
  ['temple-ornaments', /\/\/ ridge ornaments on the main hall only/], ['temple-ornaments', /\/\/ --- lanterns/], ['temple-other', /\/\/ --- low detail/],
])
const FRAME = /phase04b[\\/](building|temple)\.ts:(\d+)/
/** Component of the builder line that is currently calling Kit (needs a bundle with inline source maps). */
export function componentOf(stack = new Error().stack) {
  const m = FRAME.exec(stack.split('\n').slice(2).find(l => FRAME.test(l)) ?? '')
  return !m ? 'other' : m[1] === 'temple' ? TEMPLE(+m[2]) : BUILDING(+m[2])
}

/** Patch Kit.add to record (component, batch key, triangles) for the kit currently being measured. */
// Experiment E1 (harness only): for thin box members, drop the two smallest faces (end caps < 1 cm^2 ... 100 cm^2).
// BoxGeometry index groups are +x,-x,+y,-y,+z,-z (6 indices each). No visible change at third-person distance.
const capCache = new Map()
function capless(geometry, matrix, maxCapM2) {
  if (geometry.type !== 'BoxGeometry' || !matrix) return geometry
  const e = matrix.elements, s = [0, 4, 8].map(o => Math.hypot(e[o], e[o + 1], e[o + 2]))
  const areas = [s[1] * s[2], s[0] * s[2], s[0] * s[1]], axis = areas.indexOf(Math.min(...areas))
  if (areas[axis] > maxCapM2) return geometry
  if (!capCache.has(axis)) {
    const g = geometry.clone(), idx = [...geometry.index.array].filter((_, i) => Math.floor(i / 12) !== axis)
    g.setIndex(idx); capCache.set(axis, g)
  }
  return capCache.get(axis)
}

export function instrument(mod) {
  const proto = mod.Kit.prototype, original = proto.add
  proto.add = function (key, geometry, ...rest) {
    if (this.__experiment?.capless) geometry = capless(geometry, rest[0], this.__experiment.capless)
    if (this.__log) {
      const g = geometry, n = (g.index ? g.index.count : g.getAttribute('position').count) / 3
      const comp = componentOf(new Error().stack)
      const batch = g.userData?.paintRole ?? key
      this.__log.push([comp, batch, n])
      if (this.__capture?.has(comp)) {
        const pos = g.getAttribute('position'), m = rest[0]
        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
          if (m) { const e = m.elements, w = 1; [x, y, z] = [e[0] * x + e[4] * y + e[8] * z + e[12] * w, e[1] * x + e[5] * y + e[9] * z + e[13] * w, e[2] * x + e[6] * y + e[10] * z + e[14] * w] }
          this.__points.push([comp, x, -z, y])   // tile-local east, north, height
        }
      }
    }
    return original.call(this, key, geometry, ...rest)
  }
}

export function paint(mod, style, windows) {
  const dummy = {}
  mod.paintings.set(style, { near: new Map(PAINT_KEYS.map(k => [k, dummy])), far: new Map(), windows })
}
export function windowCells() {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/environment/manifest.json'), 'utf8'))
  return m.atlases['window-atlas'].cells
}

/** Build one building with the real builder; returns triangles per component / batch, low (massing) triangles and timing. */
export function measure(mod, style, ring, recipe, neighbours, capture, experiment) {
  const kit = new mod.Kit(style), low = new mod.Kit(style)
  kit.__log = []; kit.__experiment = experiment
  if (capture) { kit.__capture = new Set(capture); kit.__points = [] }
  const input = { ring, base: 0, foundation: -0.18, recipe, party: mod.partyEdges(ring, neighbours) }
  const t0 = performance.now()
  if (recipe.module === 'temple' && recipe.temple) mod.buildTemple(kit, low, input)
  else if (recipe.module === 'shelter') mod.buildShelter(kit, low, input)
  else mod.buildTownhouse(kit, low, input)
  const ms = performance.now() - t0
  const comp = {}, batch = {}, calls = {}
  for (const [c, b, n] of kit.__log) { comp[c] = (comp[c] ?? 0) + n; batch[b] = (batch[b] ?? 0) + n; calls[c] = (calls[c] ?? 0) + 1 }
  // real batches as the worker merges them (Kit.add redirects painted horizontal plaster to 'trim'; detail roles are separate)
  const batches = {}
  for (const [k, p] of [...kit.parts, ...kit.details]) if (p.pos.length) batches[k] = p.pos.length / 9
  return { triangles: kit.triangles(), low: low.triangles(), comp, calls, batch, batches, ms, input, points: kit.__points ?? [] }
}
