from hashlib import sha256
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

ROOT = Path("public/assets/environment")
OUT = Path("artifacts")
SPECS = {
    "grass-blade-atlas": ("shrub-clumps", [4]*5, [0, .20, .41, .61, .81, 1], "upright"),
    "roadside-weed-atlas": ("roadside-weeds", [5]*5, [0, .21, .42, .61, .83, 1], "upright"),
    "wildflower-atlas": ("wildflower-clumps", [4]*4, [0, .27, .51, .75, 1], "upright"),
    "broadleaf-side-cluster": ("leafy-branch", [2,3,3,3,3], [0,.25,.44,.63,.81,1], "branch"),
    "palm-single-frond": ("palm-frond", [4]*3, [0,.367,.678,1], "frond"),
    "creeping-vine-atlas": ("ivy-vine", [3,6], [.066,.146,.402], "down"),
}

def dilate(image):
    array = np.array(image)
    known = array[:,:,3] > 8
    for _ in range(11):
        for dy, dx in [(1,0),(-1,0),(0,1),(0,-1)]:
            source = np.roll(known, (dy,dx), (0,1))
            target = source & ~known
            array[target,:3] = np.roll(array[:,:,:3], (dy,dx), (0,1))[target]
            known |= target
    return Image.fromarray(array)

