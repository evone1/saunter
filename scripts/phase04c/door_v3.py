"""Phase 04C final: temple door v3 accepted by texel density instead of image size (owner decision 2026-12-17).

The original 887x1774 PNG is kept unchanged; nothing is upscaled or regenerated. This script
  1. reads the real door sizes from src/scene/phase04b/temple.ts and the only temple footprint in the data,
     and the camera / reference display from the site code and ACCEPTANCE_CRITERIA (no hand-typed numbers);
  2. re-computes the texel densities (the earlier 853 / 845 px/m figures are checked, not assumed);
  3. plans lossless strips (whole stud rows or plain panel rows removed, no stretch) for both door sizes;
  4. checks clarity, colour, close-range sampling, memory and batches;
  5. publishes a 1024x2048 canvas (original pixels at the top-left, edge-extended padding, one white block
     so the door can share an untextured material instead of adding a batch) and writes the record,
     provenance and a usage contract for Codex.

Usage: python scripts/phase04c/door_v3.py [--validate]
"""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import final_assets as fa  # noqa: E402
import g2_process as g2  # noqa: E402
from texture_common import ROOT, rel, sha256, write_json  # noqa: E402

DOOR = fa.DOOR
SRC = fa.SRC[DOOR]
OUT = fa.OUT
TEMPLE_ID = 'osm:way:727901180'
TILE = '3826-E186000-N2472000'
TEMPLE_CHUNK = '3826-c125-E186625-N2472500'
CANVAS = (1792, 2048)                 # width, height of the published near output: main door at x 0, side door at x 896
SLOT_X = {'main': 0, 'side': 896}     # 128-aligned slots, so mips up to level 7 never mix the two doors
WHITE = (0, 1984, 64, 64)             # x, y, w, h under the main door: 64-aligned, mip level 6 still holds one pure white texel
FEATHER = 16                          # rows blended on each side of a joint (original pixels only, no resampling)
CONTRACT = fa.TEXDIR / 'temple-door-v3-contract.json'
POLICY = ROOT / 'data-src/phase04/policy/license-policy.json'
REVIEWER = 'Claude Code (Phase 04C door v3 density acceptance, owner decision 2026-12-17; GPU in-scene check at integration)'


# ---------------------------------------------------------------- 1. facts read from the code and data
def builder_facts() -> dict:
    src = (ROOT / 'src/scene/phase04b/temple.ts').read_text(encoding='utf-8')
    m = re.search(r"const doors=\[\{c:0,w:Math\.min\(([\d.]+),W\*([\d.]+)\),h:([\d.]+)\},\{c:-W\*[\d.]+,w:Math\.min\(([\d.]+),W\*([\d.]+)\),h:([\d.]+)\}", src)
    assert m, 'temple.ts doors line changed: re-check the door sizes'
    mw, mk, mh, sw, sk, sh = map(float, m.groups())
    # the only temple recipe in the data and its footprint
    recipes = json.loads((ROOT / f'data-src/phase04/building-appearances/{TILE}.json').read_text(encoding='utf-8'))['recipes']
    temples = [k for k, r in recipes.items() if (r.get('temple') or {}).get('value')]
    assert temples == [TEMPLE_ID], temples
    fe = recipes[TEMPLE_ID]['temple']['value']['frontEdge']
    scene = (ROOT / f'public/assets/scenes/liu-qiu/{TILE}.json').read_text(encoding='utf-8')
    g = re.search(r'\{"osmId":727901180,"building":"yes"[^{]*?"geometry":\[\[(.*?)\]\]\}', scene)
    ring = json.loads('[' + g.group(1) + ']')
    def width(edge):
        a, b = ring[edge], ring[(edge + 1) % len(ring)]
        l = math.hypot(b[0] - a[0], b[1] - a[1]); s = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
        vs = [p[0] * s[0] + p[1] * s[1] for p in ring]
        return max(vs) - min(vs)
    W = width(fe)
    Wmin = min(width(e) for e in range(len(ring)))
    main = [min(mw, W * mk), mh]; side = [min(sw, W * sk), sh]
    return {'source': 'src/scene/phase04b/temple.ts (doors) + data-src/phase04/building-appearances (frontEdge) + public/assets/scenes/liu-qiu footprint',
            'rule': {'main': f'w = min({mw}, W*{mk}), h = {mh}', 'side': f'w = min({sw}, W*{sk}), h = {sh}'},
            'temple': TEMPLE_ID, 'frontEdge': fe, 'facadeWidthW': round(W, 3), 'facadeWidthMinOverEdges': round(Wmin, 3),
            'widthNeededForMaxDoors': {'main': round(mw / mk, 3), 'side': round(sw / sk, 3)},
            'doorsM': {'main': {'opening': [round(main[0], 4), main[1]], 'leaf': [round(main[0] / 2, 4), main[1]]},
                       'side': {'opening': [round(side[0], 4), side[1]], 'leaf': [round(side[0] / 2, 4), side[1]]}},
            'singleQuadPerDoor': "kit.quad('wood', ...) covers both leaves of each door (temple.ts)",
            'geometricStuds': "3 rows x 2 'ornament' boxes per door at ±0.22 w (temple.ts): drop them when the card is used"}


