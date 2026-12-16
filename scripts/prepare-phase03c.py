"""Prepare Phase 03C delivery textures from the original user-supplied images."""
import hashlib
import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
ENV=ROOT/"public/assets/environment"
ART=ROOT/"artifacts"
spec=importlib.util.spec_from_file_location("phase03b",ROOT/"scripts/prepare-phase03b.py")
phase03b=importlib.util.module_from_spec(spec)
spec.loader.exec_module(phase03b)
extend_rgb=phase03b.extend_rgb
PAD=32

def save(image,path, alpha=False):
    options=dict(lossless=True,exact=True,method=6) if alpha else dict(quality=94,method=6)
    image.save(path,"WEBP",**options)

def outputs(path):
    return [path.with_name(f"base-color-phase03c{suffix}.webp") for suffix in ("","-runtime")]

def decal(path,source):
    cells={}
    ids=["foot-moss","rain-streak","fine-crackle","plaster-wear"]
    images=[Image.new("RGBA",(2048,2048)),Image.new("RGBA",(1024,1024))]
    for i,label in enumerate(ids):
        x,y=i%2*627,i//2*627
        cell=source.crop((x,y,x+627,y+627))
        bounds=cell.getchannel("A").getbbox()
        if not bounds: raise ValueError(label)
        sprite=cell.crop(bounds)
        ratio=min(960/sprite.width,960/sprite.height)
        w,h=[2*round(d*ratio/2) for d in sprite.size]
        sprite=sprite.resize((w,h),Image.Resampling.LANCZOS)
        sx,sy=2*((1024-w)//4),2*((1024-h)//4)
        for canvas,step in zip(images,(1,2)):
            sub=Image.new("RGBA",(1024//step,1024//step))
            sub.paste(sprite if step==1 else sprite.resize((w//2,h//2),Image.Resampling.LANCZOS),(sx//step,sy//step))
            canvas.paste(extend_rgb(sub,16//step),(i%2*1024//step,i//2*1024//step))
        u,v=i%2*1024+sx,i//2*1024+sy
        cells[label]=dict(uv=[u/2048,1-(v+h)/2048,(u+w)/2048,1-v/2048],sourceAspect=w/h,
                          pivot=[.5,0 if i==0 else 1 if i==1 else .5],
                          sourceRect=[b+(x if j%2==0 else y) for j,b in enumerate(bounds)])
    for image,dst in zip(images,outputs(path)):
        save(image,dst,True)
    return dict(size=[2048,2048],runtimeSize=[1024,1024],padding=PAD,runtimePadding=16,layout=[2,2],cells=cells)

def fit_axis(data,axis,expected):
    # Match the phase across a narrow edge strip, preferring to keep the original field of view.
    view=np.swapaxes(data,0,axis)
    profile=view[:,::6,:].astype(np.float32)
    candidates=[]
    for l in range(0,108,3):
        for r in range(len(view)-108,len(view)-1,3):
            delta=r-l
            if delta<len(view)*.84: continue
            a,b=profile[l:l+6],profile[r-5:r+1]
            penalty=abs(delta/expected-round(delta/expected))
            error=np.abs(a-b).mean()+penalty*2+(len(view)-delta)*.012
            candidates.append((error,l,r+1))
    _,a,b=min(candidates)
    return a,b

def edge_errors(rgb):
    return [round(float(np.abs(rgb[0]-rgb[-1]).mean()),2),
            round(float(np.abs(rgb[:,0]-rgb[:,-1]).mean()),2)]

def material(path,source,expected,coverage,awning=False):
    out_size=1024 if awning else 2048
    data=np.asarray(source,dtype=np.float32)
    y0,y1=fit_axis(data,0,expected[1])
    x0,x1=fit_axis(data[y0:y1],1,expected[0])
    crop=data[y0:y1,x0:x1].copy()
    before=edge_errors(data)
    matched=edge_errors(crop)
    for axis,width in ((0,9),(1,8)):
        edges=np.swapaxes(crop,0,axis)
        for i in range(width):
            weight=.25*(1+np.cos(i*np.pi/width))
            a,b=edges[i].copy(),edges[-i-1].copy()
            edges[i],edges[-i-1]=a*(1-weight)+b*weight,b*(1-weight)+a*weight
    official=Image.fromarray(crop.round().astype(np.uint8)).resize((out_size,out_size),Image.Resampling.LANCZOS)
    runtime=official.resize((out_size//2,out_size//2),Image.Resampling.LANCZOS)
    for image,dst in zip([official,runtime],outputs(path)):save(image,dst)
    thumb=runtime.resize((170,170),Image.Resampling.LANCZOS)
    tiled=Image.new("RGB",(510,510))
    for i in range(9):tiled.paste(thumb,(i%3*170,i//3*170))
    tiled.save(ART/f"saunter-phase03c-repeat-{path.parent.name}.jpg",quality=91)
    return dict(size=list(official.size),runtimeSize=list(runtime.size),coverageMeters=coverage,crop=[x0,y0,x1,y1],
                sourceEdges=before,alignedEdges=matched,processedEdges=edge_errors(crop))

if __name__=="__main__":
    jobs=[
      ("decals","wall-weathering-decal","webp",None,None),
      ("materials","roof-red-tile","png",(85,125),(3.05,3.10)),
      ("materials","roof-corrugated-metal","webp",(77,620),(1.65,1.90)),
      ("materials","awning-fabric","webp",(300,620),(1.38,1.50)),
    ]
    board=Image.new("RGB",(1140,4*396),"#eae8df")
    draw=ImageDraw.Draw(board)
    report={}
    for i,(category,id,extension,period,coverage) in enumerate(jobs):
        path=ENV/category/id/("base-color."+extension)
        with Image.open(path) as source:
            source.load()
            info=decal(path,source) if period is None else material(path,source,period,coverage,id=="awning-fabric")
            info.update(original=path.relative_to(ROOT).as_posix(),originalFormat=source.format,sourceSize=list(source.size),
                mode=source.mode,alphaRange=source.getchannel("A").getextrema() if source.mode=="RGBA" else None,
                sourceHash=hashlib.sha256(path.read_bytes()).hexdigest(),
                files=[f.relative_to(ROOT).as_posix() for f in outputs(path)])
        report[id]=info
        for j,(file,label) in enumerate(zip([path,*outputs(path)],["source","formal","runtime"])):
            im=Image.open(file)
            im.thumbnail((366,366),Image.Resampling.LANCZOS)
            x,y=j*380,i*396
            board.paste(im,(x+5,y+24),im.getchannel("A") if im.mode=="RGBA" else None)
            draw.text((x+5,y+6),f"{id} / {label}",fill="#28372d")
    board.save(ART/"saunter-phase03c-artwork-comparison.jpg",quality=94)
    (ART/"saunter-phase03c-preprocessing.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")

