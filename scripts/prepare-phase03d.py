"""Phase 03D atlas and tile exports. Source images are preserved."""
import hashlib
import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "public/assets/environment"
ART = ROOT / "artifacts"
spec = importlib.util.spec_from_file_location("phase03b", ROOT / "scripts/prepare-phase03b.py")
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
ASSETS = {
    "ground-gravel": (4,4,True),
    "grass-meadow-blend": (7,7,True),
    "port-quay-wall": (4,4,False),
    "reef-cliff": (4,4,False),
}
CELLS = ("hairline-cracks","worn-edge","asphalt-patch","surface-specks")

def decal(image):
    boards = [Image.new("RGBA",(2048,2048)),Image.new("RGBA",(1024,1024))]
    cells = {}
    for i,key in enumerate(CELLS):
        x,y=i%2*627,i//2*627
        panel=image.crop((x,y,x+627,y+627))
        box=panel.getchannel("A").getbbox()
        art=panel.crop(box)
        if key=="worn-edge":
            art=art.rotate(25,Image.Resampling.BICUBIC,expand=True)
            art=art.crop(art.getchannel("A").getbbox())
        scale=960/max(art.size)
        w,h=[min(960,2*round(k*scale/2)) for k in art.size]
        art=art.resize((w,h),Image.Resampling.LANCZOS)
        sx,sy=2*((1024-w)//4),2*((1024-h)//4)
        for step,canvas in zip((1,2),boards):
            cell=Image.new("RGBA",(1024//step,1024//step))
            cell.paste(art if step==1 else art.resize((w//2,h//2),Image.Resampling.LANCZOS),(sx//step,sy//step))
            canvas.paste(helper.extend_rgb(cell,16//step),(i%2*1024//step,i//2*1024//step))
        u,v=i%2*1024+sx,i//2*1024+sy
        cells[key]=dict(uv=[u/2048,1-(v+h)/2048,(u+w)/2048,1-v/2048],pivot=[.5,.5],
            sourceRect=[b+(x if j%2==0 else y) for j,b in enumerate(box)],rotationDegrees=25 if i==1 else 0)
    preview=Image.new("RGB",(1024,1024),"#a0a598");preview.paste(boards[1],mask=boards[1].getchannel("A"))
    draw=ImageDraw.Draw(preview)
    for i,(key,d) in enumerate(cells.items()):
        u,v,U,V=d["uv"];x=(u+U)*512;y=(2-v-V)*512
        draw.ellipse((x-4,y-4,x+4,y+4),fill="#fff09c")
        draw.text((i%2*512+9,i//2*512+8),key,fill="#233933")
    preview.save(ART/"saunter-phase03d-road-atlas.jpg",quality=92)
    return boards,dict(cells=cells,layout=[2,2],padding=32,runtimePadding=16)

def surface(image,key,x,y,both):
    data=np.array(image,dtype=np.float32)
    if key=="grass-meadow-blend":
        # Tame yellow-green glare with a mild chroma shift and keep the source brushwork.
        gray=data@np.array([.22,.70,.08],dtype=np.float32)
        data=(data*.83+gray[:,:,None]*.17)*np.array([.94,.97,1.035])
    axes=(0,1) if both else (1,)
    before=[]
    after=[]
    for axis in axes:
        edge=np.swapaxes(data,0,axis)
        before.append(round(float(np.abs(edge[0]-edge[-1]).mean()),2))
        width=46 if both else 30
        for i in range(width):
            factor=.25*(1+np.cos(i*np.pi/width))
            a,b=edge[i].copy(),edge[-i-1].copy()
            edge[i],edge[-i-1]=a*(1-factor)+b*factor,b*(1-factor)+a*factor
        after.append(round(float(np.abs(edge[0]-edge[-1]).mean()),2))
    formal=Image.fromarray(np.clip(np.rint(data),0,255).astype(np.uint8)).resize((2048,2048),Image.Resampling.LANCZOS)
    runtime=formal.resize((1024,1024),Image.Resampling.LANCZOS)
    rows=3 if both else 1
    preview=Image.new("RGB",(540,180*rows))
    tile=runtime.resize((180,180),Image.Resampling.LANCZOS)
    for row in range(rows):
        for col in range(3):preview.paste(tile,(col*180,row*180))
    preview.save(ART/f"saunter-phase03d-repeat-{key}.jpg",quality=92)
    return [formal,runtime],dict(coverageMeters=[x,y],wrap="xy" if both else "x",sourceEdges=before,processedEdges=after)

if __name__=="__main__":
    result={}
    board=Image.new("RGB",(1050,365*5),"#eae8df"); draw=ImageDraw.Draw(board)
    for i,key in enumerate([*ASSETS,"road-detail-decal"]):
        category="materials" if key in ASSETS else "decals"
        path=ENV/category/key/"base-color.webp"
        with Image.open(path) as image:
            image.load()
            assert image.format=="WEBP" and image.mode==("RGB" if key in ASSETS else "RGBA")
            rendered,info=surface(image,key,*ASSETS[key]) if key in ASSETS else decal(image)
            variants=[path.with_name("base-color-phase03d.webp"),path.with_name("base-color-phase03d-runtime.webp")]
            for output,dest in zip(rendered,variants):
                options=dict(lossless=True,exact=True) if output.mode=="RGBA" else dict(quality=94)
                output.save(dest,"WEBP",method=6,**options)
            for j,(output,label) in enumerate(zip([image,*rendered],("source","formal","runtime"))):
                thumb=output.copy();thumb.thumbnail((333,333),Image.Resampling.LANCZOS)
                x,y=j*350,i*365
                board.paste(thumb,(x+5,y+25),thumb.getchannel("A") if thumb.mode=="RGBA" else None)
                draw.text((x+5,y+7),f"{key} / {label}",fill="#263635")
            result[key]=dict(**info,original=path.relative_to(ROOT).as_posix(),files=[p.relative_to(ROOT).as_posix() for p in variants],
                sourceSize=image.size,size=rendered[0].size,runtimeSize=rendered[1].size,mode=image.mode,
                alphaRange=image.getchannel("A").getextrema() if image.mode=="RGBA" else None,
                sourceHash=hashlib.sha256(path.read_bytes()).hexdigest())
    board.save(ART/"saunter-phase03d-artwork-comparison.jpg",quality=93)
    (ART/"saunter-phase03d-preprocessing.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")

