// Phase 04C-G3 dev-only bench: second alpha-mask atlas (p04-atlas-lod-mask-v2) against the v1 textures, M1 pixel identity,
// far shimmer and LOD-switch metrics. Same renderer, camera (FOV 36°, 1440×900), lights and REAL builders as the G2 bench.
// Not part of the site build; nothing here is published. URL: /experiments/phase04c-g3/bench/index.html
//   v1: ridge + beam with their own v1 textures (beam RepeatWrapping) + ironwork v1 trim  -> 3 materials / batches
//   v2: one mask material on p04-atlas-lod-mask-v2: ridge uv remapped into its cell, beam split one quad per period,
//       ironwork cards on the v2 cells                                                    -> 1 material / batch
import * as THREE from 'three'
import { Kit, type MatKey } from '../../../src/scene/phase04b/kit'
import { buildTownhouse, buildShelter } from '../../../src/scene/phase04b/building'
import { buildTemple } from '../../../src/scene/phase04b/temple'
import { loadPaint, paintings } from '../../../src/scene/phase04b/paint'
import type { BuildingRecipe, StyleProfile } from '../../../src/scene/phase04b/types'
import { install, hook, finish, type Variant, type G2Mapper } from '../../phase04c-g/variants'
type Pt = [number, number]
type B = { id: string; typology: string; ring: Pt[]; party: boolean[]; recipe: BuildingRecipe; comps: number[] }
type Set = { tile: string; target: string; buildings: B[] }
type Cell = { id: string; role?: string; uv: number[]; uvNoTopRail?: number[]; moduleM: [number, number]; slotPx: number[]; mipAlphaScale?: number[]; tags?: string[] }
type Mode = 'v1' | 'v2' | 'v1gl'   // v1gl: v1 ironwork with GL-generated full mips and alphaTest 0.5 (pre-G2 default)

