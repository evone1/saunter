"""Phase 04C final asset closeout (04C-FA).

1. Acceptance of the three incoming cards against the G3-4 specs (docs/phase-04c-g3-art-audit.md §3):
   p04-card-temple-door-v3, p04-card-window-bronze-v1 (spec id p04-trim-window-bronze-v1),
   p04-card-glass-storefront-v1 (spec id p04-trim-storefront-glass-v1).
2. p04-trim-window-framed-v2: new opaque window atlas (2048², same GPU size as v1). v1 cell ids are kept (new UVs, migration
   table in the contract), glass is re-toned towards the near glazing atlas, glazing variants of the near atlas are baked into
   the common window types so LOD0 and LOD1 can show the same glass for the same opening, plus the bronze window and the
   storefront modules. v1 files are not touched.
3. p04-atlas-lod-mask-v3: the v2 mask atlas (level 0 byte-identical in content) with coverage scales recomputed at the runtime
   alphaTest 0.3 and defined on the UNSCALED box chain (v2 scales were computed at 0.5, never < 1, and the runtime applied them
   cumulatively; see docs/phase-04c-final-assets.md §4).
4. lod-trim-contract-v3.json (proposal).

Usage: python scripts/phase04c/final_assets.py [--validate]   (--validate: metrics and sheets only, nothing published)
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from texture_common import ROOT, INCOMING, sha256, font, write_json, rel  # noqa: E402
import g2_process as g2  # noqa: E402
import g3_atlas as g3  # noqa: E402

TODAY = '2026-12-17'
OUT = ROOT / 'artifacts/phase04c/04c-final'
PUBLIC = ROOT / 'public/assets/phase04/textures'
RECORDS = ROOT / 'data-src/phase04/texture-assets'
PROV = ROOT / 'data-src/phase04/provenance'
TEXDIR = ROOT / 'data-src/phase04/textures'
SPECDOC = ROOT / 'docs/phase-04c-g3-art-audit.md'
REVIEWER = 'Claude Code (Phase 04C final asset closeout: visual + metric acceptance; user acceptance pending)'
STYLE = 'painted-coast-v1'

DOOR = 'p04-card-temple-door-v3'
BRONZE = 'p04-trim-window-bronze-v1'          # spec id (G3-4 §3.2); incoming file keeps the user's name
STORE = 'p04-trim-storefront-glass-v1'        # spec id (G3-4 §3.3)
SRC = {DOOR: INCOMING / 'p04-card-temple-door-v3.png',
       BRONZE: INCOMING / 'p04-card-window-bronze-v1.png',
       STORE: INCOMING / 'p04-card-glass-storefront-v1.png'}
GLAZING = 'p04-trim-window-glazing-v1'        # registration of the Phase 03A near glazing atlas (already in production)
GLAZING_DIR = ROOT / 'public/assets/environment/atlases/window-atlas'
WIN1 = 'p04-trim-window-framed-v1'
IRON1 = 'p04-trim-ironwork-v1'
WIN2 = 'p04-trim-window-framed-v2'
MASK2 = 'p04-atlas-lod-mask-v2'
MASK3 = 'p04-atlas-lod-mask-v3'
CONTRACT3 = TEXDIR / 'lod-trim-contract-v3.json'

ALPHA_RUNTIME = 0.3
K_GLASS = 1.4            # linear gain on the near glazing (baked into the LOD1 variants; runtime multiplies the near glazing by the same)
FOV_DEG, VIEW_H = 36.0, 900   # bench / runtime camera used for the level-distance table

# window atlas v2 layout: 2048², grid 32 (= 2^maxMipLevel 5), padding 32
W2_SIZE, W2_GRID, W2_MAXL, W2_PAD = 2048, 32, 5, 32
BLOCK = 256              # small slot (content 192) / big slot 2x2 blocks (content 384) / tall 2x3 blocks
GLAZING_ORDER = ['cloud-reflection', 'sheer-right', 'frosted-silhouette', 'blue-side-curtain', 'swept-curtain', 'muted-interior', 'frosted-plain', 'wide-sheer']
BASE_EQUIV = 'frosted-plain'   # the near variant whose LOD1 equivalent is the re-toned base cell


# ---------------------------------------------------------------- colour helpers
def lin(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(l):
    l = np.clip(l, 0, 1)
    return np.where(l <= .0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - .055) * 255


def lab_lin(l):
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = np.asarray(l) @ M.T / np.array([0.9505, 1, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab_mean(rgb, mask=None):
    p = rgb[..., :3].reshape(-1, 3) if mask is None else rgb[..., :3][mask]
    return [round(float(v), 1) for v in lab_lin(lin(p).mean(0))]


def luma(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def hsv_sat(a):
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    return np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)


def runs(v, thr, min_len=1, gap=0):
    idx = np.where(v > thr)[0]
    out = []
    for i in idx:
        if out and i - out[-1][1] <= gap + 1:
            out[-1][1] = int(i)
        else:
            out.append([int(i), int(i)])
    return [r for r in out if r[1] - r[0] + 1 >= min_len]


def u8(a):
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def label(img: Image.Image, text: str, size=16) -> Image.Image:
    return g3.label(img, text, size)


def grid_sheet(tiles, cols, bg=(24, 26, 30), gap=6):
    return g2.grid(tiles, cols, bg, gap)


# ---------------------------------------------------------------- specs and provenance
def spec_blocks(section: str) -> tuple[str, str]:
    """Prompt and negative code blocks of a §3.x section of the G3-4 spec, with the shared negatives of §3.0."""
    doc = SPECDOC.read_text(encoding='utf-8')
    common = re.findall(r'[ \t]*```\n(.*?)\n[ \t]*```', doc.split('### 3.0', 1)[1].split('### 3.1', 1)[0], re.S)
    body = doc.split(f'### {section}', 1)[1].split('\n### ', 1)[0]
    blocks = re.findall(r'```\n(.*?)\n```', body, re.S)
    return blocks[0].strip(), (common[1].strip() + '\n' + blocks[1].strip())


def provenance_card(asset: str, path: Path, section: str, note: str) -> dict:
    c2 = g2.c2pa_facts(path)
    prompt, negative = spec_blocks(section)
    created = next(a['when'] for a in c2['actions'] if a['action'] == 'c2pa.created')
    return {
        '$type': 'AssetProvenance', 'id': f'prov-p04c-{asset}', 'assetKind': 'produced-work',
        'inputs': [{'kind': 'manual', 'id': f'text-prompt-spec:docs/phase-04c-g3-art-audit.md#{section}', 'license': 'project-owned'}],
        'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
        'attribution': 'AI-generated image (ChatGPT image generation per the project owner; C2PA claim_generator "OpenAI Media Service API"), supplied by the Saunter project owner. Not a photograph of any real place.',
        'tools': [
            {'name': 'ChatGPT image generation (OpenAI; C2PA claim_generator: OpenAI Media Service API)', 'version': 'not recorded', 'license': 'proprietary-service', 'kind': 'generative',
             'outputTerms': 'OpenAI Terms of Use: as between the user and OpenAI the user owns the output, subject to the usage policies; the terms version accepted at generation time was not recorded'},
            {'name': 'saunter-phase04c-final-assets', 'version': 'scripts/phase04c/final_assets.py', 'license': 'project-owned', 'kind': 'deterministic'},
        ],
        'aiUsed': True, 'aiFields': ['texture'],
        'generation': {
            'service': 'ChatGPT (stated by the project owner, 2026-12-17); C2PA claim_generator "OpenAI Media Service API"',
            'promptStatus': 'requested-spec-only', 'requestedPrompt': prompt, 'requestedNegative': negative,
            'generatedAt': created + 'Z', 'dateStatus': 'c2pa-unverified',
            'c2pa': {'manifestId': c2['manifestId'], 'claimGenerator': c2['claimGenerator'], 'actions': [{'action': a['action'], 'when': a['when'] + 'Z'} for a in c2['actions']],
                     'signer': c2['signer'], 'signatureVerified': False,
                     'note': 'Read from the caBX chunk of the source PNG with a byte scan; no C2PA SDK was available, so the signature chain and the hash binding were not verified. Processed WebP outputs do not carry the manifest.'},
            'firstSeen': f'untracked file {rel(path)} at the start of the Phase 04C final asset closeout ({TODAY}); committed in that closeout',
            'referenceImages': 'not-recorded',
            'note': 'The prompt actually typed and whether a reference image was uploaded were not provided; requestedPrompt is the G3-4 spec, not evidence of the typed prompt. '
                    'The time is the C2PA c2pa.created action of the file, which may be the export time rather than the moment of generation. ' + note,
        },
        'createdAt': TODAY, 'createdBy': 'Claude Code (scripts/phase04c/final_assets.py)', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
    }


RESTRICT = g2.RESTRICT


# ---------------------------------------------------------------- 1a. temple door v3
DOOR_SPEC = {'minShortEdge1to2': 1024, 'minLongEdgeSquare': 1536, 'studColumnsPerLeaf': 5, 'studRowsPerFieldMin': 3, 'saturationMax': 0.42,
             'runtimeDoorsM': {'main': {'opening': [2.1, 3.0], 'leaf': [1.05, 3.0]}, 'side': {'opening': [1.3, 2.5], 'leaf': [0.65, 2.5]}},
             'specDensityPxPerM': round(1024 / 1.2, 1)}


def door_review() -> dict:
    p = SRC[DOOR]
    im = Image.open(p)
    a = np.asarray(im.convert('RGB')).astype(float)
    H, W = a.shape[:2]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gold = (r > 140) & (g > 95) & (b < 120) & (r - b > 60) & (g - b > 25)
    lab_, n = nd.label(nd.binary_opening(gold, iterations=1))
    sizes = nd.sum(gold, lab_, range(1, n + 1))
    cents = [c for c, s in zip(nd.center_of_mass(gold, lab_, range(1, n + 1)), sizes) if s > 150]
    xs = sorted(c[1] for c in cents); ys = sorted(c[0] for c in cents)
    cluster = lambda v, tol: [list(g_) for g_ in np.split(np.array(v), np.where(np.diff(v) > tol)[0] + 1)] if len(v) else []
    colx, rowy = cluster(xs, 25), cluster(ys, 25)
    col_c = [round(float(np.mean(c)), 1) for c in colx]; row_c = [round(float(np.mean(c)), 1) for c in rowy]
    # central seam: darkest column in the middle 20 %
    mid = slice(int(W * .4), int(W * .6))
    seam = int(W * .4 + luma(a)[:, mid].mean(0).argmin())
    left, right = a[:, :seam], a[:, seam:][:, ::-1]
    w = min(left.shape[1], right.shape[1])
    mirror = float(np.abs(left[:, -w:] - right[:, -w:]).mean())
    # verticality of the outer edges (per row band: column where the leaf border starts)
    sat = hsv_sat(a / 255)
    leaf_cols = [int(np.argmax(sat[y0:y0 + 40, : W // 4].mean(0) > .5)) for y0 in range(0, H - 40, 200)]
    studs_left = [c for c in col_c if c < seam]
    pitch_y = np.diff(row_c).tolist()
    leaf_w = seam, W - seam
    density = {k: round(W / v['opening'][0], 1) for k, v in DOOR_SPEC['runtimeDoorsM'].items()}
    m = {
        'size': [W, H], 'mode': im.mode, 'opaque': im.mode == 'RGB',
        'layout': 'pair of leaves (double door) with a central seam',
        'seamX': seam, 'leafWidthsPx': list(leaf_w),
        'studs': {'count': len(cents), 'columns': len(col_c), 'columnsPerLeaf': [len(studs_left), len(col_c) - len(studs_left)], 'rows': len(row_c),
                  'columnX': col_c, 'rowY': row_c, 'rowPitchPx': [round(v, 1) for v in pitch_y],
                  'rowPitchSpreadPct': round(100 * (max(pitch_y) - min(pitch_y)) / np.mean(pitch_y), 1) if pitch_y else None},
        'mirrorMeanAbs': round(mirror, 2),
        'leftEdgeColumnPerBand': leaf_cols,
        'hsvSaturationMean': round(float(sat.mean()), 3),
        'labMean': lab_mean(a),
        'pxPerMAsPair': density,
        'pxPerMSingleLeafSplit': {k: round(seam / v['leaf'][0], 1) for k, v in DOOR_SPEC['runtimeDoorsM'].items()},
        'specDensityPxPerM': DOOR_SPEC['specDensityPxPerM'],
        'knockerOrMetalFittingsFound': False,
    }
    # 5-slice mapping (lossless: whole stud rows removed, nothing stretched beyond the aspect check)
    pitch = float(np.mean(pitch_y)) if pitch_y else 0
    maps = {}
    for k, v in DOOR_SPEC['runtimeDoorsM'].items():
        ow, oh = v['opening']
        target_h = W * oh / ow
        rows_drop = max(0, int(round((H - target_h) / pitch))) if pitch else 0
        h_after = H - rows_drop * pitch
        maps[k] = {'asPair': {'openingAspect': round(ow / oh, 3), 'imageAspect': round(W / H, 3), 'studRowsRemoved': rows_drop,
                              'heightAfterPx': round(h_after), 'horizontalStretchPct': round((ow / oh) / (W / h_after) * 100 - 100, 1)}}
    m['mapping'] = maps
    verdict = {
        '內容（無人物、神祇、動物、武器、文字、對聯、匾額）': 'pass（目視：只有紅門板、門釘、上下鑲板）',
        '透明（不透明）': 'pass（RGB，無 alpha；門板填滿畫布）',
        '正交': f"pass（中縫 x={seam}；左右鏡像平均差 {m['mirrorMeanAbs']}）",
        '門釘週期': f"pass（列距 {[round(v) for v in pitch_y]} px，差 {m['studs']['rowPitchSpreadPct']}%）",
        '尺寸': f"fail：{W}×{H}，1:2 版短邊 {W} < {DOOR_SPEC['minShortEdge1to2']}（規格 §3.1 驗收表）",
        '版面': f"deviation：雙扇（規格：單扇，雙扇只在方形版）；每扇 {len(studs_left)} 欄門釘（規格 5 欄）；無門環、無金屬包邊（規格要求）",
        '色票': (f"pass-with-notes（平均飽和度 {m['hsvSaturationMean']} > {DOOR_SPEC['saturationMax']}；規格 §3.1：styleConsistency pass-with-notes，以 colorMultiplier 修正）"
                 if m['hsvSaturationMean'] > DOOR_SPEC['saturationMax'] else f"pass（平均飽和度 {m['hsvSaturationMean']}）"),
    }
    m['verdict'] = verdict
    return m


def sheet_door(m: dict) -> None:
    im = Image.open(SRC[DOOR]).convert('RGB')
    d = ImageDraw.Draw(im)
    for x in m['studs']['columnX']:
        for y in m['studs']['rowY']:
            d.ellipse((x - 18, y - 18, x + 18, y + 18), outline=(0, 255, 255), width=3)
    d.line((m['seamX'], 0, m['seamX'], im.height), fill=(255, 255, 0), width=2)
    a = im.resize((im.width // 2, im.height // 2))
    src = np.asarray(Image.open(SRC[DOOR]).convert('RGB'))
    tiles = [label(a, f"原圖 {m['size'][0]}×{m['size'][1]}：門釘 {m['studs']['count']} 顆（{m['studs']['columns']} 欄×{m['studs']['rows']} 列）、中縫")]
    pitch = np.mean(m['studs']['rowPitchPx'])
    for k, v in m['mapping'].items():
        drop = v['asPair']['studRowsRemoved']
        if drop:
            r0 = int(m['studs']['rowY'][2] - pitch / 2)
            cut = src[:r0].tolist() + src[r0 + int(round(drop * pitch)):].tolist()
            arr = np.array(cut, np.uint8)
        else:
            arr = src
        ow, oh = DOOR_SPEC['runtimeDoorsM'][k]['opening']
        hh = 700
        img = Image.fromarray(arr).resize((int(round(hh * ow / oh)), hh))
        tiles.append(label(img, f"{'主門' if k == 'main' else '側門'} {ow}×{oh} m：刪 {drop} 列門釘（無損）\n水平拉伸 {v['asPair']['horizontalStretchPct']}%（預覽，未發佈）"))
    grid_sheet(tiles, 3).save(OUT / 'door-v3-review.jpg', quality=88)


# ---------------------------------------------------------------- 1b. bronze window
def bronze_crop() -> tuple[np.ndarray, dict]:
    a = g2.rgba(SRC[BRONZE])
    rgb = a[..., :3]
    H, W = rgb.shape[:2]
    white = rgb.min(-1) > 235
    sat = hsv_sat(rgb / 255)
    bronze = (sat > .3) & (rgb[..., 0] > rgb[..., 2] + 30)
    cols = runs(bronze.mean(0), .6)
    rows = runs(bronze.mean(1), .6)
    x0, x1 = cols[0][0], cols[-1][1] + 1
    y0, y1 = rows[0][0], rows[-1][1] + 1
    nonwhite_rows = runs((~white).mean(1), .5)
    sill = [y1, nonwhite_rows[-1][1] + 1]
    crop = a[y0:y1, x0:x1].copy(); crop[..., 3] = 255
    border = np.concatenate([crop[:2].reshape(-1, 4), crop[-2:].reshape(-1, 4), crop[:, :2].reshape(-1, 4), crop[:, -2:].reshape(-1, 4)])
    m = {'sourceSize': [W, H], 'frameBox': [int(x0), int(y0), int(x1), int(y1)], 'cropSize': [int(x1 - x0), int(y1 - y0)],
         'whiteMarginPx': [int(x0), int(y0), int(W - x1), int(H - sill[1])], 'sillRowsRemoved': [int(sill[0]), int(sill[1])],
         'whiteInCropBorderPct': round(float((border[:, :3].min(-1) > 235).mean() * 100), 2)}
    return crop, m


def frame_members(crop: np.ndarray) -> dict:
    """Outer frame widths from the bronze mask along the middle row / column (the glass is pale, the frame is bronze)."""
    rgb = crop[..., :3]
    bronze = (hsv_sat(rgb / 255) > .3) & (rgb[..., 0] > rgb[..., 2] + 30)
    H, W = bronze.shape
    out = {}
    for name, line in (('row', bronze[int(H * .3)]), ('col', bronze[:, int(W * .3)])):
        rr = runs(line.astype(float), .5, 3, gap=2)
        out[name] = rr
    L = out['row'][0][1] - out['row'][0][0] + 1; R = out['row'][-1][1] - out['row'][-1][0] + 1
    T = out['col'][0][1] - out['col'][0][0] + 1; B = out['col'][-1][1] - out['col'][-1][0] + 1
    ws = [L, R, T, B]
    return {'leftPx': L, 'rightPx': R, 'topPx': T, 'bottomPx': B, 'maxDiffPct': round(100 * (max(ws) - min(ws)) / max(ws), 1),
            'leftRightDiffPct': round(100 * abs(L - R) / max(L, R), 1), 'membersRow': out['row'], 'membersCol': out['col']}


def v1_window_luma() -> float:
    rec = json.loads((RECORDS / f'{WIN1}.json').read_text(encoding='utf-8'))
    vals = [luma(np.array(c['measured']['meanRGB'], float)) for c in rec['cells'] if not c.get('derivedFrom')]
    return float(np.mean(vals))


def bronze_review() -> tuple[np.ndarray, dict]:
    crop, m = bronze_crop()
    outer = frame_members(crop)          # outermost member only (diagnostic)
    fw = g2.frame_widths(crop[..., :3].astype(float))   # spec §3.2: same measure as v1 (image edge -> glass)
    ws = [fw['leftPx'], fw['rightPx'], fw['topPx'], fw['bottomPx']]
    fw['maxDiffPct'] = round(100 * (max(ws) - min(ws)) / max(ws), 1)
    fw['method'] = 'g2_process.frame_widths (edge to glass, as v1)'
    fw['outermostMember'] = outer
    rgb = crop[..., :3]
    glass = (rgb[..., 2] > rgb[..., 0] + 6) & (luma(rgb) > 120)
    l_v1 = v1_window_luma()
    l_b = float(luma(rgb.reshape(-1, 3).mean(0)))
    m.update({'frame': fw, 'glassLab': lab_mean(rgb, glass), 'glassShare': round(float(glass.mean()), 3), 'frameLab': lab_mean(rgb, (hsv_sat(rgb / 255) > .3) & (rgb[..., 0] > rgb[..., 2] + 30)),
              'meanLuma': round(l_b, 1), 'v1WindowsMeanLuma': round(l_v1, 1), 'lumaDiffVsV1Pct': round(100 * (l_b - l_v1) / l_v1, 1),
              'moduleM': [round(1.2 * crop.shape[1] / crop.shape[0], 3), 1.2]})
    m['verdict'] = {
        '尺寸 ≥ 1024²（裁切後）': f"pass（{m['cropSize'][0]}×{m['cropSize'][1]}）",
        '四邊框寬差 ≤ 15%': f"{'pass' if fw['maxDiffPct'] <= 15 else 'fail'}（規格量法 外緣→玻璃 {fw['leftPx']}/{fw['rightPx']}/{fw['topPx']}/{fw['bottomPx']} px，差 {fw['maxDiffPct']}%）；附註：只量最外一根框料時為 {outer['leftPx']}/{outer['rightPx']}/{outer['topPx']}/{outer['bottomPx']} px，底邊外框料在原圖被窗台遮住一部分",
        '外框四邊貼齊': f"deviation→已修：原圖四周白底 {m['whiteMarginPx']} px、底部窗台 {m['sillRowsRemoved']}；裁到外框後邊界白色 {m['whiteInCropBorderPct']}%",
        '與 v1 窗並排平均亮度差 ≤ 15%': f"{'pass' if abs(m['lumaDiffVsV1Pct']) <= 15 else 'fail'}（{m['lumaDiffVsV1Pct']}%）",
        '無鐵窗': 'pass',
        '2×2 四分格、正交': 'pass（上下兩組橫拉窗扇，十字分格；正面無透視）',
        '玻璃': 'deviation：壓花（霧面）玻璃帶淡藍天空，規格為映天空的透明玻璃；保留原畫，不調色',
    }
    return crop, m


# ---------------------------------------------------------------- 1c. storefront
STORE_FRAME = (165, 322, 1276, 974)   # outer aluminium frame [x0, y0, x1, y1): left / right from the grey profile, top / bottom checked by eye (sheet)
STORE_HEIGHT_M = 2.7                  # builder: shop-glazing hole height min(y1 - .5, y0 + 2.85) - .12 ≈ 2.7 m


def storefront_review() -> tuple[dict, dict]:
    a = g2.rgba(SRC[STORE])
    rgb = a[..., :3]
    x0, y0, x1, y1 = STORE_FRAME
    grey = ((rgb.max(-1) - rgb.min(-1)) < 20) & (rgb.max(-1) > 165) & (rgb.max(-1) < 235)
    prof = grey[550:750, x0:x1].mean(0)
    members = [[s + x0, e + x0] for s, e in runs(prof, .8, 8, gap=12)]
    assert len(members) == 4, members
    centres = [round((s + e) / 2) for s, e in members]
    widths = [e - s + 1 for s, e in members]
    bays = [centres[i + 1] - centres[i] for i in range(3)]
    bay_full = [members[1][1] - members[0][0] + 1, members[2][0] - members[1][1] - 1]
    mods = {
        'sf-bay': {'box': [centres[0], y0, centres[1], y1], 'edgeMembersPx': [widths[0] / 2, widths[1] / 2]},
        'sf-door': {'box': [centres[2], y0, centres[3], y1], 'edgeMembersPx': [widths[2] / 2, widths[3] / 2]},
    }
    imgs = {}
    for k, v in mods.items():
        bx0, by0, bx1, by1 = v['box']
        im = a[by0:by1, bx0:bx1].copy(); im[..., 3] = 255
        imgs[k] = im
        v['size'] = [bx1 - bx0, by1 - by0]
        v['moduleM'] = [round(STORE_HEIGHT_M * v['size'][0] / v['size'][1], 3), STORE_HEIGHT_M]
        e = v['edgeMembersPx']; v['edgeMemberDiffPct'] = round(100 * abs(e[0] - e[1]) / max(e), 1)
    fixed = sorted(bays[:2])
    m = {'sourceSize': [a.shape[1], a.shape[0]], 'frameBox': list(STORE_FRAME), 'frameSize': [x1 - x0, y1 - y0], 'members': members, 'memberWidthsPx': widths,
         'bayWidthsPx': bays, 'threeBaysDiffPct': round(100 * (max(bays) - min(bays)) / max(bays), 1), 'fixedBaysDiffPct': round(100 * (fixed[1] - fixed[0]) / fixed[1], 1),
         'pxPerM': round((y1 - y0) / STORE_HEIGHT_M, 1), 'specPxPerM': round(1024 / 2.4, 1), 'modules': mods,
         'glassLab': lab_mean(rgb[y0:y1, x0:x1], ((rgb[y0:y1, x0:x1, 2] > rgb[y0:y1, x0:x1, 0] + 10))),
         'removed': '雨遮、雨遮支架、牆面磁磚、電表、排水管、地坪（都在外框外，裁切不碰框）'}
    m['verdict'] = {
        '玻璃窗、玻璃門、鋁框、門把': 'pass（兩扇固定大玻璃＋右側單開玻璃門與直把手，上方氣窗一列）',
        '正交': 'pass',
        '室內不可辨識、無文字／招牌／人物': 'pass（玻璃只映樹影與天空）',
        '外框四邊貼齊': '已修：裁到鋁框外緣，外框外的雨遮、電表、排水管、牆、地坪全部捨棄（不碰框）',
        '3 個開間寬度差 ≤ 5%': f"fail（{bays} px，差 {m['threeBaysDiffPct']}%）：門開間較窄，版面是 2 固定窗＋1 門，不是規格的 3 等寬開間",
        '可重複模組（框寬差 ≤ 15%）': f"pass：第一個固定窗開間（中心到中心 {bays[0]} px，兩側半框 {mods['sf-bay']['edgeMembersPx']} px，差 {mods['sf-bay']['edgeMemberDiffPct']}%）作重複模組；兩個固定窗開間寬差 {m['fixedBaysDiffPct']}%",
        '踢腳板': 'deviation：固定窗下方是粉紅馬賽克磚矮牆（約 0.55 m），規格為灰色低踢腳板',
        '解析度': f"note：外框高 {y1 - y0} px＝{m['pxPerM']} px/m（規格原圖 1536×1024 約 {m['specPxPerM']} px/m）；只建議 LOD1（≥ 40 m 時 2.7 m 高約 94 畫面 px）",
    }
    return imgs, m


# ---------------------------------------------------------------- 2. window trim atlas v2
def glazing_cells() -> dict[str, np.ndarray]:
    env = json.loads((ROOT / 'public/assets/environment/manifest.json').read_text(encoding='utf-8'))
    w = env['atlases']['window-atlas']
    a = np.asarray(Image.open(GLAZING_DIR / 'base-color-phase03a.webp').convert('RGB')).astype(float)
    H, W = a.shape[:2]
    out = {}
    for k, c in w['cells'].items():
        u0, v0, u1, v1 = c['uv']
        out[k] = a[int(round((1 - v1) * H)):int(round((1 - v0) * H)), int(round(u0 * W)):int(round(u1 * W))]
    return out


def glass_mask(img: np.ndarray) -> np.ndarray:
    """Soft mask of the glass of a painted window (cool, light pixels; panes filled; frame, sash handles and grille excluded)."""
    rgb = img[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    L = luma(rgb)
    cool = ((g - r > 8) & (b - r > 2)) | (b - r > 10)
    m = cool & (L > 95)
    m = nd.binary_opening(m, iterations=1)
    m = nd.binary_closing(m, iterations=2)
    m = nd.binary_fill_holes(m)
    lab_, n = nd.label(m)
    if n:
        sizes = nd.sum(m, lab_, range(1, n + 1))
        keep = np.isin(lab_, 1 + np.where(sizes >= m.size * .004)[0])
        m = keep
    m &= L > 70          # sash handles and dark details stay
    return np.clip(nd.gaussian_filter(m.astype(float), .7), 0, 1)


def retone_gains(win_imgs: dict, glz: dict) -> tuple[np.ndarray, dict]:
    target = K_GLASS * np.mean([lin(v.reshape(-1, 3)).mean(0) for v in glz.values()], 0)
    acc, n = np.zeros(3), 0
    for im in win_imgs.values():
        m = glass_mask(im) > .5
        acc += lin(im[..., :3][m]).sum(0); n += int(m.sum())
    cur = acc / n
    gains = target / cur
    return gains, {'v1GlassLin': [round(float(v), 4) for v in cur], 'v1GlassLab': [round(float(v), 1) for v in lab_lin(cur)],
                   'targetLin': [round(float(v), 4) for v in target], 'targetLab': [round(float(v), 1) for v in lab_lin(target)],
                   'gains': [round(float(v), 4) for v in gains], 'glazingMeanLab': [round(float(v), 1) for v in lab_lin(target / K_GLASS)], 'kGlass': K_GLASS}


def retone(img: np.ndarray, gains) -> np.ndarray:
    m = glass_mask(img)[..., None]
    out = img.copy()
    out[..., :3] = srgb(lin(img[..., :3]) * (1 - m) + np.clip(lin(img[..., :3]) * gains, 0, 1) * m)
    return out


def glaze(img: np.ndarray, variant: np.ndarray) -> np.ndarray:
    """Near glazing cell stretched over the whole window (as LOD0 maps it over the opening) × K_GLASS, visible through the glass."""
    H, W = img.shape[:2]
    v = np.asarray(Image.fromarray(u8(variant)).resize((W, H), Image.LANCZOS)).astype(float)
    m = glass_mask(img)[..., None]
    out = img.copy()
    out[..., :3] = srgb(lin(img[..., :3]) * (1 - m) + np.clip(lin(v) * K_GLASS, 0, 1) * m)
    return out


def fit_box(w, h, box):
    s = min(box[0] / w, box[1] / h)
    return max(4, int(round(w * s))), max(4, int(round(h * s)))


def window_atlas_v2(bronze: np.ndarray, store: dict) -> tuple[np.ndarray, list[dict], dict]:
    iron_cells, iron_mods, _ = g2.process_ironwork(g2.rgba(INCOMING / f'{IRON1}.png'))
    wcells, wimgs, _ = g2.process_windows(g2.rgba(INCOMING / f'{WIN1}.png'))
    wcells = [c for c in wcells if not c.get('excluded')]
    glz = glazing_cells()
    gains, tone = retone_gains({c['id']: wimgs[c['id']] for c in wcells}, glz)
    toned = {k: retone(v, gains) for k, v in wimgs.items() if k in {c['id'] for c in wcells}}
    iron_by = {c['id']: (c, m) for c, m in zip(iron_cells, iron_mods)}
    wc = {c['id']: c for c in wcells}
    bronze_cell = {'id': 'bronze-4pane', 'label': '古銅色四分格窗', 'heightM': 1.2, 'tags': ['detached', 'townhouse', 'large-block', 'bronze']}
    entries = []   # (cell dict, image, size class)

    def add(c, img, size, derived):
        entries.append(({**c, 'derivedFrom': derived}, img, size))
    big = {'wood-4pane', 'louvre'}
    for c in wcells:
        add({k: c[k] for k in ('id', 'label', 'tags', 'heightM', 'moduleM')} | {'measured': c['measured'], 'v1Id': c['id']}, toned[c['id']], 'big' if c['id'] in big else 'small', [WIN1])
    for tag, iron_id, ids in g2.GRILLED:
        ic, mod = iron_by[iron_id]
        for wid in ids:
            c = wc[wid]
            add({'id': f'{wid}-{tag}', 'label': f"{c['label']}＋{ic['label']}", 'tags': c['tags'] + [f'grille-{tag}'], 'heightM': c['heightM'], 'moduleM': c['moduleM'], 'v1Id': f'{wid}-{tag}'},
                g2.grille_overlay(toned[wid], mod, ic, c), 'small', [WIN1, IRON1])
    bm = [round(1.2 * bronze.shape[1] / bronze.shape[0], 3), 1.2]
    add({**bronze_cell, 'moduleM': bm}, bronze, 'big', [BRONZE])
    for tag, iron_id in (('vbar', 'grille-vbar'), ('hbar', 'grille-hbar')):
        ic, mod = iron_by[iron_id]
        add({**bronze_cell, 'id': f'bronze-4pane-{tag}', 'label': f"古銅色四分格窗＋{ic['label']}", 'tags': bronze_cell['tags'] + [f'grille-{tag}'], 'moduleM': bm},
            g2.grille_overlay(bronze, mod, ic, bronze_cell), 'small', [BRONZE, IRON1])
    for k, lbl in (('sf-bay', '玻璃店面：固定窗開間（可重複）'), ('sf-door', '玻璃店面：玻璃門開間（端部，不重複）')):
        add({'id': k, 'label': lbl, 'tags': ['shophouse', 'ground-floor', 'storefront', 'repeat' if k == 'sf-bay' else 'end'], 'moduleM': store['modules'][k]['moduleM'], 'heightM': STORE_HEIGHT_M}, store['imgs'][k], 'tall', [STORE])
    vbar_ic, vbar_mod = iron_by['grille-vbar']
    for wid, variants in (('alu-slider', [g for g in GLAZING_ORDER if g != BASE_EQUIV]), ('alu-slider-transom', [g for g in GLAZING_ORDER if g != BASE_EQUIV])):
        c = wc[wid]
        for gname in variants:
            img = glaze(wimgs[wid], glz[gname])
            GLASS_MASKS[f'{wid}--{gname}'] = glass_mask(wimgs[wid]) > .5
            add({'id': f'{wid}--{gname}', 'label': f"{c['label']}（近景玻璃：{gname}）", 'tags': c['tags'] + [f'glazing:{gname}'], 'heightM': c['heightM'], 'moduleM': c['moduleM'], 'glazing': gname, 'variantOf': wid}, img, 'small', [WIN1, GLAZING])
    c = wc['alu-slider']
    for gname in [g for g in GLAZING_ORDER if g != BASE_EQUIV]:
        plain = glaze(wimgs['alu-slider'], glz[gname])
        img = g2.grille_overlay(plain, vbar_mod, vbar_ic, c)
        GLASS_MASKS[f'alu-slider-vbar--{gname}'] = (glass_mask(wimgs['alu-slider']) > .5) & (np.abs(img[..., :3] - plain[..., :3]).max(-1) < 2)
        add({'id': f'alu-slider-vbar--{gname}', 'label': f"{c['label']}＋直條鐵窗（近景玻璃：{gname}）", 'tags': c['tags'] + ['grille-vbar', f'glazing:{gname}'], 'heightM': c['heightM'], 'moduleM': c['moduleM'],
             'glazing': gname, 'variantOf': 'alu-slider-vbar'}, img, 'small', [WIN1, IRON1, GLAZING])

    # packing on 256 px blocks (8 x 8): tall 2x3, big 2x2, small 1x1; first fit, row-major
    occ = np.zeros((8, 8), bool)
    dims = {'tall': (2, 3), 'big': (2, 2), 'small': (1, 1)}
    content_box = {'tall': (2 * BLOCK - 2 * 64, 3 * BLOCK - 2 * 64), 'big': (2 * BLOCK - 2 * 64, 2 * BLOCK - 2 * 64), 'small': (BLOCK - 2 * W2_PAD, BLOCK - 2 * W2_PAD)}
    atlas = np.zeros((W2_SIZE, W2_SIZE, 4)); atlas[..., 3] = 255
    out = []
    order = sorted(range(len(entries)), key=lambda i: {'tall': 0, 'big': 1, 'small': 2}[entries[i][2]])
    for i in order:
        c, img, size = entries[i]
        bw, bh = dims[size]
        spot = next(((bx, by) for by in range(8 - bh + 1) for bx in range(8 - bw + 1) if not occ[by:by + bh, bx:bx + bw].any()), None)
        assert spot, f'no room for {c["id"]}'
        bx, by = spot; occ[by:by + bh, bx:bx + bw] = True
        slot = [bx * BLOCK, by * BLOCK, bw * BLOCK, bh * BLOCK]
        w, h = fit_box(img.shape[1], img.shape[0], content_box[size])
        r = g2.resize(img, w, h); r[..., 3] = 255
        content = g3.place_rect(atlas, r, slot, 'clamp', 'clamp')
        out.append({**c, 'slot': slot, 'content': content, 'sizeClass': size, 'order': i})
    out.sort(key=lambda c: c.pop('order'))
    return atlas, out, {'retone': tone, 'freeBlocks': int((~occ).sum()), 'glazingCells': list(glz.keys())}


def bleed_check(cells: list[dict], size: int, maxl: int) -> dict:
    """ID-map proof (as G3): after box filtering to level L, no texel of a cell's content box (+1 texel) takes weight from another slot."""
    ids = np.zeros((size, size), np.int32) - 1
    for i, c in enumerate(cells):
        x, y, w, h = c['slot']; ids[y:y + h, x:x + w] = i
    worst = 0.0
    for i, c in enumerate(cells):
        own = (ids == i).astype(float)
        for L in range(1, maxl + 1):
            f = 2 ** L
            lvl = own.reshape(size // f, f, size // f, f).mean((1, 3))
            x, y, w, h = c['content']
            x0, y0, x1, y1 = max(0, x // f - 1), max(0, y // f - 1), min(size // f, -(-(x + w) // f) + 1), min(size // f, -(-(y + h) // f) + 1)
            worst = max(worst, float(1 - lvl[y0:y1, x0:x1].min()))
    return {'maxForeignWeight': round(worst, 6), 'pass': worst == 0.0, 'levels': maxl}


GLASS_MASKS: dict[str, np.ndarray] = {}   # variant id -> glass pixels of the un-glazed base window (grille excluded), at cell size


def glass_consistency(cells: list[dict], atlas: np.ndarray, glz: dict) -> dict:
    """Texture-space colour of each LOD1 variant's glass vs its near glazing cell × K (what LOD0 shows after the runtime gain).
    The glass area comes from the base window before glazing: masking the composite itself would drop warm curtains."""
    rows = []
    for c in cells:
        if 'glazing' not in c:
            continue
        x, y, w, h = c['content']
        img = atlas[y:y + h, x:x + w]
        m0 = GLASS_MASKS[c['id']]
        m = np.asarray(Image.fromarray(m0.astype(np.uint8) * 255).resize((w, h), Image.NEAREST)) > 127
        near = np.clip(lin(glz[c['glazing']].reshape(-1, 3)).mean(0) * K_GLASS, 0, 1)
        mid = lin(img[..., :3][m]).mean(0)
        a, b = lab_lin(near), lab_lin(mid)
        rows.append({'id': c['id'], 'nearLab': [round(float(v), 1) for v in a], 'midLab': [round(float(v), 1) for v in b], 'deltaE': round(float(np.linalg.norm(a - b)), 2)})
    return {'rows': rows, 'maxDeltaE': max(r['deltaE'] for r in rows), 'meanDeltaE': round(float(np.mean([r['deltaE'] for r in rows])), 2)}


# ---------------------------------------------------------------- 3. mask atlas v3 (mip semantics)
def cov(al, s=1.0, t=ALPHA_RUNTIME):
    return float((np.minimum(255, al * s) >= t * 255).mean()) if al.size else 0.0


def cell_box(c, L):
    f = 2 ** L
    x, y, w, h = c['content']
    return x // f, y // f, max(x // f + 1, (x + w) // f), max(y // f + 1, (y + h) // f)


def scales_v3(chain, cells) -> tuple[list[list[float]], list[list[dict]]]:
    cand = np.exp(np.linspace(np.log(.2), np.log(8), 600))
    S, info = [], []
    for c in cells:
        x, y, w, h = c['content']
        target = cov(chain[0][y:y + h, x:x + w, 3])
        row, inf = [], []
        for L in range(1, len(chain)):
            x0, y0, x1, y1 = cell_box(c, L)
            al = chain[L][y0:y1, x0:x1, 3]
            errs = np.array([abs(cov(al, s) - target) for s in cand])
            best = errs.min()
            s = float(cand[np.where(errs <= best + 1e-9)[0][0]])  # smallest scale with the minimum error (prefers thin over solid)
            row.append(round(s, 3))
            inf.append({'target': round(target, 4), 'achieved': round(cov(al, s), 4), 'absError': round(float(best), 4),
                        'alphaStd': round(float(al.std() / 255), 4), 'texels': int(al.size)})
        S.append(row); info.append(inf)
    return S, info


def simulate(atlas, cells, scales, cumulative: bool, quantize: bool, levels=6):
    """Mip chain as a runtime would build it. cumulative: level L is box-filtered from the SCALED level L-1 (trimMips in
    src/scene/streaming/trimContract.ts at origin/codex/phase04c c102b0a); otherwise from the unscaled chain (contract v3)."""
    raw = [atlas]; run = [atlas]
    for L in range(1, levels + 1):
        src = run[-1] if cumulative else raw[-1]
        d = g2.box_down(src)
        rawL = g2.box_down(raw[-1]); raw.append(np.round(rawL) if quantize else rawL)
        if quantize:
            d = np.round(d)
        out = (d if cumulative else raw[-1]).copy()
        for c, sc in zip(cells, scales):
            s = sc[L - 1] if sc else 1
            if s == 1:
                continue
            f = 2 ** L; sx, sy, sw, sh = c['slot']
            out[sy // f:(sy + sh) // f, sx // f:(sx + sw) // f, 3] = np.minimum(255, out[sy // f:(sy + sh) // f, sx // f:(sx + sw) // f, 3] * s)
        if quantize:
            out = np.round(out)
        run.append(out)
    return run


def coverage_table(chains: dict, cells) -> dict:
    out = {}
    for c in cells:
        x, y, w, h = c['content']
        row = {}
        for name, ch in chains.items():
            row[name] = [round(cov(ch[0][y:y + h, x:x + w, 3]), 4)] + [round(cov(ch[L][cell_box(c, L)[1]:cell_box(c, L)[3], cell_box(c, L)[0]:cell_box(c, L)[2], 3]), 4) for L in range(1, len(ch))]
        out[c['id']] = row
    return out


def level_distance(c) -> list[float]:
    """Frontal distance (m) at which mip level L starts to be sampled (screen pixel footprint = 2^L texels), FOV 36°, 900 px."""
    x, y, w, h = c['content']
    texel = min(c['moduleM'][0] / w, c['moduleM'][1] / h)
    pix = 2 * np.tan(np.radians(FOV_DEG / 2)) / VIEW_H
    return [round(float(2 ** L * texel / pix), 1) for L in range(0, 7)]


def mask_v3() -> dict:
    atlas, cells, parts = g3.compose()
    v2rec = json.loads((RECORDS / f'{MASK2}.json').read_text(encoding='utf-8'))
    s2 = [c['mipAlphaScale'] for c in v2rec['cells']]
    raw = g3.chain_of(atlas)
    s3, info = scales_v3(raw, cells)
    chains = {
        'unscaled': simulate(atlas, cells, [None] * len(cells), False, True),
        'v2-cumulative (current runtime)': simulate(atlas, cells, s2, True, True),
        'v2-as-designed (unscaled chain)': simulate(atlas, cells, s2, False, True),
        'v3 (0.3, unscaled chain)': simulate(atlas, cells, s3, False, True),
    }
    table = coverage_table(chains, cells)
    # the half-resolution far file: v2 baked scale[0] into far level 0; a runtime that builds far mips with mipAlphaScale[L-1]
    # would apply level-1 scale twice and use the wrong index -> v3 far is the plain box level 1 x s3[0] and its own mips must
    # use scale index L (far level L = near level L+1)
    return {'atlas': atlas, 'cells': cells, 'parts': parts, 's2': s2, 's3': s3, 'info': info, 'table': table, 'chains': chains,
            'distances': {c['id']: level_distance(c) for c in cells}}


def sheet_mask(mv: dict) -> None:
    names = list(mv['chains'].keys())
    tiles = []
    for cid in ('grille-hbar', 'grille-floral', 'rail-castiron', 'rail-vbar'):
        c = next(x for x in mv['cells'] if x['id'] == cid)
        for n in names:
            row = []
            for L in range(0, 7):
                lv = mv['chains'][n][L]
                x0, y0, x1, y1 = cell_box(c, L) if L else (c['content'][0], c['content'][1], c['content'][0] + c['content'][2], c['content'][1] + c['content'][3])
                cut = lv[y0:y1, x0:x1]
                bw = np.where(cut[..., 3:4] >= ALPHA_RUNTIME * 255, 255, 40).repeat(3, -1)
                im = Image.fromarray(u8(bw)).resize((96, 96), Image.NEAREST)
                row.append(im)
            strip = Image.new('RGB', (7 * 100, 96), (24, 26, 30))
            for i, im in enumerate(row):
                strip.paste(im, (i * 100, 0))
            cv = mv['table'][cid][n]
            tiles.append(label(strip, f"{cid} · {n}\nL0–6 通過 alphaTest 0.3 的比例：{', '.join(f'{v * 100:.0f}%' for v in cv)}", 13))
    grid_sheet(tiles, 2).save(OUT / 'mask-v3-coverage.jpg', quality=88)


# ---------------------------------------------------------------- records
def webp(a: np.ndarray, path: Path, alpha: bool) -> dict:
    return g2.save_webp(a, path, alpha)


def card_record(asset, label_, kind, src_path, outputs, cells, layout, usage, review, derived=None, processing=None, known=None, status='ready', extra=None):
    if src_path.suffix == '.json':
        source = {'path': rel(src_path), 'sha256': sha256(src_path), 'size': json.loads(src_path.read_text(encoding='utf-8'))['size'], 'format': 'json'}
    else:
        im = Image.open(src_path)
        source = {'path': rel(src_path), 'sha256': sha256(src_path), 'size': list(im.size), 'format': src_path.suffix[1:], 'alpha': im.mode == 'RGBA'}
    rec = {'$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': asset, 'label': label_, 'kind': kind, 'status': status,
           'provenanceId': f'prov-p04c-{asset}', 'styleProfileId': STYLE, 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
           'source': source}
    if derived:
        rec['derivedFrom'] = derived
    rec['processing'] = processing or []
    rec['outputs'] = outputs
    rec['usage'] = usage
    if layout:
        rec['atlasLayout'] = layout
    if cells is not None:
        rec['cells'] = cells
    rec['review'] = review
    rec['restrictions'] = RESTRICT
    if known:
        rec['knownIssues'] = known
    if extra:
        rec.update(extra)
    return rec


def single_trim(img: np.ndarray, cells_src: list[tuple[str, str, np.ndarray, list, list]], asset: str) -> tuple[list[dict], list[dict]]:
    """Standalone trim of an accepted card (1024² grid 64, maxMip 6): one 512 slot per cell, content ≤ 384 (as v1 trims)."""
    n = len(cells_src)
    size = 1024 if n <= 4 else 2048
    atlas = np.zeros((size, size, 4)); atlas[..., 3] = 255
    cells = []
    for i, (cid, lbl, im, moduleM, extra_tags) in enumerate(cells_src):
        w, h = g2.fit(im.shape[1], im.shape[0])
        r = g2.resize(im, w, h); r[..., 3] = 255
        sx, sy = (i % (size // 512)) * 512, (i // (size // 512)) * 512
        content = g2.place(atlas, r, sx, sy, wrap_u=False)
        cells.append({'id': cid, 'label': lbl, 'slot': [sx, sy, 512, 512], 'content': content, 'moduleM': moduleM, 'tags': extra_tags})
    near = webp(u8(atlas), PUBLIC / asset / 'base-color.webp', False)
    far = webp(u8(g2.box_down(atlas)), PUBLIC / asset / 'base-color-far.webp', False)
    return [{'role': 'near', **near}, {'role': 'far', **far}], cells


def glazing_registration() -> tuple[dict, dict]:
    env = json.loads((ROOT / 'public/assets/environment/manifest.json').read_text(encoding='utf-8'))
    w = env['atlases']['window-atlas']
    src = GLAZING_DIR / 'base-color.webp'
    near = GLAZING_DIR / 'base-color-phase03a-runtime.webp'
    nim = Image.open(near)
    NW, NH = nim.size
    cells = []
    for k, c in w['cells'].items():
        u0, v0, u1, v1 = c['uv']
        x, y, x1, y1 = int(round(u0 * NW)), int(round((1 - v1) * NH)), int(round(u1 * NW)), int(round((1 - v0) * NH))
        sx, sy = (x // 512) * 512, (y // 512) * 512
        cells.append({'id': k, 'label': c['label'], 'slot': [sx, sy, 512, 512], 'content': [x, y, x1 - x, y1 - y], 'tags': ['glazing'],
                      'notes': [f"mode {c['mode']}；Phase 03A 起即在 LOD0 窗洞使用（src/scene/phase04b/building.ts 依窗洞座標確定性選格）"]})
    rec = card_record(GLAZING, '近景窗戶玻璃圖集（Phase 03A，登錄）', 'trim', src,
                      [{'role': 'near', 'path': rel(near), 'sha256': sha256(near), 'size': [NW, NH], 'format': 'webp', 'alpha': False, 'bytes': near.stat().st_size}],
                      cells, {'slotPx': 512, 'paddingPx': w['runtimePadding'], 'paddingMode': 'clamp', 'maxMipLevel': 4, 'mipFilter': 'box',
                              'notes': ['登錄既有素材，不重新處理、不改執行期檔案；padding 16 px（runtime）→ 只保證到 mip 4。']},
                      {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff', 'surfaces': ['phase04b.window glazing (LOD0, one cell per opening)'], 'mipmaps': True},
                      {'visual': 'pass', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes',
                       'notes': ['Phase 03A 起已在正式場景使用（environment manifest status ready）。本紀錄只為了讓 p04-trim-window-framed-v2 可以宣告 derivedFrom；沒有重新驗收或修改原檔。',
                                 f"原始 PNG（sha256 {w['sourceHash']}）不在儲存庫；source 是儲存庫內最早的 {w['sourceSize'][0]}×{w['sourceSize'][1]} WebP。",
                                 '色調偏深藍（貼圖平均 Lab 約 L 55），中景 trim v1 偏亮綠（L 71、a* −9.7）：這是近中景跳動的主因之一（docs/phase-04c-final-assets.md §3）。'],
                       'reviewedBy': REVIEWER, 'reviewedAt': TODAY},
                      processing=[{'step': 'register', 'note': 'existing production asset; no processing'}])
    prov = {'$type': 'AssetProvenance', 'id': f'prov-p04c-{GLAZING}', 'assetKind': 'produced-work',
            'inputs': [{'kind': 'manual', 'id': 'phase03a:environment-manifest/window-atlas', 'license': 'project-owned'}],
            'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
            'attribution': w['source'] + ' (environment manifest). Not a photograph of any real place.',
            'tools': [{'name': 'image generation service (manifest: ChatGPT)', 'version': 'not recorded', 'license': 'proprietary-service', 'kind': 'generative',
                       'outputTerms': 'ChatGPT is an OpenAI service; OpenAI Terms of Use: as between the user and OpenAI the user owns the output, subject to the usage policies; the terms version accepted at generation time was not recorded'}],
            'aiUsed': True, 'aiFields': ['texture'],
            'generation': {'service': 'ChatGPT (public/assets/environment/manifest.json: "User-provided artwork generated with ChatGPT for Saunter")', 'promptStatus': 'missing', 'dateStatus': 'missing',
                           'firstSeen': 'commit 2f543d9 (2026-12-16, project baseline after Phase 04B); Phase 03A asset', 'referenceImages': 'not-recorded',
                           'note': f"License in the manifest: {w['license']}. No prompt, date or C2PA facts are available in the repository; nothing is reconstructed."},
            'createdAt': TODAY, 'createdBy': 'Claude Code (scripts/phase04c/final_assets.py, registration only)', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY}
    return rec, prov


# ---------------------------------------------------------------- main
def main(validate_only: bool) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    metrics = {'generatedBy': 'scripts/phase04c/final_assets.py', 'date': TODAY,
               'sources': {k: {'path': rel(p), 'sha256': sha256(p), 'size': list(Image.open(p).size), 'c2pa': g2.c2pa_facts(p)} for k, p in SRC.items()}}
    # 1. acceptance
    door = door_review(); sheet_door(door); metrics['door'] = door
    bronze, bm = bronze_review(); metrics['bronze'] = bm
    simgs, sm = storefront_review(); metrics['storefront'] = sm
    # 2. window atlas v2
    atlas, wcells, winfo = window_atlas_v2(bronze, {'imgs': simgs, **sm})
    glz = glazing_cells()
    metrics['windowV2'] = {'bleed': bleed_check(wcells, W2_SIZE, W2_MAXL), **winfo, 'glassConsistency': glass_consistency(wcells, atlas, glz)}
    # 3. mask v3
    mv = mask_v3(); sheet_mask(mv)
    metrics['maskV3'] = {'s2': {c['id']: s for c, s in zip(mv['cells'], mv['s2'])}, 's3': {c['id']: s for c, s in zip(mv['cells'], mv['s3'])},
                         'fit': {c['id']: i for c, i in zip(mv['cells'], mv['info'])}, 'coverage': mv['table'], 'levelStartDistanceM': mv['distances']}
    sheets(bronze, bm, simgs, sm, atlas, wcells, glz)
    write_json(OUT / 'metrics.json', metrics)
    print('door', door['verdict']['尺寸'], door['studs']['columns'], door['studs']['rows'])
    print('bronze', bm['frame']['maxDiffPct'], bm['lumaDiffVsV1Pct'], bm['cropSize'])
    print('store', sm['bayWidthsPx'], sm['threeBaysDiffPct'], sm['fixedBaysDiffPct'])
    print('window v2 bleed', metrics['windowV2']['bleed'], 'free blocks', winfo['freeBlocks'], 'retone', winfo['retone'])
    print('glass consistency', metrics['windowV2']['glassConsistency']['meanDeltaE'], metrics['windowV2']['glassConsistency']['maxDeltaE'])
    for cid in ('grille-hbar', 'grille-floral', 'rail-vbar', 'rail-castiron'):
        print(' cov', cid, {k: v for k, v in mv['table'][cid].items()})
    if validate_only:
        return
    publish(door, bronze, bm, simgs, sm, atlas, wcells, winfo, mv, metrics)


def sheets(bronze, bm, simgs, sm, atlas, wcells, glz):
    # bronze
    src = Image.open(SRC[BRONZE]).convert('RGB')
    d = ImageDraw.Draw(src); x0, y0, x1, y1 = bm['frameBox']; d.rectangle((x0, y0, x1 - 1, y1 - 1), outline=(255, 0, 255), width=4)
    t = [label(src.resize((627, 627)), f"原圖 {bm['sourceSize'][0]}² ・ 洋紅＝外框裁切（白底、窗台捨棄）"),
         label(Image.fromarray(u8(bronze[..., :3])).resize((627, int(627 * bronze.shape[0] / bronze.shape[1]))),
               f"裁切 {bm['cropSize'][0]}×{bm['cropSize'][1]} ・ 框寬 {bm['frame']['leftPx']}/{bm['frame']['rightPx']}/{bm['frame']['topPx']}/{bm['frame']['bottomPx']} px（差 {bm['frame']['maxDiffPct']}%）\n亮度對 v1 窗 {bm['lumaDiffVsV1Pct']:+}% ・ 玻璃 Lab {bm['glassLab']}")]
    grid_sheet(t, 2).save(OUT / 'bronze-review.jpg', quality=88)
    # storefront
    src = Image.open(SRC[STORE]).convert('RGB'); d = ImageDraw.Draw(src)
    x0, y0, x1, y1 = sm['frameBox']; d.rectangle((x0, y0, x1 - 1, y1 - 1), outline=(255, 0, 255), width=4)
    for s, e in sm['members']:
        d.rectangle((s, y0, e, y1), outline=(0, 255, 255), width=2)
    bay = Image.fromarray(u8(simgs['sf-bay'][..., :3])); door_ = Image.fromarray(u8(simgs['sf-door'][..., :3]))
    rep = Image.new('RGB', (bay.width * 3 + door_.width, bay.height))
    for i in range(3):
        rep.paste(bay, (i * bay.width, 0))
    rep.paste(door_, (3 * bay.width, 0))
    t = [label(src.resize((724, 543)), f"原圖 ・ 洋紅＝鋁框 ・ 青＝直框（寬 {sm['memberWidthsPx']} px）\n開間 {sm['bayWidthsPx']} px（3 開間差 {sm['threeBaysDiffPct']}%）"),
         label(rep.resize((int(rep.width * 543 / rep.height), 543)), f"模組示範：固定窗開間 ×3＋門開間（{sm['modules']['sf-bay']['moduleM']} m ×3＋{sm['modules']['sf-door']['moduleM']} m）")]
    grid_sheet(t, 1).save(OUT / 'storefront-review.jpg', quality=88)
    # window atlas v2 layout
    im = Image.fromarray(u8(atlas[..., :3])); d = ImageDraw.Draw(im); f = font(14)
    for c in wcells:
        x, y, w, h = c['slot']; d.rectangle((x, y, x + w - 1, y + h - 1), outline=(255, 0, 255), width=2)
        d.text((x + 4, y + 2), c['id'], fill=(255, 255, 0), font=f)
    label(im.resize((1024, 1024)), 'p04-trim-window-framed-v2：2048²、網格 32、maxMip 5；大格 384 px（LOD0 可用）、小格 192 px（LOD1）').save(OUT / 'window-v2-layout.jpg', quality=88)
    # glass: v1 vs re-toned vs variants, next to the near glazing cell x K
    win_src = g2.rgba(INCOMING / f'{WIN1}.png')
    wc, wimgs, _ = g2.process_windows(win_src)
    tiles = []
    v1 = wimgs['alu-slider']
    tiles.append(label(Image.fromarray(u8(v1[..., :3])).resize((300, 266)), f"v1 alu-slider 玻璃 Lab {lab_mean(v1, glass_mask(v1) > .5)}", 13))
    base = next(c for c in wcells if c['id'] == 'alu-slider')
    x, y, w, h = base['content']; b = atlas[y:y + h, x:x + w]
    tiles.append(label(Image.fromarray(u8(b[..., :3])).resize((300, 266)), f"v2 基本格（去藍綠、對齊近景）Lab {lab_mean(b, glass_mask(b) > .5)}", 13))
    for gname in [g for g in GLAZING_ORDER if g != BASE_EQUIV]:
        c = next(cc for cc in wcells if cc['id'] == f'alu-slider--{gname}')
        x, y, w, h = c['content']; vv = atlas[y:y + h, x:x + w]
        nearv = Image.fromarray(u8(srgb(np.clip(lin(glz[gname]) * K_GLASS, 0, 1)))).resize((140, 266))
        pair = Image.new('RGB', (450, 266), (24, 26, 30)); pair.paste(nearv, (0, 0)); pair.paste(Image.fromarray(u8(vv[..., :3])).resize((300, 266)), (150, 0))
        tiles.append(label(pair, f"{gname}：左＝近景玻璃×{K_GLASS}，右＝中景 v2 格", 13))
    grid_sheet(tiles, 3).save(OUT / 'window-v2-glass.jpg', quality=88)


def publish(door, bronze, bm, simgs, sm, atlas, wcells, winfo, mv, metrics):
    # --- door v3: needs regeneration, nothing published
    pd = provenance_card(DOOR, SRC[DOOR], '3.1', 'Rejected for size in the 04C final closeout; not published.')
    write_json(PROV / f'prov-p04c-{DOOR}.json', pd)
    v = door['verdict']
    rec = card_record(DOOR, '廟門門板 v3（紅木門＋門釘）', 'card', SRC[DOOR], [], None, None,
                      {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff', 'surfaces': ['temple.front-door (pending)'], 'mipmaps': True, 'worldSizeM': [2.1, 3.0]},
                      {'visual': 'pass-with-notes', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes',
                       'notes': [f'{k}：{val}' for k, val in v.items()] + [
                           f"密度：當雙扇貼圖用於主門 2.1 m 為 {door['pxPerMAsPair']['main']} px/m、側門 1.3 m 為 {door['pxPerMAsPair']['side']} px/m；規格單扇 1024 px／1.2 m＝{door['specDensityPxPerM']} px/m。",
                           '映射（預覽、未發佈）：雙扇可整組用在門洞；主門 2.1×3.0 m 刪 3 列門釘、側門 1.3×2.5 m 不刪列，水平拉伸都在 ±5% 內；從中縫切開即為單扇。見 artifacts/phase04c/04c-final/door-v3-review.jpg。'],
                       'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')}, 'previews': [rel(OUT / 'door-v3-review.jpg')]},
                      status='needs-regeneration', known=['不發佈到 public/。廟門維持 temple.ts 的幾何素面門＋門釘。'],
                      extra={'regeneration': {'reasons': [v['尺寸'], v['版面'],
                                                          'ChatGPT 目前每張約 1.57 MP（1:2 時 887×1774），1:2 單扇無法達到 1024×2048；改用「單扇 1:2」時寬 887 px／1.05 m＝845 px/m，接近規格原意（853 px/m）。是否以密度取代尺寸門檻，需使用者確認，本次沒有改門檻。'],
                                              'prompt': spec_blocks('3.1')[0], 'negative': spec_blocks('3.1')[1], 'size': [1024, 2048]}})
    write_json(RECORDS / f'{DOOR}.json', rec)
    # --- bronze window trim
    outs, cells = single_trim(bronze, [('bronze-4pane', '古銅色四分格窗', bronze, bm['moduleM'], ['detached', 'townhouse', 'large-block'])], BRONZE)
    cells[0]['sourceBox'] = bm['frameBox']; cells[0]['measured'] = {k: bm[k] for k in ('frame', 'glassLab', 'meanLuma', 'lumaDiffVsV1Pct', 'cropSize', 'whiteMarginPx', 'sillRowsRemoved')}
    write_json(PROV / f'prov-p04c-{BRONZE}.json', provenance_card(BRONZE, SRC[BRONZE], '3.2', 'The incoming file is named p04-card-window-bronze-v1.png (project owner); the record uses the spec id.'))
    write_json(RECORDS / f'{BRONZE}.json', card_record(
        BRONZE, '古銅色四分格窗 trim', 'trim', SRC[BRONZE], outs, cells,
        {'slotPx': 512, 'paddingPx': 64, 'paddingMode': 'clamp', 'maxMipLevel': 6, 'mipFilter': 'box'},
        {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff', 'surfaces': ['window (LOD0 card and LOD1) of detached / townhouse / large-block, optional type'], 'mipmaps': True, 'anisotropy': 4},
        {'visual': 'pass-with-notes', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass',
         'notes': [f'{k}：{val}' for k, val in bm['verdict'].items()] + ['原始檔名 p04-card-window-bronze-v1.png（使用者命名），紀錄使用規格 ID p04-trim-window-bronze-v1。'],
         'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')}, 'previews': [rel(OUT / 'bronze-review.jpg')]},
        processing=[{'step': 'core-crop', 'params': {'box': bm['frameBox'], 'rule': 'bronze-frame profile > 60 % of the row / column'}, 'note': 'drops the white background and the stone sill (separate, below the frame)'},
                    {'step': 'atlas-pack', 'params': {'size': [1024, 1024], 'slotPx': 512, 'contentFitPx': 384}}, {'step': 'encode', 'params': {'format': 'webp', 'quality': 90}}],
        known=['玻璃是壓花霧面玻璃（原畫），與規格「映天空的透明玻璃」不同；作為窗型變化保留。', '主要使用方式是 p04-trim-window-framed-v2 的 bronze-4pane 格；本 trim 只作獨立備用。']))
    # --- storefront trim
    cs = [(k, lbl, simgs[k], sm['modules'][k]['moduleM'], tags) for k, lbl, tags in (('sf-bay', '固定窗開間（可重複）', ['storefront', 'repeat']), ('sf-door', '玻璃門開間（端部）', ['storefront', 'end']))]
    outs, cells = single_trim(None, cs, STORE)
    for c in cells:
        mm = sm['modules'][c['id']]; c['sourceBox'] = [mm['box'][0], mm['box'][1], mm['box'][2], mm['box'][3]]; c['measured'] = {k: mm[k] for k in ('size', 'edgeMembersPx', 'edgeMemberDiffPct')}
    write_json(PROV / f'prov-p04c-{STORE}.json', provenance_card(STORE, SRC[STORE], '3.3', 'The incoming file is named p04-card-glass-storefront-v1.png (project owner); the record uses the spec id. Awning, wall, meter, pipe and pavement of the picture are discarded.'))
    write_json(RECORDS / f'{STORE}.json', card_record(
        STORE, '玻璃店面模組 trim（固定窗開間＋玻璃門開間）', 'trim', SRC[STORE], outs, cells,
        {'slotPx': 512, 'paddingPx': 64, 'paddingMode': 'clamp', 'maxMipLevel': 6, 'mipFilter': 'box'},
        {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff', 'surfaces': ['shophouse ground floor glazing, LOD1 (n × sf-bay + 1 × sf-door)'], 'mipmaps': True, 'anisotropy': 4},
        {'visual': 'pass-with-notes', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass',
         'notes': [f'{k}：{val}' for k, val in sm['verdict'].items()] + ['原始檔名 p04-card-glass-storefront-v1.png（使用者命名），紀錄使用規格 ID p04-trim-storefront-glass-v1。'],
         'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')}, 'previews': [rel(OUT / 'storefront-review.jpg')]},
        processing=[{'step': 'frame-crop', 'params': {'frame': list(STORE_FRAME), 'modules': {k: v['box'] for k, v in sm['modules'].items()}},
                     'note': 'modules cut at the centres of the frame members (half members at both edges, so repeated bays show whole members); everything outside the aluminium frame is discarded'},
                    {'step': 'atlas-pack', 'params': {'size': [1024, 1024], 'slotPx': 512, 'contentFitPx': 384}}, {'step': 'encode', 'params': {'format': 'webp', 'quality': 90}}],
        known=['不符合「3 個等寬開間」（門開間窄 17%）：門開間只作端部模組，不重複。', '固定窗下方是粉紅磁磚矮牆，不是灰色踢腳板。', f"解析度 {sm['pxPerM']} px/m，只建議 LOD1；LOD0 維持現行 shop-glazing 幾何。"]))
    # --- glazing registration
    grec, gprov = glazing_registration()
    write_json(RECORDS / f'{GLAZING}.json', grec); write_json(PROV / f'prov-p04c-{GLAZING}.json', gprov)
    # --- window atlas v2
    near = webp(u8(atlas), PUBLIC / WIN2 / 'base-color.webp', False)
    far = webp(u8(g2.box_down(atlas)), PUBLIC / WIN2 / 'base-color-far.webp', False)
    layout_file = TEXDIR / f'{WIN2}.layout.json'
    ins = [WIN1, IRON1, BRONZE, STORE, GLAZING]
    write_json(layout_file, {'schemaVersion': 1, 'id': f'{WIN2}.layout', 'generatedBy': 'scripts/phase04c/final_assets.py', 'size': [W2_SIZE, W2_SIZE], 'gridPx': W2_GRID,
                             'note': 'Composition record of a derived atlas (no single source image).',
                             'inputs': [{'assetId': a, 'record': rel(RECORDS / f'{a}.json')} for a in ins],
                             'slots': [{'id': c['id'], 'slot': c['slot'], 'content': c['content'], 'sizeClass': c['sizeClass'], 'derivedFrom': c['derivedFrom']} for c in wcells]})
    rc = []
    for c in wcells:
        e = {'id': c['id'], 'label': c['label'], 'slot': c['slot'], 'content': c['content'], 'moduleM': c['moduleM'], 'derivedFrom': c['derivedFrom'], 'tags': c['tags']}
        notes = []
        if c.get('v1Id'): notes.append(f"v1 同 ID（{c['v1Id']}）：UV 以本紀錄為準，不能由 v1 換算；玻璃已去藍綠（retone gains {winfo['retone']['gains']}）")
        if c.get('glazing'): notes.append(f"近景玻璃 {c['glazing']} ×{K_GLASS}（線性）烘入；同一窗洞近景選到 {c['glazing']} 時，中景用本格")
        notes.append({'big': '384 px 內容：LOD0 卡片與 LOD1', 'small': '192 px 內容：只用於 LOD1（≥ 40 m）', 'tall': '384×666 px 內容：LOD1（LOD0 可用但密度 241 px/m）'}[c['sizeClass']])
        e['notes'] = notes
        rc.append(e)
    rec = card_record(WIN2, '有框窗戶圖集 v2（去藍綠＋近景玻璃變體＋古銅窗＋玻璃店面）', 'atlas', layout_file,
                      [{'role': 'near', **near}, {'role': 'far', **far}], rc,
                      {'slotPx': BLOCK, 'paddingPx': W2_PAD, 'paddingMode': 'clamp', 'maxMipLevel': W2_MAXL, 'slotRule': 'grid', 'gridPx': W2_GRID, 'mipFilter': 'box',
                       'notes': [f'slots on a {W2_GRID} px grid (= 2^{W2_MAXL}); small 256² (content 192), big 512² (content 384), tall 512×768; padding ≥ {W2_PAD} px (clamp)',
                                 f"bleed proof: max foreign weight {metrics['windowV2']['bleed']['maxForeignWeight']} at levels 1..{W2_MAXL}", 'runtime must cap the chain at level 5']},
                      {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                       'surfaces': ['window batch (LOD1 framed windows; replaces p04-trim-window-framed-v1 in the same batch)', 'LOD0 card for wood-4pane, louvre, bronze-4pane', 'shophouse ground-floor storefront (LOD1)'],
                       'mipmaps': True, 'anisotropy': 4,
                       'notes': ['同一個不透明 window 批次，不增加 draw call；GPU 大小與 v1 相同（2048²）。', f'近景（LOD0）玻璃材質請乘 {K_GLASS}（線性 color），與中景變體格一致。']},
                      {'visual': 'pass', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass', 'minification': 'pass' if metrics['windowV2']['bleed']['pass'] else 'fail',
                       'notes': [f"去藍綠：v1 玻璃 Lab {winfo['retone']['v1GlassLab']} → 目標 {winfo['retone']['targetLab']}（近景玻璃平均 × {K_GLASS}）",
                                 f"近景／中景同變體玻璃色差（貼圖空間 ΔE）：平均 {metrics['windowV2']['glassConsistency']['meanDeltaE']}，最大 {metrics['windowV2']['glassConsistency']['maxDeltaE']}",
                                 'LOD1 小格解析度由 v1 的 384 降為 192 px（在 40 m 時 1.2 m 窗約 42 畫面 px，仍有 4.6 倍）。'],
                       'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')},
                       'previews': [rel(OUT / n) for n in ('window-v2-layout.jpg', 'window-v2-glass.jpg')]},
                      derived=ins,
                      processing=[{'step': 'rebuild-inputs', 'note': 'window and ironwork rebuilt from their incoming originals with the G2 steps (first-generation encode)'},
                                  {'step': 'retone-glass', 'params': {'gains': winfo['retone']['gains'], 'space': 'linear sRGB', 'mask': 'cool light pixels, panes filled, handles and grilles excluded'}},
                                  {'step': 'glazing-variants', 'params': {'kGlass': K_GLASS, 'variants': [g for g in GLAZING_ORDER if g != BASE_EQUIV], 'types': ['alu-slider', 'alu-slider-transom', 'alu-slider-vbar']}},
                                  {'step': 'atlas-pack', 'params': {'size': [W2_SIZE, W2_SIZE], 'gridPx': W2_GRID, 'blocks': BLOCK, 'padding': W2_PAD}},
                                  {'step': 'encode', 'params': {'format': 'webp', 'quality': 90, 'alpha': False}}],
                      known=['LOD1 小格解析度減半（192 px）；LOD0 若要用小格的窗型，請用 v1。', 'alu-slider-hbar、其他窗型的鐵窗版沒有近景玻璃變體，沿用基本格。'])
    write_json(RECORDS / f'{WIN2}.json', rec)
    write_json(PROV / f'prov-p04c-{WIN2}.json', {
        '$type': 'AssetProvenance', 'id': f'prov-p04c-{WIN2}', 'assetKind': 'produced-work',
        'inputs': [{'kind': 'model-output', 'id': f'texture:{a} (accepted TextureAsset)', 'license': 'project-owned'} for a in ins],
        'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
        'attribution': 'Deterministic composite of accepted AI-generated textures (see derivedFrom). Not a photograph of any real place.',
        'tools': [{'name': 'saunter-phase04c-final-assets', 'version': 'scripts/phase04c/final_assets.py', 'license': 'project-owned', 'kind': 'deterministic'}],
        'aiUsed': True, 'aiFields': ['texture'],
        'generation': {'service': 'none (composite); generation facts of each input are in its own provenance record', 'promptStatus': 'requested-spec-only',
                       'requestedPrompt': 'not applicable: no new image was generated', 'dateStatus': 'missing', 'referenceImages': 'none'},
        'createdAt': TODAY, 'createdBy': 'Claude Code (scripts/phase04c/final_assets.py)', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY})
    # --- mask v3
    atlas_m, cells_m = mv['atlas'], mv['cells']
    nearm = webp(g3.u8(atlas_m), PUBLIC / MASK3 / 'base-color.webp', True)
    farm_a = g2.box_down(atlas_m)
    for c, sc in zip(cells_m, mv['s3']):
        x, y, w, h = c['slot']; farm_a[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] = np.minimum(255, farm_a[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] * sc[0])
    farm = webp(g3.u8(farm_a), PUBLIC / MASK3 / 'base-color-far.webp', True)
    v2rec = json.loads((RECORDS / f'{MASK2}.json').read_text(encoding='utf-8'))
    m3 = json.loads(json.dumps(v2rec))
    m3['assetId'] = MASK3; m3['provenanceId'] = f'prov-p04c-{MASK3}'
    m3['label'] = '第三版 LOD 遮罩圖集（v2 同一張圖；覆蓋率倍率改以 alphaTest 0.3 與未縮放的 mip 鏈定義）'
    m3['derivedFrom'] = [MASK2]
    m3['outputs'] = [{'role': 'near', **nearm}, {'role': 'far', **farm}]
    for c, sc, inf in zip(m3['cells'], mv['s3'], mv['info']):
        c['mipAlphaScale'] = sc
        c['measured'] = {**c.get('measured', {}), 'coverageFitV3': inf, 'levelStartDistanceM': mv['distances'][c['id']]}
    m3['processing'] = [{'step': 'reuse-level0', 'note': f'level 0 rebuilt with g3_atlas.compose() (identical content to {MASK2})'},
                        {'step': 'coverage-mips', 'params': {'alphaTest': ALPHA_RUNTIME, 'chain': 'unscaled box chain', 'scaleRange': [0.2, 8], 'levels': 6},
                         'note': 'scale per cell and level minimises |coverage(raw level L × s) − coverage(level 0)| at alphaTest 0.3; ties take the smallest scale (thin rather than solid). Level L of the runtime chain must be box-filtered from the UNSCALED level L−1.'},
                        {'step': 'far', 'note': 'far = unscaled box level 1 with alpha × mipAlphaScale[0]; when far is the base texture, far level k uses mipAlphaScale[k] on the unscaled far chain'}]
    m3['usage']['notes'] = ['與 v2 相同：一個材質、一個批次（ironwork、ridge、beam）。',
                            '必須上傳第 0–6 級：第 L 級 = 對「未縮放」的第 L−1 級做 premultiplied box，再把 alpha 乘 mipAlphaScale[L−1]（只作用於輸出，不回寫到鏈）。',
                            '不可用縮放後的上一級再縮放（v2 執行期的累乘使 grille-hbar 第 5–6 級達 100%）。']
    m3['review'] = {**v2rec['review'], 'notes': [f"{cid}：覆蓋率（L0–6，alphaTest 0.3）v2 累乘 {mv['table'][cid]['v2-cumulative (current runtime)']} → v3 {mv['table'][cid]['v3 (0.3, unscaled chain)']}" for cid in ('grille-hbar', 'grille-floral', 'rail-vbar', 'rail-castiron', 'rail-breezeblock')],
                    'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')}, 'previews': [rel(OUT / 'mask-v3-coverage.jpg')]}
    m3['knownIssues'] = v2rec['knownIssues'] + ['無法以單一倍率維持覆蓋率的級數（每格 alpha 幾乎均勻）見 cells[].measured.coverageFitV3.absError；鐵窗在那些距離改用窗戶 trim 的鐵窗合成格（不透明）。']
    write_json(RECORDS / f'{MASK3}.json', m3)
    p2 = json.loads((PROV / f'prov-p04c-{MASK2}.json').read_text(encoding='utf-8'))
    p3 = {**p2, 'id': f'prov-p04c-{MASK3}', 'inputs': [{'kind': 'model-output', 'id': f'texture:{MASK2} (accepted TextureAsset; level 0 rebuilt identically)', 'license': 'project-owned'}],
          'tools': [{'name': 'saunter-phase04c-final-assets', 'version': 'scripts/phase04c/final_assets.py', 'license': 'project-owned', 'kind': 'deterministic'}],
          'createdBy': 'Claude Code (scripts/phase04c/final_assets.py)', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
          'notes': ['No new AI generation; only the mip coverage scales and the far file differ from v2.']}
    write_json(PROV / f'prov-p04c-{MASK3}.json', p3)
    contract_v3(wcells, rec, m3, mv, winfo)
    print('published', near['bytes'], far['bytes'], nearm['bytes'], farm['bytes'])


