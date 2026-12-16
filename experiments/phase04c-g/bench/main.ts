// Phase 04C-G dev-only component LOD bench. Renders the REAL builders (read-only) for the heaviest 125 m chunk under the
// variants of ../variants.ts, at fixed views, and reports draw calls, triangles, pixel difference to V0, rasterised
// fragments (overdraw) and grille / railing pixel coverage. Not part of the site build; nothing here is published.
// The ironwork trim sheet and the framed window atlas are SYNTHETIC test textures baked here from the LOD0 member sizes
// (and, for the framed atlas, from the approved window-atlas). They are never written to public/.
// URL: /experiments/phase04c-g/bench/index.html  (driven by experiments/phase04c-g/bench-capture.mjs)
import * as THREE from 'three'
import { Kit, type MatKey } from '../../../src/scene/phase04b/kit'
import { buildTownhouse, buildShelter } from '../../../src/scene/phase04b/building'
import { buildTemple } from '../../../src/scene/phase04b/temple'
import { loadPaint, paintings } from '../../../src/scene/phase04b/paint'
import type { BuildingRecipe, StyleProfile } from '../../../src/scene/phase04b/types'
import { install, hook, finish, VARIANTS, TRIM, FRAMED, type Variant } from '../variants'
type Pt = [number, number]
type Scene = { tile: string; chunkId: string; target: string; names: string[]; buildings: { id: string; ring: Pt[]; party: boolean[]; recipe: BuildingRecipe; comps: number[] }[] }

