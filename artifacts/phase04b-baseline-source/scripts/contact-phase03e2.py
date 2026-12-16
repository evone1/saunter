import json
from pathlib import Path
from PIL import Image, ImageDraw

root = Path("artifacts")
prefix = "saunter-phase03e2-"

def sheet(views, suffix, width=430):
    height = round(width * .625)
    canvas = Image.new("RGB", (width * len(views[0]), (height+23) * len(views)), "#29342e")
    draw = ImageDraw.Draw(canvas)
    for j, row in enumerate(views):
        for i, (mode, name) in enumerate(row):
            with Image.open(root / f"{prefix}{mode}-{name}.png") as source:
                image = source.convert("RGB").resize((width,height),Image.Resampling.LANCZOS)
            canvas.paste(image,(i*width,j*(height+23)+23))
            draw.text((i*width+8,j*(height+23)+5),f"{mode} | {name}",fill="#ffffff")
    canvas.save(root / f"{prefix}{suffix}.jpg",quality=91)

def pairs(names):
    return [[(mode,name) for mode in ("before","after")] for name in names]

before = json.loads((root / f"{prefix}before.json").read_text())
after = json.loads((root / f"{prefix}after.json").read_text())
by_name = {s["name"]:s for s in before["screens"]}
for screen in after["screens"]:
    saved = by_name[screen["name"]]
    for key in ("camera","quaternion","fov","player"):
        assert saved[key] == screen[key], (screen["name"],key,saved[key],screen[key])
overview = ["street","walking","entry","entry-45","window-front","window-45","balcony",
            "balcony-under","building-2-45","building-3-side","roof","canopy","distance",
            "apron","alley","cape-house-45","reef-house-45"]
overview = [name for name in overview if name in by_name]
sheet(pairs(overview),"comparison")
sheet([[("before",n) for n in ("street","entry","distance")]],"baseline")
sheet([[("after",f"building-{i}-{angle}") for angle in ("front","side","45","near")]
       for i in range(1,7)],"building-showcase",380)
sheet(pairs([n for n in ["entry-45","window-front","window-45","balcony","balcony-under"] if n in by_name]),"facade-details")
sheet(pairs(["roof","distance"]),"rooftop-details")
sheet(pairs(["street","apron","alley"]),"living-street")
sheet([[("after",name) for name in ("entry","street","distance")]],"lod-comparison")
print(f"{len(after['screens'])} verified fixed cameras")