def contract_v3(wcells, wrec, m3, mv, winfo):
    c2 = json.loads((TEXDIR / 'lod-trim-contract-v2.json').read_text(encoding='utf-8'))
    v1rec = json.loads((RECORDS / f'{WIN1}.json').read_text(encoding='utf-8'))
    uv = lambda c, size: [round(c['content'][0] / size, 6), round(1 - (c['content'][1] + c['content'][3]) / size, 6), round((c['content'][0] + c['content'][2]) / size, 6), round(1 - c['content'][1] / size, 6)]
    mask = json.loads(json.dumps(c2['atlases']['mask']))
    mask.update({'assetId': MASK3, 'provenanceId': f'prov-p04c-{MASK3}', 'near': m3['outputs'][0]['path'], 'far': m3['outputs'][1]['path']})
    for c, sc in zip(mask['cells'], mv['s3']):
        c['mipAlphaScale'] = sc
    mask['mips'] = {'maxLevel': 6, 'generateMipmaps': False,
                    'filter': 'raw[0] = level 0; raw[L] = premultipliedBox(raw[L-1]) (UNSCALED); upload[L] = raw[L] with alpha × mipAlphaScale[L-1] per cell slot, clamped to 255. Never derive raw[L] from upload[L-1].',
                    'checkVector': {c['id']: mv['table'][c['id']]['v3 (0.3, unscaled chain)'] for c in mv['cells']},
                    'checkVectorNote': 'expected share of content texels with alpha ≥ 0.3 at levels 0..6 (uint8 rounding per level); a GPU / ImageData readback should match within 0.01'}
    win = {'assetId': WIN2, 'provenanceId': f'prov-p04c-{WIN2}', 'near': wrec['outputs'][0]['path'], 'far': wrec['outputs'][1]['path'],
           'size': [W2_SIZE, W2_SIZE], 'farSize': [W2_SIZE // 2, W2_SIZE // 2], 'renderState': 'opaque',
           'material': c2['atlases']['window']['material'] | {'sharesBatchWith': 'window (same batch as v1; replace the map)'},
           'mips': {'maxLevel': W2_MAXL, 'filter': 'box', 'generateMipmaps': 'false + uploaded chain 0..5 (or TEXTURE_MAX_LEVEL 5)'},
           'placement': c2['atlases']['window']['placement'],
           'cells': [{k: v for k, v in {'id': c['id'], 'label': c['label'], 'uv': uv(c, W2_SIZE), 'contentPx': c['content'], 'slotPx': c['slot'], 'moduleM': c['moduleM'], 'tags': c['tags'],
                                         'glazing': c.get('glazing'), 'variantOf': c.get('variantOf'), 'lod': {'big': 'LOD0+LOD1', 'small': 'LOD1', 'tall': 'LOD1'}[c['sizeClass']]}.items() if v is not None} for c in wcells],
           'migrationFromV1': {c['id']: {'v1uv': next(x for x in c2['atlases']['window']['cells'] if x['id'] == c['id'])['uv'], 'v2uv': uv(next(w for w in wcells if w['id'] == c['id']), W2_SIZE)}
                               for c in v1rec['cells'] if any(w['id'] == c['id'] for w in wcells)},
           'glazingRule': {
               'near': 'unchanged LOD0 selection: cell = glazingCells[|round(a.x*7 + a.y*13 + mid*5 + b*3) + i| % 8] (src/scene/phase04b/building.ts)',
               'nearMaterial': f'multiply the LOD0 glazing material colour by {K_GLASS} (linear) so it matches the baked LOD1 variants',
               'mid': 'for the same opening: id = `${type}--${nearGlazing}` if that cell exists (alu-slider, alu-slider-transom, alu-slider-vbar); else the base cell of the type (glass re-toned to the near mean)',
               'baseEquivalent': BASE_EQUIV, 'order': GLAZING_ORDER,
               'seed': 'no random choice: both LODs use the opening geometry only, so the same building always shows the same glass'},
           'retone': winfo['retone']}
    doc = {**c2, 'id': 'lod-trim-contract-v3', 'status': 'proposal (04C final closeout); not loaded by the site; Codex decides the runtime path. v2 stays valid.',
           'generatedBy': 'scripts/phase04c/final_assets.py',
           'supersedes': {'lod-trim-contract-v2.atlases.mask': f'atlases.mask ({MASK3}: same pixels and UVs as v2; new mipAlphaScale and non-cumulative mip semantics)',
                          'lod-trim-contract-v2.atlases.window': f'atlases.window ({WIN2}: new UVs for every v1 id, see migrationFromV1)'},
           'docs': ['docs/phase-04c-final-assets.md'] + c2['docs'],
           'atlases': {'mask': mask, 'window': win},
           'memory': {'maskNearGpuMiB': 21.33, 'maskFarGpuMiB': 5.33, 'windowNearGpuMiB': round(W2_SIZE * W2_SIZE * 4 * 4 / 3 / 2 ** 20, 2), 'windowFarGpuMiB': round(W2_SIZE * W2_SIZE / 4 * 4 * 4 / 3 / 2 ** 20, 2),
                      'note': 'same sizes as v2 / v1: switching changes no GPU memory and no draw call'},
           'grilleLod': {'rule': 'window grilles (grille-vbar / grille-hbar / grille-floral over a window): at LOD1 use the opaque window-trim composite cells (-vbar / -hbar); mask grille cards only where no composite exists, and not beyond the distance where their coverage fit fails (cells[].levelStartDistanceM with absError > 0.1)',
                         'levelStartDistanceM': mv['distances']},
           'fallback': c2['fallback'] | {'noWindowV2': 'keep p04-trim-window-framed-v1 with its own UVs (do not mix v1 UVs with the v2 texture)', 'noMaskV3': 'v2 with the corrected (non-cumulative) chain; never the cumulative chain',
                                         'noMsaa': f'alphaTest {ALPHA_RUNTIME} (runtime value) + mipAlphaScale of this contract; no alphaToCoverage. The v3 scales are calibrated for alphaTest {ALPHA_RUNTIME} only: a different alphaTest needs new scales (scripts/phase04c/final_assets.py scales_v3)'}}
    write_json(CONTRACT3, doc)


if __name__ == '__main__':
    main('--validate' in sys.argv)
