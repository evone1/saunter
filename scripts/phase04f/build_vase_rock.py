"""Phase 04F-2: Vase Rock GLB (LOD0, LOD1) with baked hand-painted texture.

  blender --background --factory-startup --python-exit-code 2 --python scripts/phase04f/build_vase_rock.py -- .data/phase04f/rock_high.npz

Blender axes: x east, y north, z up, so glTF -Z is grid north and the placement bearing is 0.
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from blender_common import ROOT, ART, reset, obj_from, only, decimate, triangles, export, image

SRC = ROOT / sys.argv[sys.argv.index('--') + 1]
OUT = ROOT / 'data-src/phase04f/models'
LOD0, LOD1, TEX = 9600, 1500, 1536
reset(); data = np.load(SRC); v = data['v'].copy(); q = data['q']
centre = np.array([(v[:, 0].min() + v[:, 0].max()) / 2, (v[:, 1].min() + v[:, 1].max()) / 2, v[:, 2].min()]); v -= centre
high = obj_from('rock-high', v, q, smooth=True); foot = -centre[2]        # model height of the low-tide foot

# ------------------------------------------------------------------ painted colour (project textures, box projection)
mat = bpy.data.materials.new('bake-source'); mat.use_nodes = True; nt = mat.node_tree; N, L = nt.nodes, nt.links; N.clear()
def node(kind, **kw):
    n = N.new(kind)
    for k, x in kw.items(): setattr(n, k, x)
    return n
geo = node('ShaderNodeNewGeometry'); sep = node('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sep.inputs[0])
def tex(path, metres):
    m = node('ShaderNodeVectorMath', operation='SCALE'); m.inputs['Scale'].default_value = 1 / metres; L.new(geo.outputs['Position'], m.inputs[0])
    t = node('ShaderNodeTexImage', projection='BOX', projection_blend=.35, image=image(path)); L.new(m.outputs[0], t.inputs[0]); return t.outputs['Color']
def ramp(src, stops, mode='LINEAR'):
    r = node('ShaderNodeValToRGB'); r.color_ramp.interpolation = mode; e = r.color_ramp.elements
    while len(e) > 1: e.remove(e[-1])
    e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
    for p, c in stops[1:]: x = e.new(p); x.color = (*c, 1)
    L.new(src, r.inputs[0]); return r.outputs[0]
def mix(a, b, fac, mode='MIX'):
    m = node('ShaderNodeMix', data_type='RGBA', blend_type=mode, clamp_result=True)
    for s, val in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if isinstance(val, (int, float)): s.default_value = val
        elif isinstance(val, tuple): s.default_value = (*val, 1)
        else: L.new(val, s)
    return m.outputs[2]
def math_(op, a, b):
    m = node('ShaderNodeMath', operation=op, use_clamp=False)
    for s, val in zip(m.inputs, (a, b)):
        if isinstance(val, (int, float)): s.default_value = val
        else: L.new(val, s)
    return m.outputs[0]
wash = node('ShaderNodeTexNoise'); wash.inputs['Scale'].default_value = .55; wash.inputs['Detail'].default_value = 2; L.new(geo.outputs['Position'], wash.inputs['Vector'])
w = wash.outputs[0]
h = math_('ADD', math_('SUBTRACT', sep.outputs['Z'], foot), math_('MULTIPLY', math_('SUBTRACT', w, .5), 2.2))
paint = mix(tex('public/assets/environment/materials/reef-cliff/base-color-phase03d.webp', 5.2), tex('public/assets/environment/materials/rock/base-color.webp', 3.4), .35)
# height zones read from the photos: weed-dark foot, warm tan neck, grey weathered cap
zones = ramp(math_('DIVIDE', h, 11.), [(0, (.115, .085, .05)), (.11, (.14, .10, .06)), (.185, (.30, .22, .13)), (.27, (.60, .47, .31)), (.46, (.66, .54, .38)), (.58, (.50, .46, .395)), (.9, (.58, .545, .475))])
colour = mix(paint, zones, .92, 'MULTIPLY')
up = node('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], up.inputs[0])
moss = math_('MULTIPLY', ramp(up.outputs['Z'], [(.35, (0, 0, 0)), (.75, (1, 1, 1))]), math_('MULTIPLY', ramp(math_('DIVIDE', h, 11.), [(.62, (0, 0, 0)), (.72, (1, 1, 1))]), .8))
colour = mix(colour, (.25, .20, .10), moss)
streak = node('ShaderNodeTexNoise'); streak.inputs['Scale'].default_value = 1; squash = node('ShaderNodeVectorMath', operation='MULTIPLY'); squash.inputs[1].default_value = (2.3, 2.3, .32); L.new(geo.outputs['Position'], squash.inputs[0]); L.new(squash.outputs[0], streak.inputs['Vector'])
colour = mix(colour, ramp(streak.outputs[0], [(.36, (.50, .50, .56)), (.52, (1, 1, 1)), (.66, (1.12, 1.08, .98))]), .75, 'MULTIPLY')
ao = node('ShaderNodeAmbientOcclusion', samples=24); ao.inputs['Distance'].default_value = 1.6
colour = mix(colour, ramp(ao.outputs['AO'], [(0, (.16, .16, .23)), (.4, (.48, .47, .54)), (.78, (1, 1, 1))]), .85, 'MULTIPLY')
edge = ramp(geo.outputs['Pointiness'], [(.43, (.36, .36, .44)), (.5, (.9, .9, .9)), (.57, (1.3, 1.24, 1.1))])
colour = mix(colour, edge, .75, 'MULTIPLY')
emit = node('ShaderNodeEmission'); emit.inputs['Strength'].default_value = 1.1; out = node('ShaderNodeOutputMaterial'); L.new(colour, emit.inputs[0]); L.new(emit.outputs[0], out.inputs[0])
high.data.materials.append(mat)

# ------------------------------------------------------------------ low mesh, UV and bake
low = high.copy(); low.data = high.data.copy(); low.name = 'vase-rock'; bpy.context.collection.objects.link(low); low.data.materials.clear(); decimate(low, LOD0)
low.data.polygons.foreach_set('use_smooth', [True] * len(low.data.polygons)); only(low)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.004, area_weight=.4); bpy.ops.object.mode_set(mode='OBJECT')
skin = bpy.data.materials.new('landmark-rock'); skin.use_nodes = True; sn, sl = skin.node_tree.nodes, skin.node_tree.links; bsdf = sn['Principled BSDF']; bsdf.inputs['Roughness'].default_value = .94; bsdf.inputs['Metallic'].default_value = 0
col = bpy.data.images.new('vase-rock-basecolor', TEX, TEX); nrm = bpy.data.images.new('vase-rock-normal', TEX, TEX); nrm.colorspace_settings.name = 'Non-Color'
tc, tn = sn.new('ShaderNodeTexImage'), sn.new('ShaderNodeTexImage'); tc.image, tn.image = col, nrm; low.data.materials.append(skin)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12; sc.render.threads_mode = 'FIXED'; sc.render.threads = 12
bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = .22; bk.max_ray_distance = .5; bk.margin = 8
only(high, low); sn.active = tc; bpy.ops.object.bake(type='EMIT'); sn.active = tn; bpy.ops.object.bake(type='NORMAL')
for im in (col, nrm): im.pack()
sl.new(tc.outputs[0], bsdf.inputs['Base Color']); nm = sn.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .8; sl.new(tn.outputs[0], nm.inputs['Color']); sl.new(nm.outputs[0], bsdf.inputs['Normal'])

# ------------------------------------------------------------------ plants: leafy tufts with vertex colour, placed where the photos show them
rng = np.random.default_rng(11); deps = bpy.context.evaluated_depsgraph_get(); tree = BVHTree.FromObject(high, deps)
def tufts(count, leaves, spread):
    V, F, C = [], [], []
    made = 0
    while made < count:
        x, y = rng.uniform(-7, 7, 2); hit, n, _, _ = tree.ray_cast(Vector((x - centre[0], y - centre[1], 20)), Vector((0, 0, -1)))
        if hit is None: continue
        z = hit.z - foot
        # thickest over the middle; bare along the eastern spur and the outer rim (c04, c05, c19)
        keep = np.clip((z - 7.6) / 1.3, 0, 1) * np.clip(n.z * 1.5, 0, 1) * (1 if x < 3.4 else .25)
        if rng.random() > keep: continue
        made += 1; size = spread * rng.uniform(.75, 1.3) * (.75 + .45 * np.clip((z - 8.4) / 1.6, 0, 1)); dry = rng.random() < (.35 if x < -2.5 else .12)
        core = np.array(hit) + np.array(n) * size * .02; tint = np.array((.33, .24, .10) if dry else (.135, .27, .045)) * rng.uniform(.85, 1.15)
        for k in range(leaves):
            a = rng.uniform(0, 2 * math.pi); el = math.asin(rng.uniform(-.1, 1)); dirn = np.array([math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el) * .95])
            p = core + dirn * size * rng.uniform(.55, 1.); t = np.cross(dirn, rng.normal(size=3)); t /= np.linalg.norm(t); b = np.cross(dirn, t); s = size * rng.uniform(.26, .44); lift = dirn * s * .35
            i = len(V); V += [p - t * s + lift * -.4, p + b * s * .62, p + t * s + lift, p - b * s * .62]; outward = np.dot(np.cross(V[i + 1] - V[i], V[i + 2] - V[i]), dirn) > 0; F.append((i, i + 1, i + 2, i + 3) if outward else (i + 3, i + 2, i + 1, i)); light = .6 + .75 * np.clip((p[2] - hit.z) / size, 0, 1); C += [tint * light * (1 + .15 * rng.normal())] * 4
    return np.array(V), F, np.clip(np.array(C), 0, 1)
leaf = bpy.data.materials.new('landmark-foliage'); leaf.use_nodes = True; leaf.use_backface_culling = False; ln, ll = leaf.node_tree.nodes, leaf.node_tree.links; lb = ln['Principled BSDF']; lb.inputs['Roughness'].default_value = 1
attr = ln.new('ShaderNodeVertexColor'); attr.layer_name = 'Color'; ll.new(attr.outputs[0], lb.inputs['Base Color'])
def plants(name, *args):
    V, F, C = tufts(*args); ob = obj_from(name, V, F, leaf); ca = ob.data.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    ca.data.foreach_set('color', np.concatenate([np.repeat(np.c_[C, np.ones(len(C))][[i for f in F for i in f]], 1, 0)]).ravel())
    c = V.mean(0) - np.array([0, 0, 3.0]); nn = V - c; nn /= np.linalg.norm(nn, axis=1)[:, None]          # rounded shading: normals of the whole cushion
    ob.data.polygons.foreach_set('use_smooth', [True] * len(F)); ob.data.normals_split_custom_set_from_vertices([tuple(x) for x in nn]); return ob
near = plants('vase-rock-plants', 300, 9, .50); rng = np.random.default_rng(11); far = plants('vase-rock-plants-lod1', 60, 6, .85)

low1 = low.copy(); low1.data = low.data.copy(); low1.name = 'vase-rock-lod1'; bpy.context.collection.objects.link(low1); decimate(low1, LOD1)
small = bpy.data.materials.new('landmark-rock-lod1'); small.use_nodes = True; im = col.copy(); im.name = 'vase-rock-basecolor-lod1'; im.scale(512, 512); im.pack(); t1 = small.node_tree.nodes.new('ShaderNodeTexImage'); t1.image = im
small.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .94; small.node_tree.links.new(t1.outputs[0], small.node_tree.nodes['Principled BSDF'].inputs['Base Color']); low1.data.materials.clear(); low1.data.materials.append(small)
files = {'lod0': export(OUT / 'p04f-vase-rock-lod0.glb', [low, near]), 'lod1': export(OUT / 'p04f-vase-rock-lod1.glb', [low1, far])}
pts = np.array([list(p.co) for o in (low, near) for p in o.data.vertices]); mn, mx = pts.min(0), pts.max(0)
report = {'asset': 'p04f-vase-rock', 'blender': bpy.app.version_string, 'files': files, 'boundsM': [round(float(mx[0] - mn[0]), 3), round(float(mx[2] - mn[2]), 3), round(float(mx[1] - mn[1]), 3)], 'boundsCentre': [round(float((mx[i] + mn[i]) / 2), 3) for i in (0, 1)],
          'neckInModel': [round(float(-centre[0]), 3), round(float(-centre[1]), 3)], 'footHeightInModel': round(float(foot), 3), 'draws': {'lod0': 2, 'lod1': 2}, 'texture': {'lod0': [TEX, TEX, 2], 'lod1': [512, 512, 1]}}
(ART / 'build-vase-rock.json').write_text(json.dumps(report, indent=1) + '\n', encoding='utf8', newline='\n'); print('REPORT', json.dumps(report))
