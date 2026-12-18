"""Phase 04D-2 U-12: offline assembly previews and per-module close-ups (review only, not shipped, no runtime change).

  blender --background --factory-startup --python experiments/phase04d-2/u12_previews.py -- <mode>...
  modes: closeups  A  B  C  D   (default: all)

Frames go to artifacts/phase04d/04d-2/u12/frames/ (PNG, gitignored); experiments/phase04d-2/u12_compose.py lays
them out into the JPEG sheets that are kept as evidence.

Everything that is not a module GLB is *preview context*, drawn here only to judge proportion, structure and
anchors: walls, slabs, column shafts, beams, ground, the 1.70 m human figure. None of it is a Kit part or a
runtime rule, and its sizes are generic, not measurements of any site.

Placement uses the modules' own named anchors: an imported module is moved so that its `anchor:*` empty lands on
the target point (rotation about the vertical axis only), the way the runtime assembler does with a socket.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
CAT = json.loads((ROOT / 'data-src/phase04d/modules/street-modules.catalog.json').read_text(encoding='utf-8'))
SRC = ROOT / CAT['output']['dir']
FR = ROOT / 'artifacts/phase04d/04d-2/u12/frames'
ROLE = {'metal': (0.55, 0.58, 0.6), 'glass': (0.45, 0.62, 0.72), 'trim': (0.9, 0.86, 0.78), 'concrete': (0.72, 0.72, 0.7),
        'metal-roof': (0.42, 0.55, 0.62), 'stone': (0.62, 0.6, 0.56), 'wood': (0.55, 0.32, 0.18), 'ornament': (0.72, 0.18, 0.14),
        'awning': (0.2, 0.45, 0.8), 'dark': (0.15, 0.14, 0.13)}
CTX = {'wall': (0.93, 0.91, 0.86), 'slab': (0.82, 0.81, 0.78), 'ground': (0.78, 0.77, 0.74), 'opening': (0.2, 0.21, 0.23),
       'shaft': (0.62, 0.2, 0.15), 'beam': (0.5, 0.3, 0.18), 'roof': (0.55, 0.36, 0.3), 'door': (0.55, 0.14, 0.1),
       'human': (0.28, 0.3, 0.36), 'pedestal': (0.66, 0.64, 0.6)}
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODES = ARGV or ['closeups', 'A', 'B', 'C', 'D']


# ---------------------------------------------------------------- scene helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_WORKBENCH'
    s.display.shading.light = 'STUDIO'
    s.display.shading.color_type = 'MATERIAL'
    s.display.shading.show_cavity = True
    s.display.shading.show_object_outline = True
    s.display.shading.show_shadows = True
    s.display.shading.show_backface_culling = True   # as the runtime (FrontSide): a face wound the wrong way disappears
    s.world = bpy.data.worlds.new('w'); s.world.color = (0.96, 0.96, 0.95)
    s.render.image_settings.file_format = 'PNG'


def mat(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    return m


def ctx_box(lo, hi, key, name='ctx'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=[(lo[i] + hi[i]) / 2 for i in range(3)])
    o = bpy.context.active_object; o.name = name
    o.scale = [hi[i] - lo[i] for i in range(3)]
    o.data.materials.append(mat('ctx-' + key, CTX[key]))
    return o


def ctx_cyl(x, y, z0, z1, r, key, n=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=z1 - z0, location=(x, y, (z0 + z1) / 2))
    o = bpy.context.active_object; o.data.materials.append(mat('ctx-' + key, CTX[key]))
    return o


def cut(target, lo, hi, fill=None):
    """Boolean an opening into a context wall; optionally put a dark recessed panel in it."""
    c = ctx_box(lo, hi, 'opening', 'cutter')
    mod = target.modifiers.new('cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = c; mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier='cut')
    bpy.data.objects.remove(c)
    if fill:
        ctx_box((lo[0], fill, lo[2]), (hi[0], fill + 0.02, hi[2]), 'opening', 'recess')


def human(x, y, face=0.0):
    """Generic 1.70 m figure (scale reference only)."""
    parts = []
    for dx in (-0.09, 0.09):
        parts.append(ctx_cyl(x + dx, y, 0, 0.82, 0.065, 'human', 8))
    parts.append(ctx_box((x - 0.19, y - 0.11, 0.82), (x + 0.19, y + 0.11, 1.42), 'human'))
    for dx in (-0.235, 0.235):
        parts.append(ctx_cyl(x + dx, y, 0.78, 1.40, 0.045, 'human', 8))
    parts.append(ctx_cyl(x, y, 1.42, 1.48, 0.05, 'human', 8))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11, location=(x, y, 1.59), segments=12, ring_count=8)
    h = bpy.context.active_object; h.data.materials.append(mat('ctx-human', CTX['human'])); parts.append(h)
    return parts


def place(asset, anchor, at, rot=0.0, show_anchors=False):
    """Import a module GLB and move it so that its `anchor` lands on `at` (Blender coords), turned `rot` about Z."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / f'{asset}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    tops = [o for o in new if o.parent is None]
    anc = {o.name.split('.')[0]: o for o in new if o.type == 'EMPTY'}
    if anchor not in anc:
        raise SystemExit(f'{asset}: no {anchor} (has {sorted(anc)})')
    a_loc = anc[anchor].matrix_world.translation.copy()
    R = Matrix.Rotation(rot, 4, 'Z')
    T = Matrix.Translation(Vector(at) - (R @ a_loc)) @ R
    for o in tops:
        o.matrix_world = T @ o.matrix_world
    out = {}
    bpy.context.view_layer.update()
    for name, o in anc.items():
        out[name] = o.matrix_world.translation.copy()
        o.empty_display_size = 0.0
        if show_anchors:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, location=out[name], segments=10, ring_count=6)
            bpy.context.active_object.data.materials.append(mat('anchor', (1, 0.1, 0.1)))
    return out