def camera_facts() -> dict:
    sc = (ROOT / 'src/components/SceneCanvas.vue').read_text(encoding='utf-8')
    fov = float(re.search(r'new THREE\.PerspectiveCamera\(([\d.]+)', sc).group(1))
    dpr = float(re.search(r'setPixelRatio\(Math\.min\(devicePixelRatio,([\d.]+)\)\)', sc).group(1))
    tr = (ROOT / 'src/data/characters/traveler.ts').read_text(encoding='utf-8')
    dmin = float(re.search(r'minDistanceMeters:\s*([\d.]+)', tr).group(1))
    ddef = float(re.search(r'\bdistanceMeters:\s*([\d.]+)', tr).group(1))
    ac = (ROOT / 'docs/ACCEPTANCE_CRITERIA.md').read_text(encoding='utf-8')
    vw, vh = map(int, re.search(r'(\d{3,4})×(\d{3,4})、Balanced', ac).groups())
    k = 1 / (2 * math.tan(math.radians(fov / 2)))
    screen = lambda d, h: h * k / d
    return {'source': 'SceneCanvas.vue (PerspectiveCamera fov, setPixelRatio cap), traveler.ts (camera distances), ACCEPTANCE_CRITERIA.md (benchmark viewport)',
            'fovDeg': fov, 'viewport': [vw, vh], 'dprCap': dpr, 'minCameraDistanceM': dmin, 'defaultCameraDistanceM': ddef,
            'screenPxPerM': {'minDistance@dpr1': round(screen(dmin, vh), 1), 'default@dpr1': round(screen(ddef, vh), 1),
                             'minDistance@dprCap': round(screen(dmin, vh * dpr), 1), 'default@dprCap': round(screen(ddef, vh * dpr), 1)},
            'note': 'screen px per metre = viewportHeight / (2 d tan(fov/2)) for a surface facing the camera at distance d (camera to door).'}


# ---------------------------------------------------------------- 2. strips (lossless vertical slicing)
def row_profile(a):
    L = a.mean(2)
    cols = np.r_[60:420, 470:830]                          # inner leaf area (no outer frame, no seam)
    return np.abs(np.diff(L[:, cols], axis=0)).mean(1), L[:, cols]


def joint(Lc, y0, y1):
    """Hard cut of rows [y0, y1): row y0-1 against row y1, compared with natural adjacent-row steps of plain wood."""
    d = np.abs(Lc[y1] - Lc[y0 - 1])
    nat = np.abs(np.diff(Lc, axis=0))
    plain = nat.mean(1) < 2.0
    med = float(np.median(nat[plain].mean(1)))
    return {'meanStep': round(float(d.mean()), 3), 'naturalMedianStep': round(med, 3), 'stepRatio': round(float(d.mean() / max(med, 1e-6)), 2)}


def feathered_seam(Lc, p99, y0, y1) -> float:
    """seam_after() for one joint, on the luminance only (fast; used for the search)."""
    F = FEATHER
    t = np.arange(-F, F); w = (t + F + .5) / (2 * F); w = w * w * (3 - 2 * w)
    z = (1 - w)[:, None] * Lc[y0 + t] + w[:, None] * Lc[y1 + t]
    seq = np.concatenate([Lc[y0 - F - 1:y0 - F], z, Lc[y1 + F:y1 + F + 1]], 0)
    return float((np.abs(np.diff(seq, axis=0)) > p99).mean(1).max() * 100)


def cut_candidates(gy, lo, hi, length, plain_thr=2.5):
    """Starts y0 in [lo, hi] whose feather zones around both edges are plain wood (no studs, no mouldings)."""
    return [y for y in range(lo, hi + 1)
            if gy[y - FEATHER:y + FEATHER].max() <= plain_thr and gy[y + length - FEATHER:y + length + FEATHER].max() <= plain_thr]


