"""Fixed Core only. Compare dominant surface IDs separately from unoccluded class IDs."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

root = Path("artifacts/phase04d/d2-sync")
view = root / "pilot"
source = Path("data-src/phase04d")
raw = np.asarray(Image.open(source/"pilot/pilot-semantics.png"))[:, :, :3]
i = ((np.arange(400)+.5)*2.5).astype(int)

def raster(name):
    return np.asarray(Image.open(view/("C6-"+name+".png")))[i][:, i, :3]

ids, visible = raster("ids"), raster("visible")
k, v = raw[:,:,0], visible[:,:,0]
def ratio(mask, ok):
    return [int(mask.sum()), int((mask & ok).sum()), round(float(ok[mask].mean()*100),3) if mask.any() else None]

land = json.loads((source/"candidates/liu-qiu.landuse-candidate.json").read_text(encoding="utf8"))
ring = next(p["ring"] for p in land["landUse"] if p["id"]=="osm:way:547243761")
n,x = np.mgrid[:400,:400]
x = 186591+(x+.5)*.25
n = 2472602.8-(n+.5)*.25
inside = np.zeros_like(k, bool)
for (a,b),(c,d) in zip(ring,ring[1:]):
    if d!=b:
        inside ^= ((b>n)!=(d>n)) & (x<a+(c-a)*(n-b)/(d-b))
near = (distance_transform_edt(k!=2)<=32)&(distance_transform_edt(~np.isin(k,[3,4]))<=32)&(k>4)
report = dict(unoccludedMismatch=int(np.any(ids!=raw,axis=2).sum()),
    inferredMismatch=int((np.isin(ids[:,:,1],[4,5])!=np.isin(raw[:,:,1],[4,5])).sum()),
    unknownExposedDEM=ratio(k==20,v==254),nearExposedDEM=ratio(near,v==254),
    parkingFullPolygon=ratio(inside,v==7),parkingSemantic=ratio(inside&(k==7),v==7),
    visibleMatching={str(c):ratio(k==c,v==c) for c in range(22)},
    exposedVegetationDEM=ratio(np.isin(k,[13,14]),v==254),color={})
def color(path):
    rgb=np.asarray(Image.open(path),dtype=float)/255
    top=rgb.max(2)
    sat=(top-rgb.min(2))/np.maximum(top,1e-9)
    lin=np.where(rgb<.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    y=lin@np.array([.2126729,.7151522,.072175])
    return np.where(y>.008856,116*np.cbrt(y)-16,903.3*y).mean(),sat.mean()
for c in range(1,8):
    name=f"C{c}.jpg"
    l0,_=color(root.parent/"d2before"/"pilot"/name)
    l,sat=color(view/name)
    report["color"][name]={"deltaL":round(l-l0,3),"meanHSV_S":round(sat,4)}
classes,counts=np.unique(k[inside],return_counts=True)
report['parkingClassCounts']={str(a):int(b) for a,b in zip(classes,counts)}
out=root/"surface-audit.json" 
with out.open("x") as f:
    json.dump(report,f,indent=2)
print({k:v for k,v in report.items() if k!="visibleMatching"})
