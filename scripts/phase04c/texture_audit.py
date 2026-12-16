"""Phase 04C-A step 1: audit the incoming ChatGPT images (no modification).

  python scripts/phase04c/texture_audit.py

Writes artifacts/phase04c/04c-a/audit/:
  audit-incoming.json        metrics per image (size, mode, colour info, alpha, seams, tone, sha256)
  overview-incoming.jpg      all 8 images side by side
  tile3x3-<id>.jpg           3x3 repeat (downscaled) for every image declared tileable
  seam-<id>.jpg              1:1 crop where four repeats meet
  cards-<id>.jpg             transparent cards on checker / sky / red wall / dark
Metrics support, but never replace, the visual review recorded in docs/phase-04c-asset-audit.md.
"""
from __future__ import annotations

import io
import sys

from PIL import Image, ImageCms

sys.path.insert(0, str(__import__('pathlib').Path(__file__).parent))
from texture_common import (ART, IDS, INCOMING, alpha_metrics, label, load, on_background, checker_composite,  # noqa: E402
                            rel, seam_crop, seam_metrics, sha256, tile, tone_metrics, write_json)

# What temple-pilot §4.1 asked for
REQUESTED = {
    'p04-tex-temple-brick-v1': {'size': [1024, 1024], 'tile': 'xy', 'alpha': False},
    'p04-tex-temple-roof-tile-v1': {'size': [1024, 1024], 'tile': 'xy', 'alpha': False},
    'p04-tex-plaster-warm-v1': {'size': [1024, 1024], 'tile': 'xy', 'alpha': False},
    'p04-tex-mosaic-tile-v1': {'size': [1024, 1024], 'tile': 'xy', 'alpha': False},
    'p04-card-swallowtail-ridge-v1': {'size': [2048, 512], 'tile': 'none', 'alpha': True},
    'p04-card-door-god-panel-v1': {'size': [1024, 2048], 'tile': 'none', 'alpha': False},
    'p04-card-painted-beam-v1': {'size': [2048, 256], 'tile': 'x', 'alpha': False},
    'p04-tex-roof-concrete-v1': {'size': [1024, 1024], 'tile': 'xy', 'alpha': False},
}


def colour_info(im: Image.Image) -> dict:
    info = im.info
    out = {'iccProfile': None, 'gAMA': info.get('gamma'), 'sRGBchunk': info.get('srgb'), 'interpretation': 'untagged; treated as sRGB (PNG default for web, three.js SRGBColorSpace)'}
    if 'icc_profile' in info:
        out['iccProfile'] = ImageCms.getProfileDescription(ImageCms.ImageCmsProfile(io.BytesIO(info['icc_profile']))).strip()
        out['interpretation'] = f"ICC {out['iccProfile']}"
    return out


def main() -> None:
    out_dir = ART / 'audit'
    out_dir.mkdir(parents=True, exist_ok=True)
    report = {}
    thumbs = []
    for asset_id in IDS:
        path = INCOMING / f'{asset_id}.png'
        im = load(path)
        req = REQUESTED[asset_id]
        w, h = im.size
        rec = {
            'file': rel(path), 'format': im.format, 'size': [w, h], 'aspect': round(w / h, 4), 'mode': im.mode,
            'bytes': path.stat().st_size, 'sha256': sha256(path), 'colour': colour_info(im),
            'requested': req,
            'sizeMatchesRequest': [w, h] == req['size'],
            'aspectMatchesRequest': abs(w / h - req['size'][0] / req['size'][1]) < 0.01,
            'alpha': alpha_metrics(im), 'seam': seam_metrics(im), 'tone': tone_metrics(im),
        }
        report[asset_id] = rec

        # previews
        if req['tile'] != 'none':
            small = im.convert('RGB').resize((min(512, w), round(min(512, w) * h / w)), Image.LANCZOS)
            nx, ny = (3, 3) if req['tile'] == 'xy' else (3, 1)
            label(tile(small, nx, ny), f'{asset_id}  {nx}x{ny} repeat (incoming, unprocessed)').save(out_dir / f'tile3x3-{asset_id}.jpg', quality=88)
            label(seam_crop(im), f'{asset_id}  1:1 seam corner\nwrapX {rec["seam"]["wrapX"]}x  wrapY {rec["seam"]["wrapY"]}x').save(out_dir / f'seam-{asset_id}.jpg', quality=92)
        if im.mode == 'RGBA':
            s = 720 / w
            small = im.resize((720, round(h * s)), Image.LANCZOS)
            panels = [checker_composite(small), on_background(small, (196, 220, 236)), on_background(small, (214, 130, 104)), on_background(small, (36, 38, 44))]
            sheet = Image.new('RGB', (small.width * 2, small.height * 2))
            for i, p in enumerate(panels):
                sheet.paste(p, ((i % 2) * small.width, (i // 2) * small.height))
            label(sheet, f'{asset_id}  alpha on checker / sky / red wall / dark (incoming)').save(out_dir / f'cards-{asset_id}.jpg', quality=90)
        t = im.copy()
        t.thumbnail((360, 360), Image.LANCZOS)
        if t.mode == 'RGBA':
            t = checker_composite(t, 10)
        thumbs.append(label(t.convert('RGB'), f'{asset_id.replace("p04-", "")}\n{w}x{h} {im.mode}', 14))

    # overview: 4 x 2 grid
    cw = max(t.width for t in thumbs) + 12
    ch = max(t.height for t in thumbs) + 12
    ov = Image.new('RGB', (cw * 4, ch * 2), (40, 42, 46))
    for i, t in enumerate(thumbs):
        ov.paste(t, ((i % 4) * cw + (cw - t.width) // 2, (i // 4) * ch + (ch - t.height) // 2))
    ov.save(out_dir / 'overview-incoming.jpg', quality=90)
    write_json(out_dir / 'audit-incoming.json', report)
    for k, v in report.items():
        print(f"{k:32s} {v['size']} {v['mode']:4s} seam X{v['seam']['wrapX']:>5} Y{v['seam']['wrapY']:>5} "
              f"lf {v['seam']['lowFreqX']:.4f}/{v['seam']['lowFreqY']:.4f} sat {v['tone']['hsvSaturationMean']} L {v['tone']['luminanceTopMidBottom']}")


if __name__ == '__main__':
    main()