def colour_modules():
    for m in bpy.data.materials:
        c = ROLE.get(m.name.split('.')[0])
        if c:
            m.diffuse_color = (*c, 1)


def shoot(name, loc, target, lens=35, res=(1600, 1000), ortho=None):
    colour_modules()
    s = bpy.context.scene
    t = bpy.data.objects.new('t-' + name, None); s.collection.objects.link(t); t.location = target
    cam_data = bpy.data.cameras.new('c-' + name); cam = bpy.data.objects.new('c-' + name, cam_data)
    s.collection.objects.link(cam); cam.location = loc
    if ortho:
        cam_data.type = 'ORTHO'; cam_data.ortho_scale = ortho
    else:
        cam_data.lens = lens
    cam_data.clip_start = 0.05
    c = cam.constraints.new('TRACK_TO'); c.target = t; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = res
    FR.mkdir(parents=True, exist_ok=True)
    s.render.filepath = str(FR / f'{name}.png')
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- per-module close-ups (v1 and v2 side by side)
def closeups():
    by = {m['assetId']: m for m in CAT['modules']}
    ids = [x for m in CAT['modules'] if m.get('supersededBy') for x in (m['assetId'], m['supersededBy'])]
    ids += ['balcony-bracket-v1', 'temple-column-v1-base']
    for a in ids:
        reset()
        bpy.context.scene.display.shading.show_shadows = False   # self-shadow streaks on flat tops read as geometry
        m = by[a]
        anchor = m['anchors'][0]
        place(a, anchor, (0, 0, 0), show_anchors=True)
        mesh = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('Sphere')]
        pts = [o.matrix_world @ Vector(c) for o in mesh for c in o.bound_box]
        lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
        cen = (lo + hi) / 2; size = max(hi - lo)
        d = Vector((0.75, 1.0, 0.55)).normalized()
        shoot(f'close-{a}', cen + d * size * 4, cen, res=(700, 700), ortho=size * 1.45)


