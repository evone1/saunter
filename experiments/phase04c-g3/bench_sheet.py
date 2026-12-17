"""Phase 04C-G3: builds the committed comparison sheets from the bench crops (SAUNTER_G3_SHOTS, default OS temp).

  python experiments/phase04c-g3/bench_sheet.py
Writes artifacts/phase04c/04c-g3/bench/*.jpg. The crops themselves are not committed.
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts/phase04c'))
from texture_common import font  # noqa: E402

SHOTS = Path(os.environ.get('SAUNTER_G3_SHOTS', Path(tempfile.gettempdir()) / 'saunter-04c-g3-shots'))
OUT = ROOT / 'artifacts/phase04c/04c-g3/bench'
BG = (24, 26, 30)


def load(name: str, h: int | None = None) -> Image.Image:
    p = SHOTS / name
    im = Image.open(p).convert('RGB') if p.exists() else Image.new('RGB', (300, 300), (70, 40, 40))
    if h and im.height != h:
        im = im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
    return im


def label(im: Image.Image, text: str, size=15) -> Image.Image:
    out = Image.new('RGB', (im.width, im.height + size + 10), BG); out.paste(im, (0, size + 10))
    ImageDraw.Draw(out).text((6, 3), text, fill=(235, 235, 235), font=font(size)); return out


def row(images: list[Image.Image], gap=6) -> Image.Image:
    w = sum(i.width for i in images) + gap * (len(images) - 1); h = max(i.height for i in images)
    out = Image.new('RGB', (w, h), BG); x = 0
    for i in images: out.paste(i, (x, 0)); x += i.width + gap
    return out


def col(images: list[Image.Image], gap=6) -> Image.Image:
    w = max(i.width for i in images); h = sum(i.height for i in images) + gap * (len(images) - 1)
    out = Image.new('RGB', (w, h), BG); y = 0
    for i in images: out.paste(i, (0, y)); y += i.height + gap
    return out


def title(im: Image.Image, text: str) -> Image.Image:
    return label(im, text, 20)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    # 1. temple: near geometry (painted ridge + beam), v1 separate textures vs v2 mask atlas
    rows = [row([label(load(f'temple-full-{d}-v1.jpg', 300), f'{d} m  v1：屋脊、彩繪樑、鐵件各自一張圖（3 批次）'),
                 label(load(f'temple-full-{d}-v2.jpg', 300), f'{d} m  v2：第二版遮罩圖集（1 批次）')]) for d in (10, 25, 40, 60)]
    title(col(rows), '城隍廟（近景幾何＋手繪屋脊與彩繪樑）：v1 分開貼圖 vs v2 遮罩圖集，同相機 FOV 36°、1440×900').save(OUT / 'atlas-temple.jpg', quality=88)
    zr = [row([label(load(f'temple-full-{d}-{m}-{k}.jpg'), f'{d} m {m} {"燕尾脊" if k == "ridge" else "彩繪樑"}（240² 放大 2×）') for m in ('v1', 'v2')]) for d in (10, 25) for k in ('ridge', 'beam')]
    title(col(zr), '放大：燕尾脊與彩繪樑，v1 vs v2（彩繪樑 v2 為逐週期 quad）').save(OUT / 'atlas-temple-zoom.jpg', quality=88)
    # 2. ironwork cards (LOD1) v1 trim vs v2 atlas cells, three railing styles
    names = {'rail-vbar': '直條欄杆', 'rail-castiron': '鑄鐵花欄', 'rail-breezeblock': '水泥花格'}
    rs = [row([label(load(f'iron-{r}-{d}-{m}.jpg'), f'{names[r]} {d} m {m}') for d in (10, 40, 120) for m in ('v1', 'v2')]) for r in names]
    title(col(rs), '鐵件卡片（LOD1，覆蓋率保持 mip＋alphaTest 0.3）：v1 trim vs v2 遮罩圖集（240² 放大 2×）').save(OUT / 'atlas-ironwork.jpg', quality=88)
    # 3. heaviest chunk street side, aerial: v1 vs v2 vs v2 + M1
    title(col([row([label(load('chunk-g2atlas-aerial-v1.jpg', 360), 'LOD1 v1（窗戶 trim＋鐵件 v1＋屋脊＋彩繪樑）'), label(load('chunk-g2atlas-aerial-v2.jpg', 360), 'LOD1 v2（窗戶 trim＋遮罩圖集 v2）')]),
               row([label(load('chunk-full-aerial-v1.jpg', 360), '現行幾何 v1'), label(load('m1-chunk-full-aerial.jpg', 360), '現行幾何 v2＋M1（金屬屋頂併入金屬牆）')])]),
          '最重分區街側 30 棟（俯瞰）').save(OUT / 'atlas-chunk-aerial.jpg', quality=88)
    # 4. LOD switch at 48 m (hysteresis exit): LOD0 = V2 trim, LOD1 = framed-window trim + mask v2
    sets = {'detached': '透天（陽台＋鐵窗）', 'chunk': '最重分區街屋', 'large': '大型量體'}
    title(col([row([label(load(f'pop-{s}-48-lod0.jpg', 300), f'{n} 48 m LOD0（V2 精簡幾何）'), label(load(f'pop-{s}-48-lod1.jpg', 300), f'{n} 48 m LOD1（窗戶 trim＋遮罩 v2）')]) for s, n in sets.items()]),
          'LOD 切換（48 m，離開 LOD0 的遲滯邊界）').save(OUT / 'lod-switch-48m.jpg', quality=88)
    print('sheets in', OUT)


if __name__ == '__main__':
    main()
