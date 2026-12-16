"""Phase 04C-A step 2: process the incoming ChatGPT images into runtime textures.

  python scripts/phase04c/texture_process.py

Never writes into data-src/phase04/images/incoming/ (originals are kept byte-identical).
Outputs:
  public/assets/phase04/textures/<asset-id>/base-color.webp       near / default (sRGB)
  public/assets/phase04/textures/<asset-id>/base-color-far.webp   half resolution for far LOD / low quality
  artifacts/phase04c/04c-a/process/process-report.json            parameters, sizes, hashes, seam metrics
  artifacts/phase04c/04c-a/process/*.jpg                          3x3 repeats, seam corners, before/after
Only assets whose plan is not 'reject' are written to public/.

Seam repair ("period crop"): for a texture whose width is not a whole number of pattern periods,
search a crop length L and offset x0 such that the band right after the crop (x0+L .. x0+L+b)
matches the band at its start (x0 .. x0+b); crop [x0, x0+L) and cross-fade the first b columns
from the continuation into the original. Continuity at the wrap is exact and, because the bands
match, the fade shows no ghosting or cross seam. No mirroring, no blur, brush strokes stay intact.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from texture_common import (ART, INCOMING, ROOT, alpha_metrics, checker_composite, label, load, on_background,  # noqa: E402
                            rel, seam_crop, seam_metrics, sha256, tile, tone_metrics, write_json)

PUBLIC = ROOT / 'public/assets/phase04/textures'
OUT = ART / 'process'

# ------------------------------------------------------------------ per-asset plan
# kind: tileable (repeat both axes) | strip (repeat U, clamp V) | card (clamp, alpha)
PLANS = {
    'p04-tex-temple-brick-v1': {'kind': 'tileable', 'chroma': 0.80, 'near': 1024},
    'p04-tex-temple-roof-tile-v1': {'kind': 'tileable', 'chroma': 0.78, 'near': 1024,
                                    'periodX': (1000, 1222), 'periodY': (1040, 1222)},
    'p04-tex-plaster-warm-v1': {'kind': 'tileable', 'near': 1024, 'square': True,
                                # rows >= this carry the green-brown base stain that repeats as a band
                                'usableRows': 1000, 'periodY': (900, 968), 'periodX': (900, 968)},
    'p04-tex-mosaic-tile-v1': {'kind': 'tileable', 'near': 1024},
    'p04-tex-roof-concrete-v1': {'kind': 'tileable', 'near': 1024},
    'p04-card-painted-beam-v1': {'kind': 'strip', 'periodX': (1500, 1620), 'keepScale': True},
    'p04-card-swallowtail-ridge-v1': {'kind': 'card', 'near': 2048, 'margin': 16},
    'p04-card-door-god-panel-v1': {'kind': 'reject'},
}
BAND = 32


def to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def scale_chroma(rgb8: np.ndarray, k: float) -> np.ndarray:
    """Reduce chroma by k around each pixel's own linear luminance (lightness and strokes untouched)."""
    lin = to_lin(rgb8.astype(np.float64) / 255)
    y = (0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2])[..., None]
    return np.round(to_srgb(y + k * (lin - y)) * 255).astype(np.uint8)


