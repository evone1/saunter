"""Compare two developer review runs without touching either source."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

base, test, dest = map(Path, sys.argv[1:])
def load(path):
    data = json.loads((path / 'review.json').read_text(encoding='utf8'))
    if data['errors'] or data['mode'] != 'views':
        raise ValueError(f'Invalid view recording {path}')
    return data['records']

a,b = load(base),load(test)
for key in ('setup','overviewSettings'):
    for field in ('lights','quality','exposure','tone','space','shadows','resolution','fog'):
        if a[key].get(field) != b[key].get(field):
            raise ValueError(f'{key} {field} differs')
keys = set(a) - {'setup','overviewSettings'}
if set(a)!=set(b) or len(keys)<10:
    raise ValueError('Missing views')
for key in keys:
    for field in ('position','quaternion','fov','near','far','overview','phase'):
        if a[key][field]!=b[key][field]:
            raise ValueError(f'{key} {field} differs')
dest.mkdir(parents=True,exist_ok=False)
report = {}
for key in sorted(keys):
    x,y = [Image.open(d/(key+'.jpg')).convert('RGB') for d in (base,test)]
    if x.size != y.size or list(x.size) != a['setup']['resolution']:
        raise ValueError(key)
    diff = ImageChops.difference(x,y)
    rgb = diff.split()
    peak = ImageChops.lighter(rgb[0],ImageChops.lighter(*rgb[1:]))
    report[key] = dict(meanAbsRGB=ImageStat.Stat(diff).mean,
                       fractionAbove24=sum(peak.histogram()[25:])/(x.width*x.height),
                       sameLOD=a[key]['lod']==b[key]['lod'])
    strip=Image.new('RGB',(3*x.width,x.height))
    for i,img in enumerate((x,y,diff.point(lambda k:min(255,4*k)))):
        strip.paste(img,(x.width*i,0))
    strip.resize((1728,360)).save(dest/(key+'.jpg'),quality=91)
(dest/'comparison.json').write_text(json.dumps(report,indent=2),encoding='utf8')
