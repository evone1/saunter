"""Prepare Saunter's supplied artwork with Pillow and NumPy."""
import argparse
import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
SOURCES = ROOT / "source-assets/environment/materials"
MANIFEST = PUBLIC / "assets/environment/manifest.json"
ROUGHNESS = dict(plaster=.87, tile=.64, metal=.77, brick=.89, wood=.82,
                 asphalt=.94, concrete=.9, grass=.96, soil=.94, sand=.95, rock=.93, bark=.91)
NORMAL = dict(tile=.13, brick=.16, rock=.13, bark=.16)
REGULAR = {"tile", "brick", "wood"}


def edge_error(pixels):
    rgb = np.asarray(pixels, dtype=np.float32)
    return [round(float(np.abs(rgb[0] - rgb[-1]).mean()), 2),
            round(float(np.abs(rgb[:, 0] - rgb[:, -1]).mean()), 2)]


def periodic_crop(image):
    # Choose matching phases on both sides without warping grout or boards.
    gray = np.asarray(image.convert("L"), dtype=np.float32)
    cuts = []
    for field in (gray.T, gray):
        profile = field.mean(axis=1)
        span = len(profile)
        starts = np.arange(0, 49)
        ends = np.arange(span - 49, span)
        distance = np.arange(-3, 4)
        l = np.clip(starts[:, None] + distance, 0, span - 1)
        r = np.clip(ends[:, None] + distance, 0, span - 1)
        error = np.abs(profile[l][:, None] - profile[r][None, :]).mean(axis=-1)
        error += (starts[:, None] + span - 1 - ends[None, :]) * .035
        a, b = np.unravel_index(error.argmin(), error.shape)
        cuts.append((int(starts[a]), int(ends[b]) + 1))
    return image.crop((cuts[0][0], cuts[1][0], cuts[0][1], cuts[1][1]))


def blend_edges(image, width):
    rgb = np.array(image, dtype=np.float32)
    t = np.linspace(1, 0, width, dtype=np.float32)
    weight = (.5 * t * t * (3 - 2 * t))[:, None, None]
    for axis in (0, 1):
        view = np.swapaxes(rgb, 0, axis)
        first, last = view[:width].copy(), view[:-width-1:-1].copy()
        view[:width] = first + weight * (last - first)
        view[:-width-1:-1] = last + weight * (first - last)
    return Image.fromarray(np.clip(rgb + .5, 0, 255).astype(np.uint8))


def relief(image, material):
    light = image.resize((1024, 1024), Image.Resampling.LANCZOS).convert("L")
    # Remove painted lighting and broad colour variation before extracting relief.
    mid = np.asarray(light.filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32)
    low = np.asarray(light.filter(ImageFilter.GaussianBlur(8)), dtype=np.float32)
    signal = np.clip((mid - low) / 20, -.65, .65)
    if material in {"tile", "brick"}:
        signal = np.minimum(signal + .055, 0)  # Recessed seams only.
    dx = (np.roll(signal, -2, axis=1) - np.roll(signal, 2, axis=1)) * NORMAL[material]
    dy = (np.roll(signal, -2, axis=0) - np.roll(signal, 2, axis=0)) * NORMAL[material]
    vector = np.stack((-dx, dy, np.ones_like(dx)), axis=2)
    vector /= np.linalg.norm(vector, axis=2, keepdims=True)
    return Image.fromarray(np.rint((vector * .5 + .5) * 255).astype(np.uint8))


def prepare(folder, entry, archive):
    material = folder.name
    original = SOURCES / material / "base-color.webp"
    if not original.exists():
        if not archive:
            raise FileNotFoundError(f"Missing archived source: {original}")
        original.parent.mkdir(parents=True, exist_ok=True)
        # Exclusive creation protects the immutable source on retries.
        with (folder / "base-color.webp").open("rb") as source, original.open("xb") as target:
            shutil.copyfileobj(source, target)
    with Image.open(original) as opened:
        fmt = opened.format
        image = ImageOps.exif_transpose(opened).convert("RGB")
    original_size = image.size
    before = edge_error(image)
    if material in REGULAR:
        image = periodic_crop(image)
    final = blend_edges(image.resize(tuple(entry["size"]), Image.Resampling.LANCZOS),
                        10 if material in REGULAR else 48)
    base = folder / "base-color.webp"
    final.save(base, quality=95, method=6, exact=True)
    final.resize((1024, 1024), Image.Resampling.LANCZOS).save(
        folder / "base-color-runtime.webp", quality=92, method=6)
    if material in NORMAL:
        relief(final, material).save(folder / "normal.png", optimize=True)
    rough = round(ROUGHNESS[material] * 255)
    # Uniform physically assigned values, independent of the colour artwork.
    Image.new("RGB", (64, 64), (rough,) * 3).save(folder / "roughness.webp", lossless=True)
    with Image.open(base) as decoded:
        decoded.load()
        after = edge_error(decoded)
        thumbnail = decoded.resize((105, 105), Image.Resampling.LANCZOS)
    report = dict(material=material, sourceFormat=fmt, sourceSize=original_size,
                  sourceBytes=original.stat().st_size, outputSize=final.size,
                  baseBytes=base.stat().st_size, runtimeBytes=(folder / "base-color-runtime.webp").stat().st_size,
                  normalBytes=(folder / "normal.png").stat().st_size if material in NORMAL else None,
                  roughnessBytes=(folder / "roughness.webp").stat().st_size,
                  roughness=ROUGHNESS[material], seamBefore=before, seamAfter=after,
                  treatment="phase-aligned crop + narrow edge blend" if material in REGULAR else "symmetric edge blend")
    return report, thumbnail


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive-originals", action="store_true",
                        help="Archive an input before first processing. Never overwrite an archive.")
    parser.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    args = parser.parse_args()
    entries = json.loads(MANIFEST.read_text(encoding="utf-8"))["materials"]
    sheet = Image.new("RGB", (1296, 1017), "#f6f4ed")
    caption = ImageDraw.Draw(sheet)
    reports = []
    for i, (material, entry) in enumerate(entries.items()):
        folder = PUBLIC / entry["baseColor"].lstrip("/")
        report, thumbnail = prepare(folder.parent, entry, args.archive_originals)
        reports.append(report)
        x, y = (i % 4) * 324 + 4, (i // 4) * 339 + 4
        for j in range(9):
            sheet.paste(thumbnail, (x + (j % 3) * 105, y + (j // 3) * 105))
        caption.text((x, y + 318), material, fill="#344138")
    args.artifacts.mkdir(parents=True, exist_ok=True)
    sheet.save(args.artifacts / "saunter-materials-tiling.webp", quality=92)
    (args.artifacts / "saunter-materials-report.json").write_text(
        json.dumps(reports, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
