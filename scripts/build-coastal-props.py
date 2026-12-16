"""Blender background generator. Run with --help after Blender's -- separator."""
import argparse
import math
from pathlib import Path
import sys

SIZES = {
    "water-tank": (.95, .95, 1.10),
    "air-conditioner": (.85, .31, .50),
    "utility-pole": (1.42, .35, 8),
    "street-sign": (.65, .20, 2),
    "bench": (1.6, .55, .85),
    "garden-wall": (2, .20, 1.2),
    "port-fixture": (.70, .70, 1.3),
}


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset", choices=SIZES, action="append", help="Repeat to choose several assets")
    parser.add_argument("--size", type=float, nargs=3, metavar=("WIDTH", "DEPTH", "HEIGHT"))
    parser.add_argument("--output", type=Path, default=Path("public/assets/environment/models"))
    parser.add_argument("--wall-finish", choices=("plaster", "brick", "rock"), default="plaster")
    parser.add_argument("--overwrite", action="store_true")
    options = parser.parse_args(argv)
    if options.size and (len(options.asset or []) != 1 or min(options.size) <= 0):
        parser.error("--size requires one asset and three positive dimensions")
    return options


def generate(options, bpy):
    from mathutils import Matrix, Vector

    root = Path(__file__).resolve().parents[1]
    palette = {
        "metal": ((.58, .67, .69, 1), .77),
        "concrete": ((.75, .71, .62, 1), .88),
        "wood": ((.55, .42, .30, 1), .82),
        "plaster": ((.83, .81, .73, 1), .87),
        "dark": ((.085, .125, .14, 1), .86),
        "sign-face": ((.19, .36, .38, 1), .66),
        "brick": ((.63, .37, .27, 1), .89),
        "rock": ((.61, .58, .48, 1), .93),
    }

    def finish(key):
        name = f"Saunter {key}"
        material = bpy.data.materials.get(name)
        if material:
            return material
        color, roughness = palette[key]
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = color
        shader.inputs["Roughness"].default_value = roughness
        if key == "metal":
            shader.inputs["Metallic"].default_value = .19
        image_path = root / f"public/assets/environment/materials/{key}/base-color-runtime.webp"
        if image_path.is_file() and key != "dark":
            texture = material.node_tree.nodes.new("ShaderNodeTexImage")
            texture.image = bpy.data.images.load(str(image_path), check_existing=True)
            texture.image.pack()
            material.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        return material

    def paint(obj, key):
        obj.data.materials.append(finish(key))
        return obj

    def box(name, p, size, key, chamfer=0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=p)
        obj = bpy.context.object
        obj.name = name
        obj.dimensions = size
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if chamfer:
            mod = obj.modifiers.new("Rolled edges", "BEVEL")
            mod.width = chamfer
            mod.segments = 1
            bpy.ops.object.modifier_apply(modifier=mod.name)
        coordinates = obj.data.uv_layers.active.data
        if key != "sign-face":
            metres = {"wood":2, "metal":2, "plaster":3, "concrete":4, "brick":2, "rock":5}.get(key, 1)
            for face in obj.data.polygons:
                east, north = sorted(range(3), key=lambda axis: abs(face.normal[axis]))[:2]
                for loop in face.loop_indices:
                    p = obj.data.vertices[obj.data.loops[loop].vertex_index].co
                    uv = [(p[east]+.27)/metres, (p[north]+.43)/metres]
                    if name.startswith(("Wall foundation","Continuous modular","Chamfered side")):
                        for i, axis in enumerate((east,north)):
                            if axis == 0:
                                uv[i] = .5 + p.x/2
                    coordinates[loop].uv = uv
        return paint(obj, key)

    def cylinder(name, p, radius, height, key, sides=12, angle=0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=height,
                                           location=p, rotation=(angle, 0, 0))
        obj = bpy.context.object
        obj.name = name
        return paint(obj, key)

    def beam(name, start, end, width, key):
        p, q = Vector(start), Vector(end)
        obj = box(name, (p + q) / 2, (width, width, (q-p).length), key)
        obj.rotation_euler = (q-p).to_track_quat("Z", "Y").to_euler()
        return obj

    def lathe(name, rings, key, sides=16):
        vertices = [(r*math.cos(a*math.tau/sides), r*math.sin(a*math.tau/sides), z)
                    for r,z in rings for a in range(sides)]
        faces = []
        for i in range(len(rings)-1):
            for a in range(sides):
                b = (a+1) % sides
                faces.append((i*sides+a, i*sides+b, (i+1)*sides+b, (i+1)*sides+a))
        faces += [tuple(reversed(range(sides))), tuple(range(len(vertices)-sides,len(vertices)))]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        mesh.update()
        uv = mesh.uv_layers.new(name="Painted surface")
        for face in mesh.polygons:
            face.use_smooth = face.index < len(faces)-2
            for loop in face.loop_indices:
                index = mesh.loops[loop].vertex_index
                if face.use_smooth:
                    u = (face.index % sides + (index % sides != face.index % sides)) / sides
                    v = vertices[index][2]
                else:
                    u, v = (vertices[index][i]+.5 for i in (0,1))
                uv.data[loop].uv = (u,v)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return paint(obj,key)

    def tank():
        for x in (-.26, .26):
            box("Steel support runners", (x, 0, .075), (.09, .88, .15), "dark")
        lathe("Spun stainless shell", [(.29,.15),(.40,.20),(.419,.24),(.406,.29),(.424,.32),(.407,.35),
              (.409,.49),(.427,.52),(.409,.55),(.409,.68),(.426,.71),(.409,.74),
              (.411,.91),(.388,.96),(.32,1.003),(.20,1.037),(.115,1.045)],"metal",sides=12)
        cylinder("Inspection cap", (0, 0, 1.058), .154, .038, "metal")
        cylinder("Top inlet with union", (.22, .075, 1.04), .052, .082, "dark", sides=8)
        cylinder("Lower outlet union", (.37, .065, .235), .046, .10, "metal", sides=8, angle=math.pi/2)
        beam("Support cross brace", (-.26,-.28,.12),(.26,.28,.12),.045,"dark")

    def condenser():
        box("Folded outdoor unit casing", (0, 0, .265), (.83, .29, .45), "plaster", .025)
        cylinder("Recessed fan shroud", (-.14, -.15, .27), .16, .026, "dark", angle=math.pi/2)
        for blade in range(5):
            angle=blade*math.tau/5
            fan=box("Pitched fan blade", (-.14+.086*math.cos(angle),-.168,.27+.086*math.sin(angle)),
                    (.115,.012,.046),"metal",.008)
            fan.rotation_euler.y=-angle+.28
        cylinder("Fan hub", (-.14, -.185, .27), .048, .028, "metal", sides=8, angle=math.pi/2)
        for z in (.15, .20, .25, .30, .35, .40):
            span = 2 * math.sqrt(max(0, .152**2 - (z-.27)**2))
            box("Front grille", (-.14, -.205, z), (span, .013, .012), "metal")
        for z in (.13, .18, .23, .28, .33, .38):
            box("Vent slot", (.24, -.151, z), (.14, .012, .013), "dark")
        for x in (-.29, .29):
            box("Rubber isolation foot", (x, 0, .025), (.095, .29, .05), "dark")
            beam("Wall mounting brace", (x,.16,.20),(x,.07,.012),.033,"metal")
        for y in (-.08,-.028,.025,.077):
            box("Side condenser vent", (.418,y,.27), (.01,.026,.23), "dark")
        cylinder("Refrigerant line connector", (.397,.13,.105), .023,.10,"metal",sides=8,angle=math.pi/2)

    def pole():
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=.175, radius2=.10, depth=8, location=(0, 0, 4))
        paint(bpy.context.object, "concrete")
        for z, width in ((7.21, 1.42), (7.68, 1.08)):
            box("Cross arm", (0, 0, z), (width, .105, .12), "metal")
            for x in (-width*.40, width*.40):
                cylinder("Insulator neck", (x, 0, z+.13), .045, .17, "dark", sides=8)
                cylinder("Glazed insulator", (x, 0, z+.22), .081, .035, "plaster", sides=8)
        beam("Service conduit", (.13, 0, .36), (.13, 0, 2.35), .032, "dark")

    def sign():
        cylinder("Galvanized pole", (0, 0, .94), .041, 1.88, "metal")
        cylinder("Concrete socket", (0, 0, .055), .096, .11, "concrete")
        box("Blank directional plate", (0, -.042, 1.78), (.65, .032, .30), "metal", .018)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0,-.060,1.78), rotation=(math.pi/2,0,0))
        obj=bpy.context.object
        obj.name="Replaceable sign artwork"
        obj.scale=(.594,.252,1)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        paint(obj,"sign-face")
        for x in (-.25,.25):
            cylinder("Plate fastener", (x, -.061, 1.78), .014, .012, "dark", sides=8, angle=math.pi/2)

    def bench():
        for x in (-.59,.59):
            for y in (-.21,.21):
                box("Metal leg", (x,y,.225), (.058,.057,.45), "metal", .009)
            beam("Backrest brace", (x,.22,.24),(x,.285,.82),.045,"metal")
            box("Seat bracket", (x,0,.423), (.06,.51,.045), "dark")
        for y in (-.19,-.097,0,.097,.19):
            box("Seat slat", (0,y,.468), (1.6,.083,.045), "wood", .008)
        for z in (.64,.755,.825):
            box("Backrest slat", (0,.28,z), (1.6,.038,.072), "wood", .008)

    def wall():
        box("Wall foundation", (0,0,.09), (2,.22,.18), "concrete", .015)
        box("Continuous modular wall panel", (0,0,.60), (2,.155,.90), options.wall_finish)
        box("Chamfered side coping", (0,0,1.12), (2,.20,.16), "concrete")
        box("Center pier", (0,0,.57), (.11,.21,.94), "concrete", .009)

    def bollard():
        cylinder("Flared quay base", (0,0,.085), .35,.17,"metal")
        lathe("Tapered cast iron column", [(.26,.14),(.24,.21),(.205,.30),(.177,.86),(.208,1.04),(.24,1.12)],"metal",sides=12)
        box("Mooring head", (0,0,1.19), (.62,.32,.22), "dark", .035)
        for x,y in ((.24,0),(-.24,0),(0,.24),(0,-.24)):
            cylinder("Quay anchor bolt", (x,y,.184), .03,.05,"metal",sides=6)

    builders = dict(zip(SIZES, (tank, condenser, pole, sign, bench, wall, bollard)))
    options.output.mkdir(parents=True, exist_ok=True)
    selected = options.asset or list(SIZES)
    targets = {asset:options.output / f"{asset}.glb" for asset in selected}
    for target in targets.values():
        if target.exists() and not options.overwrite:
            raise FileExistsError(f"Preserving {target}. Use --overwrite to replace it.")
    for asset in selected:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)
        builders[asset]()
        bpy.context.view_layer.update()
        objects = list(bpy.context.scene.objects)
        points = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
        low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
        high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
        pivot = Vector(((low.x+high.x)/2, (low.y+high.y)/2, low.z))
        dims = options.size or SIZES[asset]
        factor = Vector(tuple(dims[i] / max(.001, high[i]-low[i]) for i in range(3)))
        bpy.ops.object.select_all(action="SELECT")
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        obj = bpy.context.object
        obj.name = f"Saunter / {asset}"
        matrix = obj.matrix_world.copy()
        for vertex in obj.data.vertices:
            delta = matrix @ vertex.co - pivot
            vertex.co = Vector(tuple(delta[i] * factor[i] for i in range(3)))
        obj.matrix_world = Matrix.Identity(4)
        if asset == "utility-pole":
            for label,x,z in (("A",-.432,7.9),("B",.432,7.9),("C",-.568,7.43),("D",.568,7.43)):
                anchor = bpy.data.objects.new(f"WireAnchor_{label}", None)
                bpy.context.collection.objects.link(anchor)
                anchor.parent = obj
                anchor.location = tuple((value-pivot[i])*factor[i] for i,value in enumerate((x,0,z)))
                anchor["purpose"] = "wire attachment"
        obj.data.calc_loop_triangles()
        print(f"{asset}: {len(obj.data.loop_triangles)} triangles")
        bpy.ops.export_scene.gltf(filepath=str(targets[asset].resolve()), export_format="GLB", export_yup=True,
                                  export_extras=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    config = arguments(argv)
    try:
        import bpy
    except ImportError as error:
        raise SystemExit("Run the generator with Blender in background mode.") from error
    generate(config, bpy)
