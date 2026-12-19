"""Owner-intersection lightness and silhouette diagnostics for the C5 replay."""
import json,sys
import numpy as np
from PIL import Image
from pathlib import Path
d = Path('artifacts/phase04d/d2-sync')/sys.argv[1]
ref = json.loads((d/'probe.json').read_text())
def read(label):
    return np.asarray(Image.open(d/(label+'.png')))[:,:,:3]
def ids(label):
    r,g,b=read(label+'-ids').transpose((2,0,1))
    return np.where((g==251)&(b==17)&(r<=len(ref['ids'])),r,0)
def lightness(label):
    rgb=read(label)/255.
    y=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4) @ [0.2126729,0.7151522,0.072175]
    return np.where(y>.008856,116*np.cbrt(y)-16,903.3*y)
a,b=ids('0'),ids('1')
delta=lightness('0')-lightness('1')
def stats(id=None):
    ma,mb=(a==id,b==id) if id else (a>0,b>0)
    shared=ma&mb&(a==b)
    return dict(proxy=int(ma.sum()),mid=int(mb.sum()),intersection=int(shared.sum()),
                deltaL=float(delta[shared].mean()) if shared.any() else None)
report=dict(all=stats(),owners={k:stats(i+1) for i,k in enumerate(ref['ids'])})
with (d/'metrics.json').open('x') as f:
    json.dump(report,f,indent=2)
print(report['all'])
for n in ['0','1']:
    Image.open(d/(n+'.png')).convert('RGB').save(d/(n+'.jpg'),quality=96)
