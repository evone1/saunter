"""Phase 04B debug maps (2D, tile-local EPSG:3826 metres) for the pilot block.
  artifacts/phase04b/debug-typology.png   footprints coloured by typology, temple front edge marked
  artifacts/phase04b/debug-evidence.png   share of regional-template / data-inferred / gis fields per building
  artifacts/phase04b/debug-collision.png  GIS collision footprints (unchanged) vs procedural overhangs (visual only)
Usage: python scripts/phase04b/debug-maps.py
"""
import json
from PIL import Image, ImageDraw, ImageFont

TILE = '3826-E186000-N2472000'
tile = json.load(open(f'public/assets/scenes/liu-qiu/{TILE}.json', encoding='utf8'))
rset = json.load(open(f'data-src/phase04/building-appearances/{TILE}.json', encoding='utf8'))
recipes = rset['recipes']
C, R, S = (632.2, 600.7), 110, 5.0          # centre, half-extent (m), px per m
W = int(2 * R * S)
def px(p): return ((p[0] - C[0] + R) * S, (C[1] + R - p[1]) * S)
try: font = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 15); small = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 12)
except OSError: font = small = ImageFont.load_default()
TYPE = {'temple': (214, 96, 64), 'open-shelter': (233, 170, 90), 'street-house': (120, 160, 200), 'shophouse': (96, 178, 150),
        'guesthouse': (170, 130, 200), 'detached-house': (200, 190, 120), 'large-block': (150, 150, 160), 'bungalow': (190, 170, 150), 'metal-shed': (110, 130, 140)}
EV = {'gis': (70, 130, 90), 'data-inferred': (230, 160, 60), 'regional-template': (150, 160, 190), 'ai-estimated': (210, 70, 70), 'measured': (40, 90, 200)}

def base(title):
    im = Image.new('RGB', (W, W + 70), (247, 245, 240)); d = ImageDraw.Draw(im)
    for road in tile['roads']:
        for line in road['geometry']:
            d.line([px(p) for p in line], fill=(205, 205, 205), width=int(5 * S))
    d.text((12, W + 8), title, fill=(40, 40, 40), font=font)
    return im, d

def claims(r):
    for k, v in r.items():
        if isinstance(v, dict) and 'evidence' in v: yield k, v['evidence']['kind']

buildings = {f"osm:way:{b['osmId']}": b['geometry'][0] for b in tile['buildings']}
# typology
im, d = base('Phase 04B 試作：建築類型（RegionProfile taiwan-subtropical-island-v1 規則推定；紅線＝廟宇正面）')
for fid, ring in buildings.items():
    r = recipes.get(fid)
    col = TYPE.get(r['typology']['value'], (200, 200, 200)) if r else (228, 228, 228)
    d.polygon([px(p) for p in ring], fill=col if r else (232, 232, 232), outline=(80, 80, 80))
    if r:
        cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
        d.text(px((cx - 3, cy + 1)), f"{r['storeys']['value']}F", fill=(20, 20, 20), font=small)
t = recipes['osm:way:727901180']; ring = buildings['osm:way:727901180']
ccw = ring if sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring))) > 0 else ring[::-1]
e = t['temple']['value']['frontEdge']; d.line([px(ccw[e]), px(ccw[(e + 1) % len(ccw)])], fill=(200, 0, 0), width=6)
x = 12
for name, col in TYPE.items():
    d.rectangle([x, W + 34, x + 14, W + 48], fill=col); d.text((x + 18, W + 32), name, fill=(40, 40, 40), font=small); x += 18 + len(name) * 7 + 16
im.save('artifacts/phase04b/debug-typology.png')
# evidence
im, d = base('欄位證據等級（每棟：gis / data-inferred / regional-template 欄位比例；無 ai-estimated、無 measured）')
for fid, ring in buildings.items():
    r = recipes.get(fid)
    if not r: d.polygon([px(p) for p in ring], fill=(232, 232, 232), outline=(150, 150, 150)); continue
    kinds = [k for _, k in claims(r)]
    share = {k: kinds.count(k) / len(kinds) for k in set(kinds)}
    # blend colours by share
    col = tuple(int(sum(EV[k][i] * s for k, s in share.items())) for i in range(3))
    d.polygon([px(p) for p in ring], fill=col, outline=(60, 60, 60))
x = 12
for name, col in EV.items():
    d.rectangle([x, W + 34, x + 14, W + 48], fill=col); d.text((x + 18, W + 32), name, fill=(40, 40, 40), font=small); x += 18 + len(name) * 7 + 16
im.save('artifacts/phase04b/debug-evidence.png')
# collision
im, d = base('碰撞：角色仍使用 GIS 足跡多邊形（黑框，未改變）；騎樓/屋簷/拜亭為純視覺（藍）')
for fid, ring in buildings.items():
    r = recipes.get(fid)
    if r:
        cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
        grow = .9 if r['module'] in ('temple', 'shelter') else .45
        d.polygon([px((cx + (p[0] - cx) * (1 + grow / 6), cy + (p[1] - cy) * (1 + grow / 6))) for p in ring], fill=(170, 200, 235))
for fid, ring in buildings.items():
    d.polygon([px(p) for p in ring], outline=(0, 0, 0), width=2)
im.save('artifacts/phase04b/debug-collision.png')
print('wrote debug-typology.png, debug-evidence.png, debug-collision.png')
