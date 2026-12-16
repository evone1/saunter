// Phase 04C-G experiment: component LOD variants applied to the REAL Phase 04B/04C-E builder output.
// The builders (kit.ts, building.ts, temple.ts; Codex modules) are NOT modified: this file patches Kit.prototype.add
// at experiment time only, in Node (experiments/phase04c-g/bench-build.mjs) or in the dev-only bench page.
// Every add() call is tagged with the builder component that emitted it (window-frame, grille, balcony-railing ...);
// the tag comes from a recorded sequence (the builders are deterministic for a given recipe).
import * as THREE from 'three'

export type Variant = 'full' | 'e1' | 'trim' | 'ribbon' | 'card' | 'atlas' | 'lod2'
export const VARIANTS: Variant[] = ['full', 'e1', 'trim', 'ribbon', 'card', 'atlas', 'lod2']
export const VARIANT_LABEL: Record<Variant, string> = {
  full: 'V0 原始完整幾何', e1: 'V1 去端面（E1）', trim: 'V2 去端面＋背面', ribbon: 'V3 細構件只留正面',
  card: 'V4 鐵窗／欄杆透明卡片', atlas: 'V5 窗框鐵窗烘入圖集', lod2: 'V6 量體（現行 LOD2）',
}
type Pt = [number, number]
type V3 = [number, number, number]

/** Card placed where a grille or a run of railing posts was. Trim-sheet UV: u tiles every 8 bars, v = strip. */
export type CardRec = { kind: 'grille' | 'railing'; origin: V3; u: V3; out: V3; s0: number; s1: number; y0: number; y1: number; spacing: number; firstBar: number }

/** Trim-sheet layout shared by the bake (bench page) and the UVs (here). Strip rows in v, both 1024 px wide. */
export const TRIM = { size: [1024, 512] as [number, number], bars: 8, strips: { grille: [0.5, 1.0], railing: [0.0, 0.5] } as Record<'grille' | 'railing', [number, number]>, padV: 16 / 512 }
/** Framed window atlas: 4 x 4 cells; rows 0-1 framed glazing, rows 2-3 framed glazing + grille (same 8 source cells). */
export const FRAMED = { cols: 4, rows: 4, pad: 16 / 2048 }

const FACADE = new Set(['window-reveal', 'window-frame', 'window-sill', 'grille', 'balcony-railing', 'shutter'])
const WINDOW = new Set(['window-reveal', 'window-frame', 'window-sill', 'grille'])

type Pending = { geometry: THREE.BufferGeometry; uv: number[] }
export type Hook = {
  variant: Variant
  ring: Pt[]
  comps: string[]
  i: number
  attribute?: () => string         // Node attribution pass (stack based); otherwise comps[] is replayed
  cards: CardRec[]
  run: { comp: string; boxes: THREE.Matrix4[]; kept: number } | null
  hole: { kind: 'window' | 'other'; panels: Pending[]; grille: boolean } | null
  last: string
  mask?: boolean                   // bench mask pass: route grille / railing thin members to their own batch
  g2?: G2Mapper                    // 04C-G2: real trims (per-module quads, cell selection); G behaviour when absent
}
/** 04C-G2 (experiments/phase04c-g2): map card runs and window panels onto the real trims of lod-trim-contract-v1. */
export type G2Mapper = {
  /** quads for a card run: [[s0, s1, y0, y1, u0, v0, u1, v1], ...] in run coordinates */
  card: (kind: 'grille' | 'railing', s0: number, s1: number, y0: number, y1: number) => number[][]
  /** quads for a window panel of size w x h (m): [[x0, x1, y0, y1, u0, v0, u1, v1], ...] with x, y in 0..1 of the panel */
  window: (w: number, h: number, grille: boolean) => number[][]
}