def find_wrap(a: np.ndarray, lo: int, hi: int, limit: int | None = None) -> tuple[int, int, float]:
    """Search (L, x0) along axis 1 minimising |a[:, x0:x0+B] - a[:, x0+L:x0+L+B]|. Coarse (1/4) then fine."""
    limit = limit or a.shape[1]
    f = 4
    small = np.asarray(Image.fromarray(a).resize((a.shape[1] // f, a.shape[0] // f), Image.BOX)).astype(np.float32)
    b = BAND // f
    best = (1e9, 0, 0)
    for L in range(lo // f, hi // f + 1):
        for x0 in range(0, limit // f - L - b + 1):
            d = np.abs(small[:, x0:x0 + b] - small[:, x0 + L:x0 + L + b]).mean()
            if d < best[0]:
                best = (d, L, x0)
    _, Lc, xc = best
    full = a.astype(np.float32)
    best = (1e9, 0, 0)
    for L in range(max(lo, Lc * f - f), min(hi, Lc * f + f) + 1):
        for x0 in range(max(0, xc * f - f), xc * f + f + 1):
            if x0 + L + BAND > limit:
                continue
            d = np.abs(full[:, x0:x0 + BAND] - full[:, x0 + L:x0 + L + BAND]).mean()
            if d < best[0]:
                best = (d, L, x0)
    return best[1], best[2], float(best[0])


def wrap_crop(a: np.ndarray, L: int, x0: int) -> np.ndarray:
    out = a[:, x0:x0 + L].astype(np.float64).copy()
    cont = a[:, x0 + L:x0 + L + BAND].astype(np.float64)
    t = (np.arange(BAND) + 0.5) / BAND
    w = (t * t * (3 - 2 * t))[None, :, None]  # smoothstep: 0 -> continuation, 1 -> original
    out[:, :BAND] = (1 - w) * cont + w * out[:, :BAND]
    return np.round(out).astype(np.uint8)


def round4(v: float) -> int:
    return max(4, int(round(v / 4)) * 4)


def bleed(rgba: np.ndarray, iterations: int = 24) -> np.ndarray:
    """Spread edge colours into fully transparent pixels so mipmaps and bilinear filtering show no dark fringe."""
    rgb = rgba[..., :3].astype(np.float64)
    known = rgba[..., 3] > 0
    for _ in range(iterations):
        if known.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(known.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            k = np.roll(known, (dy, dx), (0, 1))
            acc += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            cnt += k
        grow = (~known) & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        known = known | grow
    # whatever is still unknown (far from any edge) gets the mean edge colour
    if not known.all():
        rgb[~known] = rgb[known].mean(0)
    out = rgba.copy()
    out[..., :3] = np.round(rgb).astype(np.uint8)
    return out


def save_webp(img: Image.Image, path: Path, alpha: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if alpha:
        img.save(path, 'WEBP', quality=90, method=6, alpha_quality=100, exact=True)
    else:
        img.convert('RGB').save(path, 'WEBP', quality=90, method=6)


def process(asset_id: str, plan: dict) -> dict:
    src = INCOMING / f'{asset_id}.png'
    im = load(src)
    steps = []
    rec = {'assetId': asset_id, 'source': rel(src), 'sourceSha256': sha256(src), 'sourceSize': list(im.size), 'plan': plan['kind']}
    if plan['kind'] == 'reject':
        rec['outputs'] = []
        return rec

    if plan['kind'] == 'card':
        a = np.asarray(im.convert('RGBA')).copy()
        al = a[..., 3].astype(int)
        n_hi = int(((al >= 240) & (al < 255)).sum())
        n_lo = int(((al > 0) & (al < 16)).sum())
        al = np.where(al >= 240, 255, al)
        al = np.where(al < 16, 0, al)
        a[..., 3] = al.astype(np.uint8)
        steps.append({'step': 'alpha-cleanup', 'params': {'snapToOpaqueFrom': 240, 'dropBelow': 16}, 'pixelsSnappedOpaque': n_hi, 'pixelsDropped': n_lo,
                      'note': 'ornament body was alpha 250-253 (would render slightly see-through with blending); faint halo noise below the ridge removed'})
        ys, xs = np.where(a[..., 3] > 0)
        m = plan['margin']
        box = (max(0, xs.min() - m), max(0, ys.min() - m), min(a.shape[1], xs.max() + 1 + m), min(a.shape[0], ys.max() + 1 + m))
        a = a[box[1]:box[3], box[0]:box[2]]
        steps.append({'step': 'crop-to-content', 'params': {'box': [int(v) for v in box], 'marginPx': m}})
        a = bleed(a)
        steps.append({'step': 'colour-bleed', 'params': {'iterations': 24}, 'note': 'transparent RGB was black; filled with nearest edge colour to prevent dark fringes in mipmaps'})
        work = Image.fromarray(a, 'RGBA')
        w = plan['near']
        h = round4(work.height * w / work.width)
        near = work.resize((w, h), Image.LANCZOS)
        far = work.resize((w // 2, round4(h / 2)), Image.LANCZOS)
        steps.append({'step': 'resize', 'params': {'near': [w, h], 'far': [w // 2, round4(h / 2)], 'filter': 'lanczos', 'aspectPreserved': True}})
        alpha = True
    else:
        a = np.asarray(im.convert('RGB')).copy()
        if 'usableRows' in plan:
            a = a[:plan['usableRows']]
            steps.append({'step': 'drop-rows', 'params': {'keepRows': [0, plan['usableRows']]},
                          'note': 'bottom rows hold a green-brown base stain that repeats as a horizontal band every tile; StyleProfile.shading.weatherBand already darkens wall bases per building'})
        if 'periodY' in plan:
            lo, hi = plan['periodY']
            t = np.ascontiguousarray(a.transpose(1, 0, 2))
            L, y0, err = find_wrap(t, lo, hi)
            a = wrap_crop(t, L, y0).transpose(1, 0, 2)
            steps.append({'step': 'period-crop-y', 'params': {'length': L, 'offset': y0, 'fadePx': BAND, 'bandError': round(err, 2)}})
        if 'periodX' in plan:
            lo, hi = plan['periodX']
            if plan.get('square'):
                lo = hi = a.shape[0]
            L, x0, err = find_wrap(a, lo, hi)
            a = wrap_crop(a, L, x0)
            steps.append({'step': 'period-crop-x', 'params': {'length': L, 'offset': x0, 'fadePx': BAND, 'bandError': round(err, 2)}})
        if 'chroma' in plan:
            before = tone_metrics(Image.fromarray(a))['hsvSaturationMean']
            a = scale_chroma(a, plan['chroma'])
            after = tone_metrics(Image.fromarray(a))['hsvSaturationMean']
            steps.append({'step': 'chroma-scale', 'params': {'k': plan['chroma'], 'space': 'linear-sRGB, around per-pixel luminance'},
                          'hsvSaturationMean': [before, after],
                          'note': 'toward painted-coast-v1 restraint; existing runtime brick/red-tile sit at 0.31/0.54'})
        work = Image.fromarray(a, 'RGB')
        if plan.get('keepScale'):
            w, h = round4(work.width), round4(work.height)
        else:
            long = plan['near']
            s = long / max(work.size)
            w, h = round4(work.width * s), round4(work.height * s)
        near = work.resize((w, h), Image.LANCZOS)
        far = work.resize((round4(w / 2), round4(h / 2)), Image.LANCZOS)
        steps.append({'step': 'resize', 'params': {'near': [w, h], 'far': list(far.size), 'filter': 'lanczos',
                                                   'aspectChangePct': round((w / h) / (work.width / work.height) * 100 - 100, 2)}})
        alpha = False

    outputs = []
    for role, img in (('near', near), ('far', far)):
        path = PUBLIC / asset_id / ('base-color.webp' if role == 'near' else 'base-color-far.webp')
        save_webp(img, path, alpha)
        back = load(path)
        outputs.append({'role': role, 'path': rel(path), 'size': list(back.size), 'format': 'webp', 'alpha': alpha,
                        'bytes': path.stat().st_size, 'sha256': sha256(path)})
    rec.update({'steps': steps, 'outputs': outputs, 'colorSpace': 'srgb'})
    nb = load(PUBLIC / asset_id / 'base-color.webp')
    rec['after'] = {'seam': seam_metrics(nb), 'tone': tone_metrics(nb), 'alpha': alpha_metrics(nb)}
    rec['before'] = {'seam': seam_metrics(im), 'tone': tone_metrics(im), 'alpha': alpha_metrics(im)}
    previews(asset_id, plan, im, nb)
    return rec


def fit(img: Image.Image, w: int) -> Image.Image:
    return img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)


def previews(asset_id: str, plan: dict, before: Image.Image, after: Image.Image) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    kind = plan['kind']
    if kind in ('tileable', 'strip'):
        nx, ny = (3, 3) if kind == 'tileable' else (3, 1)
        cell = 512 if kind == 'tileable' else 720
        b = tile(fit(before.convert('RGB'), cell), nx, ny)
        a = tile(fit(after.convert('RGB'), cell), nx, ny)
        label(a, f'{asset_id}  {nx}x{ny} repeat (processed)').save(OUT / f'tile3x3-{asset_id}.jpg', quality=88)
        label(seam_crop(after), f'{asset_id}  1:1 seam corner (processed)').save(OUT / f'seam-{asset_id}.jpg', quality=92)
        # before / after repeat side by side (or stacked for strips)
        if kind == 'tileable':
            s = 360
            bb, aa = tile(fit(before.convert('RGB'), s // 2 * 1), 2, 2), tile(fit(after.convert('RGB'), s // 2), 2, 2)
            sheet = Image.new('RGB', (bb.width + aa.width + 12, max(bb.height, aa.height)), (40, 42, 46))
            sheet.paste(bb, (0, 0))
            sheet.paste(aa, (bb.width + 12, 0))
            sbe, saf = seam_crop(before, 256), seam_crop(after, 256)
            row = Image.new('RGB', (sheet.width, 256), (40, 42, 46))
            row.paste(sbe, (0, 0))
            row.paste(saf, (bb.width + 12, 0))
            full = Image.new('RGB', (sheet.width, sheet.height + 268), (40, 42, 46))
            full.paste(sheet, (0, 0))
            full.paste(row, (0, sheet.height + 12))
            label(full, f'{asset_id}  left: original  right: processed  (2x2 repeat, then 1:1 seam corner)').save(OUT / f'compare-{asset_id}.jpg', quality=90)
        else:
            bb, aa = tile(fit(before.convert('RGB'), 600), 2, 1), tile(fit(after.convert('RGB'), 600), 2, 1)
            w = max(bb.width, aa.width)
            full = Image.new('RGB', (w, bb.height + aa.height + 12), (40, 42, 46))
            full.paste(bb, (0, 0))
            full.paste(aa, (0, bb.height + 12))
            label(full, f'{asset_id}  top: original 2x1   bottom: processed 2x1 (seam in the middle)').save(OUT / f'compare-{asset_id}.jpg', quality=90)
    elif kind == 'card':
        small = fit(after, 720)
        panels = [checker_composite(small), on_background(small, (196, 220, 236)), on_background(small, (214, 130, 104)), on_background(small, (36, 38, 44))]
        sheet = Image.new('RGB', (small.width * 2, small.height * 2))
        for i, p in enumerate(panels):
            sheet.paste(p, ((i % 2) * small.width, (i // 2) * small.height))
        label(sheet, f'{asset_id}  processed alpha on checker / sky / red wall / dark').save(OUT / f'cards-{asset_id}.jpg', quality=90)
        # mip / far preview: 1/4 and 1/8 scale on sky, before vs after (dark fringe check)
        rows = []
        for img, name in ((before.convert('RGBA'), 'original'), (after, 'processed')):
            parts = []
            for s in (256, 128):
                t = fit(img, s)
                parts.append(on_background(t.resize((t.width * 2, t.height * 2), Image.NEAREST), (196, 220, 236)))
            w = sum(p.width for p in parts) + 12
            r = Image.new('RGB', (w, max(p.height for p in parts)), (40, 42, 46))
            x = 0
            for p in parts:
                r.paste(p, (x, 0)); x += p.width + 12
            rows.append(label(r, f'{name}: 256 px and 128 px wide (2x nearest zoom)', 14))
        w = max(r.width for r in rows)
        full = Image.new('RGB', (w, sum(r.height for r in rows) + 12), (40, 42, 46))
        full.paste(rows[0], (0, 0)); full.paste(rows[1], (0, rows[0].height + 12))
        full.save(OUT / f'compare-{asset_id}.jpg', quality=90)


def overview(report: dict) -> None:
    """One row per asset: original | processed near | processed at 128 px and 48 px (minification legibility)."""
    rows = []
    for asset_id, rec in report.items():
        src = load(ROOT / rec['source'])
        cells = []
        def prep(img, box):
            t = img.copy(); t.thumbnail(box, Image.LANCZOS)
            return checker_composite(t, 8) if t.mode == 'RGBA' else t.convert('RGB')
        cells.append(prep(src, (300, 220)))
        if rec['outputs']:
            near = load(ROOT / rec['outputs'][0]['path'])
            cells.append(prep(near, (300, 220)))
            for s in (128, 48):
                t = prep(near, (s, s))
                cells.append(t.resize((t.width * 2, t.height * 2), Image.NEAREST))
            text = f"{asset_id}\n{rec['sourceSize'][0]}x{rec['sourceSize'][1]} -> {rec['outputs'][0]['size'][0]}x{rec['outputs'][0]['size'][1]} webp | " + ', '.join(s['step'] for s in rec['steps'])
        else:
            text = f'{asset_id}\nNOT PUBLISHED: needs regeneration (see docs/phase-04c-asset-audit.md)'
        w = sum(c.width for c in cells) + 12 * len(cells)
        h = max(c.height for c in cells)
        row = Image.new('RGB', (1200, h), (40, 42, 46))
        x = 0
        for c in cells:
            row.paste(c, (x, (h - c.height) // 2)); x += c.width + 12
        rows.append(label(row, text, 14))
    H = sum(r.height for r in rows) + 8 * len(rows)
    sheet = Image.new('RGB', (1200, H), (24, 26, 30))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y)); y += r.height + 8
    label(sheet, 'Phase 04C-A  columns: original | processed near | processed at 128 px | at 48 px (2x nearest zoom)', 16).save(ART / 'overview-before-after.jpg', quality=88)


def main(ids: list[str]) -> None:
    report = {}
    prev = OUT / 'process-report.json'
    if prev.exists() and ids:
        import json
        report = json.loads(prev.read_text(encoding='utf-8'))
    for asset_id, plan in PLANS.items():
        if ids and asset_id not in ids:
            continue
        rec = process(asset_id, plan)
        report[asset_id] = rec
        s = rec.get('after', {}).get('seam')
        print(asset_id.ljust(32), plan['kind'].ljust(8), [o['size'] for o in rec['outputs']], s or '', [st['step'] for st in rec.get('steps', [])])
    report = {k: report[k] for k in PLANS if k in report}
    write_json(prev, report)
    overview(report)


if __name__ == '__main__':
    main(sys.argv[1:])
