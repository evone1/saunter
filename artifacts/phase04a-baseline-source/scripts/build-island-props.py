"""Generate the second Saunter prop collection with Blender in background mode."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "public/assets/environment"
TAU = math.tau
COLORS = {
    "rubber": (.045,.05,.055), "trim": (.12,.17,.18), "chrome": (.48,.54,.56),
    "mint": (.38,.65,.58), "cream": (.85,.81,.67), "red": (.52,.13,.09),
    "amber": (.86,.44,.12), "glass": (.13,.27,.32), "blue": (.11,.32,.42),
    "leaf": (.24,.40,.11), "leaf-light": (.37,.52,.17), "postal": (.13,.34,.26),
    "clay": (.54,.26,.16),
}
TEXTURES = {"rock":5,"bark":2,"wood":2,"soil":5,"concrete":4,"brick":2}


def material(key):
    name = "Saunter II " + key
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*COLORS.get(key,(.75,.75,.75)),1)
    shader.inputs["Roughness"].default_value = .42 if key in ("chrome","glass") else .82
    if key == "chrome":
        shader.inputs["Metallic"].default_value = .24
    if key in TEXTURES:
        directory = ENV / "materials" / key
        color = nodes.new("ShaderNodeTexImage")
        color.image = bpy.data.images.load(str(directory / "base-color-runtime.webp"), check_existing=True)
        mat.node_tree.links.new(color.outputs["Color"],shader.inputs["Base Color"])
        if key == "rock":
            image = nodes.new("ShaderNodeTexImage")
            image.image = bpy.data.images.load(str(directory / "normal.png"), check_existing=True)
            image.image.colorspace_settings.name = "Non-Color"
            normal = nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value = .29
            mat.node_tree.links.new(image.outputs["Color"],normal.inputs["Color"])
            mat.node_tree.links.new(normal.outputs["Normal"],shader.inputs["Normal"])
    return mat


def mesh(name, points, faces, key, smooth=True, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    obj = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(material(key))
    layer = data.uv_layers.new()
    metres = TEXTURES.get(key,1)
    for face in data.polygons:
        face.use_smooth = smooth
        axes = sorted(range(3),key=lambda axis:abs(face.normal[axis]))[:2]
        for loop in face.loop_indices:
            index = data.loops[loop].vertex_index
            layer.data[loop].uv = uv(index,face.index) if uv else tuple(points[index][a]/metres for a in axes)
    return obj


def sweep(name, points, radii, key, sides=8):
    points = [Vector(p) for p in points]
    rings = []
    for i,p in enumerate(points):
        tangent = (points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        u = tangent.cross(Vector((1,0,0)))
        if u.length < .01:
            u = tangent.cross(Vector((0,1,0)))
        u.normalize()
        v = tangent.cross(u)
        r = radii[i]
        x,y = r if isinstance(r,tuple) else (r,r)
        rings.append([tuple(p+u*(x*math.cos(a*TAU/sides))+v*(y*math.sin(a*TAU/sides))) for a in range(sides)])
    return shell(name,rings,key)


def shell(name, rings, key, cap=True):
    count = len(rings[0])
    faces = [(i*count+j,i*count+(j+1)%count,(i+1)*count+(j+1)%count,(i+1)*count+j)
             for i in range(len(rings)-1) for j in range(count)]
    if cap:
        faces += [tuple(reversed(range(count))), tuple(range((len(rings)-1)*count,len(rings)*count))]
    return mesh(name,[p for ring in rings for p in ring],faces,key,
                uv=lambda i,f: ((f%count+int(i%count != f%count))/count,rings[i//count][0][2]/TEXTURES.get(key,1))
                if f < (len(rings)-1)*count else (rings[i//count][i%count][0],rings[i//count][i%count][1]))


def tube(name, points, radius, key, sides=7):
    return sweep(name,points,[radius]*len(points),key,sides)


def box(name, p, size, key, bevel=.015):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod = obj.modifiers.new("Soft edges","BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.affect = "EDGES"
        bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.modifiers.new("Weighted corner normals","WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=obj.modifiers[-1].name)
    obj.data.materials.append(material(key))
    if key in TEXTURES:
        for face in obj.data.polygons:
            axes = sorted(range(3),key=lambda axis:abs(face.normal[axis]))[:2]
            for loop in face.loop_indices:
                p = obj.data.vertices[obj.data.loops[loop].vertex_index].co
                obj.data.uv_layers.active.data[loop].uv = tuple(p[a]/TEXTURES[key] for a in axes)
    return obj


def tyre(y,z,r,thickness,spokes):
    for x,rad,section,finish in [(0,r,thickness,"rubber"),(0,r-thickness,thickness*.42,"chrome")]:
        span = 24
        rings = [[(x+section*math.sin(j*TAU/8),y+(rad+section*math.cos(j*TAU/8))*math.cos(i*TAU/span),
                   z+(rad+section*math.cos(j*TAU/8))*math.sin(i*TAU/span)) for j in range(8)] for i in range(span+1)]
        shell("Tyre" if finish=="rubber" else "Rim",rings,finish,False)
    tube("Hub",[(-thickness*1.5,y,z),(thickness*1.5,y,z)],r*.2,"chrome",10)
    for i in range(spokes):
        a = i*TAU/spokes
        tube("Spoke",[(.012,y,z),(0,y+(r-thickness)*math.cos(a),z+(r-thickness)*math.sin(a))],
             .005 if spokes>8 else .022,"chrome",5)


def fender(y,z,r,width,key):
    rings = []
    for i in range(13):
        a = .28+i*2.5/12
        rings.append([(x,y+(r+dz)*math.cos(a),z+(r+dz)*math.sin(a))
                      for x,dz in [(-width,.0),(-width*.7,.025),(width*.7,.025),(width,.0),(0,-.012)]])
    shell("Rolled mudguard",rings,key)


def scooter():
    for y in (-.62,.60):
        tyre(y,.24,.19,.05,5)
        fender(y,.24,.25,.095,"mint")
    def panel(name, sections, key):
        # Elliptical cross sections along the vehicle, narrower where panels taper.
        shell(name,[[(w*math.cos(a*TAU/12),y,z+h*math.sin(a*TAU/12)) for a in range(12)]
                    for y,z,w,h in sections],key)
    panel("Swept rear fairing",[(.09,.46,.09,.07),(.21,.54,.25,.15),(.48,.58,.27,.16),(.72,.56,.22,.13),(.86,.56,.13,.08)],"mint")
    panel("Front leg shield",[(-.69,.69,.12,.15),(-.56,.68,.245,.26),(-.42,.68,.247,.24),(-.30,.65,.12,.13)],"mint")
    panel("Stitched two-up saddle",[(-.16,.705,.09,.022),(-.04,.71,.17,.045),(.28,.75,.21,.054),(.61,.75,.185,.046),(.71,.72,.095,.024)],"rubber")
    panel("Under-seat bucket",[(.01,.655,.072,.055),(.16,.625,.16,.087),(.41,.652,.196,.087),(.67,.636,.143,.067)],"mint")
    panel("Lower chassis",[(-.43,.365,.10,.045),(-.29,.337,.183,.072),(.02,.339,.176,.064),(.19,.414,.198,.122),(.46,.401,.173,.082)],"trim")
    box("Textured step-through deck",(0,-.16,.34),(.41,.61,.076),"trim",.029)
    for x in (-.105,.105):
        tube("Front fork",[(x,-.61,.24),(x,-.5,.61),(x,-.39,.86)],.032,"chrome")
        tube("Mirror stalk",[(x*2,-.46,1.01),(x*2.9,-.43,1.17)],.009,"chrome",6)
        box("Rear view mirror",(x*2.95,-.43,1.18),(.10,.055,.054),"chrome",.018)
    tube("Handlebars",[(-.32,-.45,1.01),(-.11,-.49,.98),(.11,-.49,.98),(.32,-.45,1.01)],.023,"trim")
    box("Headlight and nacelle",(0,-.59,.91),(.29,.13,.145),"cream",.035)
    box("Rear lamp",(0,.849,.57),(.23,.035,.085),"red",.014)
    tube("Muffler",[(.19,.14,.24),(.25,.35,.20),(.25,.72,.27)],.055,"trim")
    tube("Side stand",[(-.14,.07,.33),(-.25,.135,.045),(-.30,.17,.025)],.014,"chrome")


def bicycle():
    for y in (-.56,.56):
        tyre(y,.34,.31,.026,14)
        fender(y,.34,.35,.037,"cream")
    crank=(0,.10,.36)
    seat=(0,.28,.79)
    head=(0,-.35,.77)
    axle=(0,.56,.34)
    for a,b,w in [(crank,seat,.028),(crank,head,.029),(seat,head,.023),(seat,axle,.017),(crank,axle,.019)]:
        tube("Brazed steel frame",[a,b],w,"blue")
    for x in (-.043,.043):
        tube("Fork blade",[(x,-.56,.34),(x,-.49,.56),(x,-.36,.81)],.014,"chrome")
        tube("Chain stays",[(x,.56,.34),(x,.1,.36)],.013,"blue")
    tube("Seat post",[seat,(0,.32,.91)],.016,"chrome")
    box("Saddle",(0,.30,.92),(.16,.26,.058),"rubber",.023)
    tube("Swept handlebar",[(-.28,-.32,1.03),(-.14,-.43,1),(0,-.44,.985),(.14,-.43,1),(.28,-.32,1.03)],.015,"chrome")
    tube("Head stem",[head,(0,-.44,.985)],.019,"chrome")
    for x,s in [(-.10,-1),(.10,1)]:
        tube("Crank arm",[(0,.1,.36),(x,.10,.36),(x,.1+s*.10,.36)],.013,"chrome",6)
        box("Pedal",(x*1.35,.10+s*.10,.36),(.095,.063,.023),"rubber",.007)
    box("Chain guard",(.053,.30,.39),(.035,.46,.085),"cream",.024)
    box("Rear reflector",(0,.64,.69),(.08,.035,.04),"red",.007)


def boat():
    stations = [(-3.65,.10,.70),(-3.12,.49,.50),(-2.2,1.02,.28),(-.85,1.25,.20),(.75,1.30,.19),(2.0,1.23,.25),(3.1,1.01,.39),(3.5,.86,.46)]
    section=[(0,0),(.57,.07),(.93,.31),(1.01,.50),(1.015,.57),(.92,.57),
             (-.92,.57),(-1.015,.57),(-1.01,.50),(-.93,.31),(-.57,.07)]
    hull=shell("Continuous painted hull",[[(w*f,y,z+offset) for f,offset in section] for y,w,z in stations],"blue")
    hull.data.materials.append(material("cream"))
    belt_faces=(3,4,5,6,7)
    for face in hull.data.polygons:
        if face.loop_total==4 and face.index%len(section) in belt_faces:
            face.material_index=1
    box("Working deck",(0,.52,.76),(1.78,4.85,.085),"wood",.055)
    box("Wheelhouse",(0,-.95,1.40),(1.37,1.55,1.32),"cream",.093)
    box("Wheelhouse roof",(0,-.98,2.10),(1.60,1.72,.14),"blue",.068)
    for x in (-.355,.355):
        box("Front windscreen",(x,-1.734,1.69),(.52,.035,.37),"glass",.052)
    for x in (-.694,.694):
        for y in (-1.27,-.56):
            box("Side window",(x,y,1.69),(.035,.53,.36),"glass",.04)
    for side in (-1,1):
        rail=[(side*.39,-3.20,1.23),(side*.73,-2.50,1.15),(side*1.08,-1.6,1.13),
              (side*1.19,0,1.12),(side*1.14,1.66,1.15),(side*.9,3.25,1.18)]
        tube("Guard rail",rail,.027,"chrome")
        for x,y,z in rail:
            tube("Rail stanchion",[(x,y,z-.38),(x,y,z)],.024,"chrome")
        for y in (.7,1.55,2.40):
            sweep("Fishing float",[(side*1.26,y,.59),(side*1.26,y,.69),(side*1.26,y,.83),(side*1.26,y,.92)],
                  [.018,.091,.086,.018],"amber",9)
    tube("Mast and boom",[(0,.48,.85),(0,.48,2.73),(0,1.45,2.72)],.041,"cream",9)
    tube("Antenna",[(.28,-.9,2.07),(.28,-.9,3.1)],.014,"chrome",6)
    for x in (-.41,.41):
        box("Fish crate",(x,1.9,.88),(.64,.74,.23),"blue",.03)
        tube("Coiled rope",[(x+.08*math.cos(i*.31),2.35+.08*math.sin(i*.31),.87+i*.0018)
                           for i in range(36)],.016,"cream",5)


def palm(lite=False,lush=False):
    points = []
    radius = []
    trunk_steps=19 if lite else 65
    for i in range(trunk_steps):
        t=i/(trunk_steps-1)
        points.append((.66*t*t,.24*math.sin(t*2),4.85*t))
        radius.append(.22-.084*t+(.012 if i%3==0 else 0)+.08*math.exp(-t*21))
    sweep("Ringed curved trunk",points,radius,"bark",8 if lite else 12)
    crown=Vector(points[-1])
    for j in range(7 if lite else 15 if lush else 12):
        a=j*2.39996
        direction=Vector((math.cos(a),math.sin(a),0))
        sideways=Vector((-math.sin(a),math.cos(a),0))
        length=(1.34 if lush and j%3==0 else 1.51)+.42*math.sin(j*1.7)**2
        def stem(t):
            arch=.72+.27*math.sin(j)+(.18 if lush and j%3==0 else 0)
            fall=.48+.25*math.cos(j)+(.22 if lush and j%3==1 else 0)
            return crown+direction*(length*t)+Vector((0,0,arch*math.sin(math.pi*t)-fall*t*t))
        tube("Palm frond rachis",[stem(i/8) for i in range(9)],.018,"leaf-light",5)
        leaflets=6 if lite else 11
        for k in range(leaflets):
            t=.10+.83*k/(leaflets-1)
            base=stem(t)
            width=.48*math.sin(math.pi*t)**.65+.045
            for side in (-1,1):
                tip=base+sideways*(width*side)+direction*(.21+.17*t)+Vector((0,0,-.21-.16*t))
                mid=base.lerp(tip,.47)+Vector((0,0,.04))
                spar=direction*((.105 if lush else .070)*(1-t)+(.031 if lush else .021))
                mesh("Folded leaflet",[base,mid-spar,mid+Vector((0,0,.019)),mid+spar,tip],
                     [(0,2,1),(0,3,2),(1,2,4),(2,3,4)],
                     "leaf-light" if (j+k)%4==0 else "leaf")


def rock(variant):
    angles=24
    levels=[(.03,.57),(.11,.86),(.29,1),(.48,.93),(.57,.97),(.77,.78),(.91,.48),(1,.18)]
    rings=[]
    for j,(z,r) in enumerate(levels):
        ring=[]
        for i in range(angles):
            a=i*TAU/angles
            dent=max(0,math.cos(a*2+(variant+1)*1.2))**8
            ridge=1+.12*math.sin(5*a+j*.9)+.10*math.cos(3*a-variant)+.076*math.sin(9*a+j*1.4)
            rr=r*ridge*(1-.37*dent*math.sin(math.pi*z))
            ring.append((rr*math.cos(a)+.17*z*math.sin(variant+1),rr*math.sin(a),
                         z+(.045*math.sin(a*3+j)+.034*math.sin(7*a)) * math.sin(math.pi*z)))
        rings.append(ring)
    obj=shell("Eroded limestone strata",rings,"rock")
    for face in obj.data.polygons:
        axes=sorted(range(3),key=lambda a:abs(face.normal[a]))[:2]
        for l in face.loop_indices:
            p=obj.data.vertices[obj.data.loops[l].vertex_index].co
            obj.data.uv_layers.active.data[l].uv=tuple(.35*p[a] for a in axes)


def planter(cement=False):
    profile=[(.18,0),(.205,.035),(.217,.072),(.245,.32),(.27,.345),(.27,.388),(.249,.402),(.226,.382),(.218,.33),(.17,.081)]
    def ring(r,z):
        return [(r*math.cos(i*TAU/24),r*math.sin(i*TAU/24),z) for i in range(24)]
    shell("Thick-walled pot",[ring(r,z) for r,z in profile],"concrete" if cement else "clay")
    shell("Potting soil",[ring(.219,.316),ring(.219,.326)],"soil")
    for j in range(11):
        a=j*2.39996
        d=Vector((math.cos(a),math.sin(a),0))
        lateral=Vector((-d.y,d.x,0))
        start=Vector((0,0,.34))
        root=d*(.09+j%3*.035)+Vector((0,0,.55+.18*math.sin(j)**2))
        tip=root+d*(.135+.06*math.sin(j)) + Vector((0,0,.14-.06*(j%3)))
        tube("Leaf petiole",[start,root],.007,"leaf",5)
        rings=[]
        for i in range(7):
            t=i/6
            p=root.lerp(tip,t)+Vector((0,0,.043*math.sin(math.pi*t)))
            width=.092*math.sin(math.pi*t)+.001
            rings.append([p-lateral*width,p+Vector((0,0,.016*math.sin(math.pi*t))),p+lateral*width,p-Vector((0,0,.004))])
        shell("Folded island foliage",rings,"leaf-light" if j%3==0 else "leaf")


def mailbox():
    box("Rolled postal enclosure",(0,0,1.06),(.55,.43,.66),"postal",.077)
    box("Collection access panel",(0,.218,1.02),(.44,.031,.46),"postal",.037)
    box("Blank replaceable front artwork",(0,-.216,.979),(.38,.012,.21),"cream",.018)
    box("Recessed intake",(0,-.219,1.22),(.34,.017,.066),"rubber",.012)
    box("Drip canopy",(0,-.242,1.27),(.40,.079,.046),"postal",.018)
    box("Slot lower lip",(0,-.232,1.178),(.36,.055,.025),"postal",.011)
    box("Service lock",(.112,.239,1.03),(.043,.023,.043),"chrome",.009)
    tube("Round pedestal",[(0,0,.09),(0,0,.80)],.075,"postal",16)
    box("Anchor base",(0,0,.055),(.39,.36,.11),"concrete",.023)
    for x in (-.145,.145):
        for y in (-.125,.125):
            tube("Anchor bolts",[(x,y,.108),(x,y,.132)],.015,"chrome",6)


BUILDERS={
    "scooter":("scooter",scooter,None),
    "fishing-boat":("fishing-boat",boat,None),
    "palm":("palm",palm,None),
    "palm-distance":("palm",lambda:palm(True),(4,4,6)),
    "palm-slice":("palm",lambda:palm(lush=True),(4.65,4.4,6)),
    "shore-boulder":("shore-boulder",lambda:rock(0),None),
    "shore-boulder-pillar":("shore-boulder",lambda:rock(1),(1.28,1.10,1.90)),
    "shore-boulder-slab":("shore-boulder",lambda:rock(2),(2.9,2.05,.84)),
    "planter":("planter",planter,None),
    "planter-concrete":("planter",lambda:planter(True),(.72,.72,.88)),
    "bicycle":("bicycle",bicycle,None),
    "mailbox":("mailbox",mailbox,None),
}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset", action="append", choices=BUILDERS)
    parser.add_argument("--output",type=Path,default=ENV/"models")
    parser.add_argument("--overwrite",action="store_true")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    args.output.mkdir(parents=True,exist_ok=True)
    manifest=json.loads((ENV/"manifest.json").read_text(encoding="utf-8"))
    selected=args.asset or list(BUILDERS)
    for name in selected:
        target=args.output/f"{name}.glb"
        if target.exists() and not args.overwrite:
            raise FileExistsError(target)
    for name in selected:
        target=args.output/f"{name}.glb"
        category,builder,dimensions=BUILDERS[name]
        if dimensions is None:
            spec=manifest["models"][category]["recommendedDimensionsMeters"]
            dimensions=tuple(spec[k] for k in ("width","depth","height"))
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)
        builder()
        bpy.context.view_layer.update()
        objects=list(bpy.context.scene.objects)
        points=[o.matrix_world @ v.co for o in objects for v in o.data.vertices]
        low,hi=[Vector(tuple(fun(p[i] for p in points) for i in range(3))) for fun in (min,max)]
        base=Vector(((low.x+hi.x)/2,(low.y+hi.y)/2,low.z))
        bpy.ops.object.select_all(action="SELECT")
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:
            bpy.ops.object.join()
        obj=bpy.context.object
        matrix=obj.matrix_world.copy()
        obj.name=f"Saunter / {name}"
        for vertex in obj.data.vertices:
            p=matrix @ vertex.co-base
            vertex.co=tuple(p[i]*dimensions[i]/(hi[i]-low[i]) for i in range(3))
        obj.matrix_world=Matrix.Identity(4)
        if not name.startswith("palm"):
            mesh_data = bmesh.new()
            mesh_data.from_mesh(obj.data)
            bmesh.ops.recalc_face_normals(mesh_data, faces=list(mesh_data.faces))
            mesh_data.to_mesh(obj.data)
            mesh_data.free()
        if obj.data.validate():
            raise ValueError(f"Invalid generated topology: {name}")
        if name=="fishing-boat":
            obj["waterlineMeters"]=.54
        obj.data.calc_loop_triangles()
        print(f"{name}: {len(obj.data.loop_triangles)} triangles",flush=True)
        bpy.ops.export_scene.gltf(filepath=str(target.resolve()),export_format="GLB",export_yup=True,export_extras=True)


if __name__=="__main__":
    main()

