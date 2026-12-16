"""Phase 04C-G2: comparison sheets from the bench crops (SAUNTER_G2_SHOTS) and g2-render.json.

  python experiments/phase04c-g2/bench_sheet.py  -> artifacts/phase04c/04c-g2/bench/*.jpg
"""
import json
import os
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts/phase04c'))
from texture_common import font  # noqa: E402

SHOTS = Path(os.environ.get('SAUNTER_G2_SHOTS', Path(tempfile.gettempdir()) / 'saunter-04c-g2-shots'))
OUT = ROOT / 'artifacts/phase04c/04c-g2/bench'
R = json.loads((OUT / 'g2-render.json').read_text(encoding='utf8'))
LABEL = {'full': 'V0 原始幾何', 'trim': 'V2 精簡幾何', 'g2card': '新鐵件 trim 卡片', 'g2atlas': '新窗戶 trim（LOD1）', 'g2shared': '共用圖集 B', 'lod2': 'V6 量體'}
METHOD = {'gl': 'GL mip, αTest .5', 'gl03': 'GL mip, αTest .3', 'box6': '截斷 box mip（0–6 級）', 'coverage': '覆蓋率 mip, αTest .5', 'cov03': '覆蓋率 mip, αTest .3',
          'thick': '覆蓋率＋加粗', 'a2c': 'alpha-to-coverage'}
SET = {'chunk': '最重分區目標街屋 osm:way:679329442', 'temple': '城隍廟 osm:way:727901180（試作配方）', 'detached': '透天＋陽台＋鐵窗 osm:way:529085949', 'large': '大型量體 osm:way:1223119405'}
BG = (24, 26, 30)


def diff_of(set_, v, d, all_=False):
    for r in R['renders']:
        if r['set'] == set_ and r['variant'] == v and r['distance'] == d and r['all'] == all_:
            return r
    return None


def load(name, h):
    p = SHOTS / name
    if not p.exists():
        return Image.new('RGB', (h, h), (60, 60, 60))
    im = Image.open(p).convert('RGB')
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)


def table(rows, cols, cell, title, row_label_w=210, head_h=30, cap_h=22):
    """rows: [(label, [(img, caption)])]"""
    cw = max(c[0].width for _, cs in rows for c in cs)
    ch = max(c[0].height for _, cs in rows for c in cs)
    f, fs = font(17), font(14)
    W = row_label_w + len(cols) * (cw + 6) + 6
    Hh = 44 + head_h + len(rows) * (ch + cap_h + 8)
    out = Image.new('RGB', (W, Hh), BG); d = ImageDraw.Draw(out)
    d.text((8, 10), title, fill=(240, 240, 240), font=font(19))
    for j, c in enumerate(cols):
        d.text((row_label_w + 6 + j * (cw + 6), 44), c, fill=(220, 220, 220), font=f)
    for i, (lab, cs) in enumerate(rows):
        y = 44 + head_h + i * (ch + cap_h + 8)
        d.text((8, y + ch // 2 - 10), lab, fill=(235, 235, 235), font=f)
        for j, (im, cap) in enumerate(cs):
            x = row_label_w + 6 + j * (cw + 6)
            out.paste(im, (x + (cw - im.width) // 2, y))
            d.text((x + 4, y + ch + 2), cap, fill=(200, 200, 200), font=fs)
    return out


def cap(r):
    if not r:
        return ''
    s = f"{r['calls']} calls · {r['triangles']:,} 面"
    if r.get('diff'):
        s += f" · 差 {r['diff']['pctOver24']}%"
    return s


def main():
    variants = ['full', 'trim', 'g2card', 'g2atlas', 'g2shared', 'lod2']
    dists = [10, 25, 40, 60, 120]
    for s in ['chunk', 'temple', 'detached', 'large']:
        rows = [(LABEL[v], [(load(f'{s}-{v}-{d}.jpg', 170), cap(diff_of(s, v, d))) for d in dists]) for v in variants]
        table(rows, [f'{d} m' for d in dists], None, f'04C-G2 {SET[s]}：同相機 FOV 36°、1440×900、同光源；差＝與 V0 差 > 24/255 的像素比例').save(OUT / f'compare-{s}.jpg', quality=86)
        rows = [(LABEL[v], [(load(f'{s}-{v}-{d}-zoom.jpg', 240), f'{d} m 中心 240² ×2') for d in (10, 25, 40)]) for v in variants]
        table(rows, ['10 m', '25 m', '40 m'], None, f'04C-G2 {SET[s]}：放大（畫面中心 1:1 區塊放大 2 倍，nearest）').save(OUT / f'zoom-{s}.jpg', quality=88)
    rows = [(LABEL[v], [(load(f'chunk-{v}-aerial.jpg', 300), cap(diff_of('chunk', v, 'aerial', True)))]) for v in variants]
    table(rows, ['俯瞰（同側街廓 30 棟中的街側建物）'], None, '04C-G2 最重分區 3826-c125-E184750-N2471375 俯瞰').save(OUT / 'compare-chunk-aerial.jpg', quality=86)
    # methods
    md = {(m['method'], m['distance']): m for m in R['methods'] if 'railing' not in m}
    cov = R['coverage']['detached']
    rows = []
    for m in METHOD:
        cs = []
        for d in (15, 30, 60, 120):
            c = cov[str(d)]
            cs.append((load(f'method-{m}-{d}.jpg', 170), f"覆蓋 {c[m] / c['geometry']:.2f} · 差 {md[(m, d)]['diff']['pctOver24'] if md.get((m, d), {}).get('diff') else '-'}%"))
        rows.append((METHOD[m], cs))
    table(rows, ['15 m', '30 m', '60 m', '120 m'], None, '04C-G2 遠景鐵件：透天（陽台欄杆＋鐵窗卡片，真實 ironwork trim）。覆蓋＝卡片像素 ÷ 幾何像素', row_label_w=230).save(OUT / 'methods-far-ironwork.jpg', quality=86)
    rows = [(METHOD[m], [(load(f'method-{m}-{d}-zoom.jpg', 200), f'{d} m') for d in (30, 60, 120)]) for m in METHOD]
    table(rows, ['30 m', '60 m', '120 m'], None, '04C-G2 遠景鐵件放大（中心 240² ×2）', row_label_w=230).save(OUT / 'methods-far-ironwork-zoom.jpg', quality=88)
    rows = [(r, [(load(f'railing-{r}-{d}-zoom.jpg', 240), f'{d} m') for d in (10, 40)]) for r in ('rail-castiron', 'rail-breezeblock')]
    table(rows, ['10 m', '40 m'], None, '04C-G2 欄杆樣式（同一棟透天，資料驅動切換 cell）', row_label_w=200).save(OUT / 'railing-styles.jpg', quality=88)
    print('sheets written to', OUT)


if __name__ == '__main__':
    main()
