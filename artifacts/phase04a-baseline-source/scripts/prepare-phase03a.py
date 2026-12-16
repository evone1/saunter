"""Crop the user-provided Phase 03A artwork without modifying its source files."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "public/assets/environment"
ART = ROOT / "artifacts"
GUTTER = 32
# Rectangles were checked on the actual 1100 x 550 source previews.
WINDOWS = [
    ("cloud-reflection", (12, 10, 269, 267), "天空反射，無窗簾"),
    ("sheer-right", (286, 10, 543, 267), "右側透光長簾與天空"),
    ("frosted-silhouette", (560, 10, 817, 267), "磨砂玻璃與柔和室內輪廓"),
    ("blue-side-curtain", (834, 10, 1091, 267), "深藍玻璃與右側直簾"),
    ("swept-curtain", (12, 282, 269, 538), "往右收束的弧形窗簾"),
    ("muted-interior", (286, 282, 543, 538), "深色室內與原圖暖燈"),
    ("frosted-plain", (560, 282, 817, 538), "柔霧磨砂玻璃"),
    ("wide-sheer", (834, 282, 1091, 538), "多片長簾與葉影"),
]
DOORS = [
    ("shutter-blue", (27, 52, 248, 257), "藍灰色鐵捲門", "panel"),
    ("shutter-silver", (300, 46, 524, 255), "銀灰色鐵捲門", "panel"),
    ("shutter-sliding-glass", (571, 16, 802, 256), "半開鐵捲門與鋁框玻璃拉門", "framed-insert"),
    ("arched-grille", (859, 69, 1050, 257), "雙扇拱形金屬格柵門", "framed-insert"),
    ("shop-display", (25, 310, 253, 526), "玻璃店門與展示窗", "framed-insert"),
    ("diamond-grille", (301, 345, 524, 528), "雙扇菱形金屬格柵門", "framed-insert"),
    ("metal-single", (653, 341, 746, 518), "單扇金屬住宅門", "panel"),
    ("wood-double", (857, 338, 1064, 529), "木質雙開門", "panel"),
]


def read(folder):
    path = ENV / folder / "base-color.webp"
    with Image.open(path) as source:
        source.load()
        if source.format != "WEBP" or source.mode != "RGB":
            raise ValueError(f"Recheck format / alpha before preparing {path}: {source.format}, {source.mode}")
        image = source.copy()
    thumb = image.copy()
    thumb.thumbnail((1100, 780))
    thumb.save(ART / f"saunter-phase03a-original-{path.parent.name}.png")
    return path, image


def save_webp(image, path):
    image.save(path, "WEBP", quality=94, method=6)


def atlas(folder, definitions, size):
    path, original = read(folder)
    out = Image.new("RGB", size)
    cell_w, cell_h = size[0] // 4, size[1] // 2
    cells = {}
    for i, (cell_id, region, label, *mode) in enumerate(definitions):
        x, y = (i % 4) * cell_w, (i // 4) * cell_h
        rect = [round(v * original.size[j % 2] / (1100, 550)[j % 2]) for j, v in enumerate(region)]
        art = original.crop(rect)
        if cell_id == "muted-interior":
            # Preserve the RGB brushwork, selectively temper warm light rather than adding an emissive pass.
            pixels = np.asarray(art, dtype=np.float32)
            weight = np.clip((pixels[:, :, 0] - pixels[:, :, 2] - 21) / 77, 0, 1)[..., None]
            neutral = np.asarray(art.convert("L"), dtype=np.float32)[..., None] * np.array([.83, .87, .91])
            art = Image.fromarray(np.uint8(np.clip(pixels * (1 - weight * .64) + neutral * weight * .64, 0, 255)))
        art = art.resize((cell_w - 2 * GUTTER, cell_h - 2 * GUTTER), Image.Resampling.LANCZOS)
        padded = np.pad(np.asarray(art), ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
        out.paste(Image.fromarray(padded), (x, y))
        cells[cell_id] = dict(label=label, sourceRect=rect, mode=mode[0] if mode else "glazing",
                              sourceAspect=(rect[2] - rect[0]) / (rect[3] - rect[1]),
                              uv=[(x + GUTTER) / size[0], 1 - (y + cell_h - GUTTER) / size[1],
                                  (x + cell_w - GUTTER) / size[0], 1 - (y + GUTTER) / size[1]])
    save_webp(out, path.with_name("base-color-phase03a.webp"))
    save_webp(out.resize((size[0]//2, size[1]//2), Image.Resampling.LANCZOS),
              path.with_name("base-color-phase03a-runtime.webp"))
    out.thumbnail((1100, 1100))
    out.save(ART / f"saunter-phase03a-preview-{path.parent.name}.png")
    return dict(sourceSize=list(original.size), size=list(size), runtimeSize=[v//2 for v in size],
                layout=[4, 2], padding=GUTTER, runtimePadding=GUTTER//2,cells=cells,
                sourceHash=hashlib.sha256(path.read_bytes()).hexdigest())


def edge_metrics(data):
    rgb = data.astype(np.float32)
    return [round(float(np.abs(rgb[0]-rgb[-1]).mean()), 2),
            round(float(np.abs(rgb[:, 0]-rgb[:, -1]).mean()), 2)]


def pavers():
    path, original = read("materials/paved-setts")
    # Retain a lit band from the actual image. Four course references measured on the original.
    # Using the central courses keeps fixed tree shadows out of the base color.
    bands = [(404, 524), (524, 660), (660, 811)]
    source = original.crop((76, bands[0][0], 1215, bands[-1][-1]))
    data = np.asarray(source).astype(np.float32)
    # Fade only very low-frequency luminance. Leave mortar lines and stone grain in the source.
    luminance = np.asarray(source.convert("L").filter(ImageFilter.GaussianBlur(39)), dtype=np.float32)
    adjust = np.clip((np.median(luminance) - luminance) * .62, -12, 12)
    data = np.clip(data+adjust[..., None], 0, 255)
    # Align course boundaries and extend narrow seam borders rather than blending whole courses.
    for axis, width in ((0, 7), (1, 13)):
        edge = data.swapaxes(0, axis)
        for i in range(width):
            weight = .5 * (.5+.5*np.cos(i*np.pi/width))
            a, b = edge[i].copy(), edge[-i-1].copy()
            edge[i] = a*(1-weight)+b*weight
            edge[-i-1] = b*(1-weight)+a*weight
    out = Image.fromarray(data.astype(np.uint8)).resize((2048, 2048), Image.Resampling.LANCZOS)
    save_webp(out, path.with_name("base-color-phase03a.webp"))
    save_webp(out.resize((1024, 1024), Image.Resampling.LANCZOS),path.with_name("base-color-phase03a-runtime.webp"))
    panel = Image.new("RGB", (1200, 480))
    physical = out.resize((400, 160), Image.Resampling.LANCZOS)
    for row in range(3):
        for col in range(3):
            panel.paste(physical, (col * 400, row * 160))
    panel.save(ART / "saunter-phase03a-setts-3x3.png")
    out.resize((850, 340), Image.Resampling.LANCZOS).save(ART / "saunter-phase03a-preview-paved-setts.png")
    return dict(sourceSize=list(original.size),size=[2048,2048],runtimeSize=[1024,1024],sourceRect=[76,bands[0][0],1215,bands[-1][-1]],
                coverageMeters=[1.84,.66], edgeBefore=edge_metrics(np.asarray(original)),
                edgeAfter=edge_metrics(data),normalEnabled=False,roughnessEnabled=False,
                sourceHash=hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    asset_data = {
        "window-atlas": atlas("atlases/window-atlas", WINDOWS, (4096, 2048)),
        "door-storefront-atlas": atlas("atlases/door-storefront-atlas", DOORS, (4096, 4096)),
        "paved-setts": pavers(),
    }
    (ART / "saunter-phase03a-preprocessing.json").write_text(json.dumps(asset_data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

