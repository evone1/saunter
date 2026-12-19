"""Phase 04F V2: Vase Rock GLB (LOD0, LOD1) with a painted, baked colour and relief sheet and a dense shrub cover.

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
LOD0, LOD1, TEX = 11200, 1400, 2048
reset(); data = np.load(SRC); v = data['v'].copy(); q = data['q']
centre = np.array([(v[:, 0].min() + v[:, 0].max()) / 2, (v[:, 1].min() + v[:, 1].max()) / 2, v[:, 2].min()]); v -= centre
high = obj_from('rock-high', v, q, smooth=True); foot = float(-centre[2])        # model height of the low-tide foot

# ------------------------------------------------------------------ painted colour (procedural, no photo pixels)
mat = bpy.data.materials.new('bake-source'); mat.use_nodes = True; nt = mat.node_tree; N, L = nt.nodes, nt.links; N.clear()
def node(kind, **kw):
    n = N.new(kind)
    for k, x in kw.items(): setattr(n, k, x)
    return n
geo = node('ShaderNodeNewGeometry'); sep = node('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sep.inputs[0])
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
def noise(size, detail=2, squash=(1, 1, 1), rough=.5, kind='ShaderNodeTexNoise', **kw):
    m = node('ShaderNodeVectorMath', operation='MULTIPLY'); m.inputs[1].default_value = squash; L.new(geo.outputs['Position'], m.inputs[0]); t = node(kind, **kw); t.inputs['Scale'].default_value = size; L.new(m.outputs[0], t.inputs['Vector'])
    if kind == 'ShaderNodeTexNoise': t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough
    return t
BLACK, WHITE = (0, 0, 0), (1, 1, 1); H = math_('DIVIDE', h, 11.)
# hand-painted zones read from the photos: wet dark foot, ochre neck, sun-bleached grey-cream cap; the borders wander
zones = ramp(H, [(0, (.085, .062, .040)), (.105, (.095, .070, .042)), (.150, (.19, .135, .070)), (.195, (.47, .35, .20)), (.26, (.655, .52, .345)), (.39, (.68, .56, .40)), (.47, (.62, .54, .425)), (.60, (.66, .595, .485)), (.9, (.73, .67, .555))])
dabs = noise(3.2, squash=(1, 1, 1.8), kind='ShaderNodeTexVoronoi', feature='F1'); tone = node('ShaderNodeSeparateColor'); L.new(dabs.outputs['Color'], tone.inputs[0]); wide = noise(.8, 3)                                    # brush dabs: small flat areas with their own warm or cool tint
colour = mix(zones, ramp(tone.outputs[0], [(0, (.88, .87, .88)), (.5, (1, 1, 1)), (1, (1.14, 1.08, .97))]), .75, 'MULTIPLY'); colour = mix(colour, ramp(wide.outputs[0], [(.34, (.84, .82, .84)), (.5, (1, 1, 1)), (.66, (1.14, 1.05, .90))]), .8, 'MULTIPLY')
capm = ramp(H, [(.36, BLACK), (.43, WHITE)]); neckm = math_('SUBTRACT', ramp(H, [(.13, BLACK), (.18, WHITE)]), capm); reefm = ramp(math_('SUBTRACT', sep.outputs['Z'], foot), [(.0, BLACK), (.02, WHITE)]); up = node('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], up.inputs[0])
# reef tops: olive and golden algae on brown coral rock
low = ramp(math_('SUBTRACT', sep.outputs['Z'], foot), [(.80, WHITE), (1.0, BLACK)]); flatm = ramp(up.outputs['Z'], [(.35, BLACK), (.75, WHITE)]); algae = ramp(noise(1.7, 4).outputs[0], [(.36, (.115, .072, .036)), (.48, (.215, .140, .066)), (.58, (.36, .26, .105)), (.70, (.19, .19, .075))]); colour = mix(colour, algae, math_('MULTIPLY', low, math_('ADD', math_('MULTIPLY', flatm, .72), .25)))
# streaks run down from the overhang; pitted karst on the cap, finer grain elsewhere
streak = noise(1, 3, (2.6, 2.6, .22)); colour = mix(colour, mix(WHITE, ramp(streak.outputs[0], [(.40, (.46, .42, .42)), (.52, (1, 1, 1)), (.70, (1.12, 1.06, .95))]), math_('ADD', math_('MULTIPLY', neckm, .85), .12)), 1., 'MULTIPLY')
karst = math_('ADD', math_('MULTIPLY', noise(3.4, 5, (1, 1, 2.1), .62).outputs[0], .75), math_('MULTIPLY', noise(9, 2, (1, 1, 1.5), kind='ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE').outputs[0], .55)); rugged = math_('ADD', math_('ADD', math_('MULTIPLY', capm, .60), .35), math_('MULTIPLY', ramp(math_('SUBTRACT', sep.outputs['Z'], foot), [(.6, WHITE), (1.0, BLACK)]), .5))
cracks = ramp(karst, [(.36, (.40, .35, .32)), (.44, (.80, .75, .70)), (.52, (1, .99, .97)), (.68, (1.14, 1.11, 1.03))]); colour = mix(colour, mix(WHITE, cracks, rugged), 1., 'MULTIPLY')
moss = math_('MULTIPLY', ramp(up.outputs['Z'], [(.45, BLACK), (.8, WHITE)]), math_('MULTIPLY', ramp(H, [(.60, BLACK), (.70, WHITE)]), .75)); colour = mix(colour, ramp(noise(2.2, 3).outputs[0], [(.4, (.30, .235, .115)), (.6, (.36, .33, .15))]), moss)
ao = node('ShaderNodeAmbientOcclusion', samples=24); ao.inputs['Distance'].default_value = 1.1
colour = mix(colour, ramp(ao.outputs['AO'], [(0, (.20, .165, .20)), (.45, (.56, .50, .52)), (.8, (1, 1, 1))]), .85, 'MULTIPLY')
colour = mix(colour, ramp(geo.outputs['Pointiness'], [(.42, (.42, .38, .42)), (.5, (.94, .94, .94)), (.57, (1.34, 1.27, 1.10))]), .75, 'MULTIPLY')
relief = node('ShaderNodeBsdfPrincipled'); bump = node('ShaderNodeBump'); bump.inputs['Distance'].default_value = .16; L.new(math_('MULTIPLY', karst, rugged), bump.inputs['Height']); L.new(bump.outputs[0], relief.inputs['Normal'])
emit = node('ShaderNodeEmission'); emit.inputs['Strength'].default_value = 1.1; out = node('ShaderNodeOutputMaterial'); L.new(colour, emit.inputs[0]); L.new(emit.outputs[0], out.inputs[0])
high.data.materials.append(mat)

# ------------------------------------------------------------------ low mesh, UV and bake
low = high.copy(); low.data = high.data.copy(); low.name = 'vase-rock'; bpy.context.collection.objects.link(low); low.data.materials.clear(); decimate(low, LOD0)
low.data.polygons.foreach_set('use_smooth', [True] * len(low.data.polygons)); only(low)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.004, area_weight=.4); bpy.ops.object.mode_set(mode='OBJECT')
skin = bpy.data.materials.new('landmark-rock'); skin.use_nodes = True; skin.use_backface_culling = True; sn, sl = skin.node_tree.nodes, skin.node_tree.links; bsdf = sn['Principled BSDF']; bsdf.inputs['Roughness'].default_value = .94; bsdf.inputs['Metallic'].default_value = 0
col = bpy.data.images.new('vase-rock-basecolor', TEX, TEX); nrm = bpy.data.images.new('vase-rock-normal', TEX, TEX); nrm.colorspace_settings.name = 'Non-Color'
tc, tn = sn.new('ShaderNodeTexImage'), sn.new('ShaderNodeTexImage'); tc.image, tn.image = col, nrm; low.data.materials.append(skin)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12; sc.render.threads_mode = 'FIXED'; sc.render.threads = 12
bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = .22; bk.max_ray_distance = .5; bk.margin = 8
only(high, low); sn.active = tc; bpy.ops.object.bake(type='EMIT')
# the far model has its own calm shape, UV and bake: reducing the near one further tears its UV seams
def voxel(ob, size): only(ob); m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = size; bpy.ops.object.modifier_apply(modifier='r')
low1 = high.copy(); low1.data = high.data.copy(); low1.name = 'vase-rock-lod1'; bpy.context.collection.objects.link(low1); low1.data.materials.clear(); voxel(low1, .20); decimate(low1, LOD1); low1.data.polygons.foreach_set('use_smooth', [True] * len(low1.data.polygons)); only(low1)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.008); bpy.ops.object.mode_set(mode='OBJECT')
small = bpy.data.materials.new('landmark-rock-lod1'); small.use_nodes = True; small.use_backface_culling = True; col1 = bpy.data.images.new('vase-rock-basecolor-lod1', 2048, 2048); t1 = small.node_tree.nodes.new('ShaderNodeTexImage'); t1.image = col1; small.node_tree.nodes.active = t1; low1.data.materials.append(small)
bk.cage_extrusion = .45; bk.max_ray_distance = 1.1; bk.margin = 16; low.hide_render = True; only(high, low1); bpy.ops.object.bake(type='EMIT'); low.hide_render = False; bk.cage_extrusion = .22; bk.max_ray_distance = .5; bk.margin = 8; only(high, low)
low1.hide_render = True; L.new(relief.outputs[0], out.inputs[0]); sn.active = tn; bpy.ops.object.bake(type='NORMAL')
TMP = ROOT / '.data/phase04f/bake'; TMP.mkdir(parents=True, exist_ok=True)
def jpg(im, name): im.filepath_raw = str(TMP / name); im.file_format = 'JPEG'; im.save(quality=89); im.source = 'FILE'; return im
tc.image, tn.image = (bpy.data.images.load(str(TMP / n)) for n in ('color.jpg', 'normal.jpg')) if (jpg(col, 'color.jpg'), jpg(nrm, 'normal.jpg')) else (); tn.image.colorspace_settings.name = 'Non-Color'; col1.scale(512, 512); jpg(col1, 'color-lod1.jpg'); t1.image = bpy.data.images.load(str(TMP / 'color-lod1.jpg')); small.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .94; small.node_tree.links.new(t1.outputs[0], small.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
sl.new(tc.outputs[0], bsdf.inputs['Base Color']); nm = sn.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.; sl.new(tn.outputs[0], nm.inputs['Color']); sl.new(nm.outputs[0], bsdf.inputs['Normal'])

# ------------------------------------------------------------------ shrubs: a closed leaf cover with fine leaf cards, dry grass on the rim
rng = np.random.default_rng(11); V2 = 'data-src/phase04f/textures/v2/'
def leafy(name, path, cut):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.use_backface_culling = not cut; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = 1; t = n.new('ShaderNodeTexImage'); t.image = image(path); a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
    x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; l.new(t.outputs[0], x.inputs[6]); l.new(a.outputs[0], x.inputs[7]); l.new(x.outputs[2], b.inputs['Base Color'])
    if cut: g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .5; l.new(t.outputs[1], g.inputs[0]); l.new(g.outputs[0], b.inputs['Alpha'])
    return m
cp, cn, dry = data['cp'] - centre, data['cn'], data['dry'] - centre; mid = cp.mean(0) - np.array([0, 0, 2.5]); top_z = cp[:, 2].max()
def tint(z, n): return np.clip(.62 + .30 * (z - top_z + 3.2) / 3.2 + .22 * n, .45, 1.12)                          # lighter towards the crown and where the leaf mass faces up
def cover(name, tris, mat):
    ob = obj_from(name, data['cv'] - centre, data['cq'], mat, smooth=True)
    if tris < 500: voxel(ob, .16)
    decimate(ob, tris); me = ob.data; me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); uv = me.uv_layers.new(name='UVMap'); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    for lp in me.loops: p, n = me.vertices[lp.vertex_index].co, me.vertices[lp.vertex_index].normal; uv.data[lp.index].uv = (p.x / 1.5, (p.y + p.z * .8) / 1.5); k = .80 * float(tint(p.z, n.z)); ca.data[lp.index].color = (k * 1.06, k, k * .74, 1)
    return ob
def cards(name, every, size, mat, dry_n):
    P, U, K, N_, F = [], [], [], [], []
    def card(p, t, b, s, cell, k, n):
        i = len(P); u0, v0 = cell[0] * .5, .5 - cell[1] * .5; e = .006
        for du, dv in ((-1, -1), (1, -1), (1, 1), (-1, 1)): P.append(p + t * du * s + b * dv * s); U.append((u0 + e + (du + 1) / 2 * (.5 - 2 * e), v0 + e + (dv + 1) / 2 * (.5 - 2 * e))); K.append((*(np.array(k) * (.80 + .12 * dv)), 1)); q = P[-1] - mid; q = q / np.linalg.norm(q) + n * .8; N_.append(q / np.linalg.norm(q))
        F.append((i, i + 1, i + 2, i + 3))
    for p, n in list(zip(cp, cn))[::every]:
        d = n + rng.normal(0, .42, 3) + (0, 0, .15); d /= np.linalg.norm(d); t = np.cross(d, rng.normal(size=3)); t /= np.linalg.norm(t); b = np.cross(d, t); s = size * rng.uniform(.75, 1.25); k = float(tint(p[2], n[2])) * rng.uniform(.9, 1.1); w = rng.uniform(0, 1); cell = [(0, 0), (1, 0), (0, 1)][rng.integers(3)]
        card(p + n * s * .10, t, b, s, cell, (k * (1.10 + .16 * w), k * 1.05, k * (.82 - .18 * w)), n)
    for p in dry[:dry_n]: a = rng.uniform(0, math.pi); t = np.array([math.cos(a), math.sin(a), 0]); s = size * rng.uniform(.7, 1.15); card(p + (0, 0, s * .82), t, np.array([0, 0, 1.]), s, (1, 1), (1.02, .95, .84), np.array([0, 0, 1.]))
    ob = obj_from(name, P, F, mat); me = ob.data; uv = me.uv_layers.new(name='UVMap'); idx = [lp.vertex_index for lp in me.loops]; uv.data.foreach_set('uv', np.array(U)[idx].ravel()); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.clip(np.array(K), 0, 1.2)[idx].ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(F)); me.normals_split_custom_set_from_vertices([tuple(x) for x in N_]); return ob
near = [cover('vase-rock-canopy', 1100, leafy('landmark-canopy', V2 + 'foliage.jpg', False)), cards('vase-rock-leaves', 1, .30, leafy('landmark-leaves', V2 + 'leaves.png', True), 150)]
rng = np.random.default_rng(11); far = [cover('vase-rock-canopy-lod1', 260, leafy('landmark-canopy-lod1', V2 + 'small/foliage.jpg', False)), cards('vase-rock-leaves-lod1', 5, .46, leafy('landmark-leaves-lod1', V2 + 'small/leaves.png', True), 24)]
print('REPORT lod1', triangles(low1), [triangles(o) for o in far])
files = {'lod0': export(OUT / 'p04f-vase-rock-lod0.glb', [low, *near], 'AUTO'), 'lod1': export(OUT / 'p04f-vase-rock-lod1.glb', [low1, *far], 'AUTO')}
pts = np.array([list(p.co) for o in (low, *near) for p in o.data.vertices]); mn, mx = pts.min(0), pts.max(0)
report = {'asset': 'p04f-vase-rock', 'blender': bpy.app.version_string, 'files': files, 'boundsM': [round(float(mx[0] - mn[0]), 3), round(float(mx[2] - mn[2]), 3), round(float(mx[1] - mn[1]), 3)], 'boundsCentre': [round(float((mx[i] + mn[i]) / 2), 3) for i in (0, 1)],
          'neckInModel': [round(float(-centre[0]), 3), round(float(-centre[1]), 3)], 'footHeightInModel': round(float(foot), 3), 'draws': {'lod0': 3, 'lod1': 3}, 'texture': {'lod0': [TEX, TEX, 2], 'leaves': [1024, 1024, 1], 'canopy': [512, 512, 1], 'lod1': [512, 512, 1]}}
(ART / 'build-vase-rock.json').write_text(json.dumps(report, indent=1) + '\n', encoding='utf8', newline='\n'); print('REPORT', json.dumps(report))