// ---------------------------------------------------------------- geometry helpers
const FACE_CACHE = new Map<number, THREE.BufferGeometry>()
function boxFaces(src: THREE.BufferGeometry, keep: number) {
  // BoxGeometry index groups: +x,-x,+y,-y,+z,-z, 6 indices each (1 segment).
  if (keep === 63) return src
  let g = FACE_CACHE.get(keep)
  if (!g) {
    g = src.clone()
    const idx = [...src.index!.array].filter((_, i) => keep & (1 << Math.floor(i / 6)))
    g.setIndex(idx); FACE_CACHE.set(keep, g)
  }
  return g
}
const col = (m: THREE.Matrix4, k: number) => new THREE.Vector3(m.elements[k * 4], m.elements[k * 4 + 1], m.elements[k * 4 + 2])
function nearestOut(ring: Pt[], e: number, n: number): THREE.Vector3 {
  let best = Infinity, out = new THREE.Vector3(1, 0, 0)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9
    const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (L * L)))
    const d = Math.hypot(a[0] + dx * t - e, a[1] + dy * t - n)
    if (d < best) { best = d; out = new THREE.Vector3(dy / L, 0, dx / L) }   // outward (dy,-dx) in (e,n) -> three (x, 0, -n)
  }
  return out
}
function cylinder(src: THREE.CylinderGeometry, segments: number) {
  const p = src.parameters, g = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, segments)
  const keep = g.groups.filter(gr => gr.materialIndex !== 2)    // drop the bottom cap (sits on a platform / on the tank)
  const idx = keep.flatMap(gr => [...g.index!.array.slice(gr.start, gr.start + gr.count)])
  g.setIndex(idx); g.clearGroups()
  return g
}

// ---------------------------------------------------------------- install
type KitLike = { add: (...a: any[]) => void; prototype: any }
export function install(Kit: { prototype: any }) {
  const proto = Kit.prototype
  if (proto.__g04) return
  const original = proto.add
  proto.__g04 = original
  proto.add = function (this: any, key: string, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 | null, tint: any, shade?: string, uv?: string) {
    const h: Hook | undefined = this.__g
    if (!h || h.variant === 'full' && !h.mask && !h.attribute) return original.call(this, key, geometry, matrix, tint, shade, uv)
    let comp: string
    if (h.attribute) { comp = h.attribute(); h.comps.push(comp) } else comp = h.comps[h.i++] ?? 'other'
    const v = h.variant
    // ---- run / hole boundaries
    if (h.run && (comp !== h.run.comp || (comp === 'grille' && h.last !== 'grille'))) flushRun(this, h)
    if (h.hole && (!WINDOW.has(comp) || (comp === 'window-reveal' && h.last !== 'window-reveal'))) flushHole(this, h, original)
    if (WINDOW.has(comp) && !h.hole) h.hole = { kind: 'other', panels: [], grille: false }
    h.last = comp
    const role = geometry.userData?.paintRole as string | undefined
    if (role === 'window' && h.hole) h.hole.kind = 'window'
    if (key === 'glass' && h.hole) h.hole.kind = 'other'
    if (comp === 'grille' && h.hole) h.hole.grille = true

    // ---- V5 atlas: window panels wait for the end of the hole (grille or not decides the atlas row)
    if (v === 'atlas' && role === 'window' && h.hole) {
      const u = geometry.getAttribute('uv') as THREE.BufferAttribute
      h.hole.panels.push({ geometry: geometry.clone(), uv: [u.getX(0), u.getY(0), u.getX(2), u.getY(2)] }); return
    }
    const isBox = (geometry as any).type === 'BoxGeometry' && matrix
    if (!isBox) {
      if (comp === 'water-tank' && (geometry as any).type === 'CylinderGeometry' && v !== 'full' && v !== 'e1')
        return original.call(this, key, cylinder(geometry as THREE.CylinderGeometry, 10), matrix, tint, shade, uv)
      return original.call(this, key, geometry, matrix, tint, shade, uv)
    }
    const m = matrix!, s = [0, 1, 2].map(k => col(m, k).length()), dims = [...s].sort((a, b) => a - b)
    const thin = dims[0] <= .06 && dims[1] <= .06
    const c = new THREE.Vector3().setFromMatrixPosition(m)
    const out = FACADE.has(comp) ? nearestOut(h.ring, c.x, -c.z) : null
    const vertical = col(m, 1).normalize().y > .9 && s[1] > .5 && s[0] <= .06 && s[2] <= .06
    const along = out ? Math.abs(col(m, 0).normalize().dot(out)) > .9 : false

    // ---- members a card replaces: grille bars + rails; railing posts + bottom rail (top rail and side returns stay geometry)
    let toCard = false
    if (thin && comp === 'grille') toCard = true
    else if (thin && comp === 'balcony-railing' && !along) {
      const run = h.run && h.run.comp === comp ? h.run : null
      if (vertical || (run && run.kept > 0)) toCard = true
      else { if (!h.run) h.run = { comp, boxes: [], kept: 0 }; h.run.kept++ }
    }
    if (h.mask && toCard) {
      if (h.run) h.run.boxes.length = 0
      const g = boxFaces(geometry, 63).clone(); g.userData = { paintRole: 'mask-ironwork' }
      return original.call(this, key, g, matrix, tint, shade, uv)
    }
    // ---- V4 / V5: one card per run (V5 bakes window grilles into the framed atlas instead)
    if ((v === 'card' || v === 'atlas') && toCard && !(v === 'atlas' && comp === 'grille' && h.hole?.kind === 'window')) { addToRun(h, comp, m); return }
    // ---- V5 atlas: everything that is baked into the framed window cell goes away
    if (v === 'atlas' && h.hole?.kind === 'window' && (comp === 'window-frame' || comp === 'window-sill' || comp === 'grille' || (comp === 'window-reveal' && key === 'trim'))) return

    let keep = 63
    if (v !== 'full') {
      const areas = [s[1] * s[2], s[0] * s[2], s[0] * s[1]], axis = areas.indexOf(Math.min(...areas))
      if (areas[axis] <= .01) keep &= ~(3 << (axis * 2))                       // E1: thin-member end caps
    }
    if ((v === 'trim' || v === 'ribbon' || v === 'card' || v === 'atlas') && out) {
      for (let f = 0; f < 6; f++) {
        const n = col(m, f >> 1).normalize().multiplyScalar(f & 1 ? -1 : 1)
        if (n.dot(out) < -.9) keep &= ~(1 << f)                                 // faces pointing into the wall
      }
      if (v === 'ribbon' && thin && (comp === 'grille' || comp === 'balcony-railing')) {
        let best = -2, face = 0
        for (let f = 0; f < 6; f++) { const d = col(m, f >> 1).normalize().multiplyScalar(f & 1 ? -1 : 1).dot(out); if (d > best) { best = d; face = f } }
        keep = 1 << face
      }
    }
    return original.call(this, key, boxFaces(geometry, keep), matrix, tint, shade, uv)
  }
}

