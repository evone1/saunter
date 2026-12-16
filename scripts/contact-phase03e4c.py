import json
from pathlib import Path
from PIL import Image, ImageDraw
p=Path("artifacts")
stem="saunter-phase03e4c-"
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
def render(phase,name):
    return (phase+" / "+name,p/(stem+phase+"-"+name+".png"))
def group(name,phases,views,cols=2):
    items=[render(phase,view) for view in views for phase in phases
           if render(phase,view)[1].exists()]
    if items:
        sheet(items,name,cols=cols,width=600)
def poses(phase):
    return {v["name"]:v for v in json.loads((p/(stem+phase+".json")).read_text(encoding="utf-8"))["shots"]}
before=poses("before")
after=poses("after")
names=[]
for name,new in after.items():
    old=before[name]
    same=all(old[k]==new[k] for k in ("camera","quaternion","fov","time","p"))
    if same and old["ground"]<=old["camera"][1] and new["ground"]<=new["camera"][1]:
        names.append(name)
assert len(names)>=24,len(names)
group("baseline",["before"],names,3)
group("comparison",["before","after"],names)
group("render-comparison",["before","after","c"],["reef-bed"],3)
group("ocean-details",["after"],["reef-shallow","reef-bed","reef-side","harbor-waterline","dafu-waterline","cape-shallow"],3)
group("seabed-details",["nobed","after","seabed-debug"],["reef-bed"],3)
group("foam-comparison",["nofoam","after","foam-debug"],["reef-bed"],3)
group("caustics-comparison",["nocaustics","after","caustics-debug"],["reef-bed"],3)
group("harbor-comparison",["before","after"],["harbor-panorama","entrance-water","dafu-basin"])
group("horizon-comparison",["before","after"],["harbor-exit-horizon","cape-distant"])
group("quality-comparison",["performance","after","high"],["reef-bed"],3)
group("animation-comparison",["after","time22","time26"],["reef-bed"],3)
