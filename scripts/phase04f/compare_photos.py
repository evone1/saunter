"""Phase 04F: same-view comparison of a model render with its reference photos.

  python scripts/phase04f/compare_photos.py job    writes .data/phase04f/compare/job.json (for render_glb.py)
  python scripts/phase04f/compare_photos.py sheet  photo | render | outline overlay, plus overlap numbers

The sheets contain CC BY / CC BY-SA photos and stay in the git-ignored private store.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
import vase_rock_hull as R
ROOT, P = R.ROOT, R.ROOT / '.data/phase04f'; OUT = P / 'compare'; OUT.mkdir(parents=True, exist_ok=True)
built = json.loads((ROOT / 'artifacts/phase04f/build-vase-rock.json').read_text(encoding='utf8')); NX, NY = built['neckInModel']; FOOT = built['footHeightInModel']
HELD = [v['id'] for v in R.DATA.get('heldOut', [])]; VIEWS = R.DATA['views'] + R.DATA.get('heldOut', [])
SEA = .75                                                        # metres above the low-tide foot, close to c04, c05 and c17


def camera(v):
    q = {**v, **v.get('fitted', {})}; w, h = v['image']; s = (v['footY'] - v['topY']) / R.H; b = math.radians(q['bearingDeg']); d = q['distanceM']; eye = (v['footY'] - v['horizonY']) / s; e = [-math.sin(b) * d, -math.cos(b) * d, eye]
    return {'name': v['id'], 'eye': e, 'target': [0, 0, eye], 'hfovDeg': math.degrees(2 * math.atan(w / 2 / (s * d))), 'shift': [(w / 2 - q['neckX']) / w, (v['horizonY'] - h / 2) / w], 'size': [w, h]}


if sys.argv[1] == 'job':
    job = {'glbs': [{'path': built['files']['lod0']['path'], 'position': [-NX, -NY, -FOOT]}], 'sea': SEA, 'size': [1500, 1125], 'out': '.data/phase04f/compare', 'samples': 24, 'cameras': [camera(v) for v in VIEWS]}
    (OUT / 'job.json').write_text(json.dumps(job)); (OUT / 'job-mask.json').write_text(json.dumps({**job, 'sea': None, 'film': True, 'samples': 4, 'out': '.data/phase04f/compare/mask'}))
else:
    rows, stats = [], {}
    font = ImageFont.load_default(26)
    for v in VIEWS:
        w, h = v['image']; photo = Image.open(P / 'view' / ((v.get('crop') or v['id']) + '.jpg')).convert('RGB').resize((w, h)); ren = Image.open(OUT / (v['id'] + '.png')).convert('RGB'); a = np.array(Image.open(OUT / 'mask' / (v['id'] + '.png')))[..., 3] > 100
        traced = R.raster(v['rock'], w, h); foot = int(v['footY'] - SEA * (v['footY'] - v['topY']) / R.H); low = int(v['topY'] + .28 * (v['footY'] - v['topY']))
        m = a.copy(); band = slice(low, foot)                 # below the plants, above the water line
        stats[v['id']] = round(float((m[band] & traced[band]).sum() / (m[band] | traced[band]).sum()), 3)
        edge = nd.binary_dilation(a, iterations=2) & ~nd.binary_erosion(a, iterations=2); o = np.array(photo); o[edge] = (255, 40, 60); top = int(.0 * h)
        strip = Image.new('RGB', (3 * 700 + 20, round(700 * h / w) + 36), 'white'); d = ImageDraw.Draw(strip)
        for i, (im, t) in enumerate(((photo, f"{v['id']} photo" + (' (check only)' if v['id'] in HELD else '')), (ren, 'model, same view'), (Image.fromarray(o), f"model outline on photo  IoU {stats[v['id']]}"))): strip.paste(im.resize((700, round(700 * h / w))), (i * 710, 36)); d.text((i * 710 + 6, 2), t, fill='black', font=font)
        rows.append(strip)
    S = Image.new('RGB', (rows[0].width, sum(r.height + 8 for r in rows)), 'white'); y = 0
    for r in rows: S.paste(r, (0, y)); y += r.height + 8
    S.save(OUT / 'vase-rock-compare.jpg', quality=88); (ROOT / 'artifacts/phase04f/compare-vase-rock.json').write_text(json.dumps({'measure': 'intersection over union of the traced photo outline and the model, between the plants and the water line', 'views': stats, 'notUsedForModel': HELD, 'meanUsed': round(float(np.mean([x for k, x in stats.items() if k not in HELD])), 3), 'meanCheckOnly': round(float(np.mean([stats[k] for k in HELD])), 3)}, indent=1) + '\n', newline='\n'); print(stats)
