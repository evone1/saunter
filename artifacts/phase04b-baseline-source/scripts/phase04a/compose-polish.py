# Compose real browser captures from artifacts/phase04a/polish into labelled sheets (no editing of pixels).
from PIL import Image, ImageDraw, ImageFont
import os
D='artifacts/phase04a/polish'
try: F=ImageFont.truetype('C:/Windows/Fonts/msjh.ttc',20)
except Exception: F=ImageFont.load_default()
def sheet(items,out,cols,cell_w):
    ims=[(Image.open(os.path.join(D,f)).convert('RGB'),l) for f,l in items]
    scaled=[(im.resize((cell_w,round(im.height*cell_w/im.width))),l) for im,l in ims]
    rows=[scaled[i:i+cols] for i in range(0,len(scaled),cols)]
    H=sum(max(i.height for i,_ in r)+44 for r in rows)+16
    S=Image.new('RGB',(cols*(cell_w+16)+16,H),'#f4f3ec');d=ImageDraw.Draw(S);y=16
    for r in rows:
        x=16
        for im,l in r: d.text((x,y),l,fill='#33453f',font=F);S.paste(im,(x,y+32));x+=cell_w+16
        y+=max(i.height for i,_ in r)+44
    S.save(out,quality=90);print(out,S.size)
sheet([(f'tooltip-{s}.png',f'拼圖提示框 {s}') for s in ('1920x1080','1440x900','1366x768')]+[('charge-postcard-mid.png','明信片進度：充電動畫中（200ms）'),('charge-postcard-end.png','明信片進度：完成'),('charge-last-visit-mid.png','上次造訪進度：動畫中')],'artifacts/saunter-phase04a-polish-tooltip-progress.jpg',3,520)
sheet([(f'loading-{s}-{n}.png',f'登機證 Loading {s} · 截圖 {n}') for s in ('1920x1080','1440x900','1366x768') for n in (1,2)]+[('reduced-motion-loading.png','減少動態偏好')],'artifacts/saunter-phase04a-polish-loading.jpg',2,760)
sheet([(f'last-visit-{s}.png',f'上次造訪 {s}') for s in ('1920x1080','1440x900','1366x768')]+[(f'last-visit-hover-{s}.png',f'Hover {s}') for s in ('1920x1080','1440x900','1366x768')],'artifacts/saunter-phase04a-polish-last-visit.jpg',3,440)
sheet([(f'geo-hover-{s}.png',f'地理資訊 hover {s}') for s in ('1920x1080','1440x900','1366x768')]+[(f'geo-open-{s}.png',f'展開 {s}') for s in ('1920x1080','1440x900','1366x768')],'artifacts/saunter-phase04a-polish-geo-hover.jpg',3,320)
