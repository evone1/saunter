"""Phase 04C-C1: composes the v1 / v2 arcade captures (arcade-capture.mjs) into one labelled comparison image.
Usage: python scripts/phase04c/arcade_composite.py"""
from pathlib import Path
from PIL import Image, ImageDraw
from texture_common import font

ROOT = Path(__file__).resolve().parents[2]
D = ROOT / 'artifacts/phase04c/04c-c1/shots'
rows = []
for shot in ['street', 'aerial']:
    ims = [Image.open(D / f'{shot}-{v}.jpg').convert('RGB').resize((960, 570)) for v in ['v1', 'v2']]
    row = Image.new('RGB', (1930, 570), 'white'); row.paste(ims[0], (0, 0)); row.paste(ims[1], (970, 0))
    d = ImageDraw.Draw(row)
    for x, t in [(0, 'v1（現行規則：兩軸 > 深度 + 4 m）'), (970, 'v2 實驗（frontage-depth＋同街面一致）')]:
        d.rectangle([x, 0, x + 560, 34], fill=(40, 44, 50)); d.text((x + 10, 6), t, fill='white', font=font(19))
    rows.append(row)
out = Image.new('RGB', (1930, 570 * 2 + 10 + 44), 'white')
out.paste(rows[0], (0, 0)); out.paste(rows[1], (0, 580))
ImageDraw.Draw(out).text((12, 1160), '白沙港埠真實 OSM 足印（ODbL）＋生成配方；實際 04B/04C-E 建造器離線渲染（開發頁，非正式場景）。v2 僅為實驗資料，未發佈。', fill=(140, 40, 30), font=font(19))
out.save(ROOT / 'artifacts/phase04c/04c-c1/arcade-before-after.jpg', quality=88)
print('ok')