function addToRun(h: Hook, comp: string, m: THREE.Matrix4) {
  if (!h.run || h.run.comp !== comp) h.run = { comp, boxes: [], kept: 0 }
  h.run.boxes.push(m.clone())
}

function flushRun(kit: any, h: Hook) {
  const run = h.run; h.run = null
  if (!run || !run.boxes.length) return
  const kind = run.comp === 'grille' ? 'grille' : 'railing'
  const m0 = run.boxes[0], U = col(m0, 0).normalize(), c0 = new THREE.Vector3().setFromMatrixPosition(m0)
  const out = nearestOut(h.ring, c0.x, -c0.z)
  let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity, w = 0
  const bars: number[] = []
  for (const m of run.boxes) {
    const c = new THREE.Vector3().setFromMatrixPosition(m), su = col(m, 0).length(), sy = col(m, 1).length()
    const sc = c.dot(U)
    s0 = Math.min(s0, sc - su / 2); s1 = Math.max(s1, sc + su / 2); y0 = Math.min(y0, c.y - sy / 2); y1 = Math.max(y1, c.y + sy / 2)
    w += c.dot(out)
    if (sy > .5) bars.push(sc)
  }
  bars.sort((a, b) => a - b)
  const gaps = bars.slice(1).map((b, i) => b - bars[i]).sort((a, b) => a - b)
  const spacing = gaps.length ? gaps[gaps.length >> 1] : .13
  const plane = w / run.boxes.length
  const origin = U.clone().multiplyScalar(0).add(out.clone().multiplyScalar(plane))
  const rec: CardRec = { kind, origin: origin.toArray() as V3, u: U.toArray() as V3, out: out.toArray() as V3, s0, s1, y0, y1, spacing, firstBar: bars[0] ?? s0 }
  h.cards.push(rec)
  const P = (s: number, y: number) => U.clone().multiplyScalar(s).add(out.clone().multiplyScalar(plane)).setY(y)
  if (h.g2) {
    const pos: number[] = [], uvs: number[] = []
    for (const [a0, a1, b0, b1, u0, v0, u1, v1] of h.g2.card(kind, s0, s1, y0, y1)) {
      const q = [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)], t = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i].toArray()); uvs.push(...t[i]) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.userData.paintRole = 'ironwork'
    kit.__g = undefined; kit.add('ornament', g, null, '#ffffff', 'flat', 'keep'); kit.__g = h
    g.dispose(); return
  }
  const [vb, vt] = TRIM.strips[kind], period = TRIM.bars * spacing
  const uOf = (s: number) => (s - rec.firstBar) / period
  const g = new THREE.BufferGeometry()
  const pts = [P(s0, y0), P(s1, y0), P(s1, y1), P(s0, y1)]
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => pts[i].toArray()), 3))
  const uv = [[uOf(s0), vb + TRIM.padV], [uOf(s1), vb + TRIM.padV], [uOf(s1), vt - TRIM.padV], [uOf(s0), vt - TRIM.padV]]
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => uv[i]), 2))
  g.userData.paintRole = 'ironwork'
  kit.__g = undefined                      // the card itself must not be re-processed
  kit.add('ornament', g, null, '#ffffff', 'flat', 'keep')
  kit.__g = h
  g.dispose()
}

