# Labelled sheets from real browser captures in artifacts/phase04a/glyphs (no pixel editing).
from PIL import Image, ImageDraw, ImageFont
import os
D='artifacts/phase04a/glyphs'
try: F=ImageFont.truetype('C:/Windows/Fonts/msjh.ttc',20)
except Exception: F=ImageFont.load_default()
def sheet(items,out,cols,cell_w):
    ims=[(Image.open(os.path.join(D,f)).convert('RGB'),l) for f,l in items]
    sc=[(im.resize((cell_w,round(im.height*cell_w/im.width))),l) for im,l in ims]
    rows=[sc[i:i+cols] for i in range(0,len(sc),cols)]
    S=Image.new('RGB',(cols*(cell_w+16)+16,sum(max(i.height for i,_ in r)+44 for r in rows)+16),'#f4f3ec');d=ImageDraw.Draw(S);y=16
    for r in rows:
        x=16
        for im,l in r: d.text((x,y),l,fill='#33453f',font=F);S.paste(im,(x,y+32));x+=cell_w+16
        y+=max(i.height for i,_ in r)+44
    S.save(out,quality=92);print(out,S.size)
sheet([('guide-world.png','首頁地球儀'),('guide-island.png','小琉球地理拼圖'),('guide-overview.png','3D 微縮俯瞰'),('guide-walk.png','3D 第三人稱探索'),('guide-island-hover.png','Hover 第一列（箭頭外移，無整列變色）'),('guide-walk-1280x720.png','第三人稱 1280×720')],'artifacts/saunter-phase04a-glyphs-guides.jpg',3,432)
sheet([(f'last-visit-{s}.png',f'上次造訪 {s}') for s in ('1920x1080','1440x900','1280x720','1024x700')]+[('last-visit-hover-1440x900.png','Hover 1440×900')],'artifacts/saunter-phase04a-glyphs-last-visit.jpg',3,470)
im=Image.open(os.path.join(D,'home-1440x900.png')).convert('RGB');im.save('artifacts/saunter-phase04a-glyphs-home.jpg',quality=90);print('home')
