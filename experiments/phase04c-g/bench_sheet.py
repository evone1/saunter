"""04C-G: composite the bench screenshots into the LOD comparison sheets (committed JPG; raw PNGs stay out of git).

Usage: python experiments/phase04c-g/bench_sheet.py <shots-dir>
Writes artifacts/phase04c/04c-g/bench/{lod-compare.jpg, lod-detail.jpg}.
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SHOTS = Path(sys.argv[1])
OUT = Path('artifacts/phase04c/04c-g/bench')
meta = json.loads((OUT / 'bench-render.json').read_text(encoding='utf-8'))
try:
    FONT = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 22)
    SMALL = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 17)
except OSError:
    FONT = SMALL = ImageFont.load_default()
LABEL = {'full': 'V0 原始幾何', 'e1': 'V1 去端面', 'trim': 'V2 去端面＋背面', 'ribbon': 'V3 只留正面', 'card': 'V4 卡片',
         'card-coverage': 'V4 卡片（覆蓋率 mip）', 'atlas': 'V5 烘入圖集', 'lod2': 'V6 量體'}
stat = {(r['variant'] + ('-coverage' if r['mips'] == 'coverage' else ''), r['view']): r for r in meta['renders']}


def caption(variant, view):
    r = stat.get((variant, view))
    if not r:
        return ''
    d = r['diff']['pctOver24'] if r.get('diff') else 0
    return f"{r['triangles']:,} 面 · {r['calls']} 批 · 差異 {d:.2f}%"


def grid(rows, cols, tile, file, title):
    tw, th = tile
    head, side = 34, 150
    sheet = Image.new('RGB', (side + cols.__len__() * tw, head + 30 + len(rows) * (th + 26)), '#f4f1ea')
    g = ImageDraw.Draw(sheet)
    g.text((8, 6), title, fill='#222', font=FONT)
    for c, v in enumerate(cols):
        g.text((side + c * tw + 6, head + 4), LABEL[v], fill='#222', font=SMALL)
    for r, (view, box, zoom) in enumerate(rows):
        y = head + 30 + r * (th + 26)
        g.text((6, y + 6), meta['views'][view].replace('（', '\n（'), fill='#333', font=SMALL)
        for c, v in enumerate(cols):
            f = SHOTS / f'{view}-{v}.png'
            if not f.exists():
                continue
            im = Image.open(f).convert('RGB').crop(box)
            scale = min(tw / im.width, th / im.height) if not zoom else zoom
            im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.NEAREST if zoom else Image.LANCZOS)
            im = im.crop((0, 0, min(im.width, tw - 4), min(im.height, th)))
            sheet.paste(im, (side + c * tw + 2, y))
            g.text((side + c * tw + 6, y + th + 2), caption(v, view), fill='#444', font=SMALL)
    sheet.save(OUT / file, quality=80, optimize=True)
    print(file, sheet.size, (OUT / file).stat().st_size)


def pad(rect, p, ratio=None):
    x0, y0, x1, y1 = rect
    return (max(0, x0 - p), max(0, y0 - p), min(1440, x1 + p), min(900, y1 + p))


R = meta['rects']
overview = [('near', (160, 120, 1280, 820), None), ('oblique', (80, 0, 1440, 850), None), ('mid', (180, 120, 1260, 760), None),
            ('grazing', pad(R['grazing'], 10), None), ('far', pad(R['far'], 16), None), ('veryfar', pad(R['veryfar'], 14), None),
            ('aerial', pad(R['aerial'], 20), None)]
grid(overview, ['full', 'trim', 'ribbon', 'card', 'atlas', 'lod2'], (380, 240), 'lod-compare.jpg',
     '04C-G 構件 LOD 比較（真實建造器、白沙最重分區中的 3 層街屋 osm:way:679329442；V1 與 V0 像素完全相同，故省略）')
detail = [('near', (330, 250, 730, 610), 1.0), ('oblique', (1000, 0, 1400, 360), 1.0), ('grazing', (640, 60, 960, 420), 1.0),
          ('far', (470, 330, 700, 450), 2.0), ('veryfar', (600, 380, 760, 470), 2.5)]
grid(detail, ['full', 'trim', 'ribbon', 'card', 'card-coverage', 'atlas'], (404, 364), 'lod-detail.jpg',
     '04C-G 細節（1:1；60 m 放大 2 倍、120 m 放大 2.5 倍，最近鄰取樣）')
