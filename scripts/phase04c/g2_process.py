"""Phase 04C-G2: acceptance metrics, processing and records for the two P0 trims and the rejected door v2.

  python scripts/phase04c/g2_process.py            # validate + process + records + manifest + contract
  python scripts/phase04c/g2_process.py --validate # metrics and review sheets only (no outputs, no records)

Inputs (never modified, sha256 recorded):
  data-src/phase04/images/incoming/p04-trim-ironwork-v1.png
  data-src/phase04/images/incoming/p04-trim-window-framed-v1.png
  data-src/phase04/images/incoming/p04-card-temple-door-v2.png
Outputs:
  artifacts/phase04c/04c-g2/validation/*            acceptance sheets + metrics.json
  public/assets/phase04/textures/p04-trim-*/base-color{,-far}.webp   (accepted only)
  data-src/phase04/texture-assets/*.json, data-src/phase04/provenance/*.json
  data-src/phase04/textures/lod-trim-contract-v1.json   (delivery contract for Codex; not loaded by the site)
  (public/assets/phase04/textures/manifest.json is NOT modified: Codex adds the entries when integrating)

Layout (docs/phase-04c-g2-atlas-design.md): 512 px power-of-two slots aligned to their size, content fitted inside a
384 px square (aspect kept) with >= 64 px padding -> box-filtered mips never mix slots and bilinear filtering stays in the
slot down to mip level 6 (slot 8 px, padding 1 px). Ironwork padding wraps in U (modules repeat); in V it wraps for grille-hbar (repeats in V) and is transparent otherwise;
window padding clamps. Coverage-preserving alpha scales per cell and level are stored in the records.
"""
from __future__ import annotations

import json
import struct
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from texture_common import ROOT, INCOMING, sha256, font, checker, write_json, rel  # noqa: E402

OUT = ROOT / 'artifacts/phase04c/04c-g2/validation'
PUBLIC = ROOT / 'public/assets/phase04/textures'
RECORDS = ROOT / 'data-src/phase04/texture-assets'
PROV = ROOT / 'data-src/phase04/provenance'
CONTRACT = ROOT / 'data-src/phase04/textures/lod-trim-contract-v1.json'
TODAY = '2026-12-17'
REVIEWER = 'Claude Code (Phase 04C-G2 visual + metric acceptance; user acceptance pending)'
STYLE = 'painted-coast-v1'

SLOT, PAD, MAXLEVEL = 512, 64, 6
CONTENT = SLOT - 2 * PAD  # 384
ALPHA_TEST = 0.5

IRON = 'p04-trim-ironwork-v1'
WIN = 'p04-trim-window-framed-v1'
DOOR = 'p04-card-temple-door-v2'

# ---------------------------------------------------------------- cell definitions (design values, not measurements)
# moduleM = world size of one module: straight-bar patterns are set by the bar pitch of the G spec (125 / 110 / 140 mm),
# decorative ones by height with the painted aspect kept. stretchV: V maps to the opening / railing height.
IRON_CELLS = [
    dict(id='grille-vbar', label='直條鐵窗', pitchM=0.125, axis='x', heightM=1.4, stretchV=True, lod='LOD1 (baked into window trim); not for LOD0 cards',
         spec='22 mm bars, ~125 mm pitch'),
    dict(id='grille-hbar', label='橫條鐵窗', pitchM=0.110, axis='y', heightM=1.4, stretchV=False, lod='LOD1 (baked into window trim); not for LOD0 cards',
         spec='25 mm flat bars, ~110 mm pitch'),
    dict(id='grille-floral', label='傳統窗花（五瓣花）', heightM=1.4, stretchV=False, lod='LOD0 card with geometric frame; LOD1 card', spec='0.6-0.8 m period'),
    dict(id='rail-vbar', label='直條欄杆', pitchM=0.140, axis='x', heightM=0.9, stretchV=True, lod='LOD1 card', spec='22 mm posts, ~140 mm pitch, no handrail'),
    dict(id='rail-castiron', label='鑄鐵花欄', heightM=0.9, stretchV=False, lod='LOD0 card, LOD1 card', spec='0.6-0.9 m period, no handrail'),
    dict(id='rail-breezeblock', label='水泥花格欄杆', heightM=0.9, stretchV=False, lod='LOD0 card, LOD1 card', spec='0.4-0.6 m period'),
]
WIN_CELLS = [  # row-major order of the eight painted windows
    dict(id='alu-slider', label='鋁框雙扇橫拉窗', heightM=1.2, tags=['townhouse', 'detached', 'shophouse-upper']),
    dict(id='alu-slider-transom', label='鋁框橫拉窗＋上氣窗', heightM=1.5, tags=['townhouse', 'shophouse-upper', 'detached']),
    dict(id='wood-4pane', label='木框四分格窗', heightM=1.2, tags=['old-house', 'detached', 'temple-annex']),
    dict(id='louvre', label='玻璃百葉窗（浴室）', heightM=0.8, tags=['bathroom', 'small-opening']),
    dict(id='alu-transom-large', label='大片固定窗＋三格氣窗', heightM=1.8, tags=['detached', 'ground-floor', 'large-block']),
    dict(id='enclosed-balcony', label='封閉陽台鋁窗（含下方鋁板）', heightM=2.2, tags=['balcony-enclosure', 'townhouse']),
    dict(id='alu-tall-narrow', label='細長鋁窗', heightM=1.8, tags=['townhouse', 'stair']),
    dict(id='awning-open', label='推射窗（開啟）', heightM=0.9, tags=[], excluded=True),
]
GRILLED = [('vbar', 'grille-vbar', ['alu-slider', 'alu-slider-transom', 'wood-4pane', 'louvre', 'alu-transom-large', 'enclosed-balcony', 'alu-tall-narrow']),
           ('hbar', 'grille-hbar', ['alu-slider', 'alu-slider-transom'])]


# ---------------------------------------------------------------- helpers
def rgba(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert('RGBA')).astype(np.float64)


def runs(v: np.ndarray) -> list[tuple[int, int]]:
    """[(start, length)] of True runs."""
    out, on, s = [], False, 0
    for i, x in enumerate(v):
        if x and not on:
            s, on = i, True
        elif not x and on:
            out.append((s, i - s)); on = False
    if on:
        out.append((s, len(v) - s))
    return out


def components(alpha: np.ndarray, thr=127, min_px=2000) -> list[tuple[int, int, int, int]]:
    lab, k = nd.label(alpha > thr)
    boxes = []
    for i, sl in enumerate(nd.find_objects(lab)):
        if (lab[sl] == i + 1).sum() >= min_px:
            boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
    rows = sorted(boxes, key=lambda b: b[1])
    split = (min(b[1] for b in rows) + max(b[1] for b in rows)) / 2
    return sorted(boxes, key=lambda b: (b[1] > split, b[0]))


def c2pa_facts(path: Path) -> dict | None:
    """Readable facts of the embedded C2PA manifest (caBX chunk). Signature is NOT verified here."""
    b = path.read_bytes(); i = 8
    while i < len(b):
        n = struct.unpack('>I', b[i:i + 4])[0]; t = b[i + 4:i + 8]; d = b[i + 8:i + 8 + n]
        if t == b'caBX':
            s = d.decode('latin1')
            mid = re.search(r'urn:c2pa:[0-9a-f-]{36}', s)
            gen = 'OpenAI Media Service API' if 'OpenAI Media Service API' in s else None
            acts = [{'action': a, 'when': w} for a, w in re.findall(r'(c2pa\.(?:created|converted|watermarked\.unbound))dwhen.{1,3}?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)', s)]
            signer = 'OpenAI OpCo, LLC / OpenAI Media Service' if 'OpenAI OpCo, LLC' in s else None
            return {'manifestId': mid.group(0) if mid else None, 'claimGenerator': gen, 'actions': acts, 'signer': signer}
        i += 12 + n
    return None


