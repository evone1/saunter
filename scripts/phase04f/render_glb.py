"""Phase 04F: render GLB files from listed cameras with the painted-coast light setup (offline preview, Eevee or Cycles).

  blender -b --factory-startup --python scripts/phase04f/render_glb.py -- <job.json>

job: {glbs:[{path,position:[e,n,h],bearingDeg}], cameras:[{name,eye,target,vfovDeg|hfovDeg,shift?}], size:[w,h], out, sea, film}
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
from mathutils import Vector
from blender_common import ROOT, reset
job = json.loads(Path(sys.argv[sys.argv.index('--') + 1]).read_text(encoding='utf8')); reset(); sc = bpy.context.scene
for g in job['glbs']:
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(ROOT / g['path'])); new = [o for o in bpy.data.objects if o not in before]
    e = bpy.data.objects.new('place', None); sc.collection.objects.link(e)
    for o in new:
        if o.parent is None: o.parent = e
    e.location = g.get('position', [0, 0, 0]); e.rotation_euler = (0, 0, -math.radians(g.get('bearingDeg', 0)))
def flat(name, colour, rough=.9):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough; return m
if job.get('sea') is not None:
    bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, job['sea'])); bpy.context.object.data.materials.append(flat('plane', job.get('planeColour', (.035, .23, .34)), job.get('planeRoughness', .28)))
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = job.get('sun', 3.4); sun.data.angle = .02; sun.data.color = (1, .95, .86); sc.collection.objects.link(sun)
sun.rotation_euler = Vector(job.get('sunFrom', [-.55, -.5, .67])).to_track_quat('Z', 'Y').to_euler()
wd = bpy.data.worlds.new('sky'); sc.world = wd; wd.use_nodes = True; n, l = wd.node_tree.nodes, wd.node_tree.links; tc, sp, rp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
l.new(tc.outputs['Generated'], sp.inputs[0]); l.new(sp.outputs[2], rp.inputs[0]); l.new(rp.outputs[0], n['Background'].inputs[0]); n['Background'].inputs[1].default_value = job.get('sky', .95)
rp.color_ramp.elements[0].color = (.60, .77, .87, 1); rp.color_ramp.elements[1].position = .6; rp.color_ramp.elements[1].color = (.16, .38, .66, 1)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = job.get('samples', 40); sc.cycles.use_denoising = True; sc.render.threads_mode = 'FIXED'; sc.render.threads = 14
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x, sc.render.resolution_y = job['size']; sc.render.film_transparent = job.get('film', False); sc.render.image_settings.file_format = 'PNG'
for c in job['cameras']:
    cam = bpy.data.objects.new(c['name'], bpy.data.cameras.new(c['name'])); sc.collection.objects.link(cam); cam.location = c['eye']; d = Vector(c['target']) - Vector(c['eye']); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); cam.data.clip_end = 4000; cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.angle_x = math.radians(c['hfovDeg']); cam.data.shift_x, cam.data.shift_y = c.get('shift', [0, 0]); w, h = c.get('size', job['size']); sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.camera = cam; sc.render.filepath = str(ROOT / job['out'] / (c['name'] + '.png')); bpy.ops.render.render(write_still=True)