const W = 1440, H = 900
const data = await (await fetch('/artifacts/phase04c/04c-g2/bench/g2-scene.json')).json() as { names: string[]; sets: Record<string, Set> }
const c1 = await (await fetch('/data-src/phase04/textures/lod-trim-contract-v1.json')).json()
const c2 = await (await fetch('/data-src/phase04/textures/lod-trim-contract-v2.json')).json()
const style = await (await fetch('/assets/phase04/style-profiles/painted-coast-v1.json')).json() as StyleProfile
const env = await (await fetch('/assets/environment/manifest.json')).json()
const loader = new THREE.TextureLoader()
const atlasTex = await loader.loadAsync(env.atlases['window-atlas'].runtimePath)
atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4
const glazing = new THREE.MeshStandardMaterial({ name: 'window-atlas', map: atlasTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
await loadPaint(style, { material: glazing, cells: env.atlases['window-atlas'].cells })
const palette = paintings.get(style)
if (!palette) throw Error('painted palette unavailable')
const V1_RIDGE = palette.near.get('ridge')!, V1_BEAM = palette.near.get('beam')!
install(Kit)

// ---------------------------------------------------------------- textures with capped, coverage-preserving mip chains
const img = async (p: string) => (await loader.loadAsync('/' + p.replace(/^public\//, ''))).image as HTMLImageElement
const pixelsOf = (im: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height) }
function chain(src: ImageData, maxLevel: number, cells: Cell[], coverage: boolean) {
  const levels = [src]
  for (let L = 1; L <= maxLevel; L++) {
    const a = levels[L - 1], w = a.width >> 1, h = a.height >> 1, d = new ImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, al = 0
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y * 2 + dy) * a.width + x * 2 + dx) * 4, A = a.data[i + 3]; r += a.data[i] * A; g += a.data[i + 1] * A; b += a.data[i + 2] * A; al += A }
      const o = (y * w + x) * 4, i0 = ((y * 2) * a.width + x * 2) * 4
      d.data[o] = al ? r / al : a.data[i0]; d.data[o + 1] = al ? g / al : a.data[i0 + 1]; d.data[o + 2] = al ? b / al : a.data[i0 + 2]; d.data[o + 3] = al / 4
    }
    if (coverage) for (const c of cells) {
      const f = 2 ** L, [sx, sy, sw, sh] = c.slotPx, s = c.mipAlphaScale?.[L - 1] ?? 1
      for (let y = sy / f; y < (sy + sh) / f; y++) for (let x = sx / f; x < (sx + sw) / f; x++) { const o = (y * w + x) * 4 + 3; d.data[o] = Math.min(255, d.data[o] * s) }
    }
    levels.push(d)
  }
  return levels
}
function tex(levels: ImageData[], image: HTMLImageElement) {
  const t = new THREE.Texture(image); t.mipmaps = levels as any; t.generateMipmaps = false
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true
  return t
}
const IRON1 = c1.atlases.ironwork, WIN = c1.atlases.window, MASK = c2.atlases.mask
const iron1Cells: Cell[] = IRON1.cells, maskCells: Cell[] = MASK.cells, winCells: Cell[] = WIN.cells
const [iron1Img, maskImg, winImg] = await Promise.all([img(IRON1.near), img(MASK.near), img(WIN.near)])
const iron1Tex = tex(chain(pixelsOf(iron1Img), IRON1.mips.maxLevel, iron1Cells, true), iron1Img)
const maskTex = tex(chain(pixelsOf(maskImg), MASK.mips.maxLevel, maskCells, true), maskImg)
const winTex = tex(chain(pixelsOf(winImg), WIN.mips.maxLevel, winCells, false), winImg)
const ALPHA = MASK.material.alphaTest   // 0.3 for both modes, so only the atlas differs
const std = (name: string, map: THREE.Texture, alphaTest = ALPHA) => new THREE.MeshStandardMaterial({ name, map, alphaTest, vertexColors: true, roughness: .9, metalness: 0, side: THREE.DoubleSide })
const iron1Mat = std('v1 ironwork', iron1Tex)
const iron1Gl = new THREE.Texture(iron1Img); iron1Gl.colorSpace = THREE.SRGBColorSpace; iron1Gl.minFilter = THREE.LinearMipmapLinearFilter; iron1Gl.anisotropy = 4; iron1Gl.needsUpdate = true
const iron1GlMat = std('v1 ironwork GL mips', iron1Gl, .5)
const maskMat = std('v2 mask atlas', maskTex)
const winMat = new THREE.MeshStandardMaterial({ name: 'g2 window trim', map: winTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
// alphaTest of the v1 ridge material follows the same 0.3 so the comparison isolates the atlas (v1 record says 0.5)
;(V1_RIDGE as THREE.MeshStandardMaterial).alphaTest = ALPHA; V1_RIDGE.needsUpdate = true

// ---------------------------------------------------------------- contract mapper (per building), as in the G2 bench
const TYPO: Record<string, string> = { 'street-house': 'townhouse', guesthouse: 'townhouse', shophouse: 'shophouse-upper', 'detached-house': 'detached', 'large-block': 'large-block', temple: 'old-house' }
const byWin = new Map(winCells.map(c => [c.id, c]))
const aspect = (c: Cell) => c.moduleM[0] / c.moduleM[1]
function hash(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 }
function mapper(b: B, mode: Mode, railing = 'rail-vbar'): G2Mapper {
  const weights: Record<string, number> = c1.selection.windowByTypology[TYPO[b.typology] ?? 'townhouse'] ?? { 'alu-slider': 1 }
  const ironCells = mode === 'v2' ? maskCells : iron1Cells
  let k = 0
  return {
    card(kind, s0, s1, y0, y1) {
      const c = ironCells.find(x => x.id === (kind === 'railing' ? railing : 'grille-vbar'))!
      const n = Math.max(1, Math.round((s1 - s0) / c.moduleM[0])), step = (s1 - s0) / n, uv = kind === 'railing' && c.uvNoTopRail ? c.uvNoTopRail : c.uv
      return Array.from({ length: n }, (_, i) => [s0 + i * step, s0 + (i + 1) * step, y0, y1, ...uv])
    },
    window(w, h, grille) {
      const r = w / h, seed = hash(b.id + ':' + (k++ >> 3))
      let best: { c: Cell; n: number; score: number } | null = null
      for (const [id, wt] of Object.entries(weights)) {
        if (!wt) continue
        const c = byWin.get(id); if (!c) continue
        const n = Math.max(1, Math.round(r / aspect(c))), score = Math.abs(Math.log(n * aspect(c) / r)) - .08 * wt * seed
        if (!best || score < best.score) best = { c, n, score }
      }
      const c0 = best!.c, c = grille && byWin.get(c0.id + '-vbar') ? byWin.get(c0.id + '-vbar')! : c0
      return Array.from({ length: best!.n }, (_, i) => [i / best!.n, (i + 1) / best!.n, 0, 1, ...c.uv])
    },
  }
}

// ---------------------------------------------------------------- v2 conversion of the built ridge / beam / ironwork batches
const ridgeCell = maskCells.find(c => c.role === 'ridge')!, beamCell = maskCells.find(c => c.role === 'beam')!
function attr(g: THREE.BufferGeometry, n: string) { return g.getAttribute(n).array as Float32Array }
/** ridge: uv (0..1) -> cell rect. beam: each panel quad (6 vertices, uv l..r with r = repeat count N) -> N quads, one period each. */
function toMask(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = []
  const push = (p: THREE.Vector3, n: number[], u: number, v: number, c: number[]) => { P.push(p.x, p.y, p.z); N.push(...n); U.push(u, v); C.push(...c) }
  for (const m of meshes) {
    const g = m.geometry, pos = attr(g, 'position'), nor = attr(g, 'normal'), uv = attr(g, 'uv'), col = attr(g, 'color')
    const role = m.name.split(':').pop()
    if (role === 'ironwork') { for (let i = 0; i < pos.length / 3; i++) push(new THREE.Vector3(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]), [nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]], uv[2 * i], uv[2 * i + 1], [col[3 * i], col[3 * i + 1], col[3 * i + 2]]); continue }
    const cell = role === 'ridge' ? ridgeCell : beamCell, [cu0, cv0, cu1, cv1] = cell.uv
    for (let q = 0; q < pos.length / 18; q++) {   // panel(): vertices 0,1,2,0,2,3 of corners p0(l,b) p1(r,b) p2(r,t) p3(l,t)
      const v = (k: number) => new THREE.Vector3(pos[18 * q + 3 * k], pos[18 * q + 3 * k + 1], pos[18 * q + 3 * k + 2])
      const p0 = v(0), p1 = v(1), p2 = v(2), p3 = v(5)
      const l = uv[12 * q], b = uv[12 * q + 1], r = uv[12 * q + 2], t = uv[12 * q + 5]
      const n = [nor[18 * q], nor[18 * q + 1], nor[18 * q + 2]], c = [col[18 * q], col[18 * q + 1], col[18 * q + 2]]
      const vb = cv0 + b * (cv1 - cv0), vt = cv0 + t * (cv1 - cv0)
      if (role === 'ridge') {
        const ul = cu0 + l * (cu1 - cu0), ur = cu0 + r * (cu1 - cu0)
        for (const [p, u, vv] of [[p0, ul, vb], [p1, ur, vb], [p2, ur, vt], [p0, ul, vb], [p2, ur, vt], [p3, ul, vt]] as const) push(p, n, u, vv, c)
        continue
      }
      const periods = Math.max(1, Math.round(r - l))
      for (let i = 0; i < periods; i++) {
        const a0 = i / periods, a1 = (i + 1) / periods
        const q0 = p0.clone().lerp(p1, a0), q1 = p0.clone().lerp(p1, a1), q2 = p3.clone().lerp(p2, a1), q3 = p3.clone().lerp(p2, a0)
        for (const [p, u, vv] of [[q0, cu0, vb], [q1, cu1, vb], [q2, cu1, vt], [q0, cu0, vb], [q2, cu1, vt], [q3, cu0, vt]] as const) push(p, n, u, vv, c)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere()
  return g
}

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(); scene.background = new THREE.Color('#e9f1ef')
scene.add(new THREE.HemisphereLight('#fff7e7', '#647d72', 1.45))
const sun = new THREE.DirectionalLight('#fff0d4', 2.25); sun.castShadow = true; sun.shadow.normalBias = .025
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, far: 260 })
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 1 }))
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground)
const plain = new Map<string, THREE.Material>()
const mat = (k: string) => { if (!plain.has(k)) plain.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...(k === 'glass' ? { color: '#9fbccb', metalness: .2, roughness: .3 } : k === 'dark' ? { color: '#2a2a2a' } : {}) })); return plain.get(k)! }
const KEYS: MatKey[] = ['plaster', 'tile', 'brick', 'concrete', 'metal-wall', 'tile-roof', 'metal-roof', 'wood', 'metal', 'glass', 'dark', 'trim', 'awning', 'stone', 'ornament']
const materials = new Map<MatKey, THREE.Material>(KEYS.map(k => [k, mat(k)]))
// M1: production gives metal-wall and metal-roof two clones of ONE cached roof-corrugated-metal material (same map, params, program)
const metalEntry = env.materials['roof-corrugated-metal']
const metalMap = await loader.loadAsync(metalEntry.runtimeBaseColor)
metalMap.colorSpace = THREE.SRGBColorSpace; metalMap.wrapS = metalMap.wrapT = THREE.RepeatWrapping; metalMap.repeat.set(1 / metalEntry.coverageMeters, 1 / metalEntry.coverageMetersY); metalMap.anisotropy = 4
const metalBase = new THREE.MeshStandardMaterial({ name: 'roof-corrugated-metal', map: metalMap, roughness: metalEntry.roughnessValue })
const metalClone = () => { const m = metalBase.clone(); m.vertexColors = true; m.color.set('#ffffff'); m.side = THREE.DoubleSide; return m }
materials.set('metal-wall', metalClone()); materials.set('metal-roof', metalClone())
palette.near.set('mask-ironwork', mat('metal'))
palette.near.set('window-framed', winMat)

