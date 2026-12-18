"""Phase 04D-2: contact sheet of the production street modules (review only, not shipped).

  blender --background --factory-startup --python experiments/phase04d-2/render_modules.py
  blender ... --python experiments/phase04d-2/render_modules.py -- --pairs     (U-12: v1 next to its v2)

Imports every GLB of public/assets/modules/phase04d, lays them out on a grid with labels, colours each
material role with a fixed preview colour (the shipped GLBs are plain grey; colour comes from the Kit tint at
run time) and renders with Workbench to artifacts/phase04d/04d-2/modules-sheet.jpg. Anchors are shown as
small red spheres.
"""
import json
import math
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
CAT = json.loads((ROOT / 'data-src/phase04d/modules/street-modules.catalog.json').read_text(encoding='utf-8'))
SRC = ROOT / CAT['output']['dir']
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PAIRS = '--pairs' in ARGV
if PAIRS:   # each superseded module followed by the module that replaces it
    by = {m['assetId']: m for m in CAT['modules']}
    MODS = [x for m in CAT['modules'] if m.get('supersededBy') for x in (m, by[m['supersededBy']])]
else:       # the current set: superseded modules are kept on disk as evidence but left out of the sheet
    MODS = [m for m in CAT['modules'] if not m.get('supersededBy')]
OUT = ROOT / ('artifacts/phase04d/04d-2/u12/modules-v1-v2.jpg' if PAIRS else 'artifacts/phase04d/04d-2/modules-sheet.jpg')
PREVIEW = {'metal': (0.55, 0.58, 0.6), 'glass': (0.45, 0.62, 0.72), 'trim': (0.9, 0.86, 0.78), 'concrete': (0.7, 0.7, 0.68),
           'metal-roof': (0.42, 0.55, 0.62), 'stone': (0.62, 0.6, 0.56), 'wood': (0.55, 0.32, 0.18), 'ornament': (0.72, 0.18, 0.14),
           'awning': (0.2, 0.45, 0.8), 'dark': (0.15, 0.14, 0.13)}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
cols, cell = (4, 2.6) if PAIRS else (5, 2.6)
for k, m in enumerate(MODS):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / f"{m['assetId']}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    gx, gy = (k % cols) * cell, -(k // cols) * cell
    root = bpy.data.objects.new(f"cell-{m['assetId']}", None); scene.collection.objects.link(root)
    root.location = (gx, gy, 0)
    for o in new:
        if o.parent is None:
            o.parent = root
        if o.type == 'EMPTY':
            o.empty_display_size = 0.0
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(0, 0, 0))
            s = bpy.context.active_object; s.parent = o; s.color = (1, 0.1, 0.1, 1)
    bpy.ops.object.text_add(location=(gx + 1.1, gy + 1.0, 0), rotation=(0, 0, math.pi))
    t = bpy.context.active_object; t.data.body = f"{m['assetId']}"; t.data.size = 0.16; t.color = (0.1, 0.1, 0.1, 1)
for mat in bpy.data.materials:
    c = PREVIEW.get(mat.name.split('.')[0])
    if c:
        mat.diffuse_color = (*c, 1)

# camera on the outward side (glTF -Z = Blender +Y), looking at the centre of the grid
rows = math.ceil(len(MODS) / cols)
centre = ((cols - 1) * cell / 2, -(rows - 1) * cell / 2, 0.4)
target = bpy.data.objects.new('target', None); scene.collection.objects.link(target); target.location = centre
bpy.ops.object.camera_add(location=(centre[0] + 7, centre[1] + 14, 11))
cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 12.5 if PAIRS else 14.5
c = cam.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
scene.camera = cam
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_cavity = True
scene.display.shading.show_object_outline = True
scene.display.shading.show_backface_culling = True   # as the runtime (FrontSide): a face wound the wrong way disappears
scene.render.resolution_x, scene.render.resolution_y = 1800, 1400
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new('w'); scene.world.color = (0.96, 0.96, 0.95)
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 90
scene.render.filepath = str(OUT)
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.render.render(write_still=True)