const W = 1440, H = 900
const data = await (await fetch('/artifacts/phase04c/04c-g/bench/chunk-scene.json')).json() as Scene
const style = await (await fetch('/assets/phase04/style-profiles/painted-coast-v1.json')).json() as StyleProfile
const env = await (await fetch('/assets/environment/manifest.json')).json()
const loader = new THREE.TextureLoader()
const atlasTex = await loader.loadAsync(env.atlases['window-atlas'].runtimePath)
atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4
const windowMat = new THREE.MeshStandardMaterial({ name: 'window-atlas', map: atlasTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
await loadPaint(style, { material: windowMat, cells: env.atlases['window-atlas'].cells })
const palette = paintings.get(style)
if (!palette) throw Error('painted palette unavailable')
install(Kit)

// ---------------------------------------------------------------- synthetic bakes
function ironworkCanvas() {
  const [w, h] = TRIM.size, c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!, pad = TRIM.padV * h, per = w / TRIM.bars
  const strip = (top: number, colour: string, barM: number, spacingM: number, heightM: number, rails: [number, number][]) => {
    const y0 = top + pad, hh = h / 2 - 2 * pad, pxPerM = per / spacingM
    g.fillStyle = colour
    for (let k = 0; k <= TRIM.bars; k++) g.fillRect(k * per - barM * pxPerM / 2, y0, barM * pxPerM, hh)
    for (const [centreM, thickM] of rails) { const yc = y0 + hh - centreM / heightM * hh, t = thickM / heightM * hh; g.fillRect(0, yc - t / 2, w, t) }
  }
  // grille: bars 22 mm every ~0.125 m, rails 40 mm at 0.03 m from top / bottom, 30 mm in the middle (window 1.4 m)
  strip(0, '#4d5759', .022, .125, 1.4, [[.03, .04], [.7, .03], [1.37, .04]])
  // railing: posts 22 mm every ~0.14 m over 0.91 m, bottom rail 40 mm (top rail stays geometry)
  strip(h / 2, '#56615f', .022, .14, .91, [[.02, .04]])
  return c
}
function coverageMips(src: HTMLCanvasElement) {
  // Coverage-preserving mip chain: box filter, then scale alpha so the alpha>=0.5 fraction of each strip matches level 0.
  const levels: ImageData[] = [src.getContext('2d')!.getImageData(0, 0, src.width, src.height)]
  const covered = (d: ImageData, y0: number, y1: number, s = 1) => { let n = 0, t = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < d.width; x++) { t++; if (d.data[(y * d.width + x) * 4 + 3] * s >= 127.5) n++ } return t ? n / t : 0 }
  const target = [covered(levels[0], 0, src.height / 2), covered(levels[0], src.height / 2, src.height)]
  while (levels[levels.length - 1].width > 1 || levels[levels.length - 1].height > 1) {
    const a = levels[levels.length - 1], w = Math.max(1, a.width >> 1), h = Math.max(1, a.height >> 1), d = new ImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, al = 0
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = (Math.min(a.height - 1, y * 2 + dy) * a.width + Math.min(a.width - 1, x * 2 + dx)) * 4, A = a.data[i + 3]
        r += a.data[i] * A; g += a.data[i + 1] * A; b += a.data[i + 2] * A; al += A
      }
      const o = (y * w + x) * 4
      d.data[o] = al ? r / al : 0; d.data[o + 1] = al ? g / al : 0; d.data[o + 2] = al ? b / al : 0; d.data[o + 3] = al / 4
    }
    for (const [k, [y0, y1]] of [[0, [0, h / 2]], [1, [h / 2, h]]] as const) {
      if (h < 2) break
      let lo = 1, hi = 16
      for (let it = 0; it < 18; it++) { const s = (lo + hi) / 2; if (covered(d, Math.floor(y0), Math.floor(y1), s) < target[k]) lo = s; else hi = s }
      for (let y = Math.floor(y0); y < Math.floor(y1); y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4 + 3; d.data[o] = Math.min(255, d.data[o] * hi) }
    }
    levels.push(d)
  }
  return levels
}
function framedCanvas(img: HTMLImageElement | ImageBitmap) {
  const S = 2048, cell = S / FRAMED.cols, pad = FRAMED.pad * S, c = document.createElement('canvas'); c.width = S; c.height = S
  const g = c.getContext('2d')!, cells = env.atlases['window-atlas'].cells as Record<string, { uv: number[] }>
  const IW = (img as any).width, IH = (img as any).height, px = (cell - 2 * pad) / 1.4
  for (const { uv: [l, b, r, t] } of Object.values(cells)) {
    const cx = Math.min(3, Math.floor(l * 4)), cy = Math.min(1, Math.floor(b * 2))
    for (const grille of [false, true]) {
      const row = (grille ? 2 : 0) + cy, x0 = cx * cell + pad, y0 = (FRAMED.rows - 1 - row) * cell + pad, s = cell - 2 * pad
      g.drawImage(img as CanvasImageSource, l * IW, (1 - t) * IH, (r - l) * IW, (t - b) * IH, x0, y0, s, s)
      g.fillStyle = '#dcd8cc'; const f = .045 * px
      g.fillRect(x0, y0, s, f); g.fillRect(x0, y0 + s - f, s, f); g.fillRect(x0, y0, f, s); g.fillRect(x0 + s - f, y0, f, s); g.fillRect(x0 + s / 2 - f / 2, y0, f, s)
      if (grille) {
        g.fillStyle = '#4d5759'; const bars = Math.round(1.4 / .125)
        for (let k = 0; k <= bars; k++) g.fillRect(x0 + k * s / bars - .011 * px, y0, .022 * px, s)
        for (const yc of [.03, .7, 1.37]) g.fillRect(x0, y0 + yc * px - .02 * px, s, .04 * px)
      }
    }
  }
  return c
}
const ironCanvas = ironworkCanvas()
const ironDefault = new THREE.CanvasTexture(ironCanvas)
const ironCoverage = new THREE.Texture(ironCanvas); ironCoverage.mipmaps = coverageMips(ironCanvas) as any; ironCoverage.generateMipmaps = false; ironCoverage.needsUpdate = true
for (const t of [ironDefault, ironCoverage]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4 }
const cardMat = new THREE.MeshStandardMaterial({ name: 'ironwork card', map: ironDefault, alphaTest: .5, vertexColors: true, roughness: .7, metalness: 0, side: THREE.DoubleSide })
const framedTex = new THREE.CanvasTexture(framedCanvas(atlasTex.image)); framedTex.colorSpace = THREE.SRGBColorSpace; framedTex.anisotropy = 4
const framedMat = new THREE.MeshStandardMaterial({ name: 'window framed', map: framedTex, roughness: .35, metalness: 0, side: THREE.DoubleSide })
palette.near.set('ironwork', cardMat); palette.near.set('window-framed', framedMat)

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(); scene.background = new THREE.Color('#e9f1ef')
scene.add(new THREE.HemisphereLight('#fff7e7', '#647d72', 1.45))
const target = data.buildings.find(b => b.id === data.target)!
const tc = target.ring.reduce((s, p) => [s[0] + p[0] / target.ring.length, s[1] + p[1] / target.ring.length], [0, 0])
const sun = new THREE.DirectionalLight('#fff0d4', 2.25); sun.castShadow = true; sun.shadow.normalBias = .025
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, far: 260 })
sun.position.set(tc[0] + 45, 80, -tc[1] + 35); sun.target.position.set(tc[0], 0, -tc[1]); scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 1 }))
ground.rotation.x = -Math.PI / 2; ground.position.set(tc[0], -.01, -tc[1]); ground.receiveShadow = true; scene.add(ground)
const plain = new Map<MatKey | string, THREE.Material>()
const mat = (k: string) => { if (!plain.has(k)) plain.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...(k === 'glass' ? { color: '#9fbccb', metalness: .2, roughness: .3 } : k === 'dark' ? { color: '#2a2a2a' } : {}) })); return plain.get(k)! }
const KEYS: MatKey[] = ['plaster', 'tile', 'brick', 'concrete', 'metal-wall', 'tile-roof', 'metal-roof', 'wood', 'metal', 'glass', 'dark', 'trim', 'awning', 'stone', 'ornament']
const materials = new Map<MatKey, THREE.Material>(KEYS.map(k => [k, mat(k)]))
palette.near.set('mask-ironwork', mat('metal'))

