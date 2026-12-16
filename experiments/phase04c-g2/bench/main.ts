// Phase 04C-G2 dev-only art comparison bench. Same renderer, camera (FOV 36°, 1440×900), lights and REAL builders as the
// 04C-G bench, but the cards and framed windows use the REAL processed trims (p04-trim-ironwork-v1,
// p04-trim-window-framed-v1) through lod-trim-contract-v1 (per-module quads, cell selection by typology and aspect).
// Not part of the site build; nothing here is published. URL: /experiments/phase04c-g2/bench/index.html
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
type Cell = { id: string; uv: number[]; uvNoTopRail?: number[]; moduleM: [number, number]; slotPx: number[]; mipAlphaScale?: number[]; tags?: string[] }

const W = 1440, H = 900
const data = await (await fetch('/artifacts/phase04c/04c-g2/bench/g2-scene.json')).json() as { names: string[]; sets: Record<string, Set> }
const contract = await (await fetch('/data-src/phase04/textures/lod-trim-contract-v1.json')).json()
const style = await (await fetch('/assets/phase04/style-profiles/painted-coast-v1.json')).json() as StyleProfile
const env = await (await fetch('/assets/environment/manifest.json')).json()
const loader = new THREE.TextureLoader()
const atlasTex = await loader.loadAsync(env.atlases['window-atlas'].runtimePath)
atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4
const glazing = new THREE.MeshStandardMaterial({ name: 'window-atlas', map: atlasTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
await loadPaint(style, { material: glazing, cells: env.atlases['window-atlas'].cells })
const palette = paintings.get(style)
if (!palette) throw Error('painted palette unavailable')
install(Kit)

// ---------------------------------------------------------------- real trims and mip chains
const IRON = contract.atlases.ironwork, WIN = contract.atlases.window
const ironCells: Cell[] = IRON.cells, winCells: Cell[] = WIN.cells
const img = async (p: string) => { const i = await loader.loadAsync('/' + p.replace(/^public\//, '')); return i.image as HTMLImageElement }
const ironImg = await img(IRON.near), winImg = await img(WIN.near)
const pixelsOf = (im: HTMLImageElement | HTMLCanvasElement) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height) }

/** Box mips on premultiplied colour down to maxLevel; optional per-cell alpha scale (coverage-preserving) and alpha dilation. */
function chain(src: ImageData, maxLevel: number, cells?: Cell[], mode: 'box' | 'coverage' | 'thick' = 'box') {
  const levels = [src]
  for (let L = 1; L <= maxLevel; L++) {
    const a = levels[L - 1], w = a.width >> 1, h = a.height >> 1, d = new ImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, al = 0
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y * 2 + dy) * a.width + x * 2 + dx) * 4, A = a.data[i + 3]; r += a.data[i] * A; g += a.data[i + 1] * A; b += a.data[i + 2] * A; al += A }
      const o = (y * w + x) * 4
      d.data[o] = al ? r / al : a.data[((y * 2) * a.width + x * 2) * 4]; d.data[o + 1] = al ? g / al : a.data[((y * 2) * a.width + x * 2) * 4 + 1]; d.data[o + 2] = al ? b / al : a.data[((y * 2) * a.width + x * 2) * 4 + 2]; d.data[o + 3] = al / 4
    }
    if (cells && mode !== 'box') for (const c of cells) {
      const f = 2 ** L, [sx, sy, sw, sh] = c.slotPx, s = c.mipAlphaScale?.[L - 1] ?? 1
      const x0 = sx / f, y0 = sy / f, x1 = (sx + sw) / f, y1 = (sy + sh) / f
      if (mode === 'thick' && L >= 3) {   // 1-texel alpha dilation inside the slot (thickening) before the coverage scale
        const copy = d.data.slice()
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          let m = 0
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = Math.min(x1 - 1, Math.max(x0, x + dx)), yy = Math.min(y1 - 1, Math.max(y0, y + dy)); m = Math.max(m, copy[(yy * w + xx) * 4 + 3]) }
          d.data[(y * w + x) * 4 + 3] = (copy[(y * w + x) * 4 + 3] + m) / 2
        }
      }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4 + 3; d.data[o] = Math.min(255, d.data[o] * s) }
    }
    levels.push(d)
  }
  return levels
}
function tex(levels: ImageData[] | null, image: HTMLImageElement | HTMLCanvasElement) {
  const t = levels ? new THREE.Texture(image) : new THREE.Texture(image)
  if (levels) { t.mipmaps = levels as any; t.generateMipmaps = false }
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true
  return t
}
const ironData = pixelsOf(ironImg)
const IRON_TEX = {
  gl: tex(null, ironImg),                                               // GL full chain (box, all levels; bleeds below level 6)
  coverage: tex(chain(ironData, IRON.mips.maxLevel, ironCells, 'coverage'), ironImg),
  thick: tex(chain(ironData, IRON.mips.maxLevel, ironCells, 'thick'), ironImg),
  box6: tex(chain(ironData, IRON.mips.maxLevel), ironImg),             // capped box chain without coverage scales
}
const winTex = tex(chain(pixelsOf(winImg), WIN.mips.maxLevel), winImg)
const ironMat = new THREE.MeshStandardMaterial({ name: 'g2 ironwork', map: IRON_TEX.coverage, alphaTest: .5, vertexColors: true, roughness: .7, metalness: 0, side: THREE.DoubleSide })
const winMat = new THREE.MeshStandardMaterial({ name: 'g2 window trim', map: winTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
// option B: one shared 2048² alpha-tested atlas (windows at 1/2 into 1024², ironwork at 1/2 into 1024×512), GL mips
const shared = document.createElement('canvas'); shared.width = shared.height = 2048
{ const g = shared.getContext('2d')!; g.drawImage(winImg, 0, 0, 1024, 1024); g.drawImage(ironImg, 1024, 0, 1024, 512) }
const sharedTex = tex(null, shared)
const sharedMat = new THREE.MeshStandardMaterial({ name: 'g2 shared atlas (B)', map: sharedTex, alphaTest: .5, vertexColors: true, roughness: .5, metalness: 0, side: THREE.DoubleSide })
type Method = 'gl' | 'gl03' | 'coverage' | 'cov03' | 'thick' | 'a2c' | 'box6'
function setIron(method: Method) {
  ironMat.map = method === 'gl' || method === 'gl03' || method === 'a2c' ? IRON_TEX.gl : method === 'cov03' ? IRON_TEX.coverage : IRON_TEX[method]
  ironMat.alphaTest = method === 'gl03' || method === 'cov03' ? .3 : .5; ironMat.alphaToCoverage = method === 'a2c'; ironMat.needsUpdate = true
}

// ---------------------------------------------------------------- contract mapper (per building)
const TYPO: Record<string, string> = { 'street-house': 'townhouse', guesthouse: 'townhouse', shophouse: 'shophouse-upper', 'detached-house': 'detached', 'large-block': 'large-block', temple: 'old-house' }
const byId = new Map(winCells.map(c => [c.id, c]))
const aspect = (c: Cell) => c.moduleM[0] / c.moduleM[1]
function hash(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 }
function mapper(b: B, sharedAtlas: boolean, railing = 'rail-vbar'): G2Mapper {
  const weights: Record<string, number> = contract.selection.windowByTypology[TYPO[b.typology] ?? 'townhouse'] ?? { 'alu-slider': 1 }
  const tw = (uv: number[], atlas: 'w' | 'i') => !sharedAtlas ? uv : atlas === 'w'
    ? [uv[0] * .5, .5 + uv[1] * .5, uv[2] * .5, .5 + uv[3] * .5] : [.5 + uv[0] * .5, .75 + uv[1] * .25, .5 + uv[2] * .5, .75 + uv[3] * .25]
  let k = 0
  return {
    card(kind, s0, s1, y0, y1) {
      const c = ironCells.find(x => x.id === (kind === 'railing' ? railing : 'grille-vbar'))!
      const n = Math.max(1, Math.round((s1 - s0) / c.moduleM[0])), step = (s1 - s0) / n, uv = tw(kind === 'railing' && c.uvNoTopRail ? c.uvNoTopRail : c.uv, 'i')
      return Array.from({ length: n }, (_, i) => [s0 + i * step, s0 + (i + 1) * step, y0, y1, ...uv])
    },
    window(w, h, grille) {
      const r = w / h, seed = hash(b.id + ':' + (k++ >> 3))   // same choice for a building's windows in groups of 8 panels
      let best: { c: Cell; n: number; score: number } | null = null
      for (const [id, wt] of Object.entries(weights)) {
        if (!wt) continue
        const c = byId.get(id); if (!c) continue
        const n = Math.max(1, Math.round(r / aspect(c))), score = Math.abs(Math.log(n * aspect(c) / r)) - .08 * wt * seed
        if (!best || score < best.score) best = { c, n, score }
      }
      const c0 = best!.c, c = grille && byId.get(c0.id + '-vbar') ? byId.get(c0.id + '-vbar')! : c0, uv = tw(c.uv, 'w')
      return Array.from({ length: best!.n }, (_, i) => [i / best!.n, (i + 1) / best!.n, 0, 1, ...uv])
    },
  }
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
palette.near.set('mask-ironwork', mat('metal'))

// variants: G variants + G2 ones on the real trims
type V2 = Variant | 'g2card' | 'g2atlas' | 'g2shared'
const BASE: Record<string, Variant> = { g2card: 'card', g2atlas: 'atlas', g2shared: 'atlas' }
const LABEL: Record<string, string> = { full: 'V0 原始幾何', trim: 'V2 精簡幾何', g2card: '新鐵件 trim（卡片）', g2atlas: '新窗戶 trim（LOD1）', g2shared: '共用圖集 B（單一材質）', lod2: 'V6 量體' }
let cur = { set: '', target: null as unknown as B, mid: [0, 0], dir: [1, 0], out: [0, 1], shown: [] as B[] }
const centroid = (r: Pt[]) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0])
function useSet(name: string) {
  const s = data.sets[name], t = s.buildings.find(b => b.id === s.target)!
  const f = t.recipe.frontEdge.value ?? 0, a = t.ring[f], c2 = t.ring[(f + 1) % t.ring.length]
  const len = Math.hypot(c2[0] - a[0], c2[1] - a[1]), dir = [(c2[0] - a[0]) / len, (c2[1] - a[1]) / len], out = [dir[1], -dir[0]], mid = [(a[0] + c2[0]) / 2, (a[1] + c2[1]) / 2]
  const shown = s.buildings.filter(b => { const c = centroid(b.ring); return (c[0] - mid[0]) * out[0] + (c[1] - mid[1]) * out[1] <= 3 })
  cur = { set: name, target: t, mid, dir, out, shown }
  const tc = centroid(t.ring)
  sun.position.set(tc[0] + 45, 80, -tc[1] + 35); sun.target.position.set(tc[0], 0, -tc[1]); ground.position.set(tc[0], -.01, -tc[1])
}
const groups = new Map<string, THREE.Group>()
function clear() { for (const [k, g] of groups) { scene.remove(g); g.traverse(o => (o as THREE.Mesh).geometry?.dispose()); groups.delete(k) } }
function variantGroup(v: V2, opts: { mask?: boolean; all?: boolean; railing?: string } = {}) {
  const key = `${cur.set}:${v}:${opts.mask ? 'm' : ''}:${opts.all ? 'a' : 't'}:${opts.railing ?? ''}`
  if (groups.has(key)) return groups.get(key)!
  clear()
  const base = BASE[v] ?? v as Variant
  palette!.near.set('ironwork', v === 'g2shared' ? sharedMat : ironMat)
  palette!.near.set('window-framed', v === 'g2shared' ? sharedMat : winMat)
  const kit = new Kit(style), low = new Kit(style)
  for (const b of opts.all ? cur.shown : [cur.target]) {
    const input = { ring: b.ring, base: 0, foundation: -0.18, recipe: b.recipe, party: b.party }
    const g2 = BASE[v] ? mapper(b, v === 'g2shared', opts.railing) : undefined
    ;(kit as any).__g = hook(base, b.ring, b.comps.map(i => data.names[i]), undefined, g2); (kit as any).__g.mask = !!opts.mask
    if (b.recipe.module === 'temple' && (b.recipe as any).temple) buildTemple(kit, low, input)
    else if (b.recipe.module === 'shelter') buildShelter(kit, low, input)
    else buildTownhouse(kit, low, input)
    finish(kit); (kit as any).__g = undefined
  }
  const group = base === 'lod2' ? low.build(materials, 'g2 massing') : kit.build(materials, 'g2')
  scene.add(group); groups.set(key, group); return group
}

// ---------------------------------------------------------------- camera: frontal at distance d (same FOV / size as production)
const camera = new THREE.PerspectiveCamera(36, W / H, .1, 2000)
const at = (o: number, s: number, y: number) => new THREE.Vector3(cur.mid[0] + cur.out[0] * o + cur.dir[0] * s, y, -(cur.mid[1] + cur.out[1] * o + cur.dir[1] * s))
function setDistance(d: number | 'aerial') {
  const top = (cur.target.recipe.storeys.value ?? 2) * 3.3
  if (d === 'aerial') { camera.position.copy(at(70, 30, 55)); camera.lookAt(at(0, 0, 3)) }
  else { camera.position.copy(at(d, 0, 1.7 + Math.max(0, d - 30) * .06)); camera.lookAt(at(0, 0, Math.min(top * .55, 1.7 + d * .25))) }
  camera.updateMatrixWorld()
}

// ---------------------------------------------------------------- measurement
const gl = renderer.getContext()
const pixels = () => { const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p }
const reference = new Map<string, Uint8Array>()
const black = new THREE.MeshBasicMaterial({ color: 0x000000 })
const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
const whiteCard = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: .5, side: THREE.DoubleSide, toneMapped: false })
function coverage(group: THREE.Group) {
  const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  Object.assign(whiteCard, { map: ironMat.map, alphaTest: ironMat.alphaTest, alphaToCoverage: ironMat.alphaToCoverage }); whiteCard.needsUpdate = true
  group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; saved.set(m, m.material)
    m.material = m.name.endsWith(':mask-ironwork') ? white : m.name.endsWith(':ironwork') ? whiteCard : black })
  const bg = scene.background; scene.background = new THREE.Color(0, 0, 0); ground.visible = false; renderer.shadowMap.autoUpdate = false
  renderer.render(scene, camera)
  const p = pixels(); let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i] > 8) n++
  for (const [m, m0] of saved) m.material = m0
  scene.background = bg; ground.visible = true; renderer.shadowMap.autoUpdate = true
  return n
}
function targetRect() {
  const top = (cur.target.recipe.storeys.value ?? 2) * 3.3 + 2.5
  let x0 = W, y0 = H, x1 = 0, y1 = 0
  for (const [e, n] of cur.target.ring) for (const y of [0, top]) {
    const p = new THREE.Vector3(e, y, -n).project(camera), sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
  }
  return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))]
}
function crop(rect: number[], h = 300, zoom = false) {
  const [x0, y0, x1, y1] = rect, w = x1 - x0, hh = y1 - y0
  const c = document.createElement('canvas')
  if (zoom) {   // 1:1 centre 240×240 of the target, shown at 2× (nearest) — the zoom crop of the comparison sheets
    const cx = Math.round((x0 + x1) / 2 - 120), cy = Math.round((y0 + y1) / 2 - 120)
    c.width = c.height = 480; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false
    g.drawImage(renderer.domElement, Math.max(0, cx), Math.max(0, cy), 240, 240, 0, 0, 480, 480)
  } else {
    const s = h / Math.max(1, hh); c.width = Math.max(1, Math.round(w * s)); c.height = h
    c.getContext('2d')!.drawImage(renderer.domElement, x0, y0, w, hh, 0, 0, c.width, c.height)
  }
  return c.toDataURL('image/jpeg', .9)
}
async function render(set: string, v: V2, d: number | 'aerial', opts: { method?: Method; all?: boolean; crops?: boolean; railing?: string } = {}) {
  if (cur.set !== set) { useSet(set); clear() }
  setIron(opts.method ?? 'coverage')
  const group = variantGroup(v, { all: opts.all, railing: opts.railing })
  setDistance(d)
  renderer.render(scene, camera)
  renderer.shadowMap.autoUpdate = false; renderer.info.reset(); renderer.info.autoReset = false
  renderer.render(scene, camera)
  renderer.shadowMap.autoUpdate = true
  const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  renderer.info.autoReset = true
  let textures = 0; const seen = new Set<THREE.Texture>()
  group.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.map && !seen.has(m.map)) { seen.add(m.map); textures++ } })
  const img = pixels(), key = `${set}:${d}:${opts.all ? 'a' : 't'}`
  let diff = null as null | { meanAbs: number; pctOver24: number }
  if (v === 'full') reference.set(key, img)
  else if (reference.has(key)) {
    const ref = reference.get(key)!; let sum = 0, over = 0
    for (let i = 0; i < img.length; i += 4) { const q = Math.max(Math.abs(img[i] - ref[i]), Math.abs(img[i + 1] - ref[i + 1]), Math.abs(img[i + 2] - ref[i + 2])); sum += q; if (q > 24) over++ }
    diff = { meanAbs: +(sum / (W * H)).toFixed(3), pctOver24: +(100 * over / (W * H)).toFixed(3) }
  }
  const rect = targetRect()
  return { set, variant: v, distance: d, method: opts.method ?? 'coverage', all: !!opts.all, ...info, textures, diff, rect,
    crop: opts.crops ? crop(opts.all ? [0, 0, W, H] : rect, 300) : undefined, zoom: opts.crops && !opts.all ? crop(rect, 0, true) : undefined }
}
async function maskCoverage(set: string, d: number, methods: Method[], railing?: string) {
  if (cur.set !== set) { useSet(set); clear() }
  setDistance(d)
  const res: Record<string, number> = { geometry: coverage(variantGroup('full', { mask: true })) }
  for (const m of methods) { setIron(m); setDistance(d); res[m] = coverage(variantGroup('g2card', { railing })) }
  setIron('coverage')
  return res
}
Object.assign(window, { __bench: { render, maskCoverage, sets: Object.fromEntries(Object.entries(data.sets).map(([k, s]) => [k, { target: s.target, buildings: s.buildings.length }])), labels: LABEL,
  glErrors: () => gl.getError() }, __ready: true })
