import json
from pathlib import Path
from PIL import Image, ImageDraw

directory = Path("artifacts")
prefix = "saunter-phase03e1-"

def contact_sheet(variants, names, name):
    width, height, heading = 420, 263, 22
    canvas = Image.new("RGB", (width * len(variants), (height + heading) * len(names)), "#252d2c")
    draw = ImageDraw.Draw(canvas)
    for row, view in enumerate(names):
        y = row * (height + heading)
        for col, variant in enumerate(variants):
            x = col * width
            image = directory / f"{prefix}{variant}-{view}.png"
            with Image.open(image) as render:
                canvas.paste(render.convert("RGB").resize((width,height),Image.Resampling.LANCZOS),(x,y+heading))
            draw.text((x+8,y+5),f"{variant.upper()} | {view}",fill="white")
    canvas.save(directory / f"{prefix}{name}.jpg", quality=90)

if __name__ == "__main__":
    names = [v["name"] for v in json.loads((directory / f"{prefix}a.json").read_text())["results"]]
    names += ["balcony","canopy","distance","palm"]
    contact_sheet(("a","b","c"),names,"render-comparison")
    contact_sheet(("a","b"),["walking","entry","balcony","canopy","meadow","cape","hill","palm","cliff","harbor","distance","traveler"],"final-comparison")