const groups = new Map<string, { group: THREE.Group; ms: number }>()
function variantGroup(v: Variant, mask = false, set: 'target' | 'side' = 'target') {
  const key = v + (mask ? ':mask' : '') + ':' + set
  if (groups.has(key)) return groups.get(key)!
  for (const [k, g] of groups) { scene.remove(g.group); g.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); groups.delete(k) }
  const t0 = performance.now(), kit = new Kit(style), low = new Kit(style)
  for (const b of set === 'target' ? [target] : shown) {
    const input = { ring: b.ring, base: 0, foundation: -0.18, recipe: b.recipe, party: b.party }
    ;(kit as any).__g = hook(v, b.ring, b.comps.map(i => data.names[i])); (kit as any).__g.mask = mask
    if (b.recipe.module === 'temple' && b.recipe.temple) buildTemple(kit, low, input)
    else if (b.recipe.module === 'shelter') buildShelter(kit, low, input)
    else buildTownhouse(kit, low, input)
    finish(kit); (kit as any).__g = undefined
  }
  const group = v === 'lod2' ? low.build(materials, 'bench massing') : kit.build(materials, 'bench')
  const ms = performance.now() - t0
  scene.add(group)
  const entry = { group, ms }; groups.set(key, entry); return entry
}

// ---------------------------------------------------------------- views (relative to the target's front edge)
const f = target.recipe.frontEdge.value ?? 0, a = target.ring[f], c2 = target.ring[(f + 1) % target.ring.length]
const len = Math.hypot(c2[0] - a[0], c2[1] - a[1]), dir = [(c2[0] - a[0]) / len, (c2[1] - a[1]) / len], out = [dir[1], -dir[0]], mid = [(a[0] + c2[0]) / 2, (a[1] + c2[1]) / 2]
// Buildings across the street from the target would stand between the camera and the facade: the bench shows only the
// target's side of the street (centroid at most 3 m in front of the target's front line).
const centroid = (r: Pt[]) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0])
const shown = data.buildings.filter(b => { const c = centroid(b.ring); return (c[0] - mid[0]) * out[0] + (c[1] - mid[1]) * out[1] <= 3 })
const at = (o: number, s: number, y: number) => new THREE.Vector3(mid[0] + out[0] * o + dir[0] * s, y, -(mid[1] + out[1] * o + dir[1] * s))
const VIEWS: Record<string, { eye: THREE.Vector3; look: THREE.Vector3; label: string; set?: 'side' }> = {
  near: { eye: at(9, 0, 1.6), look: at(0, 0, 5), label: '9 m 正面（街道近景）' },
  oblique: { eye: at(6, 9, 1.6), look: at(0, -1, 5), label: '約 11 m、56° 斜看' },
  mid: { eye: at(25, 0, 1.7), look: at(0, 0, 4.5), label: '25 m 正面' },
  grazing: { eye: at(8, 30, 1.7), look: at(0, 0, 4), label: '31 m、75° 掠角' },
  far: { eye: at(60, 0, 6), look: at(0, 0, 4), label: '60 m 正面' },
  veryfar: { eye: at(120, 10, 12), look: at(0, 0, 4), label: '120 m' },
  aerial: { eye: at(70, 30, 55), look: at(0, 0, 3), label: '俯瞰（約 93 m，含同側街廓）', set: 'side' },
}
const camera = new THREE.PerspectiveCamera(36, W / H, .1, 2000)   // production third-person FOV (SceneCanvas.vue)
const setView = (name: string) => { const v = VIEWS[name]; camera.position.copy(v.eye); camera.lookAt(v.look); camera.updateMatrixWorld() }