# ---------------------------------------------------------------- A: residential facade
def residential_facade(tag):
    W, FH = 3.6, 3.2
    ctx_box((-8, -6, -0.1), (8, 8, 0), 'ground')
    wall = ctx_box((-W / 2, -0.25, 0), (W / 2, 0, 10.4), 'wall', 'wall')
    cut(wall, (-1.4, -0.3, 0.0), (0.2, 0.1, 2.5), fill=-0.22)          # storefront opening 1.6 x 2.5
    cut(wall, (0.65, -0.3, 0.9), (1.55, 0.1, 2.27))                   # ground window 0.9 x 1.2 (frame + sill)
    for x in (-1.0, 1.0):                                              # floor 2: two small windows
        cut(wall, (x - 0.54, -0.3, FH + 0.9), (x + 0.54, 0.1, FH + 0.9 + 1.37))
    cut(wall, (-0.84, -0.3, 2 * FH + 0.9), (0.84, 0.1, 2 * FH + 0.9 + 1.57))  # floor 3 window 1.5 x 1.4 behind the balcony
    # ground floor: storefront with the 2.0 m awning, window with the 1.2 m awning
    place('rain-awning-v2-2000', 'anchor:wall-mount', (-0.6, 0, 2.5 + 0.2 + 0.35))
    place('window-frame-v1-0912', 'anchor:opening-bottom-centre', (1.1, 0, 0.9 + 0.11))
    place('rain-awning-v2-1200', 'anchor:wall-mount', (1.1, 0, 0.9 + 1.37 + 0.2 + 0.35))
    # floor 2: two small windows with 1.2 m awnings
    for x in (-1.0, 1.0):
        place('window-frame-v1-0912', 'anchor:opening-bottom-centre', (x, 0, FH + 0.9 + 0.11))
        place('rain-awning-v2-1200', 'anchor:wall-mount', (x, 0, FH + 0.9 + 1.37 + 0.2 + 0.35))
    # floor 3: cantilever balcony slab (context) on brackets, rail along the front edge, window + 2.0 m awning
    D, zb = 0.9, 2 * FH
    ctx_box((-1.54, 0, zb - 0.12), (1.54, D, zb), 'slab', 'balcony-slab')
    for x in (-1.3, 0.0, 1.3):
        place('balcony-bracket-v1', 'anchor:wall-top', (x, 0, zb - 0.12))
    for x in (-1.5, -0.5, 0.5, 1.5):
        place('balcony-rail-v1-post', 'anchor:ground', (x, D - 0.04, zb))
    for x0 in (-1.5, -0.5, 0.5):
        place('balcony-rail-v1-mid', 'anchor:start', (x0, D - 0.04, zb))
    place('window-frame-v1-1514', 'anchor:opening-bottom-centre', (0, 0, zb + 0.9 + 0.11))
    place('rain-awning-v2-2000', 'anchor:wall-mount', (0, 0, zb + 0.9 + 1.57 + 0.15 + 0.35))
    # eave line at the roof slab, then parapet (context)
    zt = 3 * FH
    place('eave-trim-v1-head', 'anchor:start', (-1.8, 0, zt))
    for x in (-1.5, -0.5, 0.5):
        place('eave-trim-v1-mid', 'anchor:start', (x, 0, zt))
    place('eave-trim-v1-tail', 'anchor:start', (1.5, 0, zt))
    human(-0.1, 1.4)
    shoot(f'{tag}-overall', (7.5, 15.5, 5.5), (0, 0, 4.6), lens=35)
    shoot(f'{tag}-close', (2.8, 4.6, 5.2), (-0.2, 0.3, 6.6), lens=30)


