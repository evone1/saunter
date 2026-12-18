"""Phase 04D-1 Blender module probe (experiment, not a shipped asset).

Builds three small modules with plain bpy primitives to measure what a Blender module costs
against the procedural kit pieces it would replace, and to check the Socket/Anchor convention of
Codex's hybrid-building-pipeline draft (glTF +Y up, -Z outward, origin at the anchor, scale 1,
anchors as named Empties). No texture is created: material slots are named after the existing
Gate-passed material roles only.

  blender --background --factory-startup --python experiments/phase04d-1/blender_module_probe.py -- --out artifacts/phase04d/04d-1/blender-probe

Outputs one GLB per module part plus probe.json (triangles per part, bounds, anchors).
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(args[args.index('--out') + 1]) if '--out' in args else Path('artifacts/phase04d/04d-1/blender-probe')
OUT.mkdir(parents=True, exist_ok=True)

# material roles = existing ready materials / trims (names only; the runtime binds the real atlases)
ROLES = {'trim': (0.92, 0.90, 0.84), 'metal-frame': (0.55, 0.58, 0.58), 'glass': (0.35, 0.45, 0.50),
         'plaster': (0.90, 0.86, 0.78), 'temple-wood': (0.55, 0.22, 0.16), 'temple-paint': (0.20, 0.45, 0.40)}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*ROLES[name], 1)
    return m


def box(name, centre, size, role, bevel=0.0):
    """Blender units = metres; Blender Z up. glTF export converts to +Y up, so Blender -Y = glTF -Z?  No:
    the exporter maps Blender (x, y, z) -> glTF (x, z, -y). Blender +Y therefore becomes glTF -Z = outward."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 1; m.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='bevel')
    o.data.materials.append(mat(role))
    return o


def empty(name, loc):
    bpy.ops.object.empty_add(type='ARROWS', location=loc)
    e = bpy.context.active_object
    e.name = name
    e.empty_display_size = 0.2
    return e


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def export(name, objs, anchors):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs + anchors:
        o.select_set(True)
    path = OUT / f'{name}.glb'
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_extras=True)
    bb = [Vector(c) for o in objs for c in [o.matrix_world @ Vector(v) for v in o.bound_box]]
    lo = [min(v[i] for v in bb) for i in range(3)]; hi = [max(v[i] for v in bb) for i in range(3)]
    return {'file': path.name, 'bytes': path.stat().st_size, 'triangles': sum(tris(o) for o in objs),
            'boundsBlenderZUpM': {'min': [round(v, 3) for v in lo], 'max': [round(v, 3) for v in hi]},
            'anchors': {a.name: [round(v, 3) for v in a.location] for a in anchors}}


report = {}

# 1. window-frame-v1: fixed 1.5 x 1.4 m opening, frame profile 0.06 x 0.07, two panes, sill with drip.
#    Origin = bottom centre of the opening on the wall plane; outward = Blender +Y (glTF -Z).
reset()
W, H, F, D = 1.5, 1.4, 0.06, 0.07
parts = [
    box('head', (0, D / 2, H - F / 2), (W, D, F), 'metal-frame', 0.008),
    box('foot', (0, D / 2, F / 2), (W, D, F), 'metal-frame', 0.008),
    box('jamb-l', (-W / 2 + F / 2, D / 2, H / 2), (F, D, H - 2 * F), 'metal-frame', 0.008),
    box('jamb-r', (W / 2 - F / 2, D / 2, H / 2), (F, D, H - 2 * F), 'metal-frame', 0.008),
    box('mullion', (0, D / 2, H / 2), (0.045, 0.05, H - 2 * F), 'metal-frame'),
    box('sill', (0, 0.08, -0.04), (W + 0.16, 0.16, 0.08), 'trim', 0.01),
    box('drip', (0, 0.155, -0.085), (W + 0.16, 0.012, 0.012), 'trim'),
    box('glass', (0, 0.02, H / 2), (W - 2 * F, 0.006, H - 2 * F), 'glass'),
]
o = join(parts, 'window-frame-v1')
report['window-frame-v1'] = export('window-frame-v1', [o], [empty('anchor:opening-bottom-centre', (0, 0, 0)),
                                                           empty('socket:grille-optional', (0, 0.09, H / 2))])

# 2. eave-trim-v1: head / mid (1 m, tiles along X) / tail; profile 0.28 deep x 0.18 high with a drip lip.
reset()
def eave(name, length, cap):
    ps = [box(f'{name}-slab', (length / 2, 0.14, 0.12), (length, 0.28, 0.06), 'trim', 0.01),
          box(f'{name}-fascia', (length / 2, 0.275, 0.06), (length, 0.03, 0.12), 'trim'),
          box(f'{name}-lip', (length / 2, 0.29, 0.0), (length, 0.02, 0.02), 'trim')]
    if cap:
        ps.append(box(f'{name}-cap', (0.015 if cap == 'start' else length - 0.015, 0.14, 0.09), (0.03, 0.28, 0.12), 'trim'))
    return join(ps, name)
for name, L, cap in (('eave-trim-v1-head', 0.3, 'start'), ('eave-trim-v1-mid', 1.0, None), ('eave-trim-v1-tail', 0.3, 'end')):
    reset()
    o = eave(name, L, cap)
    report[name] = export(name, [o], [empty('anchor:start', (0, 0, 0)), empty('anchor:end', (L, 0, 0))])

# 3. temple-bracket-v1: simplified dougong on a column top (three stacked blocks, two arms each way).
reset()
ps = [box('dou', (0, 0, 0.08), (0.34, 0.34, 0.16), 'temple-wood', 0.015),
      box('arm-x', (0, 0, 0.21), (0.9, 0.14, 0.1), 'temple-paint', 0.01),
      box('arm-y', (0, 0.1, 0.21), (0.14, 0.7, 0.1), 'temple-paint', 0.01),
      box('dou-l', (-0.38, 0, 0.31), (0.18, 0.18, 0.1), 'temple-wood', 0.01),
      box('dou-r', (0.38, 0, 0.31), (0.18, 0.18, 0.1), 'temple-wood', 0.01),
      box('dou-f', (0, 0.42, 0.31), (0.18, 0.18, 0.1), 'temple-wood', 0.01),
      box('arm-x2', (0, 0, 0.41), (1.2, 0.14, 0.1), 'temple-paint', 0.01),
      box('beam-seat', (0, 0, 0.5), (0.5, 0.3, 0.08), 'temple-wood', 0.01)]
o = join(ps, 'temple-bracket-v1')
report['temple-bracket-v1'] = export('temple-bracket-v1', [o], [empty('anchor:column-top', (0, 0, 0)), empty('socket:beam-seat', (0, 0, 0.54))])

(OUT / 'probe.json').write_text(json.dumps({'blender': bpy.app.version_string, 'modules': report}, indent=1), encoding='utf-8', newline='\n')
print('PROBE', json.dumps({k: v['triangles'] for k, v in report.items()}))