const BASE: Record<string, Variant> = { g2card: 'card', g2atlas: 'atlas' }
let cur = { set: '', target: null as unknown as B, mid: [0, 0], dir: [1, 0], out: [0, 1], shown: [] as B[] }
const centroid = (r: Pt[]) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0])
function useSet(name: string) {
  const s = data.sets[name], t = s.buildings.find(b => b.id === s.target)!
  const f = t.recipe.frontEdge.value ?? 0, a = t.ring[f], c = t.ring[(f + 1) % t.ring.length]
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]), dir = [(c[0] - a[0]) / len, (c[1] - a[1]) / len], out = [dir[1], -dir[0]], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
  const shown = s.buildings.filter(b => { const cc = centroid(b.ring); return (cc[0] - mid[0]) * out[0] + (cc[1] - mid[1]) * out[1] <= 3 })
  cur = { set: name, target: t, mid, dir, out, shown }
  const tc = centroid(t.ring)
  sun.position.set(tc[0] + 45, 80, -tc[1] + 35); sun.target.position.set(tc[0], 0, -tc[1]); ground.position.set(tc[0], -.01, -tc[1])
}
let group: THREE.Group | null = null, groupKey = ''
function clear() { if (group) { scene.remove(group); group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); group = null; groupKey = '' } }
type Opts = { mode?: Mode; all?: boolean; railing?: string; mask?: boolean; m1?: boolean }
function build(v: Variant | 'g2card' | 'g2atlas', o: Opts) {
  const mode = o.mode ?? 'v1', key = JSON.stringify([cur.set, v, mode, !!o.all, o.railing ?? '', !!o.mask, !!o.m1])
  if (key === groupKey && group) return group
  clear()
  const base = BASE[v] ?? v as Variant
  palette!.near.set('ironwork', mode === 'v1gl' ? iron1GlMat : iron1Mat); palette!.near.set('ridge', V1_RIDGE); palette!.near.set('beam', V1_BEAM)
  const kit = new Kit(style), low = new Kit(style)
  for (const b of o.all ? cur.shown : [cur.target]) {
    const input = { ring: b.ring, base: 0, foundation: -0.18, recipe: b.recipe, party: b.party }
    ;(kit as any).__g = hook(base, b.ring, b.comps.map(i => data.names[i]), undefined, BASE[v] ? mapper(b, mode, o.railing) : undefined); (kit as any).__g.mask = !!o.mask
    if (b.recipe.module === 'temple' && (b.recipe as any).temple) buildTemple(kit, low, input)
    else if (b.recipe.module === 'shelter') buildShelter(kit, low, input)
    else buildTownhouse(kit, low, input)
    finish(kit); (kit as any).__g = undefined
  }
  const g = base === 'lod2' ? low.build(materials, 'g3 massing') : kit.build(materials, 'g3')
  if (mode === 'v2') {   // ironwork + ridge + beam -> one mask batch
    const parts = g.children.filter(c => /:(ironwork|ridge|beam)$/.test(c.name)) as THREE.Mesh[]
    if (parts.length) {
      const mesh = new THREE.Mesh(toMask(parts), maskMat); mesh.name = 'g3:mask'; mesh.castShadow = mesh.receiveShadow = true
      for (const p of parts) { g.remove(p); p.geometry.dispose() }
      g.add(mesh)
    }
  }
  if (o.m1) {   // metal-roof -> metal-wall: concatenate the two batches, keep the metal-wall material
    const wall = g.children.find(c => c.name.endsWith(':metal-wall')) as THREE.Mesh | undefined, roof = g.children.find(c => c.name.endsWith(':metal-roof')) as THREE.Mesh | undefined
    if (wall && roof) {
      const merged = new THREE.BufferGeometry()
      for (const n of ['position', 'normal', 'uv', 'color']) { const a = attr(wall.geometry, n), b = attr(roof.geometry, n), out = new Float32Array(a.length + b.length); out.set(a); out.set(b, a.length); merged.setAttribute(n, new THREE.BufferAttribute(out, n === 'uv' ? 2 : 3)) }
      merged.computeBoundingSphere(); wall.geometry.dispose(); wall.geometry = merged; g.remove(roof); roof.geometry.dispose()
    }
  }
  scene.add(g); group = g; groupKey = key; return g
}

