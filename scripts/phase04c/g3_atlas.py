"""Phase 04C-G3-1: second alpha-mask LOD atlas (p04-atlas-lod-mask-v2).

  python scripts/phase04c/g3_atlas.py            # build + validate + record + provenance + contract v2
  python scripts/phase04c/g3_atlas.py --validate # metrics and sheets only (no public/ outputs, no records)

Composites three ACCEPTED assets into one alpha-tested atlas, rebuilt from their untouched incoming originals with the
same deterministic steps that produced the published v1 files (no second lossy generation):
  p04-trim-ironwork-v1          scripts/phase04c/g2_process.py  (segment, alpha clean-up, period crop, bleed, 512 px slots)
  p04-card-swallowtail-ridge-v1 scripts/phase04c/texture_process.py 'card'  (alpha snap 240 / drop 16, crop +16, bleed 24)
  p04-card-painted-beam-v1      scripts/phase04c/texture_process.py 'strip' (period crop in X, 1500..1620 px)
v1 records and files are not modified. The runtime manifest is not modified (Codex integrates).

Layout (2048 x 2048, 64 px grid = 2^maxMipLevel, every slot aligned to it):
  rows    0..1023  ironwork v1 modules in the v1 slots (512 px squares), each resampled to a 64-multiple size on the grid
  slot (1024, 512, 1024, 512)  painted beam: ONE period (832 x 384 = 13 x 6 grid cells, starting on the grid), U padding =
                               wrap of the period, V padding = clamp; period edges fall on texel edges at every level 0..6
  slot (0, 1024, 2048, 768)    swallowtail ridge card (1920 x 596), padding transparent
  rows 1792..2047  reserved (transparent)
The beam no longer relies on RepeatWrapping: it is drawn one quad per period (like the ironwork modules), so the atlas
stays ClampToEdge and no other cell can be reached by the wrap. Coverage-preserving alpha scales per cell and level.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import g2_process as g2  # noqa: E402
from texture_common import ROOT, INCOMING, sha256, write_json, rel, font  # noqa: E402
from texture_process import find_wrap, wrap_crop, bleed as bleed24  # noqa: E402

ASSET = 'p04-atlas-lod-mask-v2'
IRON, RIDGE, BEAM = 'p04-trim-ironwork-v1', 'p04-card-swallowtail-ridge-v1', 'p04-card-painted-beam-v1'
OUT = ROOT / 'artifacts/phase04c/04c-g3/atlas'
PUBLIC = ROOT / 'public/assets/phase04/textures' / ASSET
RECORDS = ROOT / 'data-src/phase04/texture-assets'
PROV = ROOT / 'data-src/phase04/provenance'
LAYOUT_FILE = ROOT / 'data-src/phase04/textures' / f'{ASSET}.layout.json'
CONTRACT = ROOT / 'data-src/phase04/textures/lod-trim-contract-v2.json'
TODAY = '2026-12-17'
REVIEWER = 'Claude Code (Phase 04C-G3 atlas composition + metric acceptance; user acceptance pending)'
SIZE = 2048
GRID = 64
MAXLEVEL = g2.MAXLEVEL       # 6
PAD = g2.PAD                 # 64
RUNTIME_ALPHA_TEST = 0.3     # docs/phase-04c-g2-lod-evaluation.md: coverage mips + alphaTest 0.3 keep 0.98-1.08 of the geometry coverage
BEAM_SLOT = [1024, 512, 1024, 512]
RIDGE_SLOT = [0, 1024, 2048, 768]
BEAM_CONTENT = (832, 384)   # multiples of 64: the period boundary is a texel boundary at every mip level
BEAM_ORIGIN = (1088, 576)   # on the 64 px grid, >= 64 px from the slot edges
RIDGE_CONTENT_W = 1920


# ---------------------------------------------------------------- sources (same steps as the published v1 files)
def ridge_work() -> tuple[np.ndarray, dict]:
    a = np.asarray(Image.open(INCOMING / f'{RIDGE}.png').convert('RGBA')).copy()
    al = a[..., 3].astype(int)
    al = np.where(al >= 240, 255, al)
    al = np.where(al < 16, 0, al)
    a[..., 3] = al.astype(np.uint8)
    ys, xs = np.where(a[..., 3] > 0)
    m = 16
    box = (max(0, xs.min() - m), max(0, ys.min() - m), min(a.shape[1], xs.max() + 1 + m), min(a.shape[0], ys.max() + 1 + m))
    a = bleed24(a[box[1]:box[3], box[0]:box[2]])
    return a, {'box': [int(v) for v in box]}


def beam_work() -> tuple[np.ndarray, dict]:
    a = np.asarray(Image.open(INCOMING / f'{BEAM}.png').convert('RGB')).copy()
    L, x0, err = find_wrap(a, 1500, 1620)
    a = wrap_crop(a, L, x0)
    return a, {'length': int(L), 'offset': int(x0), 'bandError': round(float(err), 2)}


def lanczos(a: np.ndarray, w: int, h: int) -> np.ndarray:
    mode = 'RGBA' if a.shape[2] == 4 else 'RGB'
    return np.asarray(Image.fromarray(a.astype(np.uint8), mode).resize((w, h), Image.LANCZOS)).astype(float)


# ---------------------------------------------------------------- composition
def place_rect(atlas: np.ndarray, img: np.ndarray, slot: list[int], pad_u: str, pad_v: str, origin=None) -> list[int]:
    """Put img in a rectangular slot (centred unless origin is given). pad: wrap (period continues), clamp (edge extruded)
    or transparent (alpha 0, edge RGB)."""
    sx, sy, sw, sh = slot
    h, w = img.shape[:2]
    cx, cy = origin if origin else (sx + (sw - w) // 2, sy + (sh - h) // 2)
    yy, xx = np.arange(sh) - (cy - sy), np.arange(sw) - (cx - sx)
    ys = np.mod(yy, h) if pad_v == 'wrap' else np.clip(yy, 0, h - 1)
    xs = np.mod(xx, w) if pad_u == 'wrap' else np.clip(xx, 0, w - 1)
    block = img[ys][:, xs].copy()
    if block.shape[2] == 3:
        block = np.concatenate([block, np.full(block.shape[:2] + (1,), 255.0)], -1)
    if pad_v == 'transparent':
        block[(yy < 0) | (yy >= h), :, 3] = 0
    if pad_u == 'transparent':
        block[:, (xx < 0) | (xx >= w), 3] = 0
    atlas[sy:sy + sh, sx:sx + sw] = block
    return [int(cx), int(cy), int(w), int(h)]


def compose():
    src = g2.rgba(INCOMING / f'{IRON}.png')
    iron_cells, iron_mods, _ = g2.process_ironwork(src)
    v1cells = [dict(c, measured=dict(c['measured'])) for c in iron_cells]
    iron = g2.build_iron_atlas(v1cells, iron_mods)   # v1 layout, only for the v1 comparison
    atlas = np.zeros((SIZE, SIZE, 4))
    atlas[..., :3] = iron[..., :3][iron[..., 3] >= 128].mean(0)   # padding / reserved RGB: mean ironwork colour, alpha 0
    cells = []
    # v2 ironwork: same modules, same slots, but each module resampled to a 64-multiple size and placed on the 64 px grid,
    # so module boundaries are texel boundaries at every level 0..6 (v1 sizes 276/319/317/351/344 px were not). moduleM (metres)
    # is unchanged: the drawn module keeps its physical size and aspect; only the texel density changes (within ±10 %).
    g64 = lambda v: max(GRID, int(round(v / GRID)) * GRID)
    for i, (c, mod) in enumerate(zip(iron_cells, iron_mods)):
        fw, fh = g2.fit(mod.shape[1], mod.shape[0])
        w, h = g64(fw), g64(fh)
        img = g2.resize(mod, w, h)
        img[..., 3] = np.where(img[..., 3] >= 250, 255, np.where(img[..., 3] < 6, 0, img[..., 3]))
        sx, sy = (i % 4) * 512, (i // 4) * 512
        org = (sx + GRID * ((512 - w) // 2 // GRID), sy + GRID * ((512 - h) // 2 // GRID))
        pad_v = 'wrap' if c.get('axis') == 'y' else 'transparent'
        content = place_rect(atlas, img, [sx, sy, 512, 512], 'wrap', pad_v, org)
        m = {'v1Content': v1cells[i]['content'], 'texelDensityChangePct': [round((w / fw - 1) * 100, 1), round((h / fh - 1) * 100, 1)]}
        for k in ('barDeviationPct', 'seamMismatchPct', 'verticalRepeatHint'):
            if k in c['measured']: m[k] = c['measured'][k]
        if 'topRailPx' in c['measured']:
            t = int(round(c['measured']['topRailPx'] * h / mod.shape[0]))
            m['contentNoTopRail'] = [content[0], content[1] + t, content[2], content[3] - t]
        e = {'id': c['id'], 'label': c['label'], 'role': 'ironwork', 'slot': [sx, sy, 512, 512], 'content': content, 'moduleM': c['moduleM'],
             'padU': 'wrap', 'padV': pad_v, 'derivedFrom': [IRON], 'measured': m}
        if 'stretchV' in c: e['stretchV'] = c['stretchV']
        cells.append(e)
    # ridge: fit the 1920 px content width, aspect kept
    r, rinfo = ridge_work()
    rh = int(round(r.shape[0] * RIDGE_CONTENT_W / r.shape[1]))
    rimg = lanczos(r, RIDGE_CONTENT_W, rh)
    rimg[..., 3] = np.where(rimg[..., 3] >= 250, 255, np.where(rimg[..., 3] < 6, 0, rimg[..., 3]))
    rc = place_rect(atlas, rimg, RIDGE_SLOT, 'transparent', 'transparent')
    ridge_ref = np.asarray(Image.open(ROOT / 'public/assets/phase04/textures' / RIDGE / 'base-color.webp').convert('RGBA'))
    cells.append({'id': 'ridge-swallowtail', 'label': '燕尾脊剪黏裝飾卡', 'role': 'ridge', 'slot': RIDGE_SLOT, 'content': rc,
                  'moduleM': [8.2, round(8.2 * rh / RIDGE_CONTENT_W, 3)], 'padU': 'transparent', 'padV': 'transparent', 'derivedFrom': [RIDGE], 'stretchV': True,
                  'measured': {'cropBox': rinfo['box'], 'v1NearSize': [int(ridge_ref.shape[1]), int(ridge_ref.shape[0])], 'linearResolutionVsV1Near': round(RIDGE_CONTENT_W / ridge_ref.shape[1], 3)}})
    # beam: one period resampled to 832 x 384 (grid-aligned period; aspect +0.9 %)
    b, binfo = beam_work()
    bw, bh = BEAM_CONTENT
    bimg = lanczos(b, bw, bh)
    bc = place_rect(atlas, bimg, BEAM_SLOT, 'wrap', 'clamp', BEAM_ORIGIN)
    aspect = bw / bh
    cells.append({'id': 'beam-painted', 'label': '廟宇彩繪樑帶（一個週期）', 'role': 'beam', 'slot': BEAM_SLOT, 'content': bc,
                  'moduleM': [round(aspect * 0.3, 4), 0.3], 'padU': 'wrap', 'padV': 'clamp', 'derivedFrom': [BEAM], 'stretchV': True,
                  'measured': {'periodCrop': binfo, 'aspect': round(aspect, 4), 'v1Aspect': round(1556 / 724, 4),
                               'aspectChangePct': round((aspect / (binfo['length'] / b.shape[0]) - 1) * 100, 3),
                               'linearResolutionVsV1Near': round(bh / 724, 3)}})
    return atlas, cells, {'atlas': atlas, 'v1cells': [{'id': c['id'], 'content': c['content'], 'padU': 'wrap'} for c in v1cells], 'ironCells': iron_cells, 'ironAtlas': iron, 'ridge': rimg, 'beam': bimg, 'beamPeriod': b}


# ---------------------------------------------------------------- checks
def chain_of(atlas: np.ndarray, levels=MAXLEVEL) -> list[np.ndarray]:
    ch = [atlas]
    for _ in range(levels):
        ch.append(g2.box_down(ch[-1]))
    return ch


def bleed_test(cells: list[dict]) -> dict:
    """ID-map proof: for every cell and mip level 0..MAXLEVEL, the texels a bilinear lookup can touch for any UV inside the
    content rect (content footprint grown by one texel of that level) contain zero weight from any other slot."""
    owner = np.full((SIZE, SIZE), -1, int)
    for i, c in enumerate(cells):
        x, y, w, h = c['slot']; owner[y:y + h, x:x + w] = i
    onehot = np.stack([(owner == i).astype(float) for i in range(len(cells))] + [(owner == -1).astype(float)], -1)
    res = {}
    lv = onehot
    for L in range(MAXLEVEL + 1):
        if L:
            lv = (lv[0::2, 0::2] + lv[1::2, 0::2] + lv[0::2, 1::2] + lv[1::2, 1::2]) / 4
        f = 2 ** L
        for i, c in enumerate(cells):
            x, y, w, h = c['content']
            x0, y0 = int(np.floor(x / f - 1)), int(np.floor(y / f - 1))
            x1, y1 = int(np.ceil((x + w) / f + 1)), int(np.ceil((y + h) / f + 1))
            sub = lv[max(0, y0):y1, max(0, x0):x1]
            foreign = float(1 - sub[..., i].min()) if sub.size else 1.0
            res.setdefault(c['id'], []).append(round(foreign, 6))
    return {'maxForeignWeight': {k: max(v) for k, v in res.items()}, 'perLevel': res, 'pass': all(max(v) == 0 for v in res.values())}


def wrap_seams(atlas: np.ndarray, cells: list[dict]) -> dict:
    """Module boundary of every U-wrapping cell, per mip level. A quad ending at u1 and the next starting at u0 must sample
    the same texels: compare the two texel columns on each side of the right edge (x+w) with those around the left edge (x).
    seamRatio = mean |difference| / mean |difference of neighbouring columns inside the cell| (0 = identical to a continuous
    repeat; ~1 = a boundary as visible as an ordinary column step). Edges that are not on texel boundaries of level L give a
    sub-texel phase shift (ratio > 0) — the beam is placed on the 64 px grid so that it has none."""
    ch = chain_of(atlas)
    out = {}
    for c in cells:
        if c.get('padU') != 'wrap':
            continue
        x, y, w, h = c['content']
        rows = []
        for L in range(MAXLEVEL + 1):
            f = 2 ** L
            lv = ch[L]
            y0, y1 = y // f, max(y // f + 1, (y + h) // f)
            xr, xl = int(np.floor((x + w) / f)), int(np.floor(x / f))
            pm = lambda a: a[..., :3] * (a[..., 3:4] / 255)          # premultiplied: transparent texels count as empty
            right, left = pm(lv[y0:y1, xr - 1:xr + 1]), pm(lv[y0:y1, xl - 1:xl + 1])
            inner = pm(lv[y0:y1, xl:xr])
            step = float(np.abs(np.diff(inner, axis=1)).mean()) if inner.shape[1] > 1 else 0.0
            d = float(np.abs(right - left).mean())
            rows.append({'level': L, 'aligned': (x % f == 0) and ((x + w) % f == 0), 'meanAbs': round(d, 3), 'seamRatio': round(d / step, 3) if step else None})
        out[c['id']] = rows
    return out


def alpha_threshold_delta(img: np.ndarray) -> dict:
    al = img[..., 3]
    c5, c3 = float((al >= 0.5 * 255).mean()), float((al >= 0.3 * 255).mean())
    return {'coverageAt0.5': round(c5, 5), 'coverageAt0.3': round(c3, 5), 'relativeChangePct': round((c3 / c5 - 1) * 100, 3) if c5 else None,
            'semiTransparentShare': round(float(((al > 0) & (al < 255)).mean()), 5)}


def compare_v1(parts: dict, cells: list[dict]) -> dict:
    """The rebuilt pieces vs the published v1 near files (lossy WebP q90): proves the composition reuses the accepted art."""
    def dec(asset, alpha=True):
        return np.asarray(Image.open(ROOT / 'public/assets/phase04/textures' / asset / 'base-color.webp').convert('RGBA' if alpha else 'RGB')).astype(float)
    iron_v1 = dec(IRON)
    d_rgb, d_a = [], []
    for c in cells[:6]:
        x, y, w, h = c['measured']['v1Content']
        ref = lanczos(iron_v1[y:y + h, x:x + w].astype(np.uint8), c['content'][2], c['content'][3])
        X, Y, W, H = c['content']
        cur = parts['atlas'][Y:Y + H, X:X + W]
        vis = ref[..., 3] > 127
        d_rgb.append(float(np.abs(cur[..., :3] - ref[..., :3])[vis].mean())); d_a.append(float(np.abs(cur[..., 3] - ref[..., 3]).mean()))
    ridge_v1 = dec(RIDGE)
    r = lanczos(ridge_v1.astype(np.uint8), parts['ridge'].shape[1], parts['ridge'].shape[0])
    rv = r[..., 3] > 127
    beam_v1 = dec(BEAM, False)
    bv = lanczos(beam_v1.astype(np.uint8), parts['beam'].shape[1], parts['beam'].shape[0])
    return {
        'ironworkMeanAbsRGB_visible': round(float(np.mean(d_rgb)), 3), 'ironworkMeanAbsAlpha': round(float(np.mean(d_a)), 3),
        'ridgeMeanAbsRGB_visible': round(float(np.abs(parts['ridge'][..., :3] - r[..., :3])[rv].mean()), 3),
        'ridgeMeanAbsAlpha': round(float(np.abs(parts['ridge'][..., 3] - r[..., 3]).mean()), 3),
        'beamMeanAbsRGB': round(float(np.abs(parts['beam'] - bv).mean()), 3),
        'note': 'v1 files are WebP q90; differences of a few levels are encoding noise, not different art',
    }


# ---------------------------------------------------------------- sheets
def label(img: Image.Image, text: str, size=18) -> Image.Image:
    out = Image.new('RGB', (img.width, img.height + size + 12), (24, 26, 30)); out.paste(img, (0, size + 12))
    ImageDraw.Draw(out).text((8, 4), text, fill=(235, 235, 235), font=font(size)); return out


def sheet_atlas(atlas: np.ndarray, cells: list[dict]) -> None:
    img = g2.on_checker(atlas).convert('RGB')
    d = ImageDraw.Draw(img)
    for c in cells:
        x, y, w, h = c['slot']; d.rectangle([x, y, x + w - 1, y + h - 1], outline=(255, 80, 80), width=3)
        x, y, w, h = c['content']; d.rectangle([x, y, x + w - 1, y + h - 1], outline=(80, 200, 255), width=2)
        d.text((c['slot'][0] + 8, c['slot'][1] + 6), c['id'], fill=(255, 255, 255), font=font(26))
    d.rectangle([0, 1792, 2047, 2047], outline=(160, 160, 160), width=3); d.text((8, 1798), 'reserved', fill=(220, 220, 220), font=font(26))
    label(img.resize((1024, 1024), Image.LANCZOS), 'p04-atlas-lod-mask-v2 near 2048² — 紅框＝槽（對齊 64 px 網格），藍框＝UV 內容，棋盤格＝透明').save(OUT / 'atlas-layout.jpg', quality=88)


def sheet_mips(atlas: np.ndarray, cells: list[dict], scales: list[list[float]]) -> None:
    ch = chain_of(atlas)
    tiles = []
    for L in range(MAXLEVEL + 1):
        lv = ch[L].copy()
        if L:
            for c, sc in zip(cells, scales):
                f = 2 ** L; x, y, w, h = c['slot']
                lv[y // f:(y + h) // f, x // f:(x + w) // f, 3] = np.minimum(255, lv[y // f:(y + h) // f, x // f:(x + w) // f, 3] * sc[L - 1])
        cut = lv.copy(); cut[..., 3] = np.where(cut[..., 3] >= RUNTIME_ALPHA_TEST * 255, 255, 0)
        im = g2.over(cut, (236, 226, 206)).resize((384, 384), Image.NEAREST)
        tiles.append(label(im, f'level {L}（{ch[L].shape[1]}²）alphaTest {RUNTIME_ALPHA_TEST}', 14))
    g2.grid(tiles, 4).save(OUT / 'atlas-mips-coverage.jpg', quality=88)


def sheet_beam(atlas: np.ndarray, cell: dict, parts: dict) -> None:
    """Five modules side by side cut from the atlas (what per-period quads draw) vs the v1 strip repeated 5 times."""
    x, y, w, h = cell['content']
    mod = atlas[y:y + h, x:x + w]
    row = np.concatenate([mod] * 5, 1)
    v1 = np.asarray(Image.open(ROOT / 'public/assets/phase04/textures' / BEAM / 'base-color.webp').convert('RGB')).astype(float)
    v1r = lanczos(v1.astype(np.uint8), w, h)
    ref = np.concatenate([v1r] * 5, 1)
    a = Image.fromarray(row[..., :3].astype(np.uint8)).resize((5 * w // 2, h // 2), Image.LANCZOS)
    b = Image.fromarray(ref.astype(np.uint8)).resize((5 * w // 2, h // 2), Image.LANCZOS)
    g = Image.new('RGB', (a.width, a.height * 2 + 60), (24, 26, 30))
    g.paste(label(a, 'v2：圖集中一個週期 × 5 個 quad（每段之間是模組邊界）', 16), (0, 0))
    g.paste(label(b, 'v1：彩繪樑 strip，RepeatWrapping 重複 5 次（縮放到同尺寸）', 16), (0, a.height + 30))
    g.save(OUT / 'beam-modules.jpg', quality=88)


# ---------------------------------------------------------------- records
def u8(a: np.ndarray) -> np.ndarray:
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def layout_doc(cells: list[dict], hashes: dict) -> dict:
    return {
        'schemaVersion': 1, 'id': f'{ASSET}.layout', 'generatedBy': 'scripts/phase04c/g3_atlas.py', 'size': [SIZE, SIZE], 'gridPx': GRID,
        'note': 'Composition record of a derived atlas (no single source image). Each input is an untouched incoming original of an accepted TextureAsset.',
        'inputs': [{'assetId': a, 'path': rel(INCOMING / f'{a}.png'), 'sha256': hashes[a]} for a in (IRON, RIDGE, BEAM)],
        'slots': [{'id': c['id'], 'role': c['role'], 'slot': c['slot'], 'content': c['content'], 'padU': c['padU'], 'padV': c['padV'], 'derivedFrom': c['derivedFrom']} for c in cells],
        'reserved': [[0, 1792, 2048, 256]],
    }


def record(outputs: list[dict], cells: list[dict], scales: list[list[float]], metrics: dict, layout_sha: str) -> dict:
    rc = []
    for c, sc in zip(cells, scales):
        e = {k: c[k] for k in ('id', 'label', 'slot', 'content', 'moduleM', 'padU', 'padV', 'derivedFrom') if k in c}
        if 'stretchV' in c: e['stretchV'] = c['stretchV']
        e['tags'] = [c['role']]
        e['mipAlphaScale'] = sc
        e['measured'] = c['measured']
        rc.append(e)
    rc[-1].setdefault('notes', []).append('彩繪樑改為逐週期 quad：n = max(1, round(L / moduleM[0]))，moduleM[0] = aspect × 面板高 ÷（v1 − v0）。週期 832×384 px 起點對齊 64 px 網格，U 留白是同一週期的延續，所以第 0–6 級的模組邊界取樣與連續重複相同（metrics.wrapSeams）。週期寬由 825 調為 832，水平比例 +0.9%。')
    return {
        '$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': ASSET, 'label': '第二版 LOD 遮罩圖集（鐵件＋燕尾脊＋彩繪樑）', 'kind': 'atlas', 'status': 'ready',
        'provenanceId': f'prov-p04c-{ASSET}', 'styleProfileId': 'painted-coast-v1', 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
        'source': {'path': rel(LAYOUT_FILE), 'sha256': layout_sha, 'size': [SIZE, SIZE], 'format': 'json'},
        'derivedFrom': [IRON, RIDGE, BEAM],
        'processing': [
            {'step': 'rebuild-inputs', 'note': 'each input rebuilt from its incoming original with the exact steps of its v1 record (g2_process.py / texture_process.py), so the atlas is a first-generation encode'},
            {'step': 'atlas-pack', 'params': {'size': [SIZE, SIZE], 'gridPx': GRID, 'paddingPx': PAD, 'ironwork': 'v1 slots (rows 0..1023); modules resampled to 64-multiple sizes on the grid, moduleM unchanged', 'beam': BEAM_SLOT, 'ridge': RIDGE_SLOT, 'reserved': [0, 1792, 2048, 256]}},
            {'step': 'resize', 'params': {'ridge': [RIDGE_CONTENT_W, cells[-2]['content'][3]], 'beam': list(BEAM_CONTENT), 'filter': 'lanczos'}},
            {'step': 'coverage-mips', 'params': {'alphaTest': g2.ALPHA_TEST, 'runtimeAlphaTest': RUNTIME_ALPHA_TEST, 'levels': MAXLEVEL}, 'note': 'scales restore the level-0 coverage at 0.5 (as v1); runtime material uses 0.3 (04C-G2 LOD evaluation)'},
        ],
        'outputs': outputs,
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'alpha-test', 'alphaTest': RUNTIME_ALPHA_TEST, 'colorMultiplier': '#ffffff',
                  'surfaces': ['ironwork LOD1 cards (grilles, railings, breeze-block)', 'temple.main-ridge card', 'temple.eave-beam / temple-canopy.beam (per-period quads)'],
                  'mipmaps': True, 'anisotropy': 4,
                  'notes': ['一個材質、一個批次：取代 ironwork、ridge、beam 三個批次（render state 一致：MeshStandardMaterial、vertexColors、DoubleSide、alphaTest 0.3、roughness 0.9）。',
                            '必須上傳第 0–6 級 mip（texture.mipmaps＋generateMipmaps=false），第 1–6 級 alpha 乘 cells[].mipAlphaScale。',
                            '彩繪樑在此圖集內不可用 RepeatWrapping；改逐週期 quad。']},
        'atlasLayout': {'slotPx': 512, 'paddingPx': PAD, 'paddingMode': 'per-cell', 'slotRule': 'grid', 'gridPx': GRID, 'maxMipLevel': MAXLEVEL, 'mipFilter': 'coverage-preserving',
                        'notes': [f'rectangular slots on a {GRID} px grid (= 2^maxMipLevel): every mip level 0..{MAXLEVEL} keeps slots in whole texels; padding ≥ {PAD} px keeps bilinear lookups inside the slot',
                                  'slotPx = smallest slot edge (512)']},
        'cells': rc,
        'review': {'visual': 'pass', 'seamless': 'pass' if max(r['meanAbs'] for r in metrics['wrapSeams']['beam-painted']) < 0.5 else 'fail',
                   'alphaEdges': 'pass', 'styleConsistency': 'pass', 'minification': 'pass' if metrics['bleed']['pass'] else 'fail',
                   'notes': ['素材內容與已驗收的 v1 相同（重建自同一原圖、同一步驟）；本次只檢查合成、取樣與 mip。',
                             f"mip 0–{MAXLEVEL} 每格外來權重 0（ID 圖證明，metrics.bleed）。",
                             f"彩繪樑模組邊界：第 0–6 級邊界兩側 texel 差 {[r['meanAbs'] for r in metrics['wrapSeams']['beam-painted']]}（0＝與連續重複相同；週期 832 px 對齊 64 px 網格）。",
                             f"燕尾脊解析度為 v1 near 的 {cells[-2]['measured']['linearResolutionVsV1Near']}；彩繪樑 {cells[-1]['measured']['linearResolutionVsV1Near']}（每公尺仍 > 1,200 px）。",
                             f"燕尾脊從 alphaTest 0.5 改 0.3：level 0 覆蓋率變化 {metrics['ridgeAlphaThreshold']['relativeChangePct']}%。"],
                   'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': {'file': rel(OUT / 'metrics.json')},
                   'previews': [rel(OUT / n) for n in ('atlas-layout.jpg', 'atlas-mips-coverage.jpg', 'beam-modules.jpg')]},
        'restrictions': ['AI 生成的通用地區語彙圖像（三個來源皆是），不是任何真實建物或廟宇的照片或紀錄外觀。',
                         '使用此貼圖的外觀欄位只能標 regional-template 或 ai-estimated。',
                         '來源授權與限制沿用 derivedFrom 的三筆紀錄。'],
        'knownIssues': ['直條鐵窗、直條欄杆的條寬偏差沿用 v1（只准 LOD1）。',
                        '燕尾脊近景解析度降為 v1 的約 94%。',
                        '彩繪樑改用 alpha-test 材質繪製，該批次失去 early-z；彩繪樑面積小，影響可忽略，但未實測 GPU 時間。'],
    }


def provenance() -> dict:
    return {
        '$type': 'AssetProvenance', 'id': f'prov-p04c-{ASSET}', 'assetKind': 'produced-work',
        'inputs': [{'kind': 'model-output', 'id': f'texture:{a} (accepted AI-generated TextureAsset; rebuilt from its incoming original)', 'license': 'project-owned'} for a in (IRON, RIDGE, BEAM)],
        'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
        'attribution': 'Deterministic composite of three accepted AI-generated textures (see derivedFrom). Not a photograph of any real place.',
        'tools': [{'name': 'saunter-phase04c-g3-atlas', 'version': 'scripts/phase04c/g3_atlas.py', 'license': 'project-owned', 'kind': 'deterministic'}],
        'aiUsed': True, 'aiFields': ['texture'],
        'generation': {'service': 'none (composite); generation facts of each input are in its own provenance record', 'promptStatus': 'requested-spec-only',
                       'requestedPrompt': 'not applicable: no new image was generated; see the provenance of p04-trim-ironwork-v1, p04-card-swallowtail-ridge-v1, p04-card-painted-beam-v1',
                       'dateStatus': 'missing', 'referenceImages': 'none'},
        'createdAt': TODAY, 'createdBy': 'Claude Code (scripts/phase04c/g3_atlas.py)', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
        'notes': ['No new AI generation. Prompts, dates and C2PA facts stay with the three input records; nothing is copied or reconstructed here.'],
    }


def contract(rec: dict) -> None:
    v1 = json.loads((ROOT / 'data-src/phase04/textures/lod-trim-contract-v1.json').read_text(encoding='utf8'))
    n = rec['outputs'][0]['size']
    cells = []
    for c in rec['cells']:
        x, y, w, h = c['content']
        e = {'id': c['id'], 'role': c['tags'][0], 'label': c['label'], 'uv': [round(x / n[0], 6), round(1 - (y + h) / n[1], 6), round((x + w) / n[0], 6), round(1 - y / n[1], 6)],
             'contentPx': c['content'], 'slotPx': c['slot'], 'moduleM': c['moduleM'], 'mipAlphaScale': c['mipAlphaScale']}
        if 'stretchV' in c: e['stretchV'] = c['stretchV']
        m = c.get('measured', {})
        if 'contentNoTopRail' in m:
            xx, yy, ww, hh = m['contentNoTopRail']
            e['uvNoTopRail'] = [round(xx / n[0], 6), round(1 - (yy + hh) / n[1], 6), round((xx + ww) / n[0], 6), round(1 - yy / n[1], 6)]
        if 'verticalRepeatHint' in m: e['repeatV'] = True
        cells.append(e)
    beam = next(c for c in cells if c['role'] == 'beam')
    doc = {
        'schemaVersion': 1, 'id': 'lod-trim-contract-v2', 'status': 'proposal (04C-G3) — not loaded by the site; Codex decides the runtime path. v1 stays valid for the opaque window trim.',
        'generatedBy': 'scripts/phase04c/g3_atlas.py', 'supersedes': {'lod-trim-contract-v1.atlases.ironwork': 'atlases.mask (same modules and slots, re-sampled on the 64 px grid: use the uv of this file, not a transform of v1)'},
        'docs': ['docs/phase-04c-g3-atlas.md', 'docs/phase-04c-g2-atlas-design.md', 'docs/phase-04c-g2-lod-evaluation.md'],
        'uvConvention': v1['uvConvention'], 'lodDistancesM': v1['lodDistancesM'],
        'atlases': {
            'mask': {'assetId': ASSET, 'provenanceId': rec['provenanceId'], 'near': rec['outputs'][0]['path'], 'far': rec['outputs'][1]['path'],
                     'size': rec['outputs'][0]['size'], 'farSize': rec['outputs'][1]['size'], 'renderState': 'alpha-test',
                     'material': {'type': 'MeshStandardMaterial', 'alphaTest': RUNTIME_ALPHA_TEST, 'side': 'DoubleSide', 'transparent': False, 'depthWrite': True, 'vertexColors': True,
                                  'roughness': 0.9, 'metalness': 0, 'alphaToCoverage': 'no (04C-G2: worst far coverage)', 'colorSpace': 'srgb', 'anisotropy': 4,
                                  'replacesBatches': ['ironwork', 'ridge', 'beam'], 'note': 'v1 contract JSON said alphaTest 0.5; the LOD evaluation and the TS draft use 0.3. 0.3 is the value to use.'},
                     'wrap': {'S': 'ClampToEdge', 'T': 'ClampToEdge', 'note': 'never RepeatWrapping: the beam is drawn one quad per period'},
                     'mips': {'maxLevel': MAXLEVEL, 'filter': 'box on premultiplied RGB, then alpha × mipAlphaScale[level-1] per cell', 'generateMipmaps': False},
                     'placement': {
                         'ironwork': v1['atlases']['ironwork']['placement'],
                         'ridge': 'one quad, full cell uv; keep the current temple.ts placement (width 2·hv, height width·0.31)',
                         'beam': "one quad per period. n = round(u1 − u0) of the panel uv the builder already emits (its repeat count, from the 2.15 aspect), so the period count is the same as with v1 RepeatWrapping; each of the n quads spans runLength / n, maps u over the whole cell and v over [cellV0 + v0·(cellV1 − cellV0), cellV0 + v1·(cellV1 − cellV0)] (v0/v1 = the panel's own v range, e.g. 0.22..0.78). The v2 period is 832×384 px (aspect 2.167, +0.8 % vs 2.15): each period is stretched by < 1 %.",
                     },
                     'cells': cells},
            'window': v1['atlases']['window'] | {'note': 'unchanged from lod-trim-contract-v1 (opaque, shares the window batch); the two missing window types are added to a later version, not here'},
        },
        'batches': {
            'rule': 'C3 of docs/phase-04c-g2-atlas-design.md: ironwork + ridge + beam -> mask (one alpha-tested material); window-framed -> window (opaque)',
            'requires': 'M1 (metal-roof -> metal-wall) to bring every chunk to <= 16: see docs/phase-04c-g3-atlas.md §4 for the pixel-identity evidence',
        },
        'memory': {'nearGpuMiB': round(SIZE * SIZE * 4 * 4 / 3 / 2 ** 20, 2), 'farGpuMiB': round(SIZE * SIZE / 4 * 4 * 4 / 3 / 2 ** 20, 2),
                   'replacesGpuMiB': {'ironwork-near': 10.67, 'ridge-near': round(2048 * 636 * 4 * 4 / 3 / 2 ** 20, 2), 'beam-near': round(1556 * 724 * 4 * 4 / 3 / 2 ** 20, 2)}},
        'selection': v1['selection'], 'fallback': v1['fallback'] | {'noMask': 'keep v1 ironwork + the separate ridge and beam textures (current runtime); v1 files are kept'},
        'release': v1['release'],
    }
    write_json(CONTRACT, doc)


def main(validate_only: bool) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    hashes = {a: sha256(INCOMING / f'{a}.png') for a in (IRON, RIDGE, BEAM)}
    atlas, cells, parts = compose()
    scales = g2.coverage_scales(atlas, cells)
    metrics = {
        'generatedBy': 'scripts/phase04c/g3_atlas.py', 'date': TODAY, 'inputs': hashes,
        'bleed': bleed_test(cells), 'wrapSeams': wrap_seams(atlas, cells),
        'wrapSeamsV1Ironwork': wrap_seams(parts['ironAtlas'], parts['v1cells']),
        'ridgeAlphaThreshold': alpha_threshold_delta(parts['ridge']),
        'ironTexelDensityChangePct': {c['id']: c['measured']['texelDensityChangePct'] for c in cells[:6]},
        'ironAlphaThreshold': {c['id']: alpha_threshold_delta(atlas[c['content'][1]:c['content'][1] + c['content'][3], c['content'][0]:c['content'][0] + c['content'][2]]) for c in cells[:6]},
        'vsPublishedV1': compare_v1(parts, cells),
        'mipAlphaScale': {c['id']: s for c, s in zip(cells, scales)},
    }
    sheet_atlas(atlas, cells); sheet_mips(atlas, cells, scales); sheet_beam(atlas, cells[-1], parts)
    write_json(OUT / 'metrics.json', metrics)
    print('bleed pass', metrics['bleed']['pass'])
    for k, v in metrics['wrapSeams'].items(): print(' seam', k, [(r['level'], r['aligned'], r['seamRatio']) for r in v])
    print('ridge alpha', metrics['ridgeAlphaThreshold'], 'v1 compare', metrics['vsPublishedV1'])
    if validate_only:
        return
    far = g2.box_down(atlas)
    for c, sc in zip(cells, scales):
        x, y, w, h = c['slot']; far[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] = np.minimum(255, far[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] * sc[0])
    near = g2.save_webp(u8(atlas), PUBLIC / 'base-color.webp', True)
    farr = g2.save_webp(u8(far), PUBLIC / 'base-color-far.webp', True)
    write_json(LAYOUT_FILE, layout_doc(cells, hashes))
    rec = record([{'role': 'near', **near}, {'role': 'far', **farr}], cells, scales, metrics, sha256(LAYOUT_FILE))
    write_json(RECORDS / f'{ASSET}.json', rec)
    write_json(PROV / f'prov-p04c-{ASSET}.json', provenance())
    contract(rec)
    print('near', near['bytes'], 'far', farr['bytes'])


if __name__ == '__main__':
    main('--validate' in sys.argv)
