"""Phase 04A UI tune: contact sheets from real captures (placement + labels only)."""
from pathlib import Path
src = Path(__file__).with_name('compose-sheets.py').read_text(encoding='utf-8')
ns = {'__file__': str(Path(__file__).with_name('compose-sheets.py'))}
exec(src.split('B, F, Q = ')[0], ns)  # helpers only (font/load/sheet), no sheet generation
sheet, ROOT = ns['sheet'], ns['ROOT']
T = ROOT / 'artifacts' / 'phase04a' / 'tune'
B = ROOT / 'artifacts' / 'phase04a' / 'after'
sheet([
    [('調整前｜右側列表（圓角白卡、咖啡色框）', B / '11-grid-list.png', None), ('調整後｜一般＋選取（厚石礁岸）', T / 'list-normal-selected.png', None), ('調整後｜Hover（蛤板灣畔）', T / 'list-hover.png', None)],
], ROOT / 'artifacts' / 'saunter-phase04a-tune-list.jpg', cell_w=360, title='右側地理拼圖列表｜半透明直角、斜體襯線編號')
sheet([[(f'{s}｜收合', T / f'postcard-closed-{s}.png', None), (f'{s}｜展開', T / f'postcard-open-{s}.png', None)] for s in ['1920x1080', '1440x900', '1366x768', '1280x720', '1536x730', '1366x650']],
      ROOT / 'artifacts' / 'saunter-phase04a-tune-postcard.jpg', cell_w=620, title='明信片地理資訊收合／展開（寬度不變、無捲軸）')
sheet([
    [('搜尋結果關閉｜一般', T / 'search-close-normal.png', None), ('搜尋結果關閉｜Hover（只有 × 旋轉 90°）', T / 'search-close-hover.png', None)],
    [('旅行冊｜一般', T / 'journal-normal.png', None), ('旅行冊｜Hover（整組上移 2 px、同色、無底線）', T / 'journal-hover.png', None)],
], ROOT / 'artifacts' / 'saunter-phase04a-tune-hover.jpg', cell_w=520, title='搜尋關閉按鈕與旅行冊 Hover')
