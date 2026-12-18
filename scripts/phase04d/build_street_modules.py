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


BUILDERS = {
    'window-frame': window_frame, 'eave-trim': eave_trim, 'rain-awning': rain_awning,
    'temple-bracket': temple_bracket, 'temple-beam': beam_end,
}
BY_ID = {
    'balcony-rail-v1-mid': balcony_rail_mid, 'balcony-rail-v1-post': balcony_post, 'balcony-bracket-v1': balcony_bracket,
    'temple-column-v1-base': column_base, 'temple-column-v1-capital': column_capital,
    'laundry-rack-v1': laundry_rack, 'gas-cylinder-v1': gas_cylinder, 'plastic-stool-v1': plastic_stool,
    'offering-table-v1': offering_table, 'incense-burner-v1': incense_burner,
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
