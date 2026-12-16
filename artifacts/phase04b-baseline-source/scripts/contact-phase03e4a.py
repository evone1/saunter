import json
from pathlib import Path
from PIL import Image, ImageDraw
p=Path("artifacts")
stem="saunter-phase03e4a-"
def sheet(items,name,cols=3,width=480):
    h=round(width*.625)
    canvas=Image.new("RGB",(width*cols,(h+21)*((len(items)+cols-1)//cols)),"#293630")
    draw=ImageDraw.Draw(canvas)
    for i,(label,path) in enumerate(items):
        x=(i%cols)*width;y=(i//cols)*(h+21)
        with Image.open(path) as im:
            im=im.convert("RGB")
            im.thumbnail((width,h),Image.Resampling.LANCZOS)
            canvas.paste(im,(x,y+21))
        draw.text((x+5,y+4),label,fill="white")
    canvas.save(p/(stem+name+".jpg"),quality=90)
baseline="saunter-phase03e4-baseline-"
data=json.loads((p/(stem+"on.json")).read_text(encoding="utf-8"))
pairs=[]
base=json.loads((p/"saunter-phase03e4-baseline.json").read_text(encoding="utf-8"))
index={v["name"]:v for v in base["shots"]}
for v in data["shots"]:
    name=v["name"]
    if name not in index or not (name.startswith("reef-") or name.startswith("coast-seam")):
        continue
    older=index[name]
    for key in ("camera","quaternion"):
        assert max(abs(a-b) for a,b in zip(v[key],older[key]))<1e-5,(name,key)
    assert v["fov"]==older["fov"],name
    pairs.extend((("Before / "+name,p/(baseline+name+".png")),("After / "+name,p/(stem+"on-"+name+".png"))))
sheet(pairs,"comparison",cols=2,width=720)
sheet([(n,p/(stem+"on-"+n+".png")) for n in ["front","side","angle","joint","top","undercut","waterline","land-join"]],"reef-details",cols=2,width=720)
sheet([(n,p/(stem+"on-"+n+".png")) for n in ["low","middle","far"]],"lod-comparison")
