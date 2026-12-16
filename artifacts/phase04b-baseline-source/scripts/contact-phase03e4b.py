import json
from pathlib import Path
from PIL import Image, ImageDraw
p=Path("artifacts")
stem="saunter-phase03e4b-"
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
before={v["name"]:v for v in json.loads((p/(stem+"before.json")).read_text(encoding="utf-8"))["shots"]}
after={v["name"]:v for v in json.loads((p/(stem+"after.json")).read_text(encoding="utf-8"))["shots"]}
pairs=[]
for name,new in after.items():
    old=before[name]
    for key in ("camera","quaternion","fov","waterTime"):
        assert old[key]==new[key],(name,key)
    pairs.extend([("Before / "+name,p/(stem+"before-"+name+".png")),("After / "+name,p/(stem+"after-"+name+".png"))])
sheet(pairs,"comparison",cols=2,width=720)
sheet([(n,p/(stem+"after-"+n+".png")) for n in ["quay-wall","quay-corner","quay-cap","quay-joint","pier-end","land-connection","entrance-water","quay-waterline"]],"port-details",cols=2,width=720)
sheet([(n,p/(stem+"after-"+n+".png")) for n in ["quay-corner","port-far","harbor-aerial"]],"lod-comparison")