def alpha_report(a: np.ndarray) -> dict:
    al = a[..., 3]
    n = al.size
    return {'transparentPct': round(100 * (al == 0).sum() / n, 2), 'opaque255Pct': round(100 * (al == 255).sum() / n, 2),
            'near240to254Pct': round(100 * ((al >= 240) & (al < 255)).sum() / n, 2), 'faint1to15Pct': round(100 * ((al > 0) & (al < 16)).sum() / n, 2),
            'mid16to223Pct': round(100 * ((al >= 16) & (al < 224)).sum() / n, 2)}


def edge_width(al: np.ndarray) -> float:
    """Mean soft-edge width in px: semi-transparent pixels per boundary pixel of the alpha>=128 shape."""
    solid = al >= 128
    boundary = solid & ~nd.binary_erosion(solid)
    soft = (al >= 16) & (al < 224)
    return round(float(soft.sum() / max(1, boundary.sum())), 2)


def clean_alpha(a: np.ndarray, drop=16, snap=224, keep_frac=0.005) -> tuple[np.ndarray, dict]:
    a = a.copy(); al = a[..., 3]
    dropped = int(((al > 0) & (al < drop)).sum()); snapped = int(((al >= snap) & (al < 255)).sum())
    al[al < drop] = 0; al[al >= snap] = 255
    lab, k = nd.label(al > 0)
    specks = 0
    if k > 1:
        sizes = nd.sum(np.ones_like(al), lab, range(1, k + 1)); big = sizes.max()
        for i, s in enumerate(sizes):
            if s < keep_frac * big:
                al[lab == i + 1] = 0; specks += 1
    a[..., 3] = al
    return a, {'dropBelow': drop, 'snapToOpaqueFrom': snap, 'pixelsDropped': dropped, 'pixelsSnapped': snapped, 'specksRemoved': specks}


def bleed(a: np.ndarray, known: np.ndarray, iterations=48) -> np.ndarray:
    """Replace RGB of not-known pixels by the mean of known neighbours, growing outward (no halo in mips)."""
    rgb = a[..., :3].copy(); known = known.copy()
    for _ in range(iterations):
        if known.all():
            break
        acc = np.zeros_like(rgb); cnt = np.zeros(known.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            k = np.roll(known, (dy, dx), (0, 1)); acc += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]; cnt += k
        grow = (~known) & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]; known |= grow
    if not known.all():
        rgb[~known] = rgb[known].mean(0)
    out = a.copy(); out[..., :3] = rgb
    return out


def resize(a: np.ndarray, w: int, h: int) -> np.ndarray:
    chans = [np.asarray(Image.fromarray(a[..., c].astype(np.float32), 'F').resize((w, h), Image.LANCZOS)) for c in range(a.shape[2])]
    return np.clip(np.stack(chans, -1), 0, 255)


def fit(w: int, h: int, box=CONTENT) -> tuple[int, int]:
    s = box / max(w, h)
    return max(4, int(round(w * s))), max(4, int(round(h * s)))


def place(atlas: np.ndarray, img: np.ndarray, sx: int, sy: int, wrap_u: bool, pad_v: str = 'clamp') -> list[int]:
    """Put img centred in the slot at (sx, sy); fill the rest of the slot.
    U: wrap (modules repeat) or clamp. V: clamp (opaque cells), wrap (cells repeating in V) or transparent
    (alpha 0, RGB of the edge row: clamping an edge rail into the padding would fatten it in every mip level)."""
    h, w = img.shape[:2]
    cx, cy = sx + (SLOT - w) // 2, sy + (SLOT - h) // 2
    yy = np.arange(SLOT) - (cy - sy)
    ys = np.mod(yy, h) if pad_v == 'wrap' else np.clip(yy, 0, h - 1)
    xs = np.arange(SLOT) - (cx - sx)
    xs = np.mod(xs, w) if wrap_u else np.clip(xs, 0, w - 1)
    block = img[ys][:, xs].copy()
    if pad_v == 'transparent':
        block[(yy < 0) | (yy >= h), :, 3] = 0
    atlas[sy:sy + SLOT, sx:sx + SLOT] = block
    return [int(cx), int(cy), int(w), int(h)]


def box_down(a: np.ndarray) -> np.ndarray:
    """One box-filter mip step on straight-alpha RGBA (RGB averaged premultiplied)."""
    h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    a = a[:h, :w]
    al = a[..., 3:4] / 255
    pm = np.concatenate([a[..., :3] * al, al], -1)
    s = (pm[0::2, 0::2] + pm[1::2, 0::2] + pm[0::2, 1::2] + pm[1::2, 1::2]) / 4
    out = np.zeros_like(s)
    out[..., 3] = s[..., 3] * 255
    nz = s[..., 3] > 1e-6
    out[..., :3][nz] = s[..., :3][nz] / s[..., 3][nz][:, None]
    return out


def coverage(al: np.ndarray, s=1.0) -> float:
    return float((np.minimum(255, al * s) >= ALPHA_TEST * 255).mean())


def coverage_scales(atlas: np.ndarray, cells: list[dict], levels=MAXLEVEL) -> list[list[float]]:
    """Per cell, per mip level 1..levels: alpha scale that restores the level-0 alpha-test coverage of the cell content."""
    chain = [atlas]
    for _ in range(levels):
        chain.append(box_down(chain[-1]))
    out = []
    for c in cells:
        x, y, w, h = c['content']
        target = coverage(atlas[y:y + h, x:x + w, 3])
        sc = []
        for L in range(1, levels + 1):
            f = 2 ** L
            x0, y0, x1, y1 = x // f, y // f, max(x // f + 1, (x + w) // f), max(y // f + 1, (y + h) // f)
            al = chain[L][y0:y1, x0:x1, 3]
            lo, hi = 1.0, 8.0
            if coverage(al) >= target:
                sc.append(1.0); continue
            for _ in range(24):
                mid = (lo + hi) / 2
                lo, hi = (lo, mid) if coverage(al, mid) >= target else (mid, hi)
            sc.append(round(hi, 3))
        out.append(sc)
    return out


def save_webp(a: np.ndarray, path: Path, alpha: bool, quality=90) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(np.round(a).astype(np.uint8), 'RGBA')
    if alpha:
        im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=100, exact=True)
    else:
        im.convert('RGB').save(path, 'WEBP', quality=quality, method=6)
    return {'path': rel(path), 'sha256': sha256(path), 'size': [im.width, im.height], 'format': 'webp', 'alpha': alpha, 'bytes': path.stat().st_size}


def over(a: np.ndarray, color) -> Image.Image:
    bg = np.empty(a.shape[:2] + (3,)); bg[:] = color
    al = a[..., 3:4] / 255
    return Image.fromarray(np.round(a[..., :3] * al + bg * (1 - al)).astype(np.uint8), 'RGB')


def on_checker(a: np.ndarray) -> Image.Image:
    bg = np.asarray(checker(a.shape[1], a.shape[0], 12)).astype(np.float64)
    al = a[..., 3:4] / 255
    return Image.fromarray(np.round(a[..., :3] * al + bg * (1 - al)).astype(np.uint8), 'RGB')


def caption(img: Image.Image, text: str, size=16) -> Image.Image:
    f = font(size); lines = text.split('\n'); bar = (size + 6) * len(lines) + 10
    out = Image.new('RGB', (img.width, img.height + bar), (24, 26, 30)); out.paste(img, (0, 0))
    d = ImageDraw.Draw(out)
    for i, line in enumerate(lines):
        d.text((6, img.height + 5 + i * (size + 6)), line, fill=(235, 235, 235), font=f)
    return out


