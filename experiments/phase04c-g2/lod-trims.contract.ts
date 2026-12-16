// Phase 04C-G2 DRAFT for Codex: types of data-src/phase04/textures/lod-trim-contract-v1.json and a usage example.
// Not imported by the site. Codex owns the runtime (paint.ts / kit.ts / SceneChunk); this file only shows the shape and
// the intended use. Proven in experiments/phase04c-g2/bench/main.ts (same maths).
import * as THREE from 'three'

export type UvRect = [u0: number, v0: number, u1: number, v1: number]   // v up (flipY = true)
export type PxRect = [x: number, y: number, w: number, h: number]       // from the top-left of the near output

export interface LodTrimCell {
  id: string                       // e.g. 'rail-vbar', 'alu-slider-vbar'
  label: string
  uv: UvRect                       // the part one quad maps
  uvNoTopRail?: UvRect             // railings: excludes the painted top rail when geometry keeps the handrail
  contentPx: PxRect; slotPx: PxRect
  moduleM: [w: number, h: number]  // world size of one module (design value, regional template)
  stretchV?: boolean               // V maps the whole run height
  repeatV?: boolean                // module repeats in V (grille-hbar)
  tags?: string[]                  // window typology tags
  derivedFrom?: string[]           // composites (window + grille)
  mipAlphaScale?: number[]         // ironwork: alpha scale for mip levels 1..maxLevel (coverage-preserving)
}
export interface LodTrimAtlas {
  assetId: string; provenanceId: string
  near: string; far: string        // repo paths under public/ (strip 'public' for URLs)
  size: [number, number]; farSize: [number, number]
  renderState: 'alpha-test' | 'opaque'
  material: Record<string, unknown>
  mips: { maxLevel: number; filter: string; generateMipmaps: boolean | string }
  placement: string
  cells: LodTrimCell[]
}
export interface LodTrimContract {
  schemaVersion: 1; id: 'lod-trim-contract-v1'; status: string
  lodDistancesM: { lod0Enter: number; lod0Exit: number; lod1To: string }
  atlases: { ironwork: LodTrimAtlas; window: LodTrimAtlas }
  selection: {
    windowByTypology: Record<string, Record<string, number>>
    grilleShare: { none: number; vbar: number; hbar: number }
    railing: Record<'metal' | 'decorative' | 'concrete', string>
    grilleDecorative: string
  }
  fallback: Record<string, string>
  release: Record<string, string>
}

/** Box mips (premultiplied) capped at maxLevel; ironwork: alpha × mipAlphaScale per cell (slots are POT-aligned). */
export function trimMips(src: ImageData, atlas: LodTrimAtlas): ImageData[] {
  const levels = [src]
  for (let L = 1; L <= atlas.mips.maxLevel; L++) {
    const a = levels[L - 1], w = a.width >> 1, h = a.height >> 1, d = new ImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, al = 0
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y * 2 + dy) * a.width + x * 2 + dx) * 4, A = a.data[i + 3]; r += a.data[i] * A; g += a.data[i + 1] * A; b += a.data[i + 2] * A; al += A }
      const o = (y * w + x) * 4, i0 = (y * 2 * a.width + x * 2) * 4
      d.data[o] = al ? r / al : a.data[i0]; d.data[o + 1] = al ? g / al : a.data[i0 + 1]; d.data[o + 2] = al ? b / al : a.data[i0 + 2]; d.data[o + 3] = al / 4
    }
    for (const c of atlas.cells) {
      const s = c.mipAlphaScale?.[L - 1]; if (!s || s === 1) continue
      const f = 2 ** L, [sx, sy, sw, sh] = c.slotPx
      for (let y = sy / f; y < (sy + sh) / f; y++) for (let x = sx / f; x < (sx + sw) / f; x++) { const o = (y * w + x) * 4 + 3; d.data[o] = Math.min(255, d.data[o] * s) }
    }
    levels.push(d)
  }
  return levels
}

/** One shared texture per atlas for the whole scene (ref-counted by the caller, never disposed on a single chunk unload). */
export function trimTexture(image: HTMLImageElement, levels: ImageData[]): THREE.Texture {
  const t = new THREE.Texture(image)
  t.mipmaps = levels as unknown as THREE.Texture['mipmaps']; t.generateMipmaps = false   // uploads levels 0..maxLevel only
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true
  return t
}
/** Measured in 04C-G2: coverage mips + alphaTest 0.3 keep railing coverage at 0.98-1.08 of geometry from 5 to 120 m. */
export const ironworkMaterial = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, alphaTest: .3, side: THREE.DoubleSide, roughness: .7, metalness: 0, vertexColors: true })

/** Quads for a railing / grille run of length L (m) and height H: one quad per module, integer count. */
export function moduleQuads(cell: LodTrimCell, L: number, keepsHandrail = true) {
  const n = Math.max(1, Math.round(L / cell.moduleM[0])), step = L / n, uv = keepsHandrail && cell.uvNoTopRail ? cell.uvNoTopRail : cell.uv
  return Array.from({ length: n }, (_, i) => ({ s0: i * step, s1: (i + 1) * step, uv }))
}

/** Window cell for an opening w × h (m): typology weights first, then the closest aspect with an integer module count. */
export function pickWindow(c: LodTrimContract, typology: string, w: number, h: number, grille: 'none' | 'vbar' | 'hbar', seed: number) {
  const cells = new Map(c.atlases.window.cells.map(x => [x.id, x]))
  const weights = c.selection.windowByTypology[typology] ?? c.selection.windowByTypology.townhouse
  let best: { cell: LodTrimCell; n: number; score: number } | null = null
  for (const [id, wt] of Object.entries(weights)) {
    const cell = cells.get(id); if (!cell || !wt) continue
    const a = cell.moduleM[0] / cell.moduleM[1], n = Math.max(1, Math.round(w / h / a))
    const score = Math.abs(Math.log(n * a * h / w)) - .08 * wt * seed
    if (!best || score < best.score) best = { cell, n, score }
  }
  if (!best) return null
  const withGrille = grille !== 'none' ? cells.get(`${best.cell.id}-${grille}`) : undefined
  return { cell: withGrille ?? best.cell, modules: best.n }
}
