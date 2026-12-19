"""Phase 04F V2: reduce the sculpted ornaments and bake their relief and painted colour into one sheet.

  blender --background --factory-startup --python-exit-code 2 --python scripts/phase04f/bake_parts.py -- .data/phase04f/parts.npz .data/phase04f/parts_low.npz

Output: textures/v2/parts-color.jpg, parts-normal.jpg and the small meshes (vertices, triangles, corner UV) used by build_lingshan.py.
"""
import math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from blender_common import ROOT, reset, obj_from, only, decimate
SRC, DST = sys.argv[sys.argv.index('--') + 1:][:2]; S = 2048; OUT = ROOT / 'data-src/phase04f/textures/v2'
CELL = {'lionL': (0, 0, 1024, 720), 'dragon': (1024, 0, 1024, 460), 'columnRed': (0, 1024, 1024, 520), 'phoenix': (1024, 1024, 512, 260), 'flowers': (1536, 1024, 512, 200), 'columnTeal': (1024, 1536, 512, 200), 'figures': (1536, 1536, 256, 240), 'gourd': (1792, 1536, 256, 200)}   # x, y, size, triangles
reset(); parts = np.load(ROOT / SRC); out = {}; sc = bpy.context.scene

m = bpy.data.materials.new('carving'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; bsdf = n['Principled BSDF']; out_ = n['Material Output']; emit = n.new('ShaderNodeEmission')
def node(kind, **kw):
    q = n.new(kind)
    for k, v in kw.items(): setattr(q, k, v)
    return q
def mul(a, b, f):
    x = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); x.inputs[0].default_value = f; l.new(a, x.inputs[6]); l.new(b, x.inputs[7]); return x.outputs[2]
def ramp(src, *stops):
    r = node('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1); e[1].position, e[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]: e.new(p).color = (*c, 1)
    l.new(src, r.inputs[0]); return r.outputs[0]
col = node('ShaderNodeVertexColor', layer_name='Color'); geo = node('ShaderNodeNewGeometry'); ao = node('ShaderNodeAmbientOcclusion', samples=24); ao.inputs['Distance'].default_value = .22
scale = node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE'); scale.inputs['Scale'].default_value = 17; l.new(geo.outputs['Position'], scale.inputs['Vector']); wash = node('ShaderNodeTexNoise'); wash.inputs['Scale'].default_value = 6; l.new(geo.outputs['Position'], wash.inputs['Vector'])
c = mul(col.outputs[0], ramp(ao.outputs['AO'], (.2, (.16, .14, .17)), (.65, (.62, .58, .60)), (.97, (1.05, 1.05, 1.02))), .95)
c = mul(c, ramp(geo.outputs['Pointiness'], (.40, (.38, .35, .40)), (.5, (.92, .92, .92)), (.58, (1.4, 1.34, 1.2))), .8); c = mul(c, ramp(wash.outputs[0], (.35, (.84, .84, .88)), (.65, (1.1, 1.07, 1.0))), .7)
rim = ramp(scale.outputs[0], (0, (.62, .6, .62)), (.10, (1, 1, 1))); scaled = mul(c, rim, .0); lit = scaled.node; l.new(scaled, emit.inputs[0]); bump = node('ShaderNodeBump'); bump.inputs['Distance'].default_value = .012; bump.inputs['Strength'].default_value = 0; l.new(scale.outputs[0], bump.inputs['Height']); l.new(bump.outputs[0], bsdf.inputs['Normal'])

col_im = bpy.data.images.new('parts-color', S, S); nrm_im = bpy.data.images.new('parts-normal', S, S); nrm_im.colorspace_settings.name = 'Non-Color'
low_mat = bpy.data.materials.new('target'); low_mat.use_nodes = True; tn = low_mat.node_tree.nodes; tc, tnrm = tn.new('ShaderNodeTexImage'), tn.new('ShaderNodeTexImage'); tc.image, tnrm.image = col_im, nrm_im
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12; sc.render.threads_mode = 'FIXED'; sc.render.threads = 12; bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = .10; bk.max_ray_distance = .24; bk.margin = 5; bk.use_clear = False
for name, (x, y, size, tris) in CELL.items():
    ob = obj_from(name, parts[name + '_v'], parts[name + '_q'], m, smooth=True); k = parts[name + '_c'].astype(float); k = np.where(k <= .04045, k / 12.92, ((k + .055) / 1.055) ** 2.4); ob.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[k, np.ones(len(k))].ravel())
    low = obj_from(name + '-low', parts[name + '_lv'], parts[name + '_lq'], smooth=True); decimate(low, tris); low.data.polygons.foreach_set('use_smooth', [True] * len(low.data.polygons)); low.data.materials.append(low_mat)
    only(low); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=math.radians(75), island_margin=.006); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.zeros(len(low.data.loops) * 2); low.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv = (np.array([x, S - y - size]) + 5 + uv * (size - 10)) / S; low.data.uv_layers.active.data.foreach_set('uv', uv.ravel())
    fish = name in ('dragon', 'columnRed', 'columnTeal'); lit.inputs[0].default_value = .55 if fish else 0; bump.inputs['Strength'].default_value = .55 if fish else 0
    only(ob, low); tn.active = tc; l.new(emit.outputs[0], out_.inputs[0]); bpy.ops.object.bake(type='EMIT'); tn.active = tnrm; l.new(bsdf.outputs[0], out_.inputs[0]); bpy.ops.object.bake(type='NORMAL')
    out[name + '_v'] = np.array([list(v.co) for v in low.data.vertices], np.float32); out[name + '_f'] = np.array([list(p.vertices) for p in low.data.polygons], np.int32); out[name + '_uv'] = uv.reshape(-1, 3, 2).astype(np.float32); print('PART', name, len(out[name + '_f'])); bpy.data.objects.remove(ob); bpy.data.objects.remove(low)
sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
(OUT / 'small').mkdir(exist_ok=True)
for im, f in ((col_im, 'parts-color.jpg'), (nrm_im, 'parts-normal.jpg')):       # full sheet for the main group, small one for the Lingxiao hall
    for size, where in ((1536, OUT), (1024, OUT / 'small')): im.scale(size, size); im.filepath_raw = str(where / f); im.file_format = 'JPEG'; im.save(quality=88)
np.savez_compressed(ROOT / DST, **out)
