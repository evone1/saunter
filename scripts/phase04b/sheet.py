# Compose capture folders into contact sheets. Usage: python scripts/phase04b/sheet.py <label> [label2] [names...]
import sys,os
from PIL import Image, ImageDraw
labels=[a for a in sys.argv[1:] if os.path.isdir(f'artifacts/phase04b/captures/{a}')]
names=[a for a in sys.argv[1:] if a not in labels] or ['temple-front','temple-front-high','temple-side','temple-block','street-third','facade-close','roofline','street-edge','overview']
W,H=720,450
rows=[]
for lab in labels:
  ims=[]
  for n in names:
    p=f'artifacts/phase04b/captures/{lab}/{n}.png'
    im=Image.open(p).convert('RGB').resize((W,H)) if os.path.exists(p) else Image.new('RGB',(W,H),'#ddd')
    d=ImageDraw.Draw(im);d.rectangle((0,0,W,22),fill=(255,255,255));d.text((6,5),f'{lab} / {n}',fill=(0,0,0))
    ims.append(im)
  rows.append(ims)
cols=len(names) if len(labels)>1 else 3
if len(labels)==1:
  ims=rows[0];r=(len(ims)+cols-1)//cols
  sheet=Image.new('RGB',(cols*W,r*H),'white')
  for i,im in enumerate(ims):sheet.paste(im,((i%cols)*W,(i//cols)*H))
else:
  sheet=Image.new('RGB',(len(names)*W,len(labels)*H),'white')
  for j,ims in enumerate(rows):
    for i,im in enumerate(ims):sheet.paste(im,(i*W,j*H))
out=f"artifacts/phase04b/sheet-{'-vs-'.join(labels)}{'-'+'-'.join(names) if len(sys.argv)>len(labels)+1 else ''}.jpg"
sheet.save(out,quality=86);print(out)
