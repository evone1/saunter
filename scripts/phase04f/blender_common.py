"""Shared Blender helpers for the Phase 04F landmark builders (background mode, deterministic)."""
import hashlib, json, math
from pathlib import Path
import bpy
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'artifacts/phase04f'


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj_from(name, verts, faces, mat=None, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces]); me.validate(); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return ob


def only(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[-1]


def decimate(ob, tris):
    only(ob); ob.data.calc_loop_triangles(); n = len(ob.data.loop_triangles); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / n); bpy.ops.object.modifier_apply(modifier='d')


def triangles(ob):
    ob.data.calc_loop_triangles(); return len(ob.data.loop_triangles)


def export(path, obs, images='JPEG'):
    path.parent.mkdir(parents=True, exist_ok=True); only(*obs)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=True, export_normals=True, export_tangents=False,
                              export_image_format=images, export_image_quality=88, export_animations=False, export_vertex_color='ACTIVE', export_extras=False)
    return {'path': path.relative_to(ROOT).as_posix(), 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'triangles': sum(triangles(o) for o in obs)}


def image(path):
    return bpy.data.images.load(str(ROOT / path), check_existing=True)