// ---------------------------------------------------------------- camera
const camera = new THREE.PerspectiveCamera(36, W / H, .1, 2000)
const at = (o: number, s: number, y: number) => new THREE.Vector3(cur.mid[0] + cur.out[0] * o + cur.dir[0] * s, y, -(cur.mid[1] + cur.out[1] * o + cur.dir[1] * s))
function setDistance(d: number | 'aerial', lateral = 0) {
  const top = (cur.target.recipe.storeys.value ?? 2) * 3.3
  if (d === 'aerial') { camera.position.copy(at(70, 30 + lateral, 55)); camera.lookAt(at(0, lateral, 3)) }
  else { camera.position.copy(at(d, lateral, 1.7 + Math.max(0, d - 30) * .06)); camera.lookAt(at(0, lateral, Math.min(top * .55, 1.7 + d * .25))) }
  camera.updateMatrixWorld()
}

// ---------------------------------------------------------------- measurement
const gl = renderer.getContext()
const pixels = () => { const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p }
function draw() {
  renderer.render(scene, camera)
  renderer.shadowMap.autoUpdate = false; renderer.info.reset(); renderer.info.autoReset = false
  renderer.render(scene, camera)
  renderer.shadowMap.autoUpdate = true
  const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  renderer.info.autoReset = true
  return info
}
function targetRect() {
  const top = (cur.target.recipe.storeys.value ?? 2) * 3.3 + 3.5
  let x0 = W, y0 = H, x1 = 0, y1 = 0
  for (const [e, n] of cur.target.ring) for (const y of [0, top]) {
    const p = new THREE.Vector3(e, y, -n).project(camera), sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
  }
  // readPixels rows start at the bottom
  return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))]
}
const lin = (c: number) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4 }
const LUT = Float32Array.from({ length: 256 }, (_, i) => lin(i))
function lab(r: number, g: number, b: number) {
  const R = LUT[r], G = LUT[g], Bl = LUT[b]
  const f = (t: number) => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
  const x = f((.4124 * R + .3576 * G + .1805 * Bl) / .95047), y = f(.2126 * R + .7152 * G + .0722 * Bl), z = f((.0193 * R + .1192 * G + .9505 * Bl) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** Art vs geometry split (docs/phase-04c-g3-art-audit.md §2): pixel diff as G/G2, plus colour (ΔE, luminance) and silhouette (edge IoU). */
function compare(a: Uint8Array, b: Uint8Array, rect: number[]) {
  const [x0, y0t, x1, y1t] = rect, y0 = H - y1t, y1 = H - y0t   // GL rows from the bottom
  let n = 0, sum = 0, over = 0, dE = 0, dL = 0, dLabs = 0
  const w = x1 - x0, h = y1 - y0, ea = new Uint8Array(w * h), eb = new Uint8Array(w * h)
  const luma = (p: Uint8Array, i: number) => .2126 * p[i] + .7152 * p[i + 1] + .0722 * p[i + 2]
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * W + x) * 4
    const q = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += q; if (q > 24) over++
    const la = lab(a[i], a[i + 1], a[i + 2]), lb = lab(b[i], b[i + 1], b[i + 2])
    dE += Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]); dL += la[0] - lb[0]; dLabs += Math.abs(la[0] - lb[0]); n++
    if (x > x0 && x < x1 - 1 && y > y0 && y < y1 - 1) {
      for (const [p, e] of [[a, ea], [b, eb]] as const) {
        const gx = luma(p, i + 4) - luma(p, i - 4), gy = luma(p, i + 4 * W) - luma(p, i - 4 * W)
        if (Math.hypot(gx, gy) > 40) e[(y - y0) * w + (x - x0)] = 1
      }
    }
  }
  // edge IoU with 1 px tolerance: an edge pixel matches if the other image has an edge within its 3×3 neighbourhood
  const near = (e: Uint8Array, k: number) => { const x = k % w, y = (k / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && e[yy * w + xx]) return true } return false }
  let na = 0, nb = 0, ma = 0, mb = 0
  for (let k = 0; k < w * h; k++) { if (ea[k]) { na++; if (near(eb, k)) ma++ } if (eb[k]) { nb++; if (near(ea, k)) mb++ } }
  return { meanAbs: +(sum / Math.max(1, n)).toFixed(3), pctOver24: +(100 * over / Math.max(1, n)).toFixed(3), deltaE: +(dE / Math.max(1, n)).toFixed(3),
    lightnessShift: +(dL / Math.max(1, n)).toFixed(3), lightnessAbs: +(dLabs / Math.max(1, n)).toFixed(3),
    edgeRecall: na ? +(ma / na).toFixed(4) : null, edgePrecision: nb ? +(mb / nb).toFixed(4) : null, edges: [na, nb], px: n }
}
function crop(rect: number[], h = 300) {
  const [x0, y0, x1, y1] = rect, w = x1 - x0, hh = y1 - y0, c = document.createElement('canvas'), s = h / Math.max(1, hh)
  c.width = Math.max(1, Math.round(w * s)); c.height = h
  c.getContext('2d')!.drawImage(renderer.domElement, x0, y0, w, hh, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', .9)
}
function zoom(rect: number[], focus?: THREE.Vector3) {
  let cx = Math.round((rect[0] + rect[2]) / 2 - 120), cy = Math.round((rect[1] + rect[3]) / 2 - 120)
  if (focus) { const p = focus.clone().project(camera); cx = Math.round((p.x + 1) / 2 * W - 120); cy = Math.round((1 - p.y) / 2 * H - 120) }
  const c = document.createElement('canvas'); c.width = c.height = 480; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false
  g.drawImage(renderer.domElement, Math.min(W - 240, Math.max(0, cx)), Math.min(H - 240, Math.max(0, cy)), 240, 240, 0, 0, 480, 480)
  return c.toDataURL('image/jpeg', .9)
}
const store = new Map<string, Uint8Array>()
async function render(set: string, v: Variant | 'g2card' | 'g2atlas', d: number | 'aerial', o: Opts & { crops?: boolean; ref?: string; save?: string; focus?: number[] } = {}) {
  if (cur.set !== set) { useSet(set); clear() }
  const g = build(v, o)
  setDistance(d)
  const info = draw()
  const batches = g.children.length
  const p = pixels(), rect = targetRect()
  if (o.save) store.set(o.save, p)
  const cmp = o.ref && store.has(o.ref) ? compare(p, store.get(o.ref)!, rect) : null
  const full = o.ref && store.has(o.ref) ? compare(p, store.get(o.ref)!, [0, 0, W, H]) : null
  const focus = o.focus ? new THREE.Vector3(o.focus[0], o.focus[1], o.focus[2]) : undefined
  return { set, variant: v, distance: d, mode: o.mode ?? 'v1', m1: !!o.m1, ...info, batches, rect, cmp, full: full && { meanAbs: full.meanAbs, pctOver24: full.pctOver24, maxPixels: full.px },
    crop: o.crops ? crop(o.all ? [0, 0, W, H] : rect) : undefined, zoom: o.crops && !o.all ? zoom(rect, focus) : undefined }
}
/** temple ornament anchor points (screen-space zoom on the ridge or the beam) */
function anchors() {
  const box = new THREE.Box3(), out: Record<string, number[]> = {}
  if (!group) return out
  for (const c of group.children) if (/:(ridge|beam|mask)$/.test(c.name)) { box.setFromObject(c); const ce = box.getCenter(new THREE.Vector3()); out[c.name] = [ce.x, ce.y, ce.z, box.max.y] }
  return out
}
/** Far shimmer: alpha-test coverage of the mask batch for 16 sub-pixel lateral camera offsets (a quarter pixel each). */
function shimmer(set: string, v: Variant | 'g2card' | 'g2atlas', d: number, o: Opts = {}) {
  if (cur.set !== set) { useSet(set); clear() }
  const g = build(v, o)
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }), black = new THREE.MeshBasicMaterial({ color: 0 })
  const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  g.traverse(x => { const m = x as THREE.Mesh; if (!m.isMesh) return; saved.set(m, m.material)
    const src = m.material as THREE.MeshStandardMaterial
    if (/:(mask|ironwork|mask-ironwork|ridge|beam)$/.test(m.name)) { const w = white.clone(); if (src.map && src.alphaTest) { w.map = src.map; w.alphaTest = src.alphaTest; w.color.set(0xffffff) } m.material = w } else m.material = black })
  const bg = scene.background; scene.background = new THREE.Color(0, 0, 0); ground.visible = false
  const pix = 2 * d * Math.tan(THREE.MathUtils.degToRad(18)) / H, counts: number[] = [], lum: number[] = []
  for (let k = 0; k < 16; k++) {
    setDistance(d, k * pix / 4)
    renderer.render(scene, camera)
    const p = pixels(); let n = 0, s = 0
    for (let i = 0; i < p.length; i += 4) { if (p[i] > 127) n++; s += p[i] }
    counts.push(n); lum.push(s / 255)
  }
  for (const [m, m0] of saved) m.material = m0
  scene.background = bg; ground.visible = true
  const stat = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); return { mean: +m.toFixed(1), cv: m ? +(sd / m).toFixed(4) : null } }
  // frame-to-frame flip rate of covered pixels is approximated by the coverage CV (static scene, sub-pixel motion only)
  return { set, variant: v, distance: d, mode: o.mode ?? 'v1', coverage: stat(counts), luminance: stat(lum), samples: counts }
}
Object.assign(window, { __bench: { render, shimmer, anchors, sets: Object.fromEntries(Object.entries(data.sets).map(([k, s]) => [k, { target: s.target, buildings: s.buildings.length }])), glErrors: () => gl.getError() }, __ready: true })