# ---------------------------------------------------------------- B: temple entrance
def temple_entrance(with_annex=True):
    ctx_box((-8, -6, -0.1), (8, 10, 0), 'ground')
    ctx_box((-3.2, -2.25, 0), (3.2, -2.0, 4.4), 'wall', 'temple-wall')
    ctx_box((-0.8, -2.02, 0), (0.8, -1.98, 2.6), 'door', 'temple-door')
    seats = {}
    for x in (-1.6, 1.6):
        a = place('temple-column-v1-base', 'anchor:base', (x, 0, 0))
        z0 = a['socket:shaft-start'].z
        ctx_cyl(x, 0, z0, 3.2, 0.2, 'shaft', 16)
        a = place('temple-column-v2-capital', 'anchor:shaft-top', (x, 0, 3.2))
        a = place('temple-bracket-v2', 'anchor:column-top', tuple(a['socket:beam-seat']))
        seats[x] = a['socket:beam-seat']
    zs = seats[-1.6].z
    ctx_box((-2.6, -0.15, zs), (2.6, 0.15, zs + 0.4), 'beam', 'front-beam')             # lintel beam on the brackets
    for x in (-1.6, 1.6):
        ctx_box((x - 0.14, -2.0, zs + 0.4), (x + 0.14, 0.3, zs + 0.7), 'beam', 'tie-beam')  # tie beam, head projects out
        place('temple-beam-end-v2', 'anchor:beam-end', (x, 0.3, zs + 0.4))
    ctx_box((-3.4, -2.3, zs + 0.7), (3.4, 1.6, zs + 0.9), 'roof', 'eave-slab')
    return zs


def temple(tag):
    temple_entrance()
    human(0.7, 1.2)
    shoot(f'{tag}-overall', (5.5, 10.5, 2.6), (0, -0.4, 2.4), lens=35)
    shoot(f'{tag}-close', (-0.4, 2.5, 3.3), (-1.6, 0.1, 3.75), lens=35)


# ---------------------------------------------------------------- C: residential life corner
def life_corner(tag):
    ctx_box((-6, -4, -0.1), (6, 8, 0), 'ground')
    wall = ctx_box((-2.2, -0.25, 0), (2.2, 0, 3.4), 'wall', 'wall')
    cut(wall, (-1.0, -0.3, 0), (0.0, 0.1, 2.1), fill=-0.2)
    cut(wall, (0.65, -0.3, 0.9), (1.55, 0.1, 2.27))
    place('window-frame-v1-0912', 'anchor:opening-bottom-centre', (1.1, 0, 0.9 + 0.11))
    place('rain-awning-v2-1200', 'anchor:wall-mount', (1.1, 0, 0.9 + 1.37 + 0.2 + 0.35))
    place('gas-cylinder-v2', 'anchor:ground', (-1.75, 0.2, 0))
    place('gas-cylinder-v2', 'anchor:ground', (-1.4, 0.21, 0), rot=0.6)
    place('laundry-rack-v1', 'anchor:ground', (1.1, 1.8, 0))
    for k in range(3):   # a stack of three: illustrative nesting offset only
        place('plastic-stool-v2', 'anchor:ground', (-0.45, 0.45, k * 0.06), rot=0.0)
    place('plastic-stool-v2', 'anchor:ground', (0.15, 1.0, 0), rot=0.3)
    human(2.6, 1.0)
    shoot(f'{tag}-overall', (3.2, 7.5, 2.4), (0.2, 0.7, 1.0), lens=35)
    shoot(f'{tag}-close', (0.2, 2.4, 1.1), (-0.9, 0.35, 0.45), lens=35)


# ---------------------------------------------------------------- D: temple forecourt
def forecourt(tag):
    temple_entrance()
    place('offering-table-v2', 'anchor:ground', (0, 2.2, 0))
    ctx_box((-0.38, 3.82, 0), (0.38, 4.58, 0.55), 'pedestal', 'pedestal')
    place('incense-burner-v2', 'anchor:ground', (0, 4.2, 0.55))
    human(1.1, 3.2)
    shoot(f'{tag}-overall', (6.5, 12.5, 3.6), (0, 1.6, 1.4), lens=35)
    shoot(f'{tag}-close', (1.7, 5.9, 1.55), (0, 3.0, 0.75), lens=35)


for mode in MODES:
    if mode == 'closeups':
        closeups()
    else:
        reset()
        {'A': residential_facade, 'B': temple, 'C': life_corner, 'D': forecourt}[mode](mode)
