"""Prepare the user-provided Phase 03B transparent cards, preserving all original WebP files."""
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
VEGETATION = ROOT / "public/assets/environment/vegetation"
ARTIFACTS = ROOT / "artifacts"
PAD = 32
CARDS = {
    "broadleaf-branch": [("fan-dense", (.06,.12)), ("open-fork", (.15,.07)), ("fan-upright", (.14,.08)), ("open-horizontal", (.08,.17))],
    "broadleaf-crown": [(name,(.5,.5)) for name in ("sunlit", "deep-green", "open-layer", "rounded")],
    "palm-frond": [(name,(.5,0)) for name in ("swept-right", "drooping-fan", "arched-right", "drooping-long")],
    "vine-decal": [("hanging-dense",(.43,.94)), ("arch",(.48,.92)), ("corner",(.20,.92)), ("flowering-drape",(.51,.94))],
    "bougainvillea-cards": [("magenta-upright",(.49,.22)), ("pink-drape",(.48,.23)), ("pink-cream",(.47,.14)), ("magenta-arching",(.52,.19))],
    "fern-cards": [(name,(.5,.045)) for name in ("radiating", "strap-leaf", "fine-fronds", "arching")],
}
# Stem and approximate tip, in alpha-cropped coordinates with the origin at the upper left.
PALM_AXES = [((.02,.08),(.94,.93)), ((.04,.48),(.94,.96)),
             ((.04,.85),(.94,.04)), ((.03,.43),(.82,.97))]

def canonical_palm(image, index):
    (sx,sy),(tx,ty)=PALM_AXES[index]
    w,h=image.size
    dx,dy=(tx-sx)*w,(ty-sy)*h
    angle=math.degrees(math.atan2(dy,dx))+90
    rotated=image.rotate(angle, Image.Resampling.BICUBIC, expand=True)
    c,s=math.cos(math.radians(angle)),math.sin(math.radians(angle))
    x,y=(sx-.5)*w,(sy-.5)*h
    px=rotated.width/2+c*x+s*y
    py=rotated.height/2-s*x+c*y
    rect=rotated.getchannel("A").getbbox()
    return rotated.crop(rect), [(px-rect[0])/(rect[2]-rect[0]),1-(py-rect[1])/(rect[3]-rect[1])]

def extend_rgb(image, pixels):
    data=np.array(image)
    valid=data[:,:,3]>18
    alpha=data[:,:,3].copy()
    for _ in range(pixels):
        updated=valid.copy()
        for dy,dx in [(0,1),(0,-1),(1,0),(-1,0)]:
            y=slice(max(0,dy),data.shape[0]+min(0,dy))
            x=slice(max(0,dx),data.shape[1]+min(0,dx))
            src_y=slice(max(0,-dy),data.shape[0]-max(0,dy))
            src_x=slice(max(0,-dx),data.shape[1]-max(0,dx))
            fill=valid[src_y,src_x]&~updated[y,x]
            data[y,x,:3][fill]=data[src_y,src_x,:3][fill]
            updated[y,x]|=fill
        valid=updated
    data[:,:,3]=alpha
    return Image.fromarray(data)

def prepare(name, variants):
    path=VEGETATION/(name+".webp")
    original=Image.open(path)
    original.load()
    if original.format!="WEBP" or original.mode!="RGBA" or original.getchannel("A").getextrema()!=(0,255):
        raise ValueError(f"{name}: recheck source and leave fallback enabled")
    is_palm=name=="palm-frond"
    cols,rows=(4,1) if is_palm else (2,2)
    size=(4096,2048) if is_palm else (2048,2048)
    w,h=size[0]//cols,size[1]//rows
    atlas=Image.new("RGBA",size)
    runtime=Image.new("RGBA",(size[0]//2,size[1]//2))
    cells={}
    for i,(cell_id,pivot) in enumerate(variants):
        col,row=i%cols,i//cols
        bounds=(round(col*original.width/cols),round(row*original.height/rows),
                round((col+1)*original.width/cols),round((row+1)*original.height/rows))
        panel=original.crop(bounds)
        rect=panel.getchannel("A").point(lambda a:255 if a>=6 else 0).getbbox()
        if not rect: raise ValueError(f"{name}/{cell_id}: empty alpha")
        sprite=panel.crop(rect)
        if is_palm: sprite,pivot=canonical_palm(sprite,i)
        sprite.thumbnail((w-2*PAD,h-2*PAD),Image.Resampling.LANCZOS)
        ratio=min((w-2*PAD)/sprite.width,(h-2*PAD)/sprite.height)
        sw,sh=round(sprite.width*ratio),round(sprite.height*ratio)
        if sw%2: sw-=1
        if sh%2: sh-=1
        sprite=sprite.resize((sw,sh),Image.Resampling.LANCZOS)
        x,y=((w-sw)//4)*2,((h-sh)//4)*2
        for canvas,factor in [(atlas,1),(runtime,2)]:
            cell=Image.new("RGBA",(w//factor,h//factor))
            art=sprite if factor==1 else sprite.resize((sw//2,sh//2),Image.Resampling.LANCZOS)
            cell.paste(art,(x//factor,y//factor))
            canvas.paste(extend_rgb(cell,12//factor),(col*w//factor,row*h//factor))
        left,top=col*w+x,row*h+y
        cells[cell_id]=dict(uv=[left/size[0],1-(top+sh)/size[1],(left+sw)/size[0],1-top/size[1]],
          pivot=[round(max(0,min(1,v)),5) for v in pivot],sourceRect=[v+bounds[k%2] for k,v in enumerate(rect)],
          aspect=round(sw/sh,4), direction="stem-to-top" if is_palm else "source orientation")
    # Exact preserves RGB in fully transparent mip borders. Lossless WebP avoids chroma fringes.
    atlas.save(VEGETATION/(name+"-phase03b.webp"),lossless=True,exact=True,method=6)
    runtime.save(VEGETATION/(name+"-phase03b-runtime.webp"),lossless=True,exact=True,method=6)
    preview=Image.new("RGB",runtime.size,"#839291")
    preview.paste(runtime,mask=runtime.getchannel("A"))
    draw=ImageDraw.Draw(preview)
    for i,(cell_id,cell) in enumerate(cells.items()):
        u,v,U,V=cell["uv"]
        x=(u+(U-u)*cell["pivot"][0])*preview.width
        y=(1-v-(V-v)*cell["pivot"][1])*preview.height
        draw.ellipse((x-5,y-5,x+5,y+5),fill="#fbde78",outline="#10252a")
        draw.text((i%cols*preview.width//cols+10,i//cols*preview.height//rows+10),cell_id,fill="white",stroke_width=1,stroke_fill="#263535")
    preview.thumbnail((1100,840),Image.Resampling.LANCZOS)
    preview.save(ARTIFACTS/f"saunter-phase03b-atlas-{name}.jpg",quality=94)
    return dict(sourceSize=original.size,size=size,runtimeSize=runtime.size,alpha=True,layout=[cols,rows],padding=PAD,
                runtimePadding=PAD//2,cells=cells,sourceHash=hashlib.sha256(path.read_bytes()).hexdigest())

if __name__=="__main__":
    data={name:prepare(name,variants) for name,variants in CARDS.items()}
    (ARTIFACTS/"saunter-phase03b-preprocessing.json").write_text(json.dumps(data,indent=2)+"\n",encoding="utf-8")