def inspect(image, counts, y, direction):
    for row,n in enumerate(counts):
        for col in range(n):
            rect=(round(col*image.width/n),round(y[row]*image.height),
                  round((col+1)*image.width/n),round(y[row+1]*image.height))
            cell=image.crop(rect)
            alpha=cell.getchannel("A")
            coarse=alpha.resize((max(1,cell.width//4),max(1,cell.height//4)))
            islands=np.array(coarse.point(lambda v:255 if v>=54 else 0))
            visited=np.zeros_like(islands,dtype=bool)
            components=[]
            for zy,zx in np.argwhere(islands):
                if visited[zy,zx]:
                    continue
                stack=[(int(zy),int(zx))]
                visited[zy,zx]=True
                group=[]
                while stack:
                    py,px=stack.pop()
                    group.append((py,px))
                    for ny,nx in ((py-1,px),(py+1,px),(py,px-1),(py,px+1)):
                        if 0<=ny<islands.shape[0] and 0<=nx<islands.shape[1] and islands[ny,nx] and not visited[ny,nx]:
                            visited[ny,nx]=True
                            stack.append((ny,nx))
                components.append(group)
            if not components:
                continue
            biggest=max(components,key=len)
            ys,xs=zip(*biggest)
            mask=np.zeros_like(islands)
            for group in components:
                # Keep the silhouette and nearby disconnected leaf tips, not fragments of adjacent cells.
                if group is biggest or direction!="frond" and any(min(ys)-2<=y<=max(ys)+2 and min(xs)-2<=x<=max(xs)+2 for y,x in group):
                    for py,px in group:
                        mask[py,px]=255
            support=Image.fromarray(mask).filter(ImageFilter.MaxFilter(5)).resize(cell.size,Image.Resampling.NEAREST)
            cell.putalpha(Image.fromarray(np.minimum(np.array(alpha),np.array(support))))
            if direction == "frond":
                cell=cell.rotate(-135,Image.Resampling.BICUBIC,expand=True)
            bounds=cell.getchannel("A").point(lambda v:255 if v>=24 else 0).getbbox()
            if bounds:
                yield row,col,rect,cell.crop(bounds)

def pack(cells, size, direction):
    rows=max(row for row, *_ in cells)+1
    cols=max(col for _,col,*_ in cells)+1
    scale=size//1024
    side=min(1024//rows,1024//cols)
    pad=16
    atlas=Image.new("RGBA",(size,size))
    metadata={}
    for row,col,source,plant in cells:
        factor=(side-2*pad)/max(plant.size)
        w,h=[max(1,round(v*factor)) for v in plant.size]
        x=(col*side+(side-w)//2)*scale
        y=(row*side+(side-h)//2)*scale
        plant=plant.resize((w*scale,h*scale),Image.Resampling.LANCZOS)
        atlas.paste(plant,(x,y))
        pivot={"branch":[.22,.09],"down":[.5,.97]}.get(direction,[.5,.02])
        if direction=="frond":
            alpha=np.array(plant.getchannel("A"))
            stem=alpha[-max(2,plant.height//16):].sum(axis=0)
            pivot=[round(float(np.average(np.arange(plant.width),weights=stem))/plant.width,3),0]
        metadata[f"r{row+1}-c{col+1}"]={"sourceRect":source,"uv":[x/size,1-(y+plant.height)/size,
            (x+plant.width)/size,1-y/size],"pivot":pivot,"aspect":plant.width/plant.height,
            "direction":direction,"recommendedHeightMeters":{"upright":[.07,.48],"branch":[.5,1.7],
            "frond":[1.3,2.7],"down":[.38,1.05]}[direction],"lod":"near/middle"}
    return dilate(atlas),metadata

def preview(canvas, image, x, y, label):
    image=image.copy()
    image.thumbnail((280,280))
    canvas.paste(image,(x,y+20),image)
    ImageDraw.Draw(canvas).text((x+4,y+3),label,fill="black")

def main():
    mpath=ROOT/"manifest.json"
    manifest=json.loads(mpath.read_text(encoding="utf-8-sig"))
    records={}
    sheet=Image.new("RGB",(840,300*len(SPECS)),"#adb9ad")
    anchors=Image.new("RGB",(840,600),"#adb9ad")
    for i,(key,(folder,counts,y,direction)) in enumerate(SPECS.items()):
        source=ROOT/"cards"/folder/"base-color.webp"
        with Image.open(source) as raw:
            assert raw.format=="WEBP" and raw.mode=="RGBA" and raw.getchannel("A").getextrema()==(0,255)
            image=raw.copy()
        src=list(inspect(image,counts,y,direction))
        formal,_=pack(src,2048,direction)
        runtime,cells=pack(src,1024,direction)
        outputs=[source.with_name(f"base-color-phase03e3{suffix}.webp") for suffix in ("","-runtime")]
        for target,atlas in zip(outputs,(formal,runtime)):
            atlas.save(target,"WEBP",lossless=True,method=4)
        record=dict(path="/"+outputs[0].relative_to("public").as_posix(),runtimePath="/"+outputs[1].relative_to("public").as_posix(),
            original="/"+source.relative_to("public").as_posix(),source="使用者透過 ChatGPT 生成並提供給 Saunter 的專案美術素材",
            license="依使用者指示用於 Saunter 專案；未確認其他授權",status="ready",fallback=None,cells=cells,
            sourceSize=list(image.size),size=[2048,2048],runtimeSize=[1024,1024],alphaRange=[0,255],
            sourceHash=sha256(source.read_bytes()).hexdigest(),padding=[32,16])
        manifest.setdefault("vegetationAtlases",{})[key]=record
        records[key]=record
        for j,(im,label) in enumerate(zip((image,formal,runtime),("source","2048","1024"))):
            preview(sheet,im,j*280,i*300,key+" "+label)
        preview(anchors,runtime,i%3*280,i//3*300,key)
        draw=ImageDraw.Draw(anchors)
        for name,c in cells.items():
            u,v,U,V=c["uv"]; px,py=c["pivot"]
            x=i%3*280+(u+(U-u)*px)*280;y=i//3*300+20+(1-v-(V-v)*py)*280
            draw.ellipse((x-2,y-2,x+2,y+2),fill="#cf5345")
    mpath.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (OUT/"saunter-phase03e3-preprocessing.json").write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    sheet.save(OUT/"saunter-phase03e3-artwork-comparison.jpg",quality=90)
    anchors.save(OUT/"saunter-phase03e3-atlas-preview.jpg",quality=90)

if __name__=="__main__":
    main()
