"""Phase 04A: tile real browser screenshots into labelled contact sheets.

Only crops/resizes and places captures side by side with a text label; pixels
inside each capture are untouched. Usage: python scripts/phase04a/compose-sheets.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
A = ROOT / 'artifacts'
P = A / 'phase04a'
FONT_PATHS = ['C:/Windows/Fonts/msjh.ttc', 'C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/arial.ttf']


def font(size):
    for path in FONT_PATHS:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def load(path, width=None, crop=None):
    img = Image.open(path).convert('RGB')
    if crop:
        img = img.crop(crop)
    if width and img.width != width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    return img


def sheet(rows, out, cell_w=720, title=None, quality=88):
    """rows: list of lists of (label, path, crop|None)."""
    pad, label_h, title_h = 18, 34, 54 if title else 0
    grid = [[(label, load(path, cell_w, crop)) for label, path, crop in row] for row in rows]
    cols = max(len(r) for r in grid)
    heights = [max(img.height for _, img in r) for r in grid]
    W = pad + cols * (cell_w + pad)
    H = title_h + pad + sum(h + label_h + pad for h in heights)
    canvas = Image.new('RGB', (W, H), (246, 244, 236))
    draw = ImageDraw.Draw(canvas)
    if title:
        draw.text((pad, 14), title, fill=(47, 70, 61), font=font(24))
    y = title_h + pad
    for row, h in zip(grid, heights):
        x = pad
        for label, img in row:
            draw.text((x, y + 4), label, fill=(70, 90, 80), font=font(17))
            canvas.paste(img, (x, y + label_h))
            draw.rectangle([x - 1, y + label_h - 1, x + img.width, y + label_h + img.height], outline=(200, 208, 198))
            x += cell_w + pad
        y += h + label_h + pad
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, quality=quality)
    print('wrote', out.relative_to(ROOT), canvas.size)


B, F, Q = P / 'before', P / 'after', P / 'qa'

# Whole-page before / after (island puzzle page, 1440x900).
load(B / '07-island-initial.png').save(A / 'saunter-phase04a-ui-before.jpg', quality=90)
load(F / '07-island-initial.png').save(A / 'saunter-phase04a-ui-after.jpg', quality=90)

sheet([
    [('修改前｜首頁', B / '01-home.png', None), ('修改後｜首頁', F / '01-home.png', None)],
    [('修改前｜地理拼圖（資料來源自動展開）', B / '07-island-initial.png', None), ('修改後｜地理拼圖（資料來源預設收合）', F / '07-island-initial.png', None)],
    [('修改前｜3D 載入 2.5 s（空白）', B / '17-grid-loading-2.5s.png', None), ('修改後｜3D 載入 Loading 層', Q / 'loading-stage-4.png', None)],
], A / 'saunter-phase04a-ui-comparison.jpg', title='Saunter Phase 04A｜修改前後（實際瀏覽器截圖，1440×900）')

stages = sorted(Q.glob('loading-stage-*.png'), key=lambda p: int(p.stem.split('-')[-1]))
rows = [[(f'階段 {p.stem.split("-")[-1]} / 6', p, (380, 190, 1060, 760)) for p in stages[i:i + 3]] for i in range(0, len(stages), 3)]
rows.append([('載入失敗狀態', Q / 'loading-error.png', (380, 190, 1060, 760)), ('完成後顯現 3D 場景', Q / 'loading-revealed.png', None), ('減少動態偏好', Q / 'reduced-motion-loading.png', (380, 190, 1060, 760))])
sheet(rows, A / 'saunter-phase04a-loading-stages.jpg', cell_w=520, title='3D 場景 Loading｜各實際載入階段（白沙港埠）')

anim = sorted(Q.glob('loading-anim-*.jpg'))
if anim:
    rows = [[(f'{i * 0.7:.1f} s', p, (480, 300, 960, 560)) for i, p in enumerate(anim[j:j + 4], start=j)] for j in range(0, len(anim), 4)]
    sheet(rows, A / 'saunter-phase04a-loading-sequence.jpg', cell_w=420, title='Loading 動畫時間序列（約每 0.7 s，飛機沿航線前進）')

sheet([
    [('修改前｜輸入時出現中介結果列（圖 4），需再點一次', B / '03-search-typing.png', None), ('修改前｜目的地卡片：只有地名可點，無進入提示', B / '04-search-enter.png', None)],
    [('修改後｜按 Enter 直接出目的地卡片', F / '04-search-enter.png', None), ('修改後｜卡片 Hover', Q / 'search-card-hover.png', None)],
    [('修改後｜多筆結果精簡清單', Q / 'search-multiple.png', None), ('修改後｜尚未開放的目的地', Q / 'search-unavailable.png', None)],
    [('修改後｜無結果空狀態', Q / 'search-empty.png', None), ('修改後｜點卡片直接進入地理拼圖（進入後 0.5 s，地圖圖磚載入中）', F / '06-island-enter.png', None)],
], A / 'saunter-phase04a-search-flow.jpg', cell_w=640, title='首頁搜尋流程｜修改前後')

sheet([
    [('修改前｜右側列表', B / '11-grid-list.png', None), ('修改後｜右側列表（勳章疊在編號、狀態靠右）', F / '11-grid-list.png', None), ('修改後｜Hover', F / '12-grid-list-hover.png', None)],
], A / 'saunter-phase04a-puzzle-ui.jpg', cell_w=360, title='地理拼圖右側列表')

sheet([
    [('修改前｜明信片', B / '13-postcard.png', None), ('修改後｜明信片（放大、移除重複進度）', F / '13-postcard.png', None)],
    [('修改前｜地理資訊（浮動框）', B / '14-postcard-gis-open.png', None), ('修改後｜地理資訊（卡片內展開）', F / '14-postcard-gis-open.png', None)],
    [('修改後｜3D 場景卡片的地理資訊', Q / 'scene-card-accordion.png', None), ('修改後｜觸控平板 1024×768', Q / 'touch-tablet-island.png', None)],
], A / 'saunter-phase04a-postcard-details.jpg', cell_w=640, title='明信片與地理資訊')

sheet([
    [('修改前｜地理拼圖操作說明', B / '15-help-island.png', None), ('修改後｜地理拼圖操作說明', F / '15-help-island.png', None)],
    [('修改前｜第三人稱操作說明', B / '19b-help-walk-crop.png', None), ('修改後｜第三人稱操作說明', F / '19b-help-walk-crop.png', None)],
], A / 'saunter-phase04a-controls-guide.jpg', cell_w=460, title='操作說明')

sheet([
    [('修改前｜導覽 Hover「世界」', B / '08-nav-hover-world.png', None), ('修改後｜導覽 Hover「世界」', F / '08-nav-hover-world.png', None)],
    [('修改前｜導覽 Hover「小琉球」', B / '09-nav-hover-island.png', None), ('修改後｜3D 場景中 Hover「小琉球」', Q / 'crumb-hover-island.png', None)],
    [('修改前｜返回按鈕 Hover', B / '20-grid-back-hover.png', (0, 0, 720, 420)), ('修改後｜返回按鈕 Hover', F / '20-grid-back-hover.png', (0, 0, 720, 420))],
    [('修改前｜上次造訪', B / '02-last-visit.png', None), ('修改後｜上次造訪', F / '02-last-visit.png', None)],
], A / 'saunter-phase04a-interaction-states.jpg', cell_w=720, title='互動狀態（Hover／Focus）')

sizes = ['1920x1080', '1440x900', '1366x768', '1280x720', '1024x768']
sheet([[(f'修改後｜首頁 {s}', F / f'responsive-home-{s}.jpg', None), (f'修改後｜地理拼圖 {s}', F / f'responsive-island-{s}.jpg', None)] for s in sizes],
      A / 'saunter-phase04a-responsive-comparison.jpg', cell_w=600, title='不同視窗尺寸（修改後）')
sheet([[(f'修改前｜地理拼圖 {s}', B / f'responsive-island-{s}.jpg', None), (f'修改後｜地理拼圖 {s}', F / f'responsive-island-{s}.jpg', None)] for s in sizes],
      A / 'saunter-phase04a-responsive-before-after.jpg', cell_w=600, title='地理拼圖頁｜不同視窗尺寸修改前後')
