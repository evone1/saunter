"""Runtime optical diagnostics. Edge scores are proxies, never replacements for G2."""
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import sobel, maximum_filter
import json

root = Path('artifacts/phase04c/04c-f-final/release/optical')
raw = json.loads((root/'stats.json').read_text())['stats']


def lab(img):
    c = img / 255.
    rgb = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055)**2.4)
    xyz = rgb @ np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.072175],[.0193339,.119192,.9503041]]).T
    x,y,z = np.moveaxis(xyz/[.95047,1,1.08883], -1, 0)
    a,b,c = [np.where(v > (6/29)**3, np.cbrt(v), v*(29/6)**2/3+4/29) for v in (x,y,z)]
    return np.stack([116*b-16, 500*(a-b), 200*(b-c)], -1)


def load(key):
    image = np.array(Image.open(root/(key+'-png.png')))[:,:,:3].astype(float)
    mask = np.array(Image.open(root/(key+'-mask.png')))[:,:,0]>0
    y = image @ [.2126,.7152,.0722]
    edges = np.hypot(sobel(y,0),sobel(y,1)) > 96
    luma = raw[key]['luma']
    return lab(image), mask, edges, np.std(luma)/np.mean(luma)


results = {}
for d in [40,60,80,120]:
    a,m,e,cv = load('near'+str(d))
    b,n,f,cv2 = load('mid'+str(d))
    roi = m & n
    region = maximum_filter(m|n, size=7)
    if not roi.any(): raise ValueError('no visible common glass')
    results[d] = dict(sharedPixels=int(roi.sum()), deltaLab=(b[roi]-a[roi]).mean(0).round(3).tolist(),
                      fullDeltaL=(b[:,:,0]-a[:,:,0]).mean(), nearCV=cv, midCV=cv2,
                      windowEdgeProxy=maximum_filter(f,size=3)[region & e].mean())
print(results)
(root/'metrics.json').write_text(json.dumps(results,indent=2))
