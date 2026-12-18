"""Phase 04D-2: build the production street modules (GLB) from the module catalog, in Blender background mode.

  blender --background --factory-startup --python scripts/phase04d/build_street_modules.py
  blender ... --python scripts/phase04d/build_street_modules.py -- --only window-frame-v1-1514

Reads  data-src/phase04d/modules/street-modules.catalog.json (sizes, roles, anchors, triangle caps, params).
Writes public/assets/modules/phase04d/<assetId>.glb and artifacts/phase04d/04d-2/modules-build.json.

Rules (catalog `conventions`, docs/phase-04d-2-contract-sync.md §2.4):
  * geometry is written face by face, in glTF axes (x right, y up, -z outward), and converted to Blender
    axes (x, -z, y) only when vertices are created, so export_yup gives back exactly these numbers;
  * the mesh object stays at the origin with identity transform, so the exported mesh node has no translation;
  * the origin is the bottom centre of the bounding box (Asset Gate geometry.pivot); attachment points are
    named empties `anchor:*` / `socket:*`;
  * faces that are always hidden (against the wall, inside a joint, under the next tile) are not written;
  * one material per role, named exactly as a Kit MatKey, plain grey: colour comes from the Kit tint at run time;
  * no textures, no UVs, no vertex colours. Flat shading.
Nothing is random: running it twice gives the same geometry.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bmesh
import bpy

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / 'data-src/phase04d/modules/street-modules.catalog.json'
OUT = ROOT / 'public/assets/modules/phase04d'
REPORT = ROOT / 'artifacts/phase04d/04d-2/modules-build.json'
GREY = {'glass': (0.55, 0.62, 0.66, 1.0), 'dark': (0.12, 0.12, 0.12, 1.0)}


# ---------------------------------------------------------------- face builder (glTF axes)
class Parts:
    def __init__(self):
        self.faces = []      # (verts, role)

    def _add(self, verts, role, inside=None, out=None):
        """Append a planar polygon, wound so its normal points away from `inside` (or along `out`)."""
        a, b, c = verts[0], verts[1], verts[2]
        u = [b[i] - a[i] for i in range(3)]; v = [c[i] - a[i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        cen = [sum(p[i] for p in verts) / len(verts) for i in range(3)]
        ref = out if out is not None else [cen[i] - inside[i] for i in range(3)]
        if sum(n[i] * ref[i] for i in range(3)) < 0:
            verts = verts[::-1]
        self.faces.append(([tuple(round(x, 5) for x in p) for p in verts], role))

    def hexa(self, c, role, skip=()):
        """Convex hexahedron from 8 corners c[ix + 2*iy + 4*iz]. Faces: nx px ny py nz pz."""
        inside = [sum(p[i] for p in c) / 8 for i in range(3)]
        quads = {'nx': (0, 2, 6, 4), 'px': (1, 3, 7, 5), 'ny': (0, 1, 5, 4), 'py': (2, 3, 7, 6), 'nz': (0, 1, 3, 2), 'pz': (4, 5, 7, 6)}
        for k, q in quads.items():
            if k not in skip:
                self._add([c[i] for i in q], role, inside)

    def box(self, lo, hi, role, skip=()):
        c = [(hi[0] if i & 1 else lo[0], hi[1] if i & 2 else lo[1], hi[2] if i & 4 else lo[2]) for i in range(8)]
        self.hexa(c, role, skip)

    def cyl(self, cx, cz, y0, y1, r0, r1, n, role, top=True, bottom=True, phase=0.0):
        """Frustum along +Y with n sides; first vertex at angle `phase` from +X."""
        ang = [phase + 2 * math.pi * k / n for k in range(n)]
        lo = [(cx + r0 * math.cos(a), y0, cz + r0 * math.sin(a)) for a in ang]
        hi = [(cx + r1 * math.cos(a), y1, cz + r1 * math.sin(a)) for a in ang]
        inside = (cx, (y0 + y1) / 2, cz)
        for k in range(n):
            j = (k + 1) % n
            self._add([lo[k], lo[j], hi[j], hi[k]], role, inside)
        if top and r1 > 0:
            self._add(hi, role, out=(0, 1, 0))
        if bottom and r0 > 0:
            self._add(lo, role, out=(0, -1, 0))

    def prism_x(self, profile, x0, x1, role, caps=True):
        """Convex (y, z) profile extruded from x0 to x1."""
        a = [(x0, y, z) for y, z in profile]; b = [(x1, y, z) for y, z in profile]
        inside = ((x0 + x1) / 2, sum(p[0] for p in profile) / len(profile), sum(p[1] for p in profile) / len(profile))
        n = len(profile)
        for k in range(n):
            j = (k + 1) % n
            self._add([a[k], a[j], b[j], b[k]], role, inside)
        if caps:
            self._add(a, role, out=(-1, 0, 0)); self._add(b, role, out=(1, 0, 0))

    def quad(self, pts, role, out):
        self._add(list(pts), role, out=out)

    # -------- U-12 helpers (v2 modules)
    def lathe(self, cx, cz, prof, n, role, phase=0.0, inward=False, roles=None):
        """Surface of revolution through (r, y) points, bottom to top; horizontal steps are written as annuli.
        Normals point away from the axis (or towards it with inward=True), from the profile tangent."""
        ang = [phase + 2 * math.pi * k / n for k in range(n)]
        for s in range(len(prof) - 1):
            (r0, y0), (r1, y1) = prof[s], prof[s + 1]
            if r0 == 0 and r1 == 0:
                continue
            rl = roles[s] if roles else role
            dr, dy = r1 - r0, y1 - y0
            for k in range(n):
                j = (k + 1) % n
                a, b = ang[k], ang[j]
                pts = [(cx + r0 * math.cos(a), y0, cz + r0 * math.sin(a)), (cx + r0 * math.cos(b), y0, cz + r0 * math.sin(b)),
                       (cx + r1 * math.cos(b), y1, cz + r1 * math.sin(b)), (cx + r1 * math.cos(a), y1, cz + r1 * math.sin(a))]
                if r0 == 0:
                    pts = [pts[0], pts[2], pts[3]]
                elif r1 == 0:
                    pts = pts[:3]
                m = a + math.pi / n          # mid-angle of the facet (not (a + b) / 2, which is wrong on the wrap-around facet)
                out = (dy * math.cos(m), -dr, dy * math.sin(m))
                if inward:
                    out = tuple(-x for x in out)
                self._add(pts, rl, out=out)

    def disc(self, cx, cz, y, r, n, role, up=True, phase=0.0):
        ang = [phase + 2 * math.pi * k / n for k in range(n)]
        self._add([(cx + r * math.cos(a), y, cz + r * math.sin(a)) for a in ang], role, out=(0, 1 if up else -1, 0))

    def bar(self, p0, p1, w, h, role, up=(0, 1, 0), skip=()):
        """Rectangular bar from p0 to p1 (w across, h along the part of `up` normal to the axis). Faces as hexa, nz/pz = ends."""
        a = [p1[i] - p0[i] for i in range(3)]; la = math.sqrt(sum(x * x for x in a)); a = [x / la for x in a]
        u = [a[1] * up[2] - a[2] * up[1], a[2] * up[0] - a[0] * up[2], a[0] * up[1] - a[1] * up[0]]
        lu = math.sqrt(sum(x * x for x in u)); u = [x / lu for x in u]
        v = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]]
        c = []
        for i in range(8):
            e = p1 if i & 4 else p0; su = w / 2 if i & 1 else -w / 2; sv = h / 2 if i & 2 else -h / 2
            c.append(tuple(e[k] + u[k] * su + v[k] * sv for k in range(3)))
        self.hexa(c, role, skip)

    def cyl_x(self, cy, cz, r, x0, x1, n, role, caps=True, phase=0.0):
        """n-sided prism along X with centre (y, z) and radius r."""
        prof = [(cy + r * math.sin(phase + 2 * math.pi * k / n), cz + r * math.cos(phase + 2 * math.pi * k / n)) for k in range(n)]
        self.prism_x(prof, x0, x1, role, caps)

    @property
    def triangles(self):
        return sum(len(v) - 2 for v, _ in self.faces)


def slanted_leg(p, top, bottom, w, role, skip=('py', 'ny')):
    """Square leg of width w from bottom (x, y, z) to top (x, y, z)."""
    h = w / 2
    c = []
    for i in range(8):
        base = top if i & 2 else bottom
        c.append((base[0] + (h if i & 1 else -h), base[1], base[2] + (h if i & 4 else -h)))
    p.hexa(c, role, skip)


# ---------------------------------------------------------------- modules
def window_frame(m):
    q = m['params']; W, H, f, d, sh, so = q['openingW'], q['openingH'], q['memberM'], q['depthM'], q['sillH'], q['sillOutM']
    p = Parts(); z0, z1 = -d / 2, d / 2
    y_open = sh + f
    # sill: protrudes outward (-Z) beyond the frame, 0.03 m wider than the frame on each side
    sx = W / 2 + f + 0.03
    p.box((-sx, 0, z0 - so), (sx, sh, z1), 'trim', skip=('pz',))
    # frame members around the opening (back face against the wall reveal is hidden)
    p.box((-W / 2 - f, sh, z0), (W / 2 + f, sh + f, z1), 'metal', skip=('pz', 'ny'))
    p.box((-W / 2 - f, y_open + H, z0), (W / 2 + f, y_open + H + f, z1), 'metal', skip=('pz',))
    p.box((-W / 2 - f, y_open, z0), (-W / 2, y_open + H, z1), 'metal', skip=('pz', 'ny', 'py'))
    p.box((W / 2, y_open, z0), (W / 2 + f, y_open + H, z1), 'metal', skip=('pz', 'ny', 'py'))
    if q['mullion']:
        p.box((-0.02, y_open, z0 + 0.01), (0.02, y_open + H, z1 - 0.01), 'metal', skip=('pz', 'ny', 'py'))
        p.box((-W / 2, y_open + H * 0.68, z0 + 0.01), (W / 2, y_open + H * 0.68 + 0.035, z1 - 0.01), 'metal', skip=('pz', 'nx', 'px'))
    zg = z0 + 0.03
    p.quad([(-W / 2, y_open, zg), (W / 2, y_open, zg), (W / 2, y_open + H, zg), (-W / 2, y_open + H, zg)], 'glass', out=(0, 0, -1))
    anchors = {'anchor:opening-bottom-centre': (0, y_open, 0), 'socket:grille-optional': (0, y_open + H / 2, z0 - 0.02)}
    return p, anchors


def eave_trim(m):
    q = m['params']; L, D, fh, sd, sth = q['lengthM'], q['fasciaDepthM'], q['fasciaH'], q['stepDepthM'], q['stepH']
    p = Parts(); zb = D / 2
    end = q['endCap']
    skip_ends = {'mid': ('nx', 'px'), 'head': ('px',), 'tail': ('nx',)}[end]
    p.box((-L / 2, sth, zb - D), (L / 2, sth + fh, zb), 'trim', skip=('pz',) + skip_ends)
    p.box((-L / 2, 0, zb - sd), (L / 2, sth, zb), 'trim', skip=('pz', 'py') + skip_ends)
    if end != 'mid':   # small corbel at the free end
        x = -L / 2 + 0.06 if end == 'head' else L / 2 - 0.06
        p.prism_x([(0, zb), (sth, zb), (sth, zb - sd + 0.02)], x - 0.04, x + 0.04, 'trim')
    return p, {'anchor:start': (-L / 2, 0, zb), 'anchor:end': (L / 2, 0, zb)}


def balcony_rail_mid(m):
    q = m['params']; L, H, r, n, b = q['lengthM'], q['heightM'], q['railM'], q['balusters'], q['balusterM']
    p = Parts(); h = r / 2
    p.box((-L / 2, H - r, -h), (L / 2, H, h), 'metal', skip=('nx', 'px'))
    p.box((-L / 2, 0.0, -h), (L / 2, 0.04, h), 'metal', skip=('nx', 'px', 'ny'))   # kick rail on the slab
    for k in range(n):
        x = -L / 2 + L * (k + 0.5) / n
        p.box((x - b / 2, 0.04, -b / 2), (x + b / 2, H - r, b / 2), 'metal', skip=('ny', 'py'))
    return p, {'anchor:start': (-L / 2, 0, 0), 'anchor:end': (L / 2, 0, 0)}


def balcony_post(m):
    q = m['params']; s, H = q['sizeM'], q['heightM']
    p = Parts(); p.box((-s / 2, 0, -s / 2), (s / 2, H, s / 2), 'metal', skip=('ny',))
    return p, {'anchor:ground': (0, 0, 0)}


def balcony_bracket(m):
    q = m['params']; w, H, D = q['widthM'], q['heightM'], q['depthM']
    p = Parts(); zb = D / 2
    p.prism_x([(0, zb), (H, zb), (H, zb - D), (H - 0.06, zb - D)], -w / 2, w / 2, 'concrete')
    p.faces = [f for f in p.faces if not all(abs(v[2] - zb) < 1e-6 for v in f[0])]   # wall side hidden
    p.faces = [f for f in p.faces if not all(abs(v[1] - H) < 1e-6 for v in f[0])]    # top hidden under the slab
    return p, {'anchor:wall-top': (0, H, zb)}


def rain_awning(m):
    q = m['params']; W, D, R, t, lip = q['widthM'], q['depthM'], q['riseM'], q['sheetM'], q['lipH']
    p = Parts(); zb = D / 2; zf = zb - D
    # sloped sheet from the wall (top) to the front (low), hexahedron
    c = []
    for i in range(8):
        x = W / 2 if i & 1 else -W / 2
        back = bool(i & 4)
        y = (R if back else lip) - (0 if i & 2 else t)
        c.append((x, y, zb if back else zf))
    p.hexa(c, 'metal-roof', skip=('pz',))
    p.box((-W / 2, 0, zf), (W / 2, lip, zf + 0.02), 'metal', skip=('py',))
    for x in (-W / 2 + 0.08, W / 2 - 0.08):
        p.prism_x([(R - t - 0.18, zb), (R - t, zb), (lip, zf + 0.04)], x - 0.012, x + 0.012, 'metal')
    return p, {'anchor:wall-mount': (0, R, zb)}


def column_base(m):
    q = m['params']; s, ph, dr, dh, rr, rh, n = q['plinthM'], q['plinthH'], q['drumR'], q['drumH'], q['ringR'], q['ringH'], q['sides']
    p = Parts()
    p.box((-s / 2, 0, -s / 2), (s / 2, ph, s / 2), 'stone', skip=('ny',))
    p.cyl(0, 0, ph, ph + dh * 0.5, dr * 0.92, dr, n, 'stone', top=False, bottom=False, phase=math.pi / n)
    p.cyl(0, 0, ph + dh * 0.5, ph + dh, dr, dr * 0.9, n, 'stone', top=False, bottom=False, phase=math.pi / n)
    p.cyl(0, 0, ph + dh, ph + dh + rh, dr * 0.9, rr, n, 'stone', top=True, bottom=False, phase=math.pi / n)
    return p, {'anchor:base': (0, 0, 0), 'socket:shaft-start': (0, ph + dh + rh, 0)}


def column_capital(m):
    q = m['params']; cr, ch, a, ah, n = q['collarR'], q['collarH'], q['abacusM'], q['abacusH'], q['sides']
    p = Parts()
    p.cyl(0, 0, 0, ch, cr * 0.85, cr, n, 'ornament', top=False, bottom=False, phase=math.pi / n)
    p.box((-a / 2, ch, -a / 2), (a / 2, ch + ah, a / 2), 'wood')   # top kept: visible wherever the bracket is narrower than the abacus
    return p, {'anchor:shaft-top': (0, 0, 0), 'socket:beam-seat': (0, ch + ah, 0)}


def temple_bracket(m):
    q = m['params']; L, C, H = q['lengthM'], q['crossM'], q['heightM']
    p = Parts()
    # tapered seat block (坐斗)
    c = [((0.17 if i & 1 else -0.17) * (1 if i & 2 else 0.8), 0.16 if i & 2 else 0, (0.17 if i & 4 else -0.17) * (1 if i & 2 else 0.8)) for i in range(8)]
    p.hexa(c, 'wood', skip=('ny', 'py'))
    # first tier arms (拱) along x and z, painted
    p.box((-L * 0.36, 0.16, -0.06), (L * 0.36, 0.30, 0.06), 'ornament', skip=('py',))
    p.box((-0.06, 0.16, -C / 2), (0.06, 0.30, C / 2), 'ornament', skip=('py',))
    # small blocks (散斗) at arm ends
    for x, z in ((-L * 0.33, 0), (L * 0.33, 0), (0, -C / 2 + 0.07), (0, C / 2 - 0.07)):
        p.box((x - 0.08, 0.30, z - 0.08), (x + 0.08, 0.40, z + 0.08), 'wood', skip=('ny', 'py'))
    # second tier arm along x, full length, and the beam seat block
    p.box((-L / 2, 0.40, -0.06), (L / 2, 0.48, 0.06), 'ornament', skip=('py',))
    p.box((-0.12, 0.48, -0.12), (0.12, H, 0.12), 'wood', skip=('ny', 'py'))
    for x in (-L / 2 + 0.07, L / 2 - 0.07):
        p.box((x - 0.07, 0.48, -0.07), (x + 0.07, H, 0.07), 'wood', skip=('ny', 'py'))
    return p, {'anchor:column-top': (0, 0, 0), 'socket:beam-seat': (0, H, 0)}


def beam_end(m):
    q = m['params']; w, h, d = q['widthM'], q['heightM'], q['depthM']
    p = Parts(); zb = d / 2
    p.box((-w / 2, 0.06, zb - d * 0.7), (w / 2, h, zb), 'wood', skip=('pz',))
    p.prism_x([(0.06, zb - d * 0.7), (h, zb - d * 0.7), (h * 0.75, zb - d), (0.0, zb - d * 0.82)], -w / 2 + 0.04, w / 2 - 0.04, 'ornament')
    return p, {'anchor:beam-end': (0, 0, zb)}


def laundry_rack(m):
    q = m['params']; L, H, S = q['lengthM'], q['heightM'], q['spreadM']
    p = Parts(); t = 0.03
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        for z in (-S / 2, S / 2):
            slanted_leg(p, (x, H - 0.05, z * 0.15), (x, 0, z - (t / 2 if z > 0 else -t / 2)), t, 'metal')
    for y, z in ((H - 0.04, 0.0), (H * 0.62, -S * 0.32), (H * 0.62, S * 0.32)):
        p.prism_x([(y - 0.014, z), (y, z + 0.014), (y + 0.014, z), (y, z - 0.014)], -L / 2, L / 2, 'metal')
    return p, {'anchor:ground': (0, 0, 0)}


def gas_cylinder(m):
    q = m['params']; r, H, n = q['radiusM'], q['heightM'], q['sides']
    p = Parts()
    p.cyl(0, 0, 0, 0.06, r * 0.9, r * 0.9, n, 'metal', top=False, bottom=False)
    p.cyl(0, 0, 0.06, 0.10, r * 0.9, r, n, 'metal', top=False, bottom=False)
    p.cyl(0, 0, 0.10, H - 0.16, r, r, n, 'metal', top=False, bottom=False)
    p.cyl(0, 0, H - 0.16, H - 0.10, r, r * 0.55, n, 'metal', top=True, bottom=False)
    p.cyl(0, 0, H - 0.10, H, r * 0.5, r * 0.5, n, 'metal', top=False, bottom=False)   # guard ring
    p.box((-0.025, H - 0.10, -0.025), (0.025, H - 0.03, 0.025), 'metal', skip=('ny',))
    return p, {'anchor:ground': (0, 0, 0)}


def plastic_stool(m):
    q = m['params']; r, H, n = q['seatR'], q['heightM'], q['sides']
    p = Parts()
    p.cyl(0, 0, H - 0.03, H, r, r, n, 'awning')
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        top = (0.09 * math.cos(a), H - 0.03, 0.09 * math.sin(a)); bot = ((r - 0.03) * math.cos(a), 0, (r - 0.03) * math.sin(a))
        slanted_leg(p, top, bot, 0.035, 'awning', skip=('py',))
    return p, {'anchor:ground': (0, 0, 0)}


def offering_table(m):
    q = m['params']; L, H, D = q['lengthM'], q['heightM'], q['depthM']
    p = Parts(); lw = 0.05
    p.box((-L / 2, H - 0.04, -D / 2), (L / 2, H, D / 2), 'wood')
    for x in (-L / 2 + 0.03, L / 2 - 0.03 - lw):
        for z in (-D / 2 + 0.03, D / 2 - 0.03 - lw):
            p.box((x, 0, z), (x + lw, H - 0.04, z + lw), 'wood', skip=('ny', 'py'))
    p.box((-L / 2 + 0.03, H - 0.14, -D / 2 + 0.03), (L / 2 - 0.03, H - 0.04, -D / 2 + 0.05), 'wood', skip=('py', 'pz'))
    return p, {'anchor:ground': (0, 0, 0)}


def incense_burner(m):
    q = m['params']; r, H, n = q['bowlR'], q['heightM'], q['sides']
    p = Parts()
    for k in range(3):
        a = math.pi / 2 + k * 2 * math.pi / 3
        top = (r * 0.55 * math.cos(a), H * 0.55, r * 0.55 * math.sin(a)); bot = (r * 0.9 * math.cos(a), 0, r * 0.9 * math.sin(a))
        slanted_leg(p, top, bot, 0.05, 'metal', skip=('py',))
    p.cyl(0, 0, H * 0.5, H * 0.62, r * 0.6, r, n, 'metal', top=False, bottom=True, phase=math.pi / n)
    p.cyl(0, 0, H * 0.62, H * 0.88, r, r * 0.95, n, 'metal', top=False, bottom=False, phase=math.pi / n)
    p.cyl(0, 0, H * 0.88, H * 0.92, r * 0.95, r * 0.8, n, 'ornament', top=True, bottom=False, phase=math.pi / n)
    for x in (-r - 0.03, r + 0.03):
        lo = (x - 0.025, H * 0.86, -0.02); hi = (x + 0.025, H, 0.02)
        p.box(lo, hi, 'ornament')
    return p, {'anchor:ground': (0, 0, 0)}


# ---------------------------------------------------------------- U-12 round: v2 modules (v1 builders above are kept unchanged)
def rain_awning_v2(m):
    """Corrugated sheet on a light frame: wall flashing, two purlins (wall rail, front rail), L brackets with braces."""
    q = m['params']; W, D, R = q['widthM'], q['depthM'], q['riseM']
    s, pitch, rib, t, fh, nb = math.tan(math.radians(q['slopeDeg'])), q['pitchM'], q['ribH'], q['sheetM'], q['flashH'], q['brackets']
    p = Parts(); zb, zf = D / 2, -D / 2
    def y_at(z):            # top of a valley, sloping down to the front
        return R - rib - (zb - z) * s
    n = max(2, round(W / pitch)); pw = W / n
    prof = []
    for k in range(n):      # trapezoid wave; the valley that spans two pitches is one face
        for o, h in (((0, 0),) if k == 0 else ()) + ((0.175, 0), (0.375, rib), (0.625, rib), (0.825, 0)):
            prof.append((-W / 2 + pw * (k + o), h))
    prof.append((W / 2, 0))
    up, dn = (0, 1, -s), (0, -1, s)
    for (xa, ha), (xb, hb) in zip(prof, prof[1:]):
        p.quad([(xa, y_at(zb) + ha, zb), (xb, y_at(zb) + hb, zb), (xb, y_at(zf) + hb, zf), (xa, y_at(zf) + ha, zf)], 'metal-roof', up)
        p.quad([(xa, y_at(zb) + ha - t, zb), (xb, y_at(zb) + hb - t, zb), (xb, y_at(zf) + hb - t, zf), (xa, y_at(zf) + ha - t, zf)], 'metal-roof', dn)
        p.quad([(xa, y_at(zf) + ha - t, zf), (xb, y_at(zf) + hb - t, zf), (xb, y_at(zf) + hb, zf), (xa, y_at(zf) + ha, zf)], 'metal-roof', (0, 0, -1))
    for x in (-W / 2, W / 2):
        p.quad([(x, y_at(zb) - t, zb), (x, y_at(zb), zb), (x, y_at(zf), zf), (x, y_at(zf) - t, zf)], 'metal-roof', (1 if x > 0 else -1, 0, 0))
    # flashing strip along the wall, over the top of the sheet
    p.box((-W / 2, y_at(zb) - 0.005, zb - 0.035), (W / 2, R + fh, zb), 'metal', skip=('pz',))
    # purlins under the sheet: wall rail and front rail (30 x 30 mm tube)
    under = lambda z: y_at(z) - t
    p.box((-W / 2 + 0.02, under(zb - 0.03) - 0.03, zb - 0.03), (W / 2 - 0.02, under(zb - 0.03), zb), 'metal', skip=('pz',))
    p.box((-W / 2 + 0.02, under(zf + 0.06) - 0.03, zf + 0.03), (W / 2 - 0.02, under(zf + 0.06), zf + 0.06), 'metal')
    # L brackets: arm under the purlins, brace down to a wall plate
    xs = [-W / 2 + 0.1 + (W - 0.2) * i / (nb - 1) for i in range(nb)]
    for x in xs:
        ya, yf = under(zb) - 0.03 - 0.015, under(zf + 0.05) - 0.03 - 0.015
        p.bar((x, ya, zb - 0.004), (x, yf, zf + 0.04), 0.025, 0.03, 'metal', skip=('nz',))
        k = 0.62; zk = zb - (zb - zf - 0.04) * k; yk = ya + (yf - ya) * k - 0.015
        p.bar((x, 0.035, zb - 0.012), (x, yk, zk), 0.022, 0.022, 'metal', skip=('nz',))   # end inset: square section, oblique wall
        p.box((x - 0.035, 0.0, zb - 0.008), (x + 0.035, 0.07, zb), 'metal', skip=('pz',))
    return p, {'anchor:wall-mount': (0, R, zb)}


def column_capital_v2(m):
    """Layered capital: painted astragal, neck, flared 斗座 collar, then a square 大斗 (tapered 斗欹, 斗腰 band, 斗耳, lip)."""
    q = m['params']; n = q['sides']; ph = math.pi / n
    p = Parts()
    p.lathe(0, 0, [(0.215, 0.0), (0.215, 0.03), (0.2, 0.03), (0.2, 0.06), (0.25, 0.10)], n, 'wood', phase=ph,
            roles=['ornament', 'ornament', 'wood', 'ornament'])
    p.disc(0, 0, 0.10, 0.25, n, 'ornament', up=True, phase=ph)
    def sq(y0, y1, h0, h1, role, skip=()):
        c = [((h1 if i & 2 else h0) * (1 if i & 1 else -1), y1 if i & 2 else y0, (h1 if i & 2 else h0) * (1 if i & 4 else -1)) for i in range(8)]
        p.hexa(c, role, skip)
    sq(0.10, 0.13, 0.17, 0.19, 'wood', skip=('ny', 'py'))       # 斗欹, two segments for the concave curve
    sq(0.13, 0.16, 0.19, 0.23, 'wood', skip=('ny',))
    sq(0.16, 0.185, 0.222, 0.222, 'ornament', skip=('ny', 'py'))  # 斗腰 painted band, slightly recessed
    sq(0.185, 0.225, 0.235, 0.235, 'wood')                       # 斗耳
    sq(0.225, 0.24, 0.24, 0.24, 'ornament', skip=('ny',))       # lip under the bracket
    return p, {'anchor:shaft-top': (0, 0, 0), 'socket:beam-seat': (0, 0.24, 0)}


def beam_end_v2(m):
    """Carved beam head: body, projecting top tier, recessed painted middle, scroll roll at the bottom, side plaques."""
    q = m['params']; w, h, d = q['widthM'], q['heightM'], q['depthM']
    p = Parts(); zb = d / 2; hw = w / 2 - 0.01
    p.box((-hw, 0.08, 0.0), (hw, h, zb), 'wood', skip=('pz',))
    p.prism_x([(0.18, 0.0), (h, 0.0), (h, -0.21), (h - 0.025, -0.27), (0.23, -zb), (0.18, -0.255)], -hw + 0.02, hw - 0.02, 'wood')
    p.prism_x([(0.10, 0.0), (0.18, 0.0), (0.18, -0.20), (0.13, -0.17), (0.10, -0.11)], -hw + 0.04, hw - 0.04, 'ornament')
    p.cyl_x(0.07, -0.23, 0.07, -hw + 0.03, hw - 0.03, 8, 'wood', phase=math.pi / 8)
    p.box((-hw + 0.05, 0.0, -0.23), (hw - 0.05, 0.10, 0.0), 'wood', skip=('py',))
    for sx in (-1, 1):   # painted plaques on both cheeks of the body
        x0, x1 = (hw, w / 2) if sx > 0 else (-w / 2, -hw)
        p.box((x0, 0.12, 0.03), (x1, h - 0.04, zb - 0.03), 'ornament', skip=('nx',) if sx > 0 else ('px',))
    p.box((-hw + 0.02, h - 0.02, -0.21), (hw - 0.02, h, 0.0), 'ornament', skip=('ny',))   # top trim band
    return p, {'anchor:beam-end': (0, 0, zb)}


def offering_table_v2(m):
    """Waisted top (束腰), aprons (牙板), hoof feet (馬蹄足), low stretchers (拉檔) and a two-part front skirt (桌裙)."""
    q = m['params']; L, H, D = q['lengthM'], q['heightM'], q['depthM']
    p = Parts(); lw = 0.05; i0 = 0.03
    p.box((-L / 2, H - 0.035, -D / 2), (L / 2, H, D / 2), 'wood')
    p.box((-L / 2 + i0, H - 0.065, -D / 2 + i0), (L / 2 - i0, H - 0.035, D / 2 - i0), 'ornament', skip=('py',))
    ya0, ya1 = H - 0.15, H - 0.065
    for z in (-D / 2 + 0.025, D / 2 - 0.045):
        p.box((-L / 2 + 0.025, ya0, z), (L / 2 - 0.025, ya1, z + 0.02), 'wood', skip=('py',))
    for x in (-L / 2 + 0.025, L / 2 - 0.045):
        p.box((x, ya0, -D / 2 + 0.045), (x + 0.02, ya1, D / 2 - 0.045), 'wood', skip=('py', 'nz', 'pz'))
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cz = sx * (L / 2 - i0 - lw / 2), sz * (D / 2 - i0 - lw / 2)
            p.box((cx - lw / 2, 0.05, cz - lw / 2), (cx + lw / 2, H - 0.065, cz + lw / 2), 'wood', skip=('ny', 'py'))
            f = 0.034; ox, oz = -sx * 0.008, -sz * 0.008                 # hoof foot, turned slightly inward
            c = [((cx + ox + (f if i & 1 else -f)) if not i & 2 else cx + (lw / 2 if i & 1 else -lw / 2), 0.05 if i & 2 else 0.0,
                  (cz + oz + (f if i & 4 else -f)) if not i & 2 else cz + (lw / 2 if i & 4 else -lw / 2)) for i in range(8)]
            p.hexa(c, 'wood', skip=('py',))
    xl = L / 2 - i0 - lw / 2; zl = D / 2 - i0 - lw / 2
    for sx in (-1, 1):   # side stretchers
        p.box((sx * xl - 0.015, 0.13, -zl + lw / 2), (sx * xl + 0.015, 0.16, zl - lw / 2), 'wood', skip=('nz', 'pz'))
    p.box((-xl + lw / 2, 0.20, zl - 0.015), (xl - lw / 2, 0.23, zl + 0.015), 'wood', skip=('nx', 'px'))   # back stretcher
    zs = -D / 2 + 0.004
    p.box((-L / 2 + 0.03, H - 0.17, zs), (L / 2 - 0.03, H - 0.035, zs + 0.012), 'ornament', skip=('py',))
    p.box((-L / 2 + 0.07, 0.09, zs + 0.002), (L / 2 - 0.07, H - 0.17, zs + 0.01), 'awning', skip=('py',))
    return p, {'anchor:ground': (0, 0, 0)}


def incense_burner_v2(m):
    """Three-legged round censer: bellied body, flared lip with an open mouth (ash surface), two upright loop ears."""
    q = m['params']; n = q['sides']; ph = math.pi / n
    p = Parts()
    prof = [(0.0, 0.27), (0.08, 0.27), (0.15, 0.30), (0.195, 0.35), (0.215, 0.42), (0.215, 0.44), (0.212, 0.48), (0.19, 0.535),
            (0.183, 0.56), (0.225, 0.585), (0.235, 0.60), (0.195, 0.60)]
    p.lathe(0, 0, prof, n, 'metal', phase=ph,
            roles=['metal', 'metal', 'metal', 'metal', 'ornament', 'ornament', 'metal', 'metal', 'ornament', 'ornament', 'ornament'])
    p.lathe(0, 0, [(0.195, 0.55), (0.195, 0.60)], n, 'metal', phase=ph, inward=True)   # inside of the mouth
    p.disc(0, 0, 0.55, 0.195, n, 'stone', up=True, phase=ph)                          # ash level (stone: no new MatKey for the module set)
    for k in range(3):
        a = -math.pi / 2 + k * 2 * math.pi / 3; ca, sa = math.cos(a), math.sin(a)
        hip, knee, ankle = (0.13 * ca, 0.33, 0.13 * sa), (0.19 * ca, 0.20, 0.19 * sa), (0.20 * ca, 0.035, 0.20 * sa)
        p.bar(hip, knee, 0.045, 0.045, 'metal', up=(ca, 0, sa), skip=('nz',))
        p.bar(knee, ankle, 0.042, 0.042, 'metal', up=(ca, 0, sa))
        c = [(0.205 * ca + (0.035 if i & 1 else -0.035), 0.035 if i & 2 else 0.0, 0.205 * sa + (0.035 if i & 4 else -0.035)) for i in range(8)]
        p.hexa(c, 'metal')
    for sx in (-1, 1):   # upright loop ears (立耳) standing on the lip
        x = lambda r: sx * r
        lo, hi = sorted((x(0.17), x(0.27)))
        p.box((lo, 0.57, -0.025), (hi, 0.60, 0.025), 'ornament', skip=('ny',))
        for r0, r1 in ((0.175, 0.205), (0.245, 0.275)):        # two posts, leaning 15 mm outward at the top
            c = []
            for i in range(8):
                lean = 0.015 if i & 2 else 0.0
                c.append((x((r1 if i & 1 else r0) + lean), 0.705 if i & 2 else 0.60, 0.022 if i & 4 else -0.022))
            p.hexa(c, 'ornament', skip=('ny', 'py'))
        lo, hi = sorted((x(0.185), x(0.295)))
        p.box((lo, 0.705, -0.025), (hi, 0.74, 0.025), 'ornament')
    return p, {'anchor:ground': (0, 0, 0)}


def gas_cylinder_v2(m):
    """Household LPG cylinder: foot ring (鋼裙), lower dome, body with a girth seam, upper dome, valve with handwheel and
    outlet, and a guard collar (護圈) with two hand openings."""
    q = m['params']; r, H, n = q['radiusM'], q['heightM'], q['sides']
    p = Parts()
    p.lathe(0, 0, [(r * 0.84, 0.0), (r * 0.84, 0.07), (r * 0.97, 0.10), (r, 0.125), (r, 0.295), (r * 1.025, 0.307), (r, 0.32),
                   (r, 0.50), (r * 0.9, 0.545), (r * 0.66, 0.575), (r * 0.35, 0.59), (0.0, 0.59)], n, 'metal')
    p.lathe(0, 0, [(0.022, 0.59), (0.022, 0.61)], 8, 'metal')                                       # valve boss
    p.box((-0.024, 0.61, -0.024), (0.024, 0.655, 0.024), 'metal', skip=('ny',))
    p.box((-0.012, 0.62, -0.075), (0.012, 0.642, -0.024), 'metal', skip=('pz',))                    # outlet towards the front
    p.lathe(0, 0, [(0.006, 0.655), (0.006, 0.665), (0.036, 0.665), (0.036, 0.678), (0.0, 0.678)], 8, 'metal')  # handwheel
    # guard collar: thin shell, two hand openings on the x sides
    rc, t, y0, y1, yh0, yh1 = r * 0.72, 0.005, 0.565, H, 0.615, H - 0.03
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n; m_ = (a + b) / 2
        hole = abs(math.cos(m_)) > 0.9
        bands = ((y0, yh0), (yh1, y1)) if hole else ((y0, y1),)
        for ya, yb in bands:
            for rr, sgn in ((rc, 1), (rc - t, -1)):
                pts = [(rr * math.cos(a), ya, rr * math.sin(a)), (rr * math.cos(b), ya, rr * math.sin(b)),
                       (rr * math.cos(b), yb, rr * math.sin(b)), (rr * math.cos(a), yb, rr * math.sin(a))]
                p.quad(pts, 'metal', (sgn * math.cos(m_), 0, sgn * math.sin(m_)))
            if hole:
                yy, o = (yh0, 1) if yb == yh0 else (yh1, -1)
                p.quad([(rc * math.cos(a), yy, rc * math.sin(a)), (rc * math.cos(b), yy, rc * math.sin(b)),
                        ((rc - t) * math.cos(b), yy, (rc - t) * math.sin(b)), ((rc - t) * math.cos(a), yy, (rc - t) * math.sin(a))], 'metal', (0, o, 0))
        p.quad([(rc * math.cos(a), y1, rc * math.sin(a)), (rc * math.cos(b), y1, rc * math.sin(b)),
                ((rc - t) * math.cos(b), y1, (rc - t) * math.sin(b)), ((rc - t) * math.cos(a), y1, (rc - t) * math.sin(a))], 'metal', (0, 1, 0))
    return p, {'anchor:ground': (0, 0, 0)}


def plastic_stool_v2(m):
    """Stackable round stool: seat with a grip hole, short skirt, four splayed U-channel legs open towards the centre."""
    q = m['params']; r, H, n, fr = q['seatR'], q['heightM'], q['sides'], q['footR']
    p = Parts(); hr, st, sk = 0.03, 0.012, 0.06
    p.lathe(0, 0, [(r, H), (hr, H)], n, 'awning')                                         # seat top (annulus, faces up)
    p.lathe(0, 0, [(hr, H - st), (hr, H)], n, 'awning', inward=True)                      # grip hole wall
    p.lathe(0, 0, [(hr, H - st), (r - 0.01, H - st)], n, 'awning')                        # seat underside (faces down)
    p.lathe(0, 0, [(r + 0.007, H - sk), (r, H)], n, 'awning')                             # skirt outside
    p.lathe(0, 0, [(r - 0.003, H - sk), (r - 0.01, H - st)], n, 'awning', inward=True)    # skirt inside
    p.lathe(0, 0, [(r - 0.003, H - sk), (r + 0.007, H - sk)], n, 'awning')                # skirt rim
    w, th, fd = 0.07, 0.007, 0.03
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2; er, et = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        top_r, bot_r, yt = r - 0.005, fr, H - sk + 0.01
        def pt(end, tang, rad):
            rr = (top_r if end else bot_r) + rad; tg = tang if end else tang * 1.35   # legs widen towards the foot
            return (er[0] * rr + et[0] * tg, yt if end else 0.0, er[1] * rr + et[1] * tg)
        def plate(t0, t1, r0, r1, skip):
            p.hexa([pt(bool(i & 2), t1 if i & 1 else t0, r1 if i & 4 else r0) for i in range(8)], 'awning', skip)
        plate(-w / 2, w / 2, -th, 0.0, ('py',))
        plate(-w / 2, -w / 2 + th, -fd, -th, ('py', 'pz'))
        plate(w / 2 - th, w / 2, -fd, -th, ('py', 'pz'))
    return p, {'anchor:ground': (0, 0, 0)}

def temple_bracket_v2(m):
    """Same layout, sizes and anchors as v1. U-12 assembly check with back-face culling showed that v1's omitted
    tops and bottoms (arms, small blocks) read as hollow from any view above the bracket, so v2 keeps every face
    except the seat block's underside, which sits on the column capital."""
    q = m['params']; L, C, H = q['lengthM'], q['crossM'], q['heightM']
    p = Parts()
    c = [((0.17 if i & 1 else -0.17) * (1 if i & 2 else 0.8), 0.16 if i & 2 else 0, (0.17 if i & 4 else -0.17) * (1 if i & 2 else 0.8)) for i in range(8)]
    p.hexa(c, 'wood', skip=('ny',))
    p.box((-L * 0.36, 0.16, -0.06), (L * 0.36, 0.30, 0.06), 'ornament')
    p.box((-0.06, 0.16, -C / 2), (0.06, 0.30, C / 2), 'ornament')
    for x, z in ((-L * 0.33, 0), (L * 0.33, 0), (0, -C / 2 + 0.07), (0, C / 2 - 0.07)):
        p.box((x - 0.08, 0.30, z - 0.08), (x + 0.08, 0.40, z + 0.08), 'wood')
    p.box((-L / 2, 0.40, -0.06), (L / 2, 0.48, 0.06), 'ornament')
    p.box((-0.12, 0.48, -0.12), (0.12, H, 0.12), 'wood')
    for x in (-L / 2 + 0.07, L / 2 - 0.07):
        p.box((x - 0.07, 0.48, -0.07), (x + 0.07, H, 0.07), 'wood')
    return p, {'anchor:column-top': (0, 0, 0), 'socket:beam-seat': (0, H, 0)}