// ---------------------------------------------------------------- measurement helpers
const gl = renderer.getContext()
const pixels = () => { const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p }
const reference = new Map<string, Uint8Array>()
const rt = new THREE.WebGLRenderTarget(W, H)
const countMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1 / 255, 1 / 255, 1 / 255), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, toneMapped: false })
function fragments() {
  // rasterised fragments with depth test off: every fragment the GPU shades (alpha-tested discards included)
  const bg = scene.background; scene.background = new THREE.Color(0, 0, 0); scene.overrideMaterial = countMat; ground.visible = false
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const cs = renderer.outputColorSpace; renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.setRenderTarget(rt); renderer.render(scene, camera)
  const p = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, p); renderer.setRenderTarget(null)
  scene.overrideMaterial = null; scene.background = bg; ground.visible = true; renderer.toneMapping = tm; renderer.outputColorSpace = cs
  let total = 0, covered = 0, max = 0
  for (let i = 0; i < p.length; i += 4) { const n = p[i]; total += n; if (n) covered++; if (n > max) max = n }
  return { fragments: total, coveredPixels: covered, overdraw: +(total / Math.max(1, covered)).toFixed(3), maxLayers: max }
}
const black = new THREE.MeshBasicMaterial({ color: 0x000000 })
const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
const whiteCard = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: .5, side: THREE.DoubleSide, toneMapped: false })   // texel colour is dark: count any non-black pixel
function coverage(group: THREE.Group) {
  // pixels covered by grille / railing members (geometry 'mask-ironwork' or the card), everything else black (occludes)
  const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; saved.set(m, m.material)
    m.material = m.name.endsWith(':mask-ironwork') ? white : m.name.endsWith(':ironwork') ? Object.assign(whiteCard, { map: cardMat.map }) : black })
  const bg = scene.background; scene.background = new THREE.Color(0, 0, 0); ground.visible = false
  renderer.shadowMap.autoUpdate = false
  renderer.render(scene, camera)
  const p = pixels(); let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i] > 8) n++
  for (const [m, mat0] of saved) m.material = mat0
  scene.background = bg; ground.visible = true; renderer.shadowMap.autoUpdate = true
  return n
}

async function render(v: Variant, view: string, opts: { mips?: 'default' | 'coverage'; stats?: boolean } = {}) {
  cardMat.map = opts.mips === 'coverage' ? ironCoverage : ironDefault; cardMat.needsUpdate = true
  const { group, ms } = variantGroup(v, false, VIEWS[view].set ?? 'target')
  setView(view)
  renderer.render(scene, camera)                                  // shadow map + colour
  renderer.shadowMap.autoUpdate = false; renderer.info.reset(); renderer.info.autoReset = false
  renderer.render(scene, camera)                                  // colour pass only, for the counts
  renderer.shadowMap.autoUpdate = true
  const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  renderer.info.autoReset = true
  const img = pixels()
  let diff = null as null | { meanAbs: number; pctOver24: number }
  if (v === 'full' && !opts.mips) reference.set(view, img)
  else if (reference.has(view)) {
    const ref = reference.get(view)!; let sum = 0, over = 0
    for (let i = 0; i < img.length; i += 4) { const d = Math.max(Math.abs(img[i] - ref[i]), Math.abs(img[i + 1] - ref[i + 1]), Math.abs(img[i + 2] - ref[i + 2])); sum += d; if (d > 24) over++ }
    diff = { meanAbs: +(sum / (W * H)).toFixed(3), pctOver24: +(100 * over / (W * H)).toFixed(3) }
  }
  const extra = opts.stats ? { ...fragments() } : {}
  // re-render the colour frame so the screenshot shows the variant (stats passes drew other things)
  if (opts.stats) renderer.render(scene, camera)
  return { variant: v, view, mips: opts.mips ?? 'default', buildMs: +ms.toFixed(1), ...info, diff, ...extra }
}
async function maskCoverage(view: string) {
  const res: Record<string, number> = {}
  setView(view)
  const set = VIEWS[view].set ?? 'target'
  res.full = coverage(variantGroup('full', true, set).group)
  for (const mips of ['default', 'coverage'] as const) { cardMat.map = mips === 'coverage' ? ironCoverage : ironDefault; setView(view); res['card-' + mips] = coverage(variantGroup('card', false, set).group) }
  return res
}
function targetRect(view: string) {
  // screen-space box of the target building (footprint x 0..roof height), for cropping comparison sheets
  setView(view)
  const top = (target.recipe.storeys.value ?? 2) * 3.3 + 2.5
  let x0 = W, y0 = H, x1 = 0, y1 = 0
  for (const [e, n] of target.ring) for (const y of [0, top]) {
    const p = new THREE.Vector3(e, y, -n).project(camera), sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
  }
  return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))]
}
Object.assign(window, { __bench: { render, maskCoverage, targetRect, shown: shown.length, total: data.buildings.length, views: Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, v.label])), variants: VARIANTS, target: data.target, chunk: data.chunkId }, __ready: true })
