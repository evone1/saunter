"""Shared helpers for the Phase 04C-A texture pipeline (audit, process, previews).

No third-party dependencies beyond Pillow and NumPy (already used by scripts/phase04b/sheet.py).
All maths runs on sRGB-encoded 8-bit values unless a function says otherwise.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
INCOMING = ROOT / 'data-src/phase04/images/incoming'
ART = ROOT / 'artifacts/phase04c/04c-a'
SPEC = ROOT / 'data-src/phase04/textures/texture-specs.json'

# Asset ids in the order of temple-pilot §4.1
IDS = [
    'p04-tex-temple-brick-v1',
    'p04-tex-temple-roof-tile-v1',
    'p04-tex-plaster-warm-v1',
    'p04-tex-mosaic-tile-v1',
    'p04-card-swallowtail-ridge-v1',
    'p04-card-door-god-panel-v1',
    'p04-card-painted-beam-v1',
    'p04-tex-roof-concrete-v1',
]


def sha256(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load(path: Path) -> Image.Image:
    im = Image.open(path)
    im.load()
    return im


def font(size: int = 18):
    for name in ['msjh.ttc', 'msjhbd.ttc', 'arial.ttf', 'DejaVuSans.ttf']:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def label(img: Image.Image, text: str, size: int = 18, pad: int = 6) -> Image.Image:
    """Return a copy with a dark caption bar under the image."""
    f = font(size)
    lines = text.split('\n')
    bar = (size + 6) * len(lines) + pad * 2
    out = Image.new('RGB', (img.width, img.height + bar), (24, 26, 30))
    out.paste(img.convert('RGB') if img.mode != 'RGBA' else checker_composite(img), (0, 0))
    d = ImageDraw.Draw(out)
    for i, line in enumerate(lines):
        d.text((pad, img.height + pad + i * (size + 6)), line, fill=(235, 235, 235), font=f)
    return out


def checker(w: int, h: int, cell: int = 16, a=(200, 200, 200), b=(150, 150, 150)) -> Image.Image:
    yy, xx = np.mgrid[0:h, 0:w]
    m = ((xx // cell + yy // cell) % 2).astype(bool)
    arr = np.where(m[..., None], np.array(b, np.uint8), np.array(a, np.uint8))
    return Image.fromarray(arr.astype(np.uint8), 'RGB')


def checker_composite(img: Image.Image, cell: int = 16) -> Image.Image:
    bg = checker(img.width, img.height, cell)
    bg.paste(img, (0, 0), img)
    return bg


def on_background(img: Image.Image, color) -> Image.Image:
    bg = Image.new('RGB', img.size, color)
    bg.paste(img, (0, 0), img)
    return bg


def tile(img: Image.Image, nx: int = 3, ny: int = 3) -> Image.Image:
    out = Image.new(img.mode, (img.width * nx, img.height * ny))
    for j in range(ny):
        for i in range(nx):
            out.paste(img, (i * img.width, j * img.height))
    return out


def seam_crop(img: Image.Image, size: int = 384) -> Image.Image:
    """1:1 crop centred on the corner where four repeats meet (shows both seams)."""
    t = tile(img.convert('RGB'), 2, 2)
    cx, cy = img.width, img.height
    h = size // 2
    return t.crop((cx - h, cy - h, cx + h, cy + h))


def rgb01(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert('RGB')).astype(np.float64) / 255.0


def luminance(a: np.ndarray) -> np.ndarray:
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def hsv_sat(a: np.ndarray) -> np.ndarray:
    mx, mn = a.max(-1), a.min(-1)
    return np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)


def seam_metrics(img: Image.Image) -> dict:
    """Wrap-seam discontinuity relative to the image's own neighbour statistics.

    ratio = mean |edge_a - edge_b| / mean |col_k - col_k+1| (over all interior columns).
    ~1 means the wrap looks like any other column step; >1.6 usually reads as a visible seam.
    A second, low-frequency score compares 16-px-blurred edge bands, which catches tone jumps
    (gradients, bands) that texture-scale noise hides.
    """
    a = rgb01(img)
    dx = np.abs(np.diff(a, axis=1)).mean()
    dy = np.abs(np.diff(a, axis=0)).mean()
    wx = np.abs(a[:, 0] - a[:, -1]).mean()
    wy = np.abs(a[0] - a[-1]).mean()
    band = 16
    lx = abs(luminance(a[:, :band]).mean(1) - luminance(a[:, -band:]).mean(1)).mean()
    ly = abs(luminance(a[:band]).mean(0) - luminance(a[-band:]).mean(0)).mean()
    return {
        'wrapX': round(float(wx / dx), 2), 'wrapY': round(float(wy / dy), 2),
        'lowFreqX': round(float(lx), 4), 'lowFreqY': round(float(ly), 4),
    }


def tone_metrics(img: Image.Image) -> dict:
    a = rgb01(img)
    L = luminance(a)
    h = a.shape[0]
    s = hsv_sat(a)
    return {
        'meanRGB': [int(round(v * 255)) for v in a.reshape(-1, 3).mean(0)],
        'luminance': round(float(L.mean()), 3),
        'luminanceTopMidBottom': [round(float(L[: h // 4].mean()), 3), round(float(L[h // 4: 3 * h // 4].mean()), 3), round(float(L[3 * h // 4:].mean()), 3)],
        'hsvSaturationMean': round(float(s.mean()), 3),
        'hsvSaturationP90': round(float(np.percentile(s, 90)), 3),
    }


def alpha_metrics(img: Image.Image) -> dict | None:
    if img.mode != 'RGBA':
        return None
    al = np.asarray(img)[..., 3].astype(int)
    ys, xs = np.where(al > 8)
    return {
        'transparentPct': round(float((al == 0).mean() * 100), 2),
        'opaquePct': round(float((al == 255).mean() * 100), 2),
        'nearOpaque240to254Pct': round(float(((al >= 240) & (al < 255)).mean() * 100), 2),
        'faintNoise1to15Pct': round(float(((al >= 1) & (al < 16)).mean() * 100), 2),
        'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None,
    }


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def rel(path: Path) -> str:
    return os.path.relpath(path, ROOT).replace('\\', '/')