BUILDERS = {
    'window-frame': window_frame, 'eave-trim': eave_trim, 'rain-awning': rain_awning,
    'temple-bracket': temple_bracket, 'temple-beam': beam_end,
}
BY_ID = {
    'balcony-rail-v1-mid': balcony_rail_mid, 'balcony-rail-v1-post': balcony_post, 'balcony-bracket-v1': balcony_bracket,
    'temple-column-v1-base': column_base, 'temple-column-v1-capital': column_capital,
    'laundry-rack-v1': laundry_rack, 'gas-cylinder-v1': gas_cylinder, 'plastic-stool-v1': plastic_stool,
    'offering-table-v1': offering_table, 'incense-burner-v1': incense_burner,
    'rain-awning-v2-1200': rain_awning_v2, 'rain-awning-v2-2000': rain_awning_v2, 'temple-column-v2-capital': column_capital_v2,
    'temple-beam-end-v2': beam_end_v2, 'offering-table-v2': offering_table_v2, 'incense-burner-v2': incense_burner_v2,
    'gas-cylinder-v2': gas_cylinder_v2, 'plastic-stool-v2': plastic_stool_v2, 'temple-bracket-v2': temple_bracket_v2,
}


# ---------------------------------------------------------------- Blender
def to_blender(p):
    return (p[0], -p[2], p[1])