def plan_strips(door: dict, doors_m: dict) -> dict:
    """Rows to keep for a uniform density on each door. Cuts are chosen by the smallest feathered seam (the
    acceptance metric itself; stated in the record). Whole stud rows go first; a remainder smaller than a stud
    pitch comes out of the plain insides of the top and bottom panels."""
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(float)
    H, W = a.shape[:2]
    gy, Lc = row_profile(a)
    nat = np.abs(np.diff(Lc, axis=0)); p99 = float(np.percentile(nat[nat.mean(1) < 2.0], 99))
    rows = door['studs']['rowY']; pitch = float(np.mean(door['studs']['rowPitchPx']))
    plans = {}
    for k, v in doors_m.items():
        ow, oh = v['opening']
        target = W * oh / ow                      # kept height for a uniform density
        remove = H - target
        n_rows = int(round(remove / pitch)) if remove >= pitch * .75 else 0
        if n_rows:
            k0 = (len(rows) - n_rows) // 2 - 1    # keep the outer rows; cut in the plain gap between two rows
            mid = int(round((rows[k0] + rows[k0 + 1]) / 2))
            length = int(round(n_rows * pitch))
            cand = cut_candidates(gy, mid - 40, mid + 40, length)
            assert cand, 'no plain stud-row cut'
            y0 = min(cand, key=lambda y: feathered_seam(Lc, p99, y, y + length))
            cuts = [('stud-rows', (y0, y0 + length))]
        else:
            r = int(round(remove)); best = None
            for top in range(0, r + 1, 2):
                bot = r - top
                ct = cut_candidates(gy, 100, 200, top) if top else [None]
                cb = cut_candidates(gy, 1555, 1690, bot) if bot else [None]
                if not ct or not cb:
                    continue
                st = min(ct, key=lambda y: feathered_seam(Lc, p99, y, y + top)) if top else None
                sb = min(cb, key=lambda y: feathered_seam(Lc, p99, y, y + bot)) if bot else None
                score = max(feathered_seam(Lc, p99, st, st + top) if top else 0, feathered_seam(Lc, p99, sb, sb + bot) if bot else 0)
                if best is None or score < best[0]:
                    best = (score, [c for c in (('top-panel', (st, st + top)) if top else None, ('bottom-panel', (sb, sb + bot)) if bot else None) if c])
            assert best, 'no plain panel cut'
            cuts = best[1]
        cuts.sort(key=lambda c: c[1][0])
        keep, y = [], 0
        for _, (y0, y1) in cuts:
            keep.append([y, y0]); y = y1
        keep.append([y, H])
        kept = sum(b - a_ for a_, b in keep)
        u, vv = W / ow, kept / oh
        studs_kept = sum(1 for ry in rows if any(a_ <= ry < b for a_, b in keep))
        plans[k] = {'openingM': [ow, oh], 'removePx': round(remove, 1),
                    'cuts': [{'kind': c[0], 'rowsPx': list(c[1]), 'hardCut': joint(Lc, *c[1])} for c in cuts],
                    'keepRowsPx': keep, 'keptHeightPx': kept, 'pxPerM': [round(u, 1), round(vv, 1)],
                    'anisotropyPct': round(abs(u / vv - 1) * 100, 2), 'studRowsKept': studs_kept,
                    'studRowsRemoved': len(rows) - studs_kept,
                    'studPitchAcrossJointPx': [round(min(r for r in rows if r >= y1) - max(r for r in rows if r < y0) - (y1 - y0), 1)
                                               for _, (y0, y1) in cuts if any(r < y0 for r in rows) and any(r >= y1 for r in rows)]}
        joints, pos = [], 0
        for y0, y1 in keep[:-1]:
            pos += y1 - y0; joints.append(pos)
        plans[k]['jointsOutPx'] = joints
        plans[k]['seamHardCut'] = seam_after(strip_image(keep), joints)
        plans[k]['seamFeathered'] = seam_after(bake(keep), joints)
        plans[k]['selection'] = 'cut positions minimise the feathered seam metric among plain-wood candidates'
    return plans


def strip_image(keep) -> np.ndarray:
    """Rows kept, joined with a hard cut (diagnostic only)."""
    a = np.asarray(Image.open(SRC).convert('RGB'))
    return np.concatenate([a[y0:y1] for y0, y1 in keep], 0)


def bake(keep) -> np.ndarray:
    """Rows kept, each joint cross-faded over 2*FEATHER rows. Around a joint the output row t blends source row y0+t
    (the upper part running on into the removed rows) with source row y1+t (the lower part, from before its start):
    both are original pixels of plain wood; nothing is resampled or stretched and the height stays the kept height."""
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(float)
    out = np.concatenate([a[y0:y1] for y0, y1 in keep], 0)
    pos = 0
    for i in range(len(keep) - 1):
        pos += keep[i][1] - keep[i][0]
        y0, y1 = keep[i][1], keep[i + 1][0]
        for t in range(-FEATHER, FEATHER):
            w = (t + FEATHER + .5) / (2 * FEATHER)
            w = w * w * (3 - 2 * w)
            out[pos + t] = (1 - w) * a[y0 + t] + w * a[y1 + t]
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def seam_after(img: np.ndarray, joints: list[int]) -> dict:
    """G2-style seam check for opaque paint: share of pixels whose row-to-row step inside a feather zone exceeds
    the 99th percentile of natural steps of plain wood in the original (natural rows give 1 % by construction)."""
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(float).mean(2)
    cols = np.r_[60:420, 470:830]
    nat = np.abs(np.diff(a[:, cols], axis=0)); plain = nat.mean(1) < 2.0
    p99 = float(np.percentile(nat[plain], 99))
    L = img.astype(float).mean(2)[:, cols]
    worst = []
    for J in joints:
        steps = np.abs(np.diff(L[J - FEATHER - 1:J + FEATHER + 1], axis=0))
        worst.append(round(float((steps > p99).mean(1).max() * 100), 2))
    # baseline: the same statistic on untouched plain wood of the original (2*FEATHER-row windows)
    base = []
    for y in range(0, a.shape[0] - 2 * FEATHER - 2, 8):
        st = nat[y:y + 2 * FEATHER + 1]
        if plain[y:y + 2 * FEATHER + 1].all():
            base.append(float((st > p99).mean(1).max() * 100))
    return {'maxMismatchPct': max(worst) if worst else 0.0, 'perJointPct': worst, 'naturalP99': round(p99, 2), 'thresholdPct': 3.0,
            'untouchedPlainWoodPct': {'median': round(float(np.median(base)), 2), 'p90': round(float(np.percentile(base, 90)), 2), 'windows': len(base)},
            'method': 'per joint: max over the rows of the feather zone of the share of pixels whose step > natural p99'}


