"""Phase 04D-2 U-12: lay the Blender frames out into the JPEG review sheets (system Python + Pillow).

  python experiments/phase04d-2/u12_compose.py

Reads artifacts/phase04d/04d-2/u12/frames/*.png (u12_previews.py) and writes
  artifacts/phase04d/04d-2/u12/closeups-v1-v2.jpg      every changed module, v1 left of v2, plus the conditional ones
  artifacts/phase04d/04d-2/u12/assembly-<A..D>.jpg     overall view above the close-up
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
U12 = ROOT / 'artifacts/phase04d/04d-2/u12'
FR = U12 / 'frames'
CAT = json.loads((ROOT / 'data-src/phase04d/modules/street-modules.catalog.json').read_text(encoding='utf-8'))
BUILD = json.loads((ROOT / 'artifacts/phase04d/04d-2/modules-build.json').read_text(encoding='utf-8'))['modules']
try:
    FONT = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 22)
    BIG = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 30)
except OSError:
    FONT = BIG = ImageFont.load_default()


def label(img, text, font=FONT, xy=(12, 8)):
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, img.width, font.size + 18), fill=(250, 250, 248))
    d.text(xy, text, fill=(20, 20, 20), font=font)
    return img


def tag(a):
    b = BUILD[a]
    return f"{a}   {b['triangles']} tris / {b['bytes']:,} B"


def closeups():
    pairs = [(m['assetId'], m['supersededBy']) for m in CAT['modules'] if m.get('supersededBy')]
    pairs += [('balcony-bracket-v1', None), ('temple-column-v1-base', None)]
    cell = 700
    cols = 4
    rows = (sum(1 + (b is not None) for _, b in pairs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cell, rows * cell + 60), (255, 255, 255))
    label(sheet, 'U-12 第一次審查後的修正：每組左為 v1（保留作證據）、右為 v2；最後兩格為條件通過、組裝後判定不改的模組。紅點為 anchor。', BIG)
    k = 0
    for a, b in pairs:
        for x in (a, b):
            if x is None:
                continue
            im = Image.open(FR / f'close-{x}.png').convert('RGB')
            label(im, tag(x))
            sheet.paste(im, ((k % cols) * cell, 60 + (k // cols) * cell))
            k += 1
    sheet.save(U12 / 'closeups-v1-v2.jpg', quality=88)


TITLES = {'A': 'A 住宅立面：窗框、簷口、陽台（托架、欄杆）、雨遮', 'B': 'B 廟宇入口：柱礎、柱身（示意）、柱頭、斗拱、梁頭',
          'C': 'C 住宅生活角落：瓦斯桶、曬衣架、塑膠凳（三張堆疊為示意）', 'D': 'D 廟埕：供桌、香爐（置於示意台座上）、廟宇入口'}


def assemblies():
    for t, title in TITLES.items():
        a = Image.open(FR / f'{t}-overall.png').convert('RGB'); b = Image.open(FR / f'{t}-close.png').convert('RGB')
        sheet = Image.new('RGB', (a.width, a.height + b.height + 60), (255, 255, 255))
        label(sheet, title + '　｜　灰白量體、柱身、梁、地面、人形（1.70 m）皆為預覽情境，非執行期物件', BIG)
        sheet.paste(a, (0, 60)); sheet.paste(b, (0, 60 + a.height))
        sheet.save(U12 / f'assembly-{t}.jpg', quality=88)


if (FR / 'close-gas-cylinder-v2.png').exists():
    closeups()
if (FR / 'A-overall.png').exists():
    assemblies()