def material(role):
    mat = bpy.data.materials.get(role) or bpy.data.materials.new(role)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = GREY.get(role, (0.7, 0.7, 0.7, 1.0))
        bsdf.inputs['Roughness'].default_value = 0.8
    return mat


def build(m):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fn = BY_ID.get(m['assetId']) or BUILDERS[m['category']]
    parts, anchors = fn(m)
    roles = sorted({r for _, r in parts.faces}, key=lambda r: m['materialRoles'].index(r) if r in m['materialRoles'] else 99)
    me = bpy.data.meshes.new(m['assetId'])
    bm = bmesh.new()
    for verts, role in parts.faces:
        vs = [bm.verts.new(to_blender(v)) for v in verts]
        f = bm.faces.new(vs)
        f.material_index = roles.index(role)
        f.smooth = False
    bm.to_mesh(me); bm.free()
    for r in roles:
        me.materials.append(material(r))
    ob = bpy.data.objects.new(m['assetId'], me)
    bpy.context.scene.collection.objects.link(ob)
    empties = []
    for name, loc in anchors.items():
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = 'ARROWS'; e.empty_display_size = 0.1
        e.location = to_blender(loc)
        bpy.context.scene.collection.objects.link(e)
        empties.append(e)
    for o in bpy.context.scene.objects:
        o.select_set(True)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{m['assetId']}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_texcoords=False, export_normals=True, export_materials='EXPORT',
                              export_extras=False, export_cameras=False, export_lights=False)
    xs = [v[0] for f, _ in parts.faces for v in f]; ys = [v[1] for f, _ in parts.faces for v in f]; zs = [v[2] for f, _ in parts.faces for v in f]
    return {'path': path.relative_to(ROOT).as_posix(), 'triangles': parts.triangles, 'triangleCap': m['triangleCap'],
            'roles': roles, 'anchors': {k: [round(x, 4) for x in v] for k, v in anchors.items()},
            'boundsMin': [round(min(xs), 4), round(min(ys), 4), round(min(zs), 4)],
            'boundsMax': [round(max(xs), 4), round(max(ys), 4), round(max(zs), 4)],
            'bytes': path.stat().st_size}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = argv[argv.index('--only') + 1] if '--only' in argv else None
    cat = json.loads(CATALOG.read_text(encoding='utf-8'))
    report = {'blender': bpy.app.version_string, 'catalog': CATALOG.relative_to(ROOT).as_posix(), 'modules': {}}
    for m in cat['modules']:
        if only and m['assetId'] != only:
            continue
        report['modules'][m['assetId']] = build(m)
        r = report['modules'][m['assetId']]
        print(f"{m['assetId']:28s} {r['triangles']:4d} / {m['triangleCap']:4d} tris  {r['bytes']:6d} B")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    with open(REPORT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(report, f, ensure_ascii=False, indent=1); f.write('\n')


main()
