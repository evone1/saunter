from pathlib import Path
import json
from PIL import Image, ImageDraw

root=Path("artifacts")
prefix="saunter-phase03e3-"

def sheet(rows,name,width=470):
    height=round(width*.625)
    result=Image.new("RGB",(width*max(map(len,rows)),(height+21)*len(rows)),"#25332a")
    draw=ImageDraw.Draw(result)
    for i,row in enumerate(rows):
        for j,(mode,view) in enumerate(row):
            path=root/f"{prefix}{mode}-{view}.png"
            if not path.exists():
                continue
            with Image.open(path) as source:
                result.paste(source.convert("RGB").resize((width,height),Image.Resampling.LANCZOS),(j*width,i*(height+21)+21))
            draw.text((j*width+6,i*(height+21)+4),f"{mode} | {view}",fill="white")
    result.save(root/f"{prefix}{name}.jpg",quality=91)

data=json.loads((root/f"{prefix}after.json").read_text())
views=[v["name"] for v in data["shots"]]
sheet([[("before",v),("after",v)] for v in views],"comparison",400)
sheet([[("detail",v) for v in ("grass-blade-atlas","roadside-weed-atlas","wildflower-atlas")],
       [("detail","broadleaf-side-cluster"),("after","frond"),("detail","creeping-vine-atlas")]],"vegetation-details")
sheet([[("after",v) for v in ("grass-border","meadow","hill")]],"grass-lod")
sheet([[("after",v) for v in ("tree-near","tree-mid","tree-far")]],"tree-lod")
sheet([[("after",v) for v in ("frond","palm","coast")]],"palm-lod")
sheet([[(q,v) for q in ("performance","after","high")] for v in ("roots","street","palm")],"quality-comparison")
