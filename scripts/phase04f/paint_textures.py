"""Phase 04F V2: paint the landmark textures from code (original motifs, no photo pixels, deterministic).

  python scripts/phase04f/paint_textures.py      -> data-src/phase04f/textures/v2/

wall, block, brush, tile(+normal), pave: tiling. atlas: opaque ornament sheet. trim: eaves and friezes with cut-out. leaves: shrub cards.
"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
OUT = Path(__file__).resolve().parents[2] / 'data-src/phase04f/textures/v2'; OUT.mkdir(parents=True, exist_ok=True); TAU = 2 * math.pi
hx = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def fbm(h, w, cells, seed, octaves=4, gain=.55):
    """Tiling value noise in -1..1; `cells` = (rows, columns) of the first octave."""
    rng = np.random.default_rng(seed); out = np.zeros((h, w)); amp, total = 1., 0.
    for o in range(octaves):
        r, c = max(1, int(cells[0] * 2 ** o)), max(1, int(cells[1] * 2 ** o)); g = np.pad(rng.uniform(-1, 1, (r, c)), 3, mode='wrap')
        y, x = np.meshgrid(np.arange(h) / h * r + 3, np.arange(w) / w * c + 3, indexing='ij'); out += amp * nd.map_coordinates(g, [y, x], order=3); total += amp; amp *= gain
    return out / total * 1.6


def strokes(img, n, size, angle, jitter, seed, alpha=.35):
    """Short tiling brush strokes that pick up and shift the colour under them."""
    h, w = img.shape[:2]; rng = np.random.default_rng(seed); base = img.copy()
    for part in range(6):
        layer = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
        for _ in range(n // 6):
            x, y = rng.uniform(0, w), rng.uniform(0, h); a = angle + rng.normal(0, .35); L, W = size * rng.uniform(.5, 1.4), size * rng.uniform(.12, .28); c = base[int(y), int(x)] * (1 + rng.normal(0, jitter)) + rng.normal(0, jitter * 40, 3)
            t = np.array([math.cos(a), math.sin(a)]); s = np.array([-t[1], t[0]]); q = [t * L * k + s * W * e for k, e in ((-.5, .2), (-.3, .9), (.2, 1), (.5, .3), (.45, -.4), (.1, -1), (-.35, -.8))]
            for ox in (-w, 0, w):
                for oy in (-h, 0, h):
                    if -size * 2 < x + ox < w + size * 2 and -size * 2 < y + oy < h + size * 2: d.polygon([(x + ox + p[0], y + oy + p[1]) for p in q], fill=(*np.clip(c, 0, 255).astype(int), int(255 * alpha)))
        L = np.asarray(layer, float); k = L[..., 3:] / 255; img = img * (1 - k) + L[..., :3] * k
    return img


def save(name, a, q=90): Image.fromarray(np.clip(a, 0, 255).astype('uint8')).save(OUT / name, **({'quality': q, 'subsampling': 0} if name.endswith('jpg') else {'optimize': True}))
def solid(h, w, c): return np.ones((h, w, 3)) * hx(c)
def lerp(a, b, t): t = np.clip(t, 0, 1); t = t[..., None] if np.ndim(t) == 2 else t; return a * (1 - t) + b * t
def normal(height, scale):
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * scale; gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * scale; n = np.stack([-gx, gy, np.ones_like(gx)], 2); return (n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5) * 255


# ------------------------------------------------------------------ tiling surfaces (near white: vertex colour tints them)
S = 1024
a = lerp(solid(S, S, '#f3ece0'), solid(S, S, '#d9cdbb'), fbm(S, S, (3, 3), 1) * .5 + .45); a = lerp(a, solid(S, S, '#b7ab9b'), np.clip(fbm(S, S, (2, 14), 2) - .42, 0, 1) * 1.3); a = lerp(a, solid(S, S, '#cfd3cb'), np.clip(fbm(S, S, (4, 4), 3) - .5, 0, 1) * 1.2)
a = strokes(a, 2600, 46, 1.35, .035, 4); save('wall.jpg', a * (1 + .03 * fbm(S, S, (60, 60), 5, 2))[..., None])

rng = np.random.default_rng(8); a = solid(S, S, '#eae4da'); rows, cols = 8, 4; hgt = np.ones((S, S)); rh = S // rows; cw = S // cols         # 3.2 m: blocks .80 x .40
for r in range(rows):
    for c in range(cols + 1):
        x0 = c * cw + (cw // 2 if r % 2 else 0) - (cw // 2 if r % 2 else 0) * (c == cols) * 0; tone = rng.normal(0, .03); warm = rng.normal(0, 3)
        if c == cols and not r % 2: continue
        ys, xs = np.arange(r * rh, (r + 1) * rh), np.arange(x0, x0 + cw) % S
        if c == cols: continue
        a[np.ix_(ys, xs)] = a[np.ix_(ys, xs)] * (1 + tone) + np.array([warm, 0, -warm])
        u, v = np.meshgrid(np.arange(cw), np.arange(rh)); e = np.minimum(np.minimum(u, cw - 1 - u), np.minimum(v, rh - 1 - v)); e = e + 1.8 * fbm(rh, cw, (4, 8), r * 9 + c, 2)
        k = np.clip((e - 1.5) / 4, 0, 1); hgt[np.ix_(ys, xs)] = k; hi = np.clip(1 - np.abs(v - 8) / 5, 0, 1) * k; a[np.ix_(ys, xs)] = lerp(hx('#85796c') * np.ones((rh, cw, 3)), a[np.ix_(ys, xs)], .52 + .48 * k) + hi[..., None] * 9
a = lerp(a, solid(S, S, '#a99c8a'), np.clip(fbm(S, S, (2, 12), 9) - .45, 0, 1)); a = strokes(a, 2200, 34, .12, .03, 10, .3); save('block.jpg', a * (1 + .035 * fbm(S, S, (70, 70), 11, 2))[..., None])

a = lerp(solid(512, 512, '#ffffff'), solid(512, 512, '#e3ded6'), fbm(512, 512, (4, 4), 12) * .5 + .4); save('brush.jpg', strokes(a, 1500, 40, .9, .04, 13, .4))

S = 1024; y, x = np.mgrid[0:S, 0:S] / S; n = 5; u = (x * n) % 1; v = 1 - (y * n) % 1; barrel = np.sqrt(np.clip(1 - ((u - .5) / .30) ** 2, 0, 1)); pan = .28 * (np.abs(u - .5) * 2) ** 2 * -1 + .1          # image bottom = eave
height = np.maximum(barrel, pan + .05) + .30 * (1 - v); lip = np.exp(-((v - .04) / .05) ** 2); gap = np.exp(-((v - .985) / .03) ** 2); cell = (np.floor(x * n) * 7 + np.floor(y * n) * 13).astype(int) % 25; tone = np.random.default_rng(14).normal(0, .07, 25)[cell]
light = .62 + .38 * np.clip(barrel, 0, 1) + .16 * np.exp(-((u - .40) / .07) ** 2) * (barrel > .1); light = light * (1 - .42 * gap) * (1 + .13 * lip) * (1 + tone) * (1 - .34 * np.exp(-((np.abs(u - .5) - .32) / .05) ** 2))
a = solid(S, S, '#f4efe6') * np.clip(light * 1.2, 0, 1.06)[..., None]; a = lerp(a, solid(S, S, '#8d8a72'), np.clip(fbm(S, S, (3, 5), 15) - .38, 0, 1) * .9); a = strokes(a, 1800, 26, 1.5, .03, 16, .28); save('tile.jpg', a); save('tile-normal.jpg', normal(nd.gaussian_filter(height, 1.5, mode='wrap'), 26), 88)

a = solid(S, S, '#cbbfae'); rng = np.random.default_rng(17); rows = 8                                                                                                       # 4 m paving, after the setts in c28
for r in range(rows):
    for c in range(4):
        ys, xs = np.arange(r * 128, (r + 1) * 128), np.arange(c * 256 + (r % 2) * 128, (c + 1) * 256 + (r % 2) * 128) % S; u, v = np.meshgrid(np.arange(256), np.arange(128)); e = np.minimum(np.minimum(u, 255 - u), np.minimum(v, 127 - v)) + 1.6 * fbm(128, 256, (4, 8), 50 + r * 4 + c, 2); k = np.clip((e - 1) / 4, 0, 1)
        b = a[np.ix_(ys, xs)] * (1 + rng.normal(0, .05)) + np.array([1, 0, -1]) * rng.normal(0, 6); a[np.ix_(ys, xs)] = lerp(np.ones((128, 256, 3)) * hx('#8f8578'), b, k)
save('pave.jpg', strokes(lerp(a, solid(S, S, '#a69b8a'), np.clip(fbm(S, S, (3, 3), 18) - .2, 0, 1) * .6), 1800, 36, .2, .03, 19, .3))

# ------------------------------------------------------------------ ornament sheets (drawn at double size)
class Sheet:
    def __init__(self, w, h, alpha):
        self.w, self.h, self.k = w, h, 2; self.im = Image.new('RGBA', (w * 2, h * 2), (0, 0, 0, 0) if alpha else (120, 110, 100, 255)); self.reg = {}

    def region(self, name, x, y, w, h, bg=None):
        self.reg[name] = [x, y, w, h]; t = Image.new('RGBA', (w * 2, h * 2), (0, 0, 0, 0) if bg is None else tuple(hx(bg).astype(int)) + (255,)); return t, ImageDraw.Draw(t)

    def put(self, name, t, seed, grain=.05):
        x, y, w, h = self.reg[name]; a = np.asarray(t, float).copy(); n = fbm(h * 2, w * 2, (max(2, h // 60), max(2, w // 60)), seed) * grain + fbm(h * 2, w * 2, (h // 10, w // 10), seed + 1, 2) * grain * .6
        a[..., :3] *= (1 + n)[..., None]; self.im.paste(Image.fromarray(np.clip(a, 0, 255).astype('uint8')), (x * 2, y * 2))

    def done(self): return self.im.resize((self.w, self.h), Image.LANCZOS)


rgb = lambda h, k=1.: tuple(np.clip(hx(h) * k, 0, 255).astype(int)) + (255,)
def scroll(d, x, y, s, c, flip=1, w=5):
    """Cloud scroll: spiral with a tail, the base motif of the painted panels."""
    p = [(x + flip * s * (1 - t * .82) * math.cos(t * 9.2) * .5, y + s * (1 - t * .82) * math.sin(t * 9.2) * .5) for t in np.linspace(0, 1, 34)]; d.line(p, fill=c, width=w, joint='curve'); d.line([(x + flip * s * .5, y), (x + flip * s * .9, y + s * .30), (x + flip * s * 1.35, y + s * .12)], fill=c, width=max(2, w - 1), joint='curve')
def fret(d, x0, y0, x1, y1, n, c, w=4):
    L, H = (x1 - x0) / n, y1 - y0
    for i in range(n): x = x0 + i * L; d.line([(x, y1), (x, y0), (x + L * .8, y0), (x + L * .8, y0 + H * .72), (x + L * .36, y0 + H * .72), (x + L * .36, y0 + H * .36), (x + L * .56, y0 + H * .36)], fill=c, width=w, joint='curve')
def flower(d, x, y, r, c, heart='#f0c95a'):
    for i in range(6): a = TAU * i / 6 + .3; d.ellipse([x + r * .62 * math.cos(a) - r * .48, y + r * .62 * math.sin(a) - r * .48, x + r * .62 * math.cos(a) + r * .48, y + r * .62 * math.sin(a) + r * .48], fill=rgb(c, .88 + .04 * i), outline=rgb(c, .6), width=2)
    d.ellipse([x - r * .3, y - r * .3, x + r * .3, y + r * .3], fill=rgb(heart), outline=rgb(heart, .6), width=2)
def bevel(d, box, c, w=8):
    x0, y0, x1, y1 = box; d.rectangle(box, fill=rgb(c)); d.polygon([(x0, y0), (x1, y0), (x1 - w, y0 + w), (x0 + w, y0 + w)], fill=rgb(c, 1.22)); d.polygon([(x0, y0), (x0 + w, y0 + w), (x0 + w, y1 - w), (x0, y1)], fill=rgb(c, 1.1)); d.polygon([(x0, y1), (x1, y1), (x1 - w, y1 - w), (x0 + w, y1 - w)], fill=rgb(c, .62)); d.polygon([(x1, y0), (x1, y1), (x1 - w, y1 - w), (x1 - w, y0 + w)], fill=rgb(c, .75))


# trim sheet: 1024 x 512 with alpha
T = Sheet(1024, 512, True)
for j, (name, c, dark) in enumerate((('eaveOrange', '#dd8347', '#9a4a2a'), ('eaveGreen', '#4f8a69', '#27503e'))):     # six round tile ends, drip tiles, fret band, lacquer line
    t, d = T.region(name, j * 512, 0, 512, 176); n, W = 6, 1024; step = W / n; d.rectangle([0, 66, W, 352], fill=rgb(dark)); d.rectangle([0, 166, W, 280], fill=rgb('#a8392f' if j == 0 else '#8e3a3a')); fret(d, 6, 184, W - 2, 262, 14, rgb('#edc566'), 8); d.rectangle([0, 160, W, 171], fill=rgb('#f0cf7a')); d.rectangle([0, 274, W, 286], fill=rgb('#d9a94a')); d.rectangle([0, 286, W, 352], fill=rgb('#39688a' if j == 0 else '#355f86'))
    for i in range(24): x = W / 24 * (i + .5); d.ellipse([x - 10, 304, x + 10, 324], fill=rgb('#e6c067' if i % 2 else '#c4564a'))
    for i in range(-1, n + 1): x = step * (i + 1); d.polygon([(x - 46, 60), (x + 46, 60), (x + 38, 110), (x, 150), (x - 38, 110)], fill=rgb(c, .86), outline=rgb(dark)); d.line([(x - 26, 82), (x, 124), (x + 26, 82)], fill=rgb(c, 1.2), width=5)
    for i in range(n): x = step * (i + .5); d.ellipse([x - 60, 4, x + 60, 124], fill=rgb(dark)); d.ellipse([x - 54, 8, x + 54, 116], fill=rgb(c)); d.ellipse([x - 40, 22, x + 40, 102], outline=rgb(dark), width=5); flower(d, x, 62, 22, c, c); d.arc([x - 50, 12, x + 50, 112], 200, 300, fill=rgb(c, 1.35), width=6)
    T.put(name, t, 20 + j)
t, d = T.region('frieze', 0, 184, 1024, 150); rng = np.random.default_rng(22); W, Hh = 2048, 300                        # porcelain flowers and leaves on the ridge, cut out
for i in range(150): x, u = rng.uniform(0, W), rng.uniform(); y = Hh - 20 - u * 190 * (.72 + .28 * math.sin(x / W * TAU * 3)); s = rng.uniform(18, 40); q = rng.uniform(0, TAU); [d.polygon([(x + ox, y), (x + ox + s * math.cos(q - .4), y + s * math.sin(q - .4)), (x + ox + 1.9 * s * math.cos(q), y + 1.9 * s * math.sin(q)), (x + ox + s * math.cos(q + .4), y + s * math.sin(q + .4))], fill=rgb(['#4f8a5d', '#6aa06a', '#2f7370'][i % 3], rng.uniform(.8, 1.15)), outline=rgb('#2c4b3c')) for ox in (-W, 0, W)]
for i in range(64): x, u = rng.uniform(0, W), rng.uniform(); y = Hh - 34 - u * 170 * (.72 + .28 * math.sin(x / W * TAU * 3)); r = rng.uniform(16, 32); c = ['#d8574c', '#f1ece0', '#e7a24a', '#e58aa0', '#c94c4c', '#5c92b5'][rng.integers(6)]; [flower(d, x + ox, y, r, c) for ox in (-W, 0, W)]
d.rectangle([0, Hh - 22, W, Hh], fill=rgb('#b4553a')); T.put('frieze', t, 23)
t, d = T.region('fins', 0, 342, 1024, 80); W, Hh = 2048, 160
for i in range(26): x = i * W / 26; d.polygon([(x - 10, Hh), (x + 18, 60), (x + 70, 6 + 20 * (i % 2)), (x + 62, 70), (x + 92, Hh)], fill=rgb('#d6573f' if i % 2 else '#e6a348'), outline=rgb('#7d2f2a')); d.line([(x + 30, Hh - 10), (x + 60, 40)], fill=rgb('#f6cf7c'), width=5)
T.put('fins', t, 25)
t, d = T.region('grille', 0, 430, 512, 80); [d.rectangle([x, 0, x + 12, 160], fill=rgb('#b7433a')) for x in range(6, 1024, 42)]; [d.rectangle([0, y, 1024, y + 12], fill=rgb('#c9574a')) for y in (4, 70, 144)]; T.put('grille', t, 26)
T.done().quantize(250, method=Image.Quantize.FASTOCTREE, dither=0).convert('RGBA').save(OUT / 'trim.png', optimize=True)

# atlas: 2048 x 1536, opaque
A = Sheet(2048, 1536, False)
t, d = A.region('beam', 0, 0, 1024, 176); W, Hh = 2048, 352; bevel(d, (0, 0, W, Hh), '#2f6f6b', 12)                      # three panels with gold cloud scrolls
for i in range(4):
    x0 = i * W / 4; d.rectangle([x0 + 26, 40, x0 + W / 4 - 26, Hh - 40], outline=rgb('#e6c067'), width=7); d.polygon([(x0 + 40, Hh / 2), (x0 + 84, 60), (x0 + W / 4 - 84, 60), (x0 + W / 4 - 40, Hh / 2), (x0 + W / 4 - 84, Hh - 60), (x0 + 84, Hh - 60)], fill=rgb('#b7433a' if i % 2 else '#2c5f86'), outline=rgb('#efe7d2'), width=6)
    for f in (-1, 1): scroll(d, x0 + W / 8 + f * 66, Hh / 2 + 6, 92, rgb('#efc662'), f, 14); flower(d, x0 + W / 8 + f * 166, Hh / 2, 24, '#e9e0cb')
    flower(d, x0 + W / 8, Hh / 2 - 46, 28, '#e5907f')
A.put('beam', t, 30)
t, d = A.region('bracket', 1024, 0, 1024, 176); d.rectangle([0, 0, W, Hh], fill=rgb('#6d2f33'))                          # bracket sets in blue, green and red
for i in range(16):
    x = (i + .5) * W / 16; c = ['#2f6f86', '#b7433a', '#3f7f63'][i % 3]
    for k, (w, y) in enumerate(((22, 262), (40, 178), (58, 94))): bevel(d, (x - w, y, x + w, y + 50), c, 7); d.line([(x - w + 6, y + 44), (x + w - 6, y + 44)], fill=rgb('#eec868'), width=4); d.ellipse([x - 9, y + 12, x + 9, y + 30], fill=rgb('#eec868'))
d.rectangle([0, 0, W, 34], fill=rgb('#eec868')); fret(d, 4, 8, W, 28, 46, rgb('#9c3a32'), 5); d.rectangle([0, Hh - 34, W, Hh], fill=rgb('#b7433a')); d.line([(0, Hh - 36), (W, Hh - 36)], fill=rgb('#eec868'), width=6); A.put('bracket', t, 32)
t, d = A.region('door', 0, 184, 512, 768); W, Hh = 1024, 1536; bevel(d, (0, 0, W, Hh), '#7b2c2a', 16)                  # two lacquered leaves: lattice above, carved panel below
for s in (0, 1):
    x0 = 26 + s * 490; bevel(d, (x0, 24, x0 + 480, Hh - 24), '#a23d35', 14)
    for yy in range(40, Hh - 40, 26): d.line([(x0 + 14, yy), (x0 + 466, yy + 6)], fill=(*hx('#8f332d').astype(int), 60), width=3)
    d.rectangle([x0 + 56, 90, x0 + 424, 800], fill=rgb('#3a2226')); g = 46
    for i in range(9): d.line([(x0 + 56 + i * g, 90), (x0 + 56 + i * g, 800)], fill=rgb('#c98e45'), width=9)
    for i in range(16): d.line([(x0 + 56, 90 + i * 47), (x0 + 424, 90 + i * 47)], fill=rgb('#b87d3c'), width=9)
    for i in range(4):
        for j in range(7): flower(d, x0 + 102 + i * 92, 137 + j * 94, 17, '#e2b25b', '#a23d35')
    bevel(d, (x0 + 56, 850, x0 + 424, 940), '#8a322d', 8); bevel(d, (x0 + 56, 980, x0 + 424, 1440), '#8f342e', 12); d.rectangle([x0 + 84, 1010, x0 + 396, 1410], outline=rgb('#dba94f'), width=7); flower(d, x0 + 240, 1210, 74, '#d9a24c', '#b0463a'); [scroll(d, x0 + 240 + f * 70, 1210 + e * 130, 80, rgb('#dba94f'), f, 10) for f in (-1, 1) for e in (-1, 1)]
    d.ellipse([x0 + (430 if s == 0 else 12), 876, x0 + (468 if s == 0 else 50), 914], fill=rgb('#e9c266'), outline=rgb('#7a5422'), width=5)
A.put('door', t, 34, .07)
t, d = A.region('carved', 520, 184, 384, 768); W, Hh = 768, 1536; bevel(d, (0, 0, W, Hh), '#5e5a60', 18); d.rectangle([54, 54, W - 54, Hh - 54], outline=rgb('#8d8890'), width=10); rng = np.random.default_rng(36)
for e, c in ((7, '#37343a'), (0, '#8f8a90')):                                                                             # relief: dark copy below, lit copy above
    for x, y, s, f in ((250, 330, 210, 1), (520, 480, 190, -1), (260, 690, 230, 1), (510, 900, 210, -1), (270, 1120, 200, 1), (500, 1290, 170, -1)): scroll(d, x + e, y + e, s, rgb(c), f, 24)
for x, y in ((384, 210), (200, 520), (570, 700), (200, 930), (560, 1110), (384, 1380)): flower(d, x + 6, y + 8, 64, '#3a373d', '#3a373d'); flower(d, x, y, 62, '#989299', '#a9a3a8')
A.put('carved', t, 37, .09)
def lattice(name, x, y, w, h, frame, glass, seed, bars):
    t, d = A.region(name, x, y, w, h); W, Hh = w * 2, h * 2; bevel(d, (0, 0, W, Hh), frame, 20); m = W // 2; top = int(Hh * .30)
    for x0, x1 in ((34, m - 12), (m + 12, W - 34)):
        for y0, y1 in ((34, top), (top + 26, Hh - 34)):
            for k in range(y1 - y0): d.line([(x0, y0 + k), (x1, y0 + k)], fill=rgb(glass, .72 + .55 * (1 - (y0 + k) / Hh)))
            d.line([(x0, y0 + 5), (x1, y0 + 5)], fill=rgb(frame, .45), width=14)
        if bars:                                                                                                         # broken-square lattice, as on the octagonal hall
            X0, Y0, X1, Y1 = x0, top + 26, x1, Hh - 34; u, v = (X1 - X0) / 4, (Y1 - Y0) / 6
            for a, b, c2, e in ((1, 0, 1, 2), (2.4, 0, 2.4, 1), (0, 1, 3, 1), (3, 0, 3, 3), (1, 2, 4, 2), (2, 2, 2, 4), (0, 3, 2, 3), (0, 4, 3, 4), (3, 3, 3, 5), (1, 4, 1, 6), (1, 5, 4, 5), (2.4, 5, 2.4, 6)): d.line([(X0 + a * u, Y0 + b * v), (X0 + c2 * u, Y0 + e * v)], fill=rgb(frame, 1.15), width=13)
        else: d.line([(x0, (top + Hh) / 2), (x1, (top + Hh) / 2)], fill=rgb(frame, 1.1), width=12)
        d.polygon([(x0 + 20, Hh * .62), (x0 + 70, Hh * .40), (x0 + 110, Hh * .40), (x0 + 60, Hh * .62)], fill=rgb(glass, 1.16))
    A.put(name, t, seed)
lattice('lattice', 912, 184, 384, 512, '#4b333c', '#75909a', 38, True); lattice('windowYellow', 1304, 184, 384, 320, '#d6a94b', '#6f8a93', 39, False); lattice('windowTeal', 1304, 512, 384, 320, '#e9e4d8', '#74b3aa', 40, False)
t, d = A.region('shutter', 912, 704, 384, 248); W, Hh = 768, 496; bevel(d, (0, 0, W, Hh), '#47303a', 16)
for i in range(4): bevel(d, (24 + i * 182, 26, 196 + i * 182, Hh - 26), '#5d4250' if i in (1, 2) else '#6b8089', 9); [d.line([(40 + i * 182, 60 + k * 62), (182 + i * 182, 60 + k * 62)], fill=rgb('#4b3441'), width=5) for k in range(7)]
A.put('shutter', t, 41)
t, d = A.region('arch', 1696, 184, 256, 512); W, Hh = 512, 1024; d.rectangle([0, 0, W, Hh], fill=rgb('#c9c0b0')); d.rounded_rectangle([40, 30, W - 40, Hh + 300], 216, fill=rgb('#a79c8c')); d.rounded_rectangle([76, 70, W - 76, Hh + 300], 180, fill=rgb('#4a4650')); d.rectangle([76, 620, W - 76, Hh - 30], fill=rgb('#d8d2c2')); d.line([(W // 2, 70), (W // 2, Hh - 30)], fill=rgb('#b8ae9c'), width=14); d.rectangle([40, Hh - 34, W - 40, Hh], fill=rgb('#ded6c6')); A.put('arch', t, 42)
t, d = A.region('railPanel', 1304, 840, 512, 112); W, Hh = 1024, 224; bevel(d, (0, 0, W, Hh), '#f0ede4', 12); d.rectangle([36, 30, W - 36, Hh - 30], fill=rgb('#dcdad3'), outline=rgb('#c0bfbc'), width=6)
for f in (-1, 1): scroll(d, 512 + f * 130 + 3, 118, 100, rgb('#aeb0b2'), f, 14); scroll(d, 512 + f * 130, 112, 100, rgb('#faf7ee'), f, 12); scroll(d, 512 + f * 330 + 3, 118, 80, rgb('#aeb0b2'), -f, 12); scroll(d, 512 + f * 330, 112, 80, rgb('#faf7ee'), -f, 10)
flower(d, 512, 112, 44, '#f6f3ea', '#e6e2d6'); A.put('railPanel', t, 43, .03)
t, d = A.region('key', 0, 960, 1024, 96); d.rectangle([0, 0, 2048, 192], fill=rgb('#8d867c')); fret(d, 12, 40, 2044, 152, 20, rgb('#ddd6c8'), 18); d.rectangle([0, 0, 2048, 16], fill=rgb('#b3ab9e')); A.put('key', t, 44, .08)
t, d = A.region('plaque', 1032, 960, 512, 176); W, Hh = 1024, 352; bevel(d, (0, 0, W, Hh), '#c99a42', 26); bevel(d, (46, 46, W - 46, Hh - 46), '#8f2f2c', 12); [scroll(d, 512 + f * 440, Hh / 2, 60, rgb('#efcb70'), f, 9) for f in (-1, 1)]; A.put('plaque', t, 45)            # left blank on purpose
t, d = A.region('marble', 1552, 960, 384, 384); d.rectangle([0, 0, 768, 768], fill=rgb('#7f8c9b')); rng = np.random.default_rng(46)
for i in range(16): x, y = rng.uniform(-100, 768, 2); slope = rng.uniform(-.3, .5); d.line([(x + k * 12, y + 22 * math.sin(k * .16 + i) + k * 12 * slope) for k in range(34)], fill=rgb('#7f8c9b', rng.uniform(1.05, 1.16)), width=int(rng.integers(4, 12)), joint='curve')
d.rectangle([0, 0, 767, 767], outline=rgb('#a39a8e'), width=14); d.line([(384, 0), (384, 768)], fill=rgb('#6d7885'), width=4); d.line([(0, 384), (768, 384)], fill=rgb('#6d7885'), width=4); A.put('marble', t, 47, .08)
t, d = A.region('wood', 0, 1064, 1024, 256)
for i in range(8): bevel(d, (i * 256, 0, i * 256 + 250, 512), '#8a4a35', 10); [d.line([(i * 256 + 20 + k * 22, 20), (i * 256 + 20 + k * 22 + 8 * math.sin(k + i), 250), (i * 256 + 24 + k * 22, 492)], fill=rgb('#70392b' if k % 2 else '#a15c42'), width=4, joint='curve') for k in range(10)]
A.put('wood', t, 48, .1)
t, d = A.region('pillar', 0, 1328, 512, 200); d.rectangle([0, 0, 1024, 400], fill=rgb('#eee6da')); [d.rectangle([x, 60, x + 8, 340], fill=rgb('#b9ad9d')) for x in range(40, 1024, 80)]; d.rectangle([0, 0, 1024, 40], fill=rgb('#c8bcab')); d.rectangle([0, 360, 1024, 400], fill=rgb('#a99c8b')); A.put('pillar', t, 49)
im = np.asarray(A.done().convert('RGB'), float); save('atlas.jpg', strokes(im, 5200, 15, .7, .025, 50, .22), 90)
(OUT / 'sheets.json').write_text(json.dumps({'trim': {'size': [1024, 512], 'regions': T.reg}, 'atlas': {'size': [2048, 1536], 'regions': A.reg}}, indent=1) + '\n', newline='\n')

# ------------------------------------------------------------------ shrub cards: 2 x 2, three leafy clusters and one dry tuft
rng = np.random.default_rng(60); S = 2048; L = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(L)
def leaf(x, y, a, s, c):
    t = np.array([math.cos(a), math.sin(a)]); n = np.array([-t[1], t[0]]); p = [np.array([x, y]) + t * s * u + n * s * w for u, w in ((0, 0), (.25, .20), (.6, .30), (.9, .20), (1.05, 0), (.9, -.20), (.6, -.30), (.25, -.20))]; d.polygon([tuple(q) for q in p], fill=rgb(c, 1)); d.polygon([tuple(q) for q in p[:5]], fill=rgb(c, 1.16)); d.line([tuple(p[0]), tuple(p[4])], fill=rgb(c, .76), width=4)
for q, (cx, cy) in enumerate(((512, 512), (1536, 512), (512, 1536))):
    n = 340
    for i in range(n):                                                                                                   # back leaves dark and cool, front leaves light and warm
        f = i / n; r = 440 * math.sqrt(rng.uniform(0, 1)) * (1 - .12 * f); a = rng.uniform(0, TAU); c = lerp(hx('#2f5632'), hx(['#7fa548', '#8fae4a', '#6f9c4c'][q]), f ** 1.2 + rng.normal(0, .08)); c = '#%02x%02x%02x' % tuple(np.clip(c * rng.uniform(.9, 1.1), 0, 255).astype(int)); leaf(cx + r * math.cos(a), cy + r * math.sin(a) * .92, a + rng.normal(0, .7), rng.uniform(48, 82), c)
for i in range(230):
    x = 1536 + rng.normal(0, 130); a = -math.pi / 2 + (x - 1536) / 420 + rng.normal(0, .25); n = rng.uniform(300, 820); c = ['#b59a5c', '#94804a', '#7c6a42', '#8c9a50'][rng.integers(4)]; d.line([(x, 1990), (x + n * .5 * math.cos(a), 1990 + n * .5 * math.sin(a)), (x + n * math.cos(a + .22), 1990 + n * math.sin(a + .22))], fill=rgb(c, rng.uniform(.8, 1.15)), width=int(rng.integers(5, 10)), joint='curve')
a = np.asarray(L.resize((1024, 1024), Image.LANCZOS)).copy(); solid_ = a[..., 3] > 110; idx = nd.distance_transform_edt(~solid_, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][tuple(idx)]        # colour bleeds under the cut-out
Image.fromarray(a).quantize(250, method=Image.Quantize.FASTOCTREE, dither=0).convert('RGBA').save(OUT / 'leaves.png', optimize=True)
rng = np.random.default_rng(61); S = 1024; L = Image.new('RGBA', (S, S), (44, 70, 42, 255)); d = ImageDraw.Draw(L)                     # closed leaf cover under the cards, tiling
for i in range(2300): f = i / 2300; x, y = rng.uniform(0, S, 2); c = lerp(hx('#31502f'), hx(['#6f9844', '#86a64a', '#5f8f45'][i % 3]), f + rng.normal(0, .12)); c = '#%02x%02x%02x' % tuple(np.clip(c, 0, 255).astype(int)); a, q = rng.uniform(0, TAU), rng.uniform(28, 46); [leaf(x + ox, y + oy, a, q, c) for ox in (-S, 0, S) for oy in (-S, 0, S)]
save('foliage.jpg', np.asarray(L.convert('RGB').resize((512, 512), Image.LANCZOS), float), 86)
(OUT / 'small').mkdir(exist_ok=True)                                                                                  # LOD1 copies
for name, size in (('atlas.jpg', (768, 576)), ('trim.png', (512, 256)), ('tile.jpg', (384, 384)), ('brush.jpg', (256, 256)), ('leaves.png', (384, 384)), ('foliage.jpg', (192, 192))): im = Image.open(OUT / name); im.resize(size, Image.LANCZOS).save(OUT / 'small' / name, quality=86)
for p in sorted(OUT.glob('*.*')): print(p.name, p.stat().st_size)
