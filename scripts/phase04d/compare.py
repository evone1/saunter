"""Compare two developer review runs without touching either source."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

base, test, dest = map(Path, sys.argv[1:])
def load(path):
    data = json.loads((path / 'review.json').read_text(encoding='utf8'))
    if data['errors'] or data['mode'] not in ('views','pilot'):
        raise ValueError(f'Invalid view recording {path}')
    return data

left,right = load(base),load(test)
if left['mode'] != right['mode']:
    raise ValueError('Different capture sets')
a,b = left['records'],right['records']
pilot = left['mode']=='pilot'
if pilot and a['placement'] != b['placement']:
    raise ValueError('Different C1 placement')
for key in ('setup','overviewSettings'):
    fields = ('lights','quality','exposure','tone','space','shadows','resolution','fog')
    if pilot:
        fields += ('gpu','dpr','rendererDpr','timeSeconds')
    for field in fields:
        if a[key].get(field) != b[key].get(field):
            raise ValueError(f'{key} {field} differs')
keys = set(a) - {'setup','overviewSettings','placement'}
required = {'C2','C3','C4','C5','C6','C6-layers','C7'} if pilot else set()
diagnostics={'C6-classes','C6-evidence','C6-ids','C6-visible'}
keys-=diagnostics
if (set(a)-diagnostics)!=(set(b)-diagnostics) or (pilot and (not required<=keys or len(keys & {'C1','C1-reference'})!=1)) or (not pilot and len(keys)<10):
    raise ValueError('Missing views')
for key in keys:
    fields = ('position','quaternion','fov','near','far','overview','phase')
    if pilot:
        fields += ('resolution','projection','actor','angle','distance','pose')
    for field in fields:
        if a[key][field]!=b[key][field]:
            raise ValueError(f'{key} {field} differs')
dest.mkdir(parents=True,exist_ok=False)
report = {}
for key in sorted(keys):
    x,y = [Image.open(d/(key+'.jpg')).convert('RGB') for d in (base,test)]
    if x.size != y.size or list(x.size) != a[key].get('resolution',a['setup']['resolution']):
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
    strip.resize((1728,round(576*x.height/x.width))).save(dest/(key+'.jpg'),quality=91)
(dest/'comparison.json').write_text(json.dumps(report,indent=2),encoding='utf8')

(dest/'sources.json').write_text(json.dumps([{
    k:run.get(k) for k in ('label','mode','commit','runtimeTree','url')
} for run in (left,right)],indent=2),encoding='utf8')