def grid(images: list[Image.Image], cols: int, bg=(24, 26, 30), gap=6) -> Image.Image:
    w = max(i.width for i in images); h = max(i.height for i in images); rows = (len(images) + cols - 1) // cols
    out = Image.new('RGB', (cols * w + (cols + 1) * gap, rows * h + (rows + 1) * gap), bg)
    for k, im in enumerate(images):
        out.paste(im, (gap + (k % cols) * (w + gap), gap + (k // cols) * (h + gap)))
    return out


def alpha_classes(a: np.ndarray) -> Image.Image:
    al = a[..., 3]; v = np.zeros(al.shape + (3,), np.uint8)
    v[al > 0] = (255, 0, 255); v[al >= 16] = (255, 190, 0); v[al >= 128] = (110, 110, 110); v[al >= 224] = (235, 235, 235); v[al == 255] = (255, 255, 255)
    return Image.fromarray(v)


# ---------------------------------------------------------------- ironwork
def process_ironwork(src: np.ndarray) -> tuple[list[dict], np.ndarray, dict]:
    boxes = components(src[..., 3])
    assert len(boxes) == 6, f'expected 6 ironwork panels, found {len(boxes)}'
    cells, mods, totals = [], [], {'pixelsDropped': 0, 'pixelsSnapped': 0, 'specksRemoved': 0}
    for spec, (x0, y0, x1, y1) in zip(IRON_CELLS, boxes):
        m = 6
        crop = src[max(0, y0 - m):y1 + m, max(0, x0 - m):x1 + m]
        before = {'edgeWidthPx': edge_width(crop[..., 3]), **alpha_report(crop)}
        crop, st = clean_alpha(crop)
        for k in totals:
            totals[k] += st[k]
        al = crop[..., 3]
        solid = al >= 128
        H = crop.shape[0]
        band = solid[int(H * .3):int(H * .7)].mean(0)
        posts = runs(band > 0.9)
        cl = posts[0][0] + posts[0][1] // 2; cr = posts[-1][0] + posts[-1][1] // 2
        rows = np.where(solid.any(1))[0]
        r0, r1 = rows[0], rows[-1] + 1
        if spec.get('axis') == 'y':  # horizontal bars repeat in V too: cut through the centres of the outer bars
            W = crop.shape[1]
            bars = runs(solid[:, int(W * .3):int(W * .7)].mean(1) > 0.9)
            r0, r1 = bars[0][0] + bars[0][1] // 2, bars[-1][0] + bars[-1][1] // 2
        mod = crop[r0:r1, cl:cr]
        mod = bleed(mod, mod[..., 3] >= 128)
        # seam: the excluded column cr (right post centre) must match the first module column (left post centre)
        nxt = crop[r0:r1, cr, 3]; first = mod[:, 0, 3]
        step = np.abs(np.diff(mod[..., 3], axis=1)).mean()
        seam = round(float(((nxt >= 128) != (first >= 128)).mean() * 100), 2)  # % of rows whose coverage differs across the joint
        seam_ratio = round(float(np.abs(nxt - first).mean() / max(step, 1e-6)), 2)
        meas = {'sourceBox': [int(max(0, x0 - m) + cl), int(max(0, y0 - m) + r0), int(max(0, x0 - m) + cr), int(max(0, y0 - m) + r1)],
                'modulePx': [int(mod.shape[1]), int(mod.shape[0])], 'seamMismatchPct': seam, 'seamStepRatio': seam_ratio, 'edgeWidthPxBefore': before['edgeWidthPx'],
                'edgeWidthPxAfter': edge_width(mod[..., 3]), 'alphaBefore': {k: before[k] for k in before if k != 'edgeWidthPx'}, 'cleanup': st,
                'meanRGB': [int(v) for v in mod[..., :3][mod[..., 3] >= 128].mean(0).round()]}
        # bar proportions for straight-bar patterns
        if spec.get('pitchM'):
            prof = mod[..., 3] >= 128
            if spec['axis'] == 'x':
                r = runs(prof[int(prof.shape[0] * .5)])
            else:
                r = runs(prof[:, int(prof.shape[1] * .5)])
            widths = [n for _, n in r]; centres = [s + n / 2 for s, n in r]
            pitch = float(np.median(np.diff(centres))) if len(centres) > 1 else float('nan')
            bw = float(np.median(widths))
            ratio = bw / pitch
            spec_ratio = {'grille-vbar': 0.022 / 0.125, 'grille-hbar': 0.025 / 0.110, 'rail-vbar': 0.022 / 0.140}[spec['id']]
            along = mod.shape[1] if spec['axis'] == 'x' else mod.shape[0]
            pitches = int(round(along / pitch))
            meas.update({'barPx': round(bw, 1), 'pitchPx': round(pitch, 1), 'barToPitch': round(ratio, 3), 'specBarToPitch': round(spec_ratio, 3),
                         'barWidthMAtSpecPitch': round(ratio * spec['pitchM'], 4), 'barDeviationPct': round(100 * (ratio / spec_ratio - 1), 1), 'pitches': pitches})
            if spec['axis'] == 'x':
                module = [round(pitches * spec['pitchM'], 3), spec['heightM']]
            else:
                px_per_m = pitch / spec['pitchM']
                module = [round(mod.shape[1] / px_per_m, 3), round(pitches * spec['pitchM'], 3)]
                meas['verticalRepeatHint'] = f'{pitches} pitches per module (cut at outer bar centres): repeat round(openingHeight / {module[1]}) times in V'
                nxt_v = crop[r1, cl:cr, 3]; first_v = mod[0, :, 3]
                meas['seamMismatchPctV'] = round(float(((nxt_v >= 128) != (first_v >= 128)).mean() * 100), 2)
        else:
            module = [round(spec['heightM'] * mod.shape[1] / mod.shape[0], 3), spec['heightM']]
        # railing top rail (the spec asked for none): band of fully opaque rows at the top
        if spec['id'].startswith('rail-') and spec['id'] != 'rail-breezeblock':
            rowfull = (mod[..., 3] >= 128).mean(1)
            top = runs(rowfull > 0.85)
            if top and top[0][0] <= 4:
                meas['topRailPx'] = int(top[0][0] + top[0][1])
        cells.append({**spec, 'moduleM': module, 'measured': meas})
        mods.append(mod)
    return cells, mods, totals


def build_iron_atlas(cells: list[dict], mods: list[np.ndarray]) -> np.ndarray:
    atlas = np.zeros((1024, 2048, 4)); atlas[..., :3] = 96
    for i, (c, mod) in enumerate(zip(cells, mods)):
        w, h = fit(mod.shape[1], mod.shape[0])
        img = resize(mod, w, h)
        img[..., 3] = np.where(img[..., 3] >= 250, 255, np.where(img[..., 3] < 6, 0, img[..., 3]))
        sx, sy = (i % 4) * SLOT, (i // 4) * SLOT
        c['slot'] = [sx, sy, SLOT, SLOT]
        c['padV'] = 'wrap' if c.get('axis') == 'y' else 'transparent'
        c['content'] = place(atlas, img, sx, sy, wrap_u=True, pad_v=c['padV'])
        if 'topRailPx' in c['measured']:
            c['measured']['contentNoTopRail'] = [c['content'][0], c['content'][1] + int(round(c['measured']['topRailPx'] * h / mod.shape[0])),
                                                 c['content'][2], c['content'][3] - int(round(c['measured']['topRailPx'] * h / mod.shape[0]))]
    # transparent RGB of empty slots: mean ironwork colour (no dark/grey halo if ever sampled)
    known = atlas[..., 3] > 0
    atlas[..., :3][~known] = atlas[..., :3][atlas[..., 3] >= 128].mean(0)
    for i in range(len(cells), 8):  # reserved slots stay transparent
        pass
    return atlas


# ---------------------------------------------------------------- windows
def core_rect(al: np.ndarray, box) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = box
    for _ in range(400):
        moved = False
        sub = al[y0:y1, x0:x1] >= 200
        if sub[:, 0].mean() < .98: x0 += 1; moved = True
        if sub[:, -1].mean() < .98: x1 -= 1; moved = True
        if sub[0].mean() < .98: y0 += 1; moved = True
        if sub[-1].mean() < .98: y1 -= 1; moved = True
        if not moved:
            break
    return x0, y0, x1, y1


def frame_widths(rgb: np.ndarray) -> dict:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    glass = (g - r > 12) & (b - r > 8)
    H, W = glass.shape
    # the row / column with most glass (avoids mullions and transoms)
    ri = int(H * .3) + int(glass[int(H * .3):int(H * .7)].sum(1).argmax()); ci = int(W * .2) + int(glass[:, int(W * .2):int(W * .8)].sum(0).argmax())
    row = glass[ri]; col = glass[:, ci]
    xs = np.where(row)[0]; ys = np.where(col)[0]
    if not len(xs) or not len(ys):
        return {}
    L, R, T, B = int(xs[0]), int(W - 1 - xs[-1]), int(ys[0]), int(H - 1 - ys[-1])
    return {'leftPx': L, 'rightPx': R, 'topPx': T, 'bottomPx': B, 'leftRightDiffPct': round(100 * abs(L - R) / max(L, R, 1), 1)}


def process_windows(src: np.ndarray) -> tuple[list[dict], dict]:
    boxes = components(src[..., 3])
    assert len(boxes) == 8, f'expected 8 windows, found {len(boxes)}'
    cells, imgs = [], {}
    totals = {'pixelsDropped': int(((src[..., 3] > 0) & (src[..., 3] < 16)).sum())}
    for spec, box in zip(WIN_CELLS, boxes):
        x0, y0, x1, y1 = core_rect(src[..., 3], box)
        crop = src[y0:y1, x0:x1].copy()
        semi = int((crop[..., 3] < 255).sum())
        crop = bleed(crop, crop[..., 3] >= 200)
        crop[..., 3] = 255
        fw = frame_widths(crop[..., :3])
        aspect = round((x1 - x0) / (y1 - y0), 3)
        cells.append({**spec, 'moduleM': [round(spec['heightM'] * aspect, 3), spec['heightM']],
                      'measured': {'sourceBox': [int(x0), int(y0), int(x1), int(y1)], 'componentBox': [int(v) for v in box], 'aspect': aspect,
                                   'trimmedFromComponentPx': [int(x0 - box[0]), int(y0 - box[1]), int(box[2] - x1), int(box[3] - y1)],
                                   'semiTransparentInsideCore': semi, 'frame': fw,
                                   'meanRGB': [int(v) for v in crop[..., :3].reshape(-1, 3).mean(0).round()]}})
        imgs[spec['id']] = crop
    return cells, imgs, totals


def grille_overlay(win: np.ndarray, mod: np.ndarray, cell_iron: dict, win_cell: dict) -> np.ndarray:
    """Composite an ironwork module over a window at the world scale of both (bars over frame, as mounted outside)."""
    H, W = win.shape[:2]
    px_per_m = H / win_cell['heightM']
    mw = max(8, cell_iron['moduleM'][0] * px_per_m)
    nx = max(1, int(round(W / mw)))
    if cell_iron['id'] == 'grille-hbar':
        ny = max(1, int(round(win_cell['heightM'] / cell_iron['moduleM'][1])))
    else:
        ny = 1
    tw, th = int(round(W / nx)), int(round(H / ny))
    m = resize(mod, tw, th)
    tiled = np.tile(m, (ny, nx, 1))[:H, :W]
    if tiled.shape[0] < H or tiled.shape[1] < W:
        tiled = resize(tiled, W, H)
    al = tiled[..., 3:4] / 255
    out = win.copy()
    out[..., :3] = tiled[..., :3] * al + win[..., :3] * (1 - al)
    return out


def build_window_atlas(cells: list[dict], imgs: dict, iron_cells: list[dict], iron_mods: list[np.ndarray]) -> tuple[np.ndarray, list[dict]]:
    atlas = np.zeros((2048, 2048, 4)); atlas[..., 3] = 255
    order = [c for c in cells if not c.get('excluded')]
    entries = [(c, imgs[c['id']], None) for c in order]
    iron_by = {c['id']: (c, m) for c, m in zip(iron_cells, iron_mods)}
    for tag, iron_id, ids in GRILLED:
        ic, im = iron_by[iron_id]
        for wid in ids:
            wc = next(c for c in cells if c['id'] == wid)
            entries.append(({**wc, 'id': f'{wid}-{tag}', 'label': f"{wc['label']}＋{ic['label']}", 'derivedFrom': [WIN, IRON],
                             'tags': wc['tags'] + [f'grille-{tag}']}, grille_overlay(imgs[wid], im, ic, wc), iron_id))
    assert len(entries) <= 16
    out_cells = []
    for i, (c, img, _) in enumerate(entries):
        w, h = fit(img.shape[1], img.shape[0])
        r = resize(img, w, h); r[..., 3] = 255
        sx, sy = (i % 4) * SLOT, (i // 4) * SLOT
        cc = {k: v for k, v in c.items() if k not in ('excluded',)}
        cc['slot'] = [sx, sy, SLOT, SLOT]
        cc['content'] = place(atlas, r, sx, sy, wrap_u=False)
        out_cells.append(cc)
    return atlas, out_cells


# ---------------------------------------------------------------- review sheets
def sheet_ironwork(src, cells, mods, atlas):
    tiles = []
    for c, mod in zip(cells, mods):
        m = c['measured']
        prev = Image.new('RGB', (420, 300), (24, 26, 30))
        rep = np.concatenate([mod, mod, mod], 1)
        w, h = fit(rep.shape[1], rep.shape[0], 400)
        prev.paste(on_checker(resize(rep, w, h)), (10, 10))
        t = f"{c['id']}  module {m['modulePx'][0]}x{m['modulePx'][1]} px → {c['moduleM'][0]}×{c['moduleM'][1]} m\nseam {m['seamMismatchPct']}%  edge {m['edgeWidthPxBefore']}→{m['edgeWidthPxAfter']} px"
        if 'barToPitch' in m:
            t += f"\nbar/pitch {m['barToPitch']} (spec {m['specBarToPitch']}, {m['barDeviationPct']:+}%)"
        tiles.append(caption(prev, t, 14))
    g = grid(tiles, 3)
    caption(g, f'{IRON}: each module repeated 3× (cut at post centres), cleaned alpha on checker', 18).save(OUT / 'ironwork-modules.jpg', quality=90)
    # backgrounds
    small = resize(atlas, 1024, 512)
    bgs = [caption(over(small, c), n, 14) for c, n in (((236, 226, 206), 'plaster'), ((160, 70, 55), 'brick red'), ((150, 185, 215), 'sky'), ((40, 42, 46), 'dark'))]
    caption(grid(bgs, 2), f'{IRON} processed atlas (near, shown at 1/2) on four backgrounds: no halo / fringe', 18).save(OUT / 'ironwork-backgrounds.jpg', quality=90)
    a = alpha_classes(src).resize((627, 627), Image.NEAREST); b = alpha_classes(atlas).resize((1024, 512), Image.NEAREST)
    leg = 'white 255 | light 224-254 | grey 128-223 | orange 16-127 | magenta 1-15 | black 0'
    caption(a, 'source alpha classes\n' + leg, 14).save(OUT / 'ironwork-alpha-source.png')
    caption(b, 'processed atlas alpha classes\n' + leg, 14).save(OUT / 'ironwork-alpha-processed.png')


def sheet_windows(src, cells, imgs, atlas):
    tiles = []
    for c in cells:
        img = imgs[c['id']]; w, h = fit(img.shape[1], img.shape[0], 260)
        prev = Image.new('RGB', (300, 280), (24, 26, 30)); prev.paste(over(resize(img, w, h), (0, 0, 0)), (20, 10))
        m = c['measured']; f = m['frame']
        t = f"{c['id']}{'  [EXCLUDED]' if c.get('excluded') else ''}\naspect {m['aspect']}  frame L/R {f.get('leftPx')}/{f.get('rightPx')} px ({f.get('leftRightDiffPct')}%)"
        tiles.append(caption(prev, t, 13))
    caption(grid(tiles, 4), f'{WIN}: opaque core crops (sill / cap overhangs trimmed)', 18).save(OUT / 'windows-cells.jpg', quality=90)
    caption(Image.fromarray(np.round(atlas[..., :3]).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS),
            f'{WIN} processed atlas (2048², shown at 1/2): 7 plain + 7 vertical-bar + 2 horizontal-bar composites; slot 512, padding ≥ 64 (clamp)', 16).save(OUT / 'windows-atlas.jpg', quality=90)
    a = alpha_classes(src).resize((627, 627), Image.NEAREST)
    caption(a, 'source alpha classes (white 255, light 224-254, grey 128-223, orange 16-127, magenta 1-15)', 13).save(OUT / 'windows-alpha-source.png')


def sheet_door(src):
    im = over(src, (40, 160, 200)).resize((380, 760), Image.LANCZOS)
    zoom = over(src[260:760, 230:660], (40, 160, 200)).resize((380, 442), Image.LANCZOS)
    edge = over(src[700:1000, 100:260], (40, 160, 200)).resize((240, 450), Image.NEAREST)
    g = grid([im, zoom, edge], 3)
    caption(g, f'{DOOR}: REJECTED. Guardian figure (crowned, armoured) violates "無人物、神祇"; 887×1774 not 1024×2048; transparent margins (spec: opaque RGB)\n'
               'left: whole card on cyan | middle: figure | right: left edge (red smear outside the panel)', 15).save(OUT / 'door-v2-review.jpg', quality=88)


def sheet_mips(atlas, cells, scales):
    """Alpha-test result per mip level: plain box mips vs coverage-preserving scales (no runtime, offline evidence)."""
    chain = [atlas]
    for _ in range(MAXLEVEL):
        chain.append(box_down(chain[-1]))
    rows = []
    for name, use in (('box mips, alphaTest 0.5', False), ('coverage-preserving mips, alphaTest 0.5', True)):
        tiles = []
        for L in (0, 2, 3, 4, 5, 6):
            lv = chain[L].copy()
            if use and L:
                for c, sc in zip(cells, scales):
                    f = 2 ** L; x, y, w, h = c['slot']
                    lv[y // f:(y + h) // f, x // f:(x + w) // f, 3] = np.minimum(255, lv[y // f:(y + h) // f, x // f:(x + w) // f, 3] * sc[L - 1])
            cut = lv.copy(); cut[..., 3] = np.where(cut[..., 3] >= 127.5, 255, 0)
            img = over(cut, (236, 226, 206)).resize((512, 256), Image.NEAREST)
            tiles.append(caption(img, f'level {L} ({chain[L].shape[1]}×{chain[L].shape[0]})', 13))
        rows.append(caption(grid(tiles, 6), name, 15))
    g = Image.new('RGB', (rows[0].width, rows[0].height * 2), (24, 26, 30)); g.paste(rows[0], (0, 0)); g.paste(rows[1], (0, rows[0].height))
    g.save(OUT / 'ironwork-mip-coverage.jpg', quality=88)


# ---------------------------------------------------------------- records
REQ_IRON = open(ROOT / 'docs/phase-04c-g-texture-generation.md', encoding='utf8').read()


def spec_block(asset: str, which: int) -> str:
    """which = 0: prompt code block, 1: negative code block of the asset's section in the G request list."""
    sec = REQ_IRON.split(f'`{asset}`', 2)
    body = sec[2] if len(sec) > 2 else sec[-1]
    blocks = re.findall(r'```\n(.*?)\n```', body, re.S)
    return blocks[which].strip() if len(blocks) > which else ''


COMMON_NEG = 'see docs/phase-04c-g-texture-generation.md §1 (shared negatives) plus: '


def provenance(asset: str, c2: dict, requested: str, negative: str, note_extra: str) -> dict:
    created = next((a['when'] for a in c2['actions'] if a['action'] == 'c2pa.created'), None)
    return {
        '$type': 'AssetProvenance', 'id': f'prov-p04c-{asset}', 'assetKind': 'produced-work',
        'inputs': [{'kind': 'manual', 'id': f'text-prompt-spec:docs/phase-04c-g-texture-generation.md/{asset}' if asset != DOOR else 'text-prompt-spec:data-src/phase04/texture-assets/p04-card-door-god-panel-v1.json#regeneration', 'license': 'project-owned'}],
        'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
        'attribution': 'AI-generated image (OpenAI image generation, per the embedded C2PA manifest), supplied by the Saunter project owner. Not a photograph of any real place.',
        'tools': [
            {'name': 'OpenAI image generation (C2PA claim_generator: OpenAI Media Service API)', 'version': 'not recorded', 'license': 'proprietary-service', 'kind': 'generative',
             'outputTerms': 'OpenAI Terms of Use: as between the user and OpenAI the user owns the output, subject to the usage policies; the terms version accepted at generation time was not recorded'},
            {'name': 'saunter-phase04c-g2-process', 'version': 'scripts/phase04c/g2_process.py', 'license': 'project-owned', 'kind': 'deterministic'},
        ],
        'aiUsed': True, 'aiFields': ['texture'],
        'generation': {
            'service': 'OpenAI image generation (product / UI not recorded; C2PA claim_generator "OpenAI Media Service API")',
            'promptStatus': 'requested-spec-only', 'requestedPrompt': requested, 'requestedNegative': negative,
            'generatedAt': created + 'Z', 'dateStatus': 'c2pa-unverified',
            'c2pa': {'manifestId': c2['manifestId'], 'claimGenerator': c2['claimGenerator'], 'actions': [{'action': a['action'], 'when': a['when'] + 'Z'} for a in c2['actions']],
                     'signer': c2['signer'], 'signatureVerified': False,
                     'note': 'Read from the caBX chunk of the source PNG with a byte scan; no C2PA SDK was available, so the signature chain and the hash binding were not verified. Processed WebP outputs do not carry the manifest.'},
            'firstSeen': f'untracked file in data-src/phase04/images/incoming/ at the start of Phase 04C-G2 ({TODAY}); committed in 04C-G2',
            'referenceImages': 'not-recorded',
            'note': 'The prompt actually typed and whether any reference image was uploaded were not provided to the repository; requestedPrompt is the project spec, not evidence of the typed prompt. '
                    'The time is the C2PA c2pa.created action of the file, which may be the export time rather than the moment of generation. ' + note_extra,
        },
        'createdAt': TODAY, 'createdBy': 'scripts/phase04c/g2_process.py', 'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
    }


RESTRICT = ['AI 生成的通用地區語彙圖像，不是任何真實建物、街屋或廟宇的照片或紀錄外觀。',
            '使用此貼圖的外觀欄位只能標 regional-template 或 ai-estimated，不得升級為 photo-checked／measured。',
            '輸出使用權：依 OpenAI 使用條款由使用者取得並提供給 Saunter 使用；未另行登記其他授權，不可單獨轉售或宣稱第三方授權。']
NEARFAR = {'near': 'base-color.webp：LOD0 卡片、LOD1 近端（< 約 90 m）', 'far': 'base-color-far.webp：半解析度＝mip level 1；低畫質設定或只用 LOD1（≥ 40 m）時可只載入 far'}


def layout(mode: str) -> dict:
    return {'slotPx': SLOT, 'paddingPx': PAD, 'paddingMode': mode, 'maxMipLevel': MAXLEVEL,
            'mipFilter': 'coverage-preserving' if mode.startswith('wrap-u') else 'box',
            'notes': [f'slots {SLOT} px aligned to their size; content fitted in {CONTENT} px (aspect kept); padding ≥ {PAD} px → bleed-free to mip level {MAXLEVEL} (slot {SLOT >> MAXLEVEL} px, padding {PAD >> MAXLEVEL} px)',
                      'runtime must cap the chain at maxMipLevel (WebGL2: upload levels 0..maxMipLevel via texture.mipmaps, or TEXTURE_MAX_LEVEL)']}


def strip_cell(c: dict, scales=None) -> dict:
    out = {'id': c['id'], 'label': c['label'], 'slot': c['slot'], 'content': c['content'], 'moduleM': c['moduleM']}
    if 'stretchV' in c: out['stretchV'] = c['stretchV']
    if 'padV' in c: out['padV'] = c['padV']
    if c.get('derivedFrom'): out['derivedFrom'] = c['derivedFrom']
    if c.get('tags'): out['tags'] = c['tags']
    m = c.get('measured', {})
    if 'sourceBox' in m: out['sourceBox'] = m['sourceBox']
    if scales is not None: out['mipAlphaScale'] = scales
    out['measured'] = {k: v for k, v in m.items() if k not in ('sourceBox',)}
    notes = []
    if c.get('lod'): notes.append(f"用途：{c['lod']}；規格：{c.get('spec', '')}")
    if 'barDeviationPct' in m:
        notes.append(f"直條寬／間距 {m['barToPitch']}（規格 {m['specBarToPitch']}，{m['barDeviationPct']:+}%）：以規格間距 {c.get('pitchM')} m 設 UV 時，條寬約 {round(m['barWidthMAtSpecPitch'] * 1000)} mm。超出 ±20%，只准用於 LOD1（≥ 40 m）。")
    if 'contentNoTopRail' in m: notes.append('圖中含上扶手（規格要求不畫）。幾何已有扶手時改用 measured.contentNoTopRail 的 UV 範圍。')
    if notes: out['notes'] = notes
    return out


def main(validate_only: bool) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    paths = {k: INCOMING / f'{k}.png' for k in (IRON, WIN, DOOR)}
    srcs = {k: rgba(p) for k, p in paths.items()}
    hashes = {k: sha256(p) for k, p in paths.items()}
    c2 = {k: c2pa_facts(p) for k, p in paths.items()}

    iron_cells, iron_mods, iron_clean = process_ironwork(srcs[IRON])
    iron_atlas = build_iron_atlas(iron_cells, iron_mods)
    win_cells, win_imgs, win_clean = process_windows(srcs[WIN])
    win_atlas, win_atlas_cells = build_window_atlas(win_cells, win_imgs, iron_cells, iron_mods)
    scales = coverage_scales(iron_atlas, iron_cells)

    sheet_ironwork(srcs[IRON], iron_cells, iron_mods, iron_atlas)
    sheet_windows(srcs[WIN], win_cells, win_imgs, win_atlas)
    sheet_door(srcs[DOOR])
    sheet_mips(iron_atlas, iron_cells, scales)

    door = srcs[DOOR]
    door_meas = {'size': [door.shape[1], door.shape[0]], 'alpha': alpha_report(door), 'opaqueBox': list(components(door[..., 3], min_px=10000)[0])}
    metrics = {
        'generatedBy': 'scripts/phase04c/g2_process.py', 'date': TODAY,
        'sources': {k: {'path': rel(paths[k]), 'sha256': hashes[k], 'size': [srcs[k].shape[1], srcs[k].shape[0]], 'alpha': alpha_report(srcs[k]), 'c2pa': c2[k]} for k in paths},
        IRON: {'cleanup': iron_clean, 'cells': [{'id': c['id'], 'moduleM': c['moduleM'], **c['measured']} for c in iron_cells], 'mipAlphaScale': dict(zip([c['id'] for c in iron_cells], scales))},
        WIN: {'cleanup': win_clean, 'cells': [{'id': c['id'], 'excluded': bool(c.get('excluded')), 'moduleM': c['moduleM'], **c['measured']} for c in win_cells]},
        DOOR: door_meas,
    }
    write_json(OUT / 'metrics.json', metrics)
    print('ironwork:', [(c['id'], c['measured']['seamMismatchPct'], c['measured'].get('barDeviationPct'), c['measured']['edgeWidthPxAfter']) for c in iron_cells])
    print('windows:', [(c['id'], c['measured']['aspect'], c['measured']['frame'].get('leftRightDiffPct')) for c in win_cells])
    print('mip scales:', scales)
    if validate_only:
        return

    # ---- outputs (accepted assets only)
    outs = {}
    for asset, atlas, alpha in ((IRON, iron_atlas, True), (WIN, win_atlas, False)):
        far = box_down(atlas)
        if asset == IRON:  # far = level 1 with the coverage scale applied per cell
            for c, sc in zip(iron_cells, scales):
                x, y, w, h = c['slot']; far[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] = np.minimum(255, far[y // 2:(y + h) // 2, x // 2:(x + w) // 2, 3] * sc[0])
        q = 90
        near = save_webp(atlas, PUBLIC / asset / 'base-color.webp', alpha, q)
        while near['bytes'] > 1048576 and q > 70:
            q -= 5; near = save_webp(atlas, PUBLIC / asset / 'base-color.webp', alpha, q)
        farr = save_webp(far, PUBLIC / asset / 'base-color-far.webp', alpha, q)
        outs[asset] = ([{'role': 'near', **near}, {'role': 'far', **farr}], q)
    print('outputs:', {k: [(o['size'], o['bytes']) for o in v[0]] for k, v in outs.items()})

    seam_ok = all(max(c['measured']['seamMismatchPct'], c['measured'].get('seamMismatchPctV', 0)) <= 3 for c in iron_cells)  # <= 3% of rows differ in coverage across a module joint
    edge_ok = all(c['measured']['edgeWidthPxAfter'] <= 2 for c in iron_cells)
    iron_rec = {
        '$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': IRON, 'label': '鐵窗、欄杆、花格 trim（6 種模組）', 'kind': 'trim',
        'status': 'ready' if seam_ok and edge_ok else 'draft', 'provenanceId': f'prov-p04c-{IRON}', 'styleProfileId': STYLE, 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
        'source': {'path': rel(paths[IRON]), 'sha256': hashes[IRON], 'size': [1254, 1254], 'format': 'png', 'alpha': True},
        'processing': [
            {'step': 'segment', 'params': {'panels': 6, 'method': 'connected components of alpha > 127, row-major'}},
            {'step': 'alpha-cleanup', 'params': iron_clean, 'note': 'body alpha was 238-252 (would read slightly see-through); faint 1-15 haze in the openings and isolated specks removed'},
            {'step': 'period-crop', 'params': {'cut': 'centres of the outermost vertical posts', 'rows': 'tight to alpha >= 128'}, 'note': 'panels are framed modules, not edge-to-edge strips; cutting through the end posts makes repeated modules share one post'},
            {'step': 'colour-bleed', 'params': {'known': 'alpha >= 128', 'iterations': 48}, 'note': 'RGB under soft and transparent pixels = nearest opaque colour (no halo in filtering or mips)'},
            {'step': 'atlas-pack', 'params': {'size': [2048, 1024], 'slotPx': SLOT, 'contentFitPx': CONTENT, 'paddingPx': PAD, 'padding': 'wrap U; V wrap (grille-hbar) or transparent', 'resize': 'lanczos per channel'}},
            {'step': 'coverage-mips', 'params': {'alphaTest': ALPHA_TEST, 'levels': MAXLEVEL, 'method': 'per cell alpha scale restoring level-0 coverage (binary search)'}, 'note': 'far output = level 1 with the scale applied; levels 2..6 scales stored in cells[].mipAlphaScale'},
            {'step': 'encode', 'params': {'format': 'webp', 'quality': outs[IRON][1], 'alphaQuality': 100, 'exact': True}},
        ],
        'outputs': outs[IRON][0],
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'alpha-test', 'alphaTest': ALPHA_TEST, 'colorMultiplier': '#ffffff',
                  'surfaces': ['townhouse.window-grille (LOD1, via window trim composites)', 'townhouse.balcony-railing (LOD1 card)', 'townhouse.decorative-grille (LOD0/LOD1 card)', 'townhouse.breeze-block-parapet (LOD0/LOD1 card)'],
                  'mipmaps': True, 'anisotropy': 4, 'nearFar': NEARFAR,
                  'notes': ['一個模組一個 quad（2 面），UV 對應 cells[].content；不要用 RepeatWrapping（圖集內不能平鋪）。', '雙面（DoubleSide）、可寫深度、不需排序；有 MSAA 時可開 alphaToCoverage。']},
        'atlasLayout': layout('wrap-u-per-cell-v'),
        'cells': [strip_cell(c, s) for c, s in zip(iron_cells, scales)],
        'review': {'visual': 'pass-with-notes', 'seamless': 'pass' if seam_ok else 'fail', 'alphaEdges': 'pass' if edge_ok else 'fail', 'styleConsistency': 'pass-with-notes',
                   'notes': ['六種圖樣齊全、正面正交、透明背景、無文字與符號；手繪筆觸與 painted-coast 一致。',
                             '偏差：原圖 1:1（規格 2:1）；每格是有外框與角飾的獨立面板，不是延伸到兩側的連續帶 → 以兩端立柱中心裁切成可重複模組，接縫處覆蓋率不一致的列比例見 cells[].measured.seamMismatchPct（門檻 ≤ 3%）。',
                             '偏差：鐵件為低彩度綠色（規格為藍灰／石墨）。仍在色票內，台灣鐵窗常見綠漆；不做色彩轉換。',
                             '偏差：直條鐵窗與直條欄杆的條寬約為規格的 1.7–1.8 倍（見 cells）。只准用於 LOD1，遠景反而有助覆蓋率。',
                             '偏差：兩種欄杆含上扶手；有幾何扶手時用 contentNoTopRail。',
                             f'Alpha：主體 238–252 → 255；{iron_clean["pixelsDropped"]} 個 alpha 1–15 雜訊像素與 {iron_clean["specksRemoved"]} 個孤立斑點移除；處理後軟邊寬度 ≤ 2 px。'],
                   'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
                   'previews': [rel(OUT / n) for n in ('ironwork-modules.jpg', 'ironwork-backgrounds.jpg', 'ironwork-alpha-source.png', 'ironwork-alpha-processed.png', 'ironwork-mip-coverage.jpg')]},
        'restrictions': RESTRICT,
        'knownIssues': ['孔洞內原有的半透明霧（alpha 1–15）已刪除；若要「髒玻璃」效果應由窗戶 trim 提供。', '保留的兩格空槽（slot 6、7）為透明，供後續 P1 圖樣使用。'],
    }
    win_rec = {
        '$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': WIN, 'label': '有框窗戶 trim（7 種窗＋鐵窗合成 9 格）', 'kind': 'trim', 'status': 'ready',
        'provenanceId': f'prov-p04c-{WIN}', 'styleProfileId': STYLE, 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
        'source': {'path': rel(paths[WIN]), 'sha256': hashes[WIN], 'size': [1254, 1254], 'format': 'png', 'alpha': True},
        'derivedFrom': [IRON],
        'processing': [
            {'step': 'segment', 'params': {'windows': 8, 'method': 'connected components of alpha > 127, row-major'}},
            {'step': 'core-crop', 'params': {'rule': 'shrink each edge until >= 98% of its pixels have alpha >= 200'}, 'note': 'drops the soft halo and the sill / cap overhang ends so every cell is a full rectangle'},
            {'step': 'exclude', 'params': {'cells': ['awning-open']}, 'note': 'open top-hung sash is drawn in perspective (spec: orthographic); not packed'},
            {'step': 'flatten', 'params': {'alpha': 'set to 255 after colour bleed from alpha >= 200'}},
            {'step': 'grille-composite', 'params': {'vbar': GRILLED[0][2], 'hbar': GRILLED[1][2], 'scale': 'world metres of both cells (window heightM, grille pitch)'}, 'note': f'derived from {IRON}'},
            {'step': 'atlas-pack', 'params': {'size': [2048, 2048], 'slotPx': SLOT, 'contentFitPx': CONTENT, 'paddingPx': PAD, 'padding': 'clamp', 'resize': 'lanczos per channel'}},
            {'step': 'encode', 'params': {'format': 'webp', 'quality': outs[WIN][1], 'alpha': False}},
        ],
        'outputs': outs[WIN][0],
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'surfaces': ['townhouse.window (LOD1 framed window, replaces glazing atlas in the window batch)', 'townhouse.window (LOD0 only for types without geometry: wood-4pane, louvre)'],
                  'mipmaps': True, 'anisotropy': 4, 'nearFar': NEARFAR,
                  'notes': ['一個窗洞：寬 / 高比接近 cells[].moduleM 的格子，或依寬度重複整數個模組；UV 對應 cells[].content。', '不透明，和既有 window 批次共用（取代玻璃圖集時批次不增加）。']},
        'atlasLayout': layout('clamp'),
        'cells': [strip_cell(c) for c in win_atlas_cells],
        'review': {'visual': 'pass-with-notes', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass',
                   'notes': ['8 扇窗皆正面、乾淨、手繪質感一致；玻璃映天空、無文字、無人物。',
                             '缺項：規格的「古銅色四分格窗」與「玻璃店面」沒有畫；多了「大片固定窗＋氣窗」與「推射窗」。店面需另行補（P1 店面圖集）。',
                             '排除：推射窗（開啟）有透視，不符正交要求，不打包。',
                             '偏差：木窗為褐色（規格淡綠）；格子是整扇窗而非窗扇模組；部分窗有窗台／頂蓋（已在核心裁切時切除外挑兩端）。',
                             '原圖有零散半透明斑點與淡光暈，裁切到不透明核心後全部排除。',
                             '左右窗框寬度差見 cells[].measured.frame（自動量測，玻璃偵測為近似值）。'],
                   'reviewedBy': REVIEWER, 'reviewedAt': TODAY,
                   'previews': [rel(OUT / n) for n in ('windows-cells.jpg', 'windows-atlas.jpg', 'windows-alpha-source.png')]},
        'restrictions': RESTRICT,
        'knownIssues': ['所有玻璃使用同一種天空反射，大量重複時可見；可由 colorMultiplier 或選格權重分散。', '不含窗簾與室內光變化（規格要求的「淡色窗簾」「室內暖光」未畫）。'],
    }
    door_rec = {
        '$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': DOOR, 'label': '廟門門板（門釘，替代 v1）', 'kind': 'card', 'status': 'rejected',
        'provenanceId': f'prov-p04c-{DOOR}', 'styleProfileId': STYLE, 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
        'source': {'path': rel(paths[DOOR]), 'sha256': hashes[DOOR], 'size': [887, 1774], 'format': 'png', 'alpha': True},
        'processing': [], 'outputs': [],
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'worldSizeM': [1.2, 2.4], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff', 'surfaces': ['temple.front-door'], 'mipmaps': True, 'anisotropy': 4},
        'review': {'visual': 'fail', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes',
                   'notes': ['門板中央畫了一位戴冠、著甲、披帛的門神人物，違反 U-03 驗收「門釘門板；無人物、神祇、武器、文字、對聯、牌匾、廟名」。無文字、無兵器。',
                             f'尺寸 887×1774，規格 1024×2048。',
                             f'不是不透明 RGB：門板只佔畫布中央（不透明範圍 {door_meas["opaqueBox"]}），四周透明；左緣外側有紅色暈染。',
                             '門釘只有上下各 3 顆（規格 7×5 格狀門釘）。'],
                   'reviewedBy': REVIEWER, 'reviewedAt': TODAY, 'metrics': door_meas, 'previews': [rel(OUT / 'door-v2-review.jpg')]},
        'restrictions': RESTRICT,
        'knownIssues': ['不發佈到 public/。廟門維持 temple.ts 的幾何素面門＋門釘。'],
        'regeneration': {
            'reasons': ['畫面主體是門神人物（人物／神祇），違反 U-03 內容要求。', '尺寸 887×1774 低於 1024×2048。', '透明背景、門板未填滿畫布；規格為不透明 RGB、門板填滿。'],
            'prompt': 'Front orthographic view of a single tall red lacquered wooden Taiwanese temple door leaf, portrait 1:2, the door leaf fills the entire image edge to edge with no background. '
                      'A regular grid of round golden door studs, 7 rows by 5 columns, evenly spaced over the whole leaf; a pair of round bronze door-knocker rings at mid height; a thin carved gold border; '
                      'small painted cloud and peony scroll bands at the very top and bottom only. The rest of the leaf is plain red lacquer with soft hand-painted brush texture. '
                      'Flat even lighting, no cast shadows, no perspective, muted warm vermilion red, soft gouache in the style of a Japanese animated film background.',
            'negative': 'people, person, figure, face, deity, god, guardian, door god, warrior, armour, crown, robe, ribbons, animal, weapon, text, calligraphy, couplets, plaque, temple name, '
                        'transparent background, margin around the door, frame of the wall, perspective, cast shadow, photorealistic',
            'size': [1024, 2048]},
    }
    iron_prov = provenance(IRON, c2[IRON], spec_block(IRON, 0), COMMON_NEG + spec_block(IRON, 1), '')
    win_prov = provenance(WIN, c2[WIN], spec_block(WIN, 0), COMMON_NEG + spec_block(WIN, 1), 'Grille composites in the processed atlas are derived deterministically from p04-trim-ironwork-v1.')
    v1 = json.loads((RECORDS / 'p04-card-door-god-panel-v1.json').read_text(encoding='utf8'))
    door_prov = provenance(DOOR, c2[DOOR], v1['regeneration']['prompt'], v1['regeneration']['negative'], 'Requested prompt = regeneration.prompt of p04-card-door-god-panel-v1 (U-03).')
    for rec in (iron_rec, win_rec, door_rec):
        write_json(RECORDS / f"{rec['assetId']}.json", rec)
    for p in (iron_prov, win_prov, door_prov):
        write_json(PROV / f"{p['id']}.json", p)

    # ---- runtime manifest: NOT touched. public/assets/phase04/textures/manifest.json is read by paint.ts and asserted by
    # Codex's scripts/phase04c/verify-e.mjs (exactly 7 entries). Adding the trims there is a Codex integration step
    # (docs/phase-04c-g2-final-report.md, continuation list); until then the contract below is the only index.

    # ---- delivery contract (Codex): only what the runtime needs, generated from the records
    contract(iron_rec, win_rec)
    print('records + contract written (runtime manifest untouched)')


def contract(iron: dict, win: dict) -> None:
    def cells(rec):
        out = []
        for c in rec['cells']:
            n = rec['outputs'][0]['size']; x, y, w, h = c['content']
            e = {'id': c['id'], 'label': c['label'], 'uv': [round(x / n[0], 6), round(1 - (y + h) / n[1], 6), round((x + w) / n[0], 6), round(1 - y / n[1], 6)],
                 'contentPx': c['content'], 'slotPx': c['slot'], 'moduleM': c['moduleM']}
            for k in ('stretchV', 'tags', 'derivedFrom', 'mipAlphaScale'):
                if k in c: e[k] = c[k]
            if 'contentNoTopRail' in c['measured']:
                xx, yy, ww, hh = c['measured']['contentNoTopRail']
                e['uvNoTopRail'] = [round(xx / n[0], 6), round(1 - (yy + hh) / n[1], 6), round((xx + ww) / n[0], 6), round(1 - yy / n[1], 6)]
            if 'verticalRepeatHint' in c['measured']: e['repeatV'] = True
            out.append(e)
        return out
    doc = {
        'schemaVersion': 1, 'id': 'lod-trim-contract-v1', 'status': 'proposal (04C-G2) — not loaded by the site; Codex decides the runtime path',
        'generatedBy': 'scripts/phase04c/g2_process.py', 'docs': ['docs/phase-04c-g2-atlas-design.md', 'docs/phase-04c-g2-lod-evaluation.md'],
        'uvConvention': 'uv = [u0, v0, u1, v1] with v up (three.js flipY = true); contentPx = [x, y, w, h] from the top-left of the near output',
        'lodDistancesM': {'lod0Enter': 40, 'lod0Exit': 48, 'lod1To': 'street fog end (95 m) / aerial 190 m', 'source': 'docs/phase-04c-g-component-lod.md §1'},
        'atlases': {
            'ironwork': {'assetId': iron['assetId'], 'provenanceId': iron['provenanceId'], 'near': iron['outputs'][0]['path'], 'far': iron['outputs'][1]['path'],
                         'size': iron['outputs'][0]['size'], 'farSize': iron['outputs'][1]['size'], 'renderState': 'alpha-test',
                         'material': {'alphaTest': ALPHA_TEST, 'side': 'DoubleSide', 'transparent': False, 'depthWrite': True, 'alphaToCoverage': 'optional, only with MSAA', 'colorSpace': 'srgb', 'anisotropy': 4},
                         'mips': {'maxLevel': MAXLEVEL, 'filter': 'box on premultiplied RGB, then alpha × mipAlphaScale[level-1] per cell', 'generateMipmaps': False},
                         'placement': 'one quad per module; n = max(1, round(runLength / moduleM[0])); module width = runLength / n; V = cell height (stretchV) or repeat (repeatV)',
                         'cells': cells(iron)},
            'window': {'assetId': win['assetId'], 'provenanceId': win['provenanceId'], 'near': win['outputs'][0]['path'], 'far': win['outputs'][1]['path'],
                       'size': win['outputs'][0]['size'], 'farSize': win['outputs'][1]['size'], 'renderState': 'opaque',
                       'material': {'side': 'FrontSide', 'transparent': False, 'colorSpace': 'srgb', 'anisotropy': 4, 'sharesBatchWith': 'window (glazing atlas) — replace its map, same batch'},
                       'mips': {'maxLevel': MAXLEVEL, 'filter': 'box', 'generateMipmaps': 'false + uploaded chain 0..maxLevel (or TEXTURE_MAX_LEVEL)'},
                       'placement': 'one quad per opening (or per module when the opening is wider than round(width / moduleM[0]) >= 2); pick the cell by typology tags, then by aspect',
                       'cells': cells(win)},
        },
        'selection': {
            'note': 'Data-driven defaults; a RegionProfile / StyleProfile may override weights (proposal: StyleProfile.lodTrims.windowWeights, RegionProfile.typologies[].lodTrims). Deterministic: pick with the building seed.',
            'windowByTypology': {
                'townhouse': {'alu-slider': 3, 'alu-slider-transom': 3, 'alu-tall-narrow': 1, 'enclosed-balcony': 0},
                'shophouse-upper': {'alu-slider': 2, 'alu-slider-transom': 3},
                'detached': {'alu-slider': 3, 'wood-4pane': 1, 'alu-transom-large': 1},
                'old-house': {'wood-4pane': 3, 'alu-slider': 1},
                'large-block': {'alu-transom-large': 2, 'alu-slider': 2},
                'bathroom': {'louvre': 1},
            },
            'grilleShare': {'none': 0.45, 'vbar': 0.4, 'hbar': 0.15, 'note': 'share of windows below 2nd floor + 1 that get the grille composite; regional estimate, not measured'},
            'railing': {'metal': 'rail-vbar', 'decorative': 'rail-castiron', 'concrete': 'rail-breezeblock'},
            'grilleDecorative': 'grille-floral',
        },
        'fallback': {'missingTexture': 'keep the current geometry (V2 trim) and the glazing atlas; never show an untextured card',
                     'lowQuality': 'load far outputs only (half size)', 'noMsaa': 'alphaTest 0.5 + coverage scales; no alphaToCoverage'},
        'release': {'shared': 'one texture + one material per atlas for the whole scene (not per chunk)', 'dispose': 'only when no chunk at LOD0/LOD1 remains (ref-count), never on chunk unload alone'},
    }
    write_json(CONTRACT, doc)


if __name__ == '__main__':
    main('--validate' in sys.argv)