# ---------------------------------------------------------------- 3. quality checks
def clarity() -> dict:
    """Upscaling check: an image enlarged from a smaller one loses little when halved and re-enlarged.
    Reported: RMSE(img, up(down(img))) and the share of spectral energy above a quarter of Nyquist, for the door and
    the two accepted images of the same ChatGPT batch."""
    def score(p):
        a = np.asarray(Image.open(p).convert('RGB')).astype(float)
        h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
        a = a[:h, :w]
        im = Image.fromarray(a.astype(np.uint8))
        back = np.asarray(im.resize((w // 2, h // 2), Image.BOX).resize((w, h), Image.BICUBIC)).astype(float)
        hf = float(np.sqrt(((a - back) ** 2).mean()))
        f = np.abs(np.fft.rfft2(a.mean(2) - a.mean()))
        fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None, :]
        r = np.sqrt(fx ** 2 + fy ** 2)
        top = float((f[(r > .25) & (r <= .5)] ** 2).sum() / (f[(r > .0) & (r <= .5)] ** 2).sum())
        return {'halveRestoreRmse': round(hf, 2), 'energyAboveQuarterNyquistPct': round(top * 100, 3)}
    out = {DOOR: score(SRC)}
    for k in (fa.BRONZE, fa.STORE):
        out[k] = score(fa.SRC[k])
    out['note'] = ('A 2x upscale would give a halve/restore RMSE near 0 and almost no energy above a quarter of the Nyquist band. '
                   'The door is compared with the two images of the same ChatGPT batch that were accepted.')
    return out


def colour(door: dict) -> dict:
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = (r > g + 60) & (r > b + 60)
    gold = (r > 140) & (g > 95) & (b < 120) & (r - b > 60) & (g - b > 25)
    pal = {'doorRed': '#b5392e', 'studGold': '#c9a24a', 'grainDark': '#7a2a24'}
    hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
    lab = lambda rgb: fa.lab_lin(fa.lin(rgb))
    red_lab = np.array(fa.lab_mean(a, red)); gold_lab = np.array(fa.lab_mean(a, gold))
    pal_red = lab(hexrgb(pal['doorRed'])); pal_gold = lab(hexrgb(pal['studGold']))
    sat = fa.hsv_sat(a / 255)
    return {'redArea': {'share': round(float(red.mean()), 3), 'lab': red_lab.round(1).tolist(), 'paletteLab': pal_red.round(1).tolist(),
                        'deltaE76': round(float(np.linalg.norm(red_lab - pal_red)), 1), 'hsvSaturationMean': round(float(sat[red].mean()), 3)},
            'studGold': {'lab': gold_lab.round(1).tolist(), 'paletteLab': pal_gold.round(1).tolist(), 'deltaE76': round(float(np.linalg.norm(gold_lab - pal_gold)), 1)},
            'wholeImageSaturation': door['hsvSaturationMean'],
            'paletteSaturation': {k: round(float(fa.hsv_sat(hexrgb(v) / 255)), 3) for k, v in pal.items()},
            'note': 'The spec palette door red #b5392e itself has HSV saturation 0.746 > 0.42: for a red door the style-profile mean cannot be met by the palette '
                    'the spec asked for. The spec route for saturation is pass-with-notes and colorMultiplier, applied in scene after the GPU check.'}


def closeup(plans: dict, cam: dict) -> dict:
    """Screen-scale crops of the main door at the closest camera distance (bilinear, the GPU's magnification filter)."""
    img = bake(plans['main']['keepRowsPx'])
    dens = plans['main']['pxPerM'][0]
    J = plans['main']['jointsOutPx'][0]
    crop = img[J - 210:J + 210, 40:460]                   # upper-left leaf around the feathered joint (two stud rows)
    scales = {}
    def view(key, spm, title):
        s = spm / dens
        scales[key] = round(s, 3)
        im = Image.fromarray(crop).resize((max(1, round(crop.shape[1] * s)), max(1, round(crop.shape[0] * s))), Image.BILINEAR)
        return fa.label(im, f'{title}：{spm} px/m ÷ {dens} = ×{s:.2f}')
    sp = cam['screenPxPerM']
    hard = strip_image(plans['main']['keepRowsPx'])[J - 210:J + 210, 40:460]
    tiles = [fa.label(Image.fromarray(hard), f'硬切（不採用）1:1，接縫在中線'),
             fa.label(Image.fromarray(crop), f'羽化後 1:1（{dens} px/m），接縫在中線'),
             view('minDistance@dpr1', sp['minDistance@dpr1'], f"最近 {cam['minCameraDistanceM']} m、DPR 1"),
             view('minDistance@dprCap', sp['minDistance@dprCap'], f"最近 {cam['minCameraDistanceM']} m、DPR {cam['dprCap']}"),
             view('default@dpr1', sp['default@dpr1'], f"預設 {cam['defaultCameraDistanceM']} m、DPR 1")]
    fa.grid_sheet(tiles, 5).save(OUT / 'door-v3-closeup.jpg', quality=90)
    return {'screenScale': scales, 'sheet': rel(OUT / 'door-v3-closeup.jpg')}


def mapping_sheet(plans: dict, doors_m: dict) -> None:
    tiles = [fa.label(Image.open(SRC).convert('RGB').resize((444, 887)), '原圖 887×1774（不改動）')]
    for k, p in plans.items():
        img = bake(p['keepRowsPx'])
        ow, oh = p['openingM']
        hh = 887
        im = Image.fromarray(img).resize((round(hh * ow / oh), hh), Image.LANCZOS)
        cuts = '；'.join(f"{c['kind']} 第 {c['rowsPx'][0]}–{c['rowsPx'][1]} 列" for c in p['cuts'])
        tiles.append(fa.label(im, f"{'主門' if k == 'main' else '側門'} {ow}×{oh} m：{p['pxPerM'][0]}×{p['pxPerM'][1]} px/m，各向差 {p['anisotropyPct']}%\n刪 {cuts}；接縫 {p['seamFeathered']['perJointPct']}%（羽化 {FEATHER} 列）"))
    fa.grid_sheet(tiles, 3).save(OUT / 'door-v3-mapping.jpg', quality=88)


# ---------------------------------------------------------------- 4. outputs
def canvas(plans: dict) -> np.ndarray:
    """1792x2048: baked main door at x 0, baked side door at x 896, each edge-extended to its 896-px slot and to the
    bottom; one white block under the main door for the shared material."""
    cw, ch = CANVAS
    c = np.zeros((ch, cw, 4), np.uint8); c[..., 3] = 255
    for k, x0 in SLOT_X.items():
        img = bake(plans[k]['keepRowsPx'])
        h, w = img.shape[:2]
        slot = c[:, x0:x0 + 896, :3]
        slot[:h, :w] = img
        slot[:h, w:] = img[:, w - 1:w]
        slot[h:] = slot[h - 1:h]
    x, y, w, h = WHITE
    c[y:y + h, x:x + w, :3] = 255
    return c


def uv_of(x, y):
    return [round(x / CANVAS[0], 6), round(1 - y / CANVAS[1], 6)]


def memory() -> dict:
    mib = lambda w, h: round(w * h * 4 * 4 / 3 / 2 ** 20, 2)
    return {'nearGpuMiB': mib(*CANVAS), 'farGpuMiB': mib(CANVAS[0] // 2, CANVAS[1] // 2),
            'note': 'RGBA8 with a full mip chain. Both doors are baked (feathered joints), so one texture holds two door images; a single 1024x2048 canvas with runtime UV strips would need 10.67 MiB but leaves hard seams (fail, see strips.seamHardCut).'}


def batches() -> dict:
    b = json.loads((ROOT / 'artifacts/phase04c/04c-g3/budget/bench-g3-painted.json').read_text(encoding='utf-8'))
    rec = None
    def walk(o):
        nonlocal rec
        if isinstance(o, dict):
            if o.get('chunkId') == TEMPLE_CHUNK and 'full' in o:
                rec = o
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(b)
    full = rec['full']
    return {'chunk': TEMPLE_CHUNK, 'source': 'artifacts/phase04c/04c-g3/budget/bench-g3-painted.json (G3 costs, 309/309 chunks matched Codex F4)',
            'drawCallsC3M': full['g2']['C3M'], 'budget': 16, 'keys': full['keys'],
            'ownMaterial': full['g2']['C3M'] + 1,
            'verdict': ('a door material of its own would take this chunk to '
                        f"{full['g2']['C3M'] + 1} > 16: not allowed. Batch-neutral path: the door shares the 'ornament' material "
                        "(already in this chunk, untextured, vertex colours): give it this map and give every other ornament vertex the constant UV of the white block "
                        "(constant UV -> zero derivatives -> mip level 0 -> exact white x vertex colour, so other ornaments look as now). "
                        'If Codex cannot do that (Kit / materials are Codex files) or frees a batch another way, the door stays geometric.')}


# ---------------------------------------------------------------- 5. records
def rect(door, plans, k):
    return [SLOT_X[k], 0, door['size'][0], plans[k]['keptHeightPx']]


def records(door, facts, cam, plans, clar, col, close, mem, bat, policy, recheck, near, far) -> None:
    dens_min = policy['minPxPerM']
    surfaces = [{'id': f'temple.door.{k}', 'worldSizeM': p['openingM'], 'rectPx': rect(door, plans, k), 'pxPerM': p['pxPerM']} for k, p in plans.items()]
    usage = {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
             'surfaces': ['temple.door.main (2.1×3.0 m, both leaves)', 'temple.door.side (1.3×2.5 m, both leaves)'],
             'worldSizeM': plans['main']['openingM'], 'mipmaps': True, 'anisotropy': 4,
             'texelDensity': {'reference': policy['reference'], 'minPxPerM': dens_min, 'maxAnisotropyPct': policy['maxAnisotropyPct'], 'surfaces': surfaces},
             'notes': [f'用法見 {rel(CONTRACT)}；一張貼圖內有烘焙好的主門與側門，各用一個 quad。',
                       f"批次：不得自成材質（廟所在分區 {TEMPLE_CHUNK} 已 {bat['drawCallsC3M']} 批）；與 ornament 共用材質，其他 ornament 頂點用白塊 UV {uv_of(WHITE[0] + WHITE[2] / 2, WHITE[1] + WHITE[3] / 2)}。"]}
    v = door['verdict']
    old = [f'{k}：{val}' for k, val in v.items()]
    notes = (['【原規格（G3-4 §3.1）判定，保留】'] + old +
             ['【2026-12-17 使用者決定：不重新生成，改以實際映射尺寸的 texel density 驗收】',
              f"建造器實際門扇：主門 {facts['doorsM']['main']['opening']} m、側門 {facts['doorsM']['side']['opening']} m（廟寬 W={facts['facadeWidthW']} m，兩者都取上限）。",
              f"密度更正：原規格單扇 1024 px 對主門扇 {facts['doorsM']['main']['leaf'][0]} m 為 {recheck['specIntentPxPerM']['main']} px/m（先前寫的 853.3 是 1024/1.2，1.2 m 不是建造器尺寸）；先前的 845 px/m 是把整張 887 px 當成一扇，但 v3 是雙扇，每扇 {door['leafWidthsPx'][0]} px，實際為主門 {plans['main']['pxPerM'][0]}、側門 {plans['side']['pxPerM'][0]} px/m。與原規格意圖的差距是 {recheck['v3VsSpecIntentPct']['main']}%，不是 −0.94%。",
              f"新門檻：{dens_min} px/m（{policy['reference']['viewportHeightPx']} px 高、FOV {policy['reference']['fovDeg']}°、最近 {policy['reference']['minCameraDistanceM']} m 時 1 texel ≈ 1 畫面 px）：主門 {plans['main']['pxPerM'][0]}、側門 {plans['side']['pxPerM'][0]} → pass；各向差 {plans['main']['anisotropyPct']}%／{plans['side']['anisotropyPct']}%（上限 {policy['maxAnisotropyPct']}%）→ pass。",
              f"DPR {cam['dprCap']} 高解析螢幕在最近距離放大 ×{close['screenScale']['minDistance@dprCap']}：記錄，不是門檻。",
              f"清晰度：放大檢查 RMSE {clar[DOOR]['halveRestoreRmse']}（同批古銅窗 {clar[fa.BRONZE]['halveRestoreRmse']}、店面 {clar[fa.STORE]['halveRestoreRmse']}），不是放大圖。",
              f"門釘：每扇 3 欄；主門保留 {plans['main']['studRowsKept']} 列（刪 {plans['main']['studRowsRemoved']} 列，接縫處列距 {plans['main']['studPitchAcrossJointPx']} px，原列距約 169）、側門保留全部 {plans['side']['studRowsKept']} 列（只刪上下素面鑲板內 {[c['rowsPx'] for c in plans['side']['cuts']]}）。規格的 5 欄、門環與金屬包邊仍是 deviation。",
              f"接縫（規格週期門檻 ≤ 3%，G2 同一概念的不透明版）：硬切主門 {plans['main']['seamHardCut']['perJointPct']}%、側門 {plans['side']['seamHardCut']['perJointPct']}% → fail，不採用；前後各 {FEATHER} 列交叉淡化（只混原像素）後主門 {plans['main']['seamFeathered']['perJointPct']}%、側門 {plans['side']['seamFeathered']['perJointPct']}% → pass。切點是依這個指標在素面木紋候選中挑出；原圖未動過的素面木紋同指標中位數 {plans['main']['seamFeathered']['untouchedPlainWoodPct']['median']}%、p90 {plans['main']['seamFeathered']['untouchedPlainWoodPct']['p90']}%。",
              f"色彩：門板紅 Lab {col['redArea']['lab']}，對色票 #b5392e ΔE76 {col['redArea']['deltaE76']}；整張飽和度 {col['wholeImageSaturation']} 仍 > 0.42（色票本身 0.746），依規格 pass-with-notes。",
              f"記憶體：near {mem['nearGpuMiB']} MiB、far {mem['farGpuMiB']} MiB（RGBA8＋mip）。",
              '場景內 GPU 檢查（光照、色彩倍率、與鄰近手繪面的一致性）在 Codex 整合時做，尚未驗證。'])
    rec = fa.card_record(DOOR, '廟門門板 v3（紅木雙扇門＋門釘）', 'card', SRC, [near, far], None, None, usage,
                         {'visual': 'pass-with-notes', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes',
                          'minification': 'pass', 'notes': notes, 'reviewedBy': REVIEWER, 'reviewedAt': fa.TODAY,
                          'metrics': {'file': rel(OUT / 'door-v3-density.json')},
                          'previews': [rel(OUT / 'door-v3-mapping.jpg'), rel(OUT / 'door-v3-closeup.jpg'), rel(OUT / 'door-v3-review.jpg')]},
                         processing=[{'step': 'bake', 'params': {k: {'keepRowsPx': p['keepRowsPx'], 'featherRows': FEATHER} for k, p in plans.items()},
                                      'note': 'Rows of the original kept at 1:1 (no resampling, no upscale, no stretch); each joint cross-faded over 2x16 rows of original plain-wood pixels.'},
                                     {'step': 'canvas', 'params': {'size': list(CANVAS), 'rectPx': {k: rect(door, plans, k) for k in plans}, 'padding': 'edge-extension', 'whiteBlockPx': list(WHITE)}},
                                     {'step': 'far', 'params': {'size': [CANVAS[0] // 2, CANVAS[1] // 2], 'filter': 'box'}},
                                     {'step': 'encode', 'params': {'format': 'webp', 'quality': 90, 'method': 6}}],
                         status='ready',
                         known=['原規格尺寸判定 fail（887×1774 < 1024×2048）保留在 review.notes 與 docs/phase-04c-final-assets.md §1.2，未改寫。',
                                '版面與規格不同：雙扇、每扇 3 欄門釘、無門環與金屬包邊（規格 deviation，保留）。',
                                f"不得以獨立材質接入：會使 {TEMPLE_CHUNK} 變成 {bat['ownMaterial']} 批。",
                                '場景內 GPU 檢查未做（Codex 測試期間不跑高負載 GPU）。'])
    fa.write_json(fa.RECORDS / f'{DOOR}.json', rec)
    prov = fa.provenance_card(DOOR, SRC, '3.1', 'Accepted on 2026-12-17 by texel density after the owner decided not to regenerate; the size verdict of the spec (fail) is kept in the record.')
    prov['tools'].append({'name': 'saunter-phase04c-door-v3', 'version': 'scripts/phase04c/door_v3.py', 'license': 'project-owned', 'kind': 'deterministic'})
    prov['reviewedBy'] = REVIEWER
    fa.write_json(fa.PROV / f'prov-p04c-{DOOR}.json', prov)


def contract(door, facts, cam, plans, mem, bat, near, far) -> None:
    def uvr(k):
        x, y, w, h = rect(door, plans, k)
        return [uv_of(x, 0)[0], uv_of(0, y + h)[1], uv_of(x + w, 0)[0], uv_of(0, y)[1]]
    doc = {'schemaVersion': 1, 'id': 'temple-door-v3-contract', 'status': 'proposal for Codex integration; the site does not load it',
           'generatedBy': 'scripts/phase04c/door_v3.py', 'assetId': DOOR, 'docs': ['docs/phase-04c-final-assets.md §1.2'],
           'uvConvention': 'uv = [u0, v0, u1, v1], v up (three.js flipY = true)',
           'texture': {'near': near['path'], 'far': far['path'], 'size': list(CANVAS), 'farSize': [CANVAS[0] // 2, CANVAS[1] // 2],
                       'colorSpace': 'srgb', 'wrap': 'ClampToEdge', 'mipmaps': True, 'anisotropy': 4, 'alphaMode': 'opaque', 'memory': mem},
           'builder': facts,
           'doors': {k: {'openingM': p['openingM'], 'rectPx': rect(door, plans, k), 'uv': uvr(k), 'pxPerM': p['pxPerM'],
                         'rule': 'one quad over the whole opening (both leaves), uv as given; the baked image has the opening aspect, so nothing is stretched'} for k, p in plans.items()},
           'otherWidths': ('temple.ts gives w = min(2.1, 0.3 W) and min(1.3, 0.18 W); the only temple in the data has W = '
                           f"{facts['facadeWidthW']} m, so both doors take the maximum. For W < {facts['widthNeededForMaxDoors']['side']} m the aspect changes: "
                           'rebake with scripts/phase04c/door_v3.py (new version) instead of stretching.'),
           'geometry': {'replace': "the 'wood' door quad of temple.ts and its 3x2 'ornament' stud boxes", 'keep': 'stone frame, reveals, plaque'},
           'batch': bat,
           'sharedMaterial': {'material': 'ornament', 'whiteBlockPx': list(WHITE), 'whiteUv': uv_of(WHITE[0] + WHITE[2] / 2, WHITE[1] + WHITE[3] / 2),
                              'rule': "door quads use the UVs above with vertex colour #ffffff (or the colorMultiplier); every other 'ornament' vertex gets whiteUv, so it shows its vertex colour as before"},
           'colour': {'colorMultiplier': '#ffffff', 'note': 'saturation is above the style mean (pass-with-notes); decide a multiplier only after the in-scene GPU check'},
           'fallback': {'noTexture': 'keep the current geometric door and studs', 'lowQuality': f'far output ({CANVAS[0] // 2}x{CANVAS[1] // 2})',
                        'noSharedMaterial': 'do not add a material: keep the geometric door'},
           'release': 'one texture for the scene, ref-counted like the other atlases; dispose when no temple chunk is at LOD0',
           'verification': {'offline': 'done (density, bake and seams, clarity, colour, close-range sampling, memory, batches)', 'gpuInScene': 'not done: Codex tests were running; do it at integration'}}
    fa.write_json(CONTRACT, doc)


# ---------------------------------------------------------------- policy (single source of the density reference)
def density_policy(cam: dict) -> dict:
    pol = json.loads(POLICY.read_text(encoding='utf-8'))
    d = pol['textures'].get('nearTexelDensity')
    assert d, 'license-policy.json textures.nearTexelDensity missing'
    ref = d['reference']
    assert (ref['viewportHeightPx'], ref['fovDeg'], ref['minCameraDistanceM']) == (cam['viewport'][1], cam['fovDeg'], cam['minCameraDistanceM']), \
        f'policy reference {ref} no longer matches the site camera {cam}'
    need = ref['viewportHeightPx'] / (2 * ref['minCameraDistanceM'] * math.tan(math.radians(ref['fovDeg'] / 2)))
    return {'reference': ref, 'minPxPerM': round(math.ceil(need * 10) / 10, 1), 'maxAnisotropyPct': d['maxAnisotropyPct']}


def main(validate_only: bool) -> None:
    door = fa.door_review()
    facts = builder_facts(); cam = camera_facts(); policy = density_policy(cam)
    plans = plan_strips(door, facts['doorsM'])
    clar = clarity(); col = colour(door); close = closeup(plans, cam); mapping_sheet(plans, facts['doorsM'])
    mem = memory(); bat = batches()
    spec = {k: round(1024 / v['leaf'][0], 1) for k, v in facts['doorsM'].items()}
    # the pair image (both leaves) spans the whole opening: same figure as usage.texelDensity (rect width / opening width)
    v3 = {k: plans[k]['pxPerM'][0] for k, v in facts['doorsM'].items()}
    claimed = {'specClaimed': 853.3, 'v3Claimed': 845.0, 'claimedDiffPct': round((845 - 853.3) / 853.3 * 100, 2),
               'whereFrom': {'853.3': '1024 px / 1.2 m (DOOR_SPEC in final_assets.py): 1.2 m is not a door size in temple.ts',
                             '845': '887 px / 1.05 m: the whole 887 px image as ONE leaf; v3 is a pair, 443 px per leaf'}}
    recheck = {'specIntentPxPerM': spec, 'v3PxPerM': v3, 'v3VsSpecIntentPct': {k: round((v3[k] / spec[k] - 1) * 100, 1) for k in spec}, 'claimed': claimed}
    metrics = {'generatedBy': 'scripts/phase04c/door_v3.py', 'date': fa.TODAY, 'source': {'path': rel(SRC), 'sha256': sha256(SRC), 'size': door['size']},
               'builder': facts, 'camera': cam, 'policy': policy, 'densityRecheck': recheck, 'strips': plans,
               'clarity': clar, 'colour': col, 'closeup': close, 'memory': mem, 'batches': bat}
    write_json(OUT / 'door-v3-density.json', metrics)
    print(json.dumps({'recheck': recheck, 'policy': policy, 'strips': {k: {x: p[x] for x in ('pxPerM', 'anisotropyPct', 'studRowsKept', 'cuts')} for k, p in plans.items()},
                      'clarity': clar, 'colour': col['redArea'], 'close': close['screenScale'], 'mem': mem, 'batch': bat['drawCallsC3M']}, ensure_ascii=False, indent=1))
    if validate_only:
        return
    c = canvas(plans)
    near = g2.save_webp(c, fa.PUBLIC / DOOR / 'base-color.webp', False); near['role'] = 'near'
    far = g2.save_webp(g2.box_down(c.astype(float)), fa.PUBLIC / DOOR / 'base-color-far.webp', False); far['role'] = 'far'
    near = {k: near[k] for k in ('role', 'path', 'sha256', 'size', 'format', 'alpha', 'bytes')}
    far = {k: far[k] for k in ('role', 'path', 'sha256', 'size', 'format', 'alpha', 'bytes')}
    records(door, facts, cam, plans, clar, col, close, mem, bat, policy, recheck, near, far)
    contract(door, facts, cam, plans, mem, bat, near, far)
    print('published', near['bytes'], far['bytes'])


if __name__ == '__main__':
    main('--validate' in sys.argv)
