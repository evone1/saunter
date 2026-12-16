"""Prepare supplied nature images while preserving their originals."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "public/assets/environment"
REPORT = ROOT / "artifacts/saunter-nature-assets.json"


def edge_delta(rgb):
    return round(float(np.abs(rgb[:, 0] - rgb[:, -1]).mean()), 2)


def prepare_sky():
    path = ENV / "sky/summer-afternoon.webp"
    with Image.open(path) as image:
        if image.width != 2 * image.height:
            raise ValueError("The selected artwork must have a 2:1 source")
        size, mode = image.size, image.mode
        pixels = np.asarray(image.convert("RGB").resize((4096, 2048), Image.Resampling.LANCZOS),
                            dtype=np.float32).copy()
    before = edge_delta(pixels)
    width = 192
    t = np.linspace(1, 0, width, dtype=np.float32)
    weight = (.5 * t * t * (3 - 2 * t))[None, :, None]
    left = pixels[:, :width].copy()
    right = pixels[:, :-width-1:-1].copy()
    pixels[:, :width] = left + weight * (right - left)
    pixels[:, :-width-1:-1] = right + weight * (left - right)
    target = path.with_name("summer-afternoon-band.webp")
    Image.fromarray(np.rint(pixels).astype(np.uint8)).save(target, quality=94, method=6)
    with Image.open(target) as output:
        after = edge_delta(np.asarray(output, dtype=np.float32))
    return dict(asset=path.name, sourceSize=size, mode=mode, output=target.name,
                outputSize=[4096, 2048], seamMeanRgb=[before, after],
                projection="wrapped cloud band with analytic zenith and horizon")


def prepare_card(name):
    path = ENV / "vegetation" / f"{name}-clump.webp"
    target = path.with_name(f"{name}-clump-runtime.webp")
    with Image.open(path) as image:
        image.load()
        if "A" not in image.getbands() or image.getchannel("A").getextrema() != (0, 255):
            raise ValueError(f"{path.name} needs transparent background and opaque foliage")
        alpha = image.getchannel("A")
        result = dict(asset=path.name, sourceSize=image.size, mode=image.mode,
                      alpha=alpha.getextrema(), alphaBounds=alpha.getbbox(), output=target.name)
        # Resample premultiplied RGB so invisible pixels cannot bleed into the edge.
        card = image.convert("RGBa").resize((1024, 1024), Image.Resampling.LANCZOS).convert("RGBA")
        card.save(target, quality=94, alpha_quality=100, method=6)
    with Image.open(target) as output:
        result.update(outputSize=output.size, outputAlpha=output.getchannel("A").getextrema())
    return result


if __name__ == "__main__":
    result = [prepare_sky(), *(prepare_card(name) for name in ("grass", "leaf", "wildflower"))]
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
