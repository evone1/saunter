import json
from pathlib import Path
from PIL import Image, ImageDraw
p=Path("artifacts")
stem="saunter-phase03e4-"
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
data=json.loads((p/(stem+"baseline.json")).read_text())
sheet([(v["name"],p/(stem+"baseline-"+v["name"]+".png")) for v in data["shots"]],"baseline")
r=Path("public/assets/environment")
assets=[]
for d in ("rock","reef-cliff","port-quay-wall","concrete","sand","ground-gravel","grass-meadow-blend"):
    files=sorted((r/"materials"/d).glob("*.webp"))
    exact=[f for f in files if "runtime" in f.name and "base-color" in f.name]
    if not exact: exact=[f for f in files if f.name.startswith("base-color")]
    if exact: assets.append((d,exact[-1]))
assets += [("existing model showcase",p/"saunter-island-props-showcase.png")]
sheet(assets,"asset-contact")