function flushHole(kit: any, h: Hook, original: Function) {
  const hole = h.hole; h.hole = null
  if (!hole) return
  for (const p of hole.panels) {
    if (h.g2) {
      // panel quad (6 vertices, non-indexed): corners from positions; split into modules with the trim cells' UVs
      const a = p.geometry.getAttribute('position') as THREE.BufferAttribute
      const v = [0, 1, 2, 5].map(i => new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i)))   // bl, br, tr, tl
      const w = v[0].distanceTo(v[1]), ht = v[0].distanceTo(v[3])
      const pos: number[] = [], uvs: number[] = []
      const at = (x: number, y: number) => v[0].clone().add(v[1].clone().sub(v[0]).multiplyScalar(x)).add(v[3].clone().sub(v[0]).multiplyScalar(y))
      for (const [x0, x1, y0, y1, u0, v0, u1, v1] of h.g2.window(w, ht, hole.grille)) {
        const q = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], t = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
        for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i].toArray()); uvs.push(...t[i]) }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      g.userData.paintRole = 'window-framed'
      original.call(kit, 'ornament', g, null, '#ffffff', 'flat', 'keep')
      g.dispose(); p.geometry.dispose(); continue
    }
    // remap the glazing cell (4 x 2 atlas) to the framed atlas (4 x 4): row block 0 plain, 1 with grille
    const cx = Math.min(3, Math.floor(p.uv[0] * 4)), cy = Math.min(1, Math.floor(p.uv[1] * 2))
    const row = (hole.grille ? 2 : 0) + cy, l = cx / FRAMED.cols + FRAMED.pad, r = (cx + 1) / FRAMED.cols - FRAMED.pad
    const b = row / FRAMED.rows + FRAMED.pad, t = (row + 1) / FRAMED.rows - FRAMED.pad
    p.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([l, b, r, b, r, t, l, b, r, t, l, t], 2))
    p.geometry.userData.paintRole = 'window-framed'
    original.call(kit, 'ornament', p.geometry, null, '#ffffff', 'flat', 'keep')
    p.geometry.dispose()
  }
}

/** Call after the builder finished one building (flushes the last card / window). */
export function finish(kit: any) {
  const h: Hook | undefined = kit.__g
  if (!h) return
  flushRun(kit, h)
  flushHole(kit, h, kit.constructor.prototype.__g04)
}
export function hook(variant: Variant, ring: Pt[], comps: string[] = [], attribute?: () => string, g2?: G2Mapper): Hook {
  return { variant, ring, comps, i: 0, attribute, cards: [], run: null, hole: null, last: '', g2 }
}
export type { KitLike }
