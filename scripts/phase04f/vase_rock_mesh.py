"""Phase 04F-2: solid -> high-resolution surface of the rock and its tidal ledge (surface nets, no external library).

  python scripts/phase04f/vase_rock_mesh.py <out.npz>

Large shapes come from the photo hull. Relief below about 0.5 m (layers, pits) is noise in the style of the photos, not a survey.
"""
import sys
import numpy as np
from scipy import ndimage as nd
import vase_rock_hull as R

STEP = .07


def noise(shape, cell, seed, stretch=1.):
    rng = np.random.default_rng(seed); n = [int(s * STEP / c) + 4 for s, c in zip(shape, (cell * stretch, cell * stretch, cell))]
    g = rng.normal(size=n); idx = np.meshgrid(*[np.arange(s) * STEP / c + 1 for s, c in zip(shape, (cell * stretch, cell * stretch, cell))], indexing='ij')
    return nd.map_coordinates(g, idx, order=3, mode='reflect').astype(np.float32)


def surface_nets(f, origin):
    """Zero surface of f (inside < 0) as quads."""
    inside = f < 0; c = inside[:-1, :-1, :-1]; mixed = np.zeros(c.shape, bool)
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cut = lambda a, o: a[o[0]:a.shape[0] - 1 + o[0], o[1]:a.shape[1] - 1 + o[1], o[2]:a.shape[2] - 1 + o[2]]
    for o in corners: mixed |= cut(inside, o) != c
    acc = np.zeros(c.shape + (3,)); cnt = np.zeros(c.shape)
    for a in corners:
        for ax in range(3):
            if a[ax]: continue
            b = tuple(1 if i == ax else a[i] for i in range(3)); fa, fb = cut(f, a), cut(f, b); m = (fa < 0) != (fb < 0)
            t = np.where(m, fa / np.where(m, fa - fb, 1), 0)
            for i in range(3): acc[..., i] += m * (a[i] + (t if i == ax else 0))
            cnt += m
    ids = np.full(c.shape, -1); ids[mixed] = np.arange(mixed.sum()); cells = np.argwhere(mixed)
    v = (cells + acc[mixed] / cnt[mixed][:, None]) * STEP + origin; quads = []
    for ax in range(3):
        o = [0, 0, 0]; o[ax] = 1; a = inside[:-1, :-1, :-1]; b = cut(inside, o); p, q = [i for i in range(3) if i != ax]
        e = np.argwhere(a != b); e = e[(e[:, p] > 0) & (e[:, q] > 0)]
        def at(dp, dq): k = e.copy(); k[:, p] -= dp; k[:, q] -= dq; return ids[tuple(k.T)]
        f4 = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1); flip = a[tuple(e.T)] ^ (ax == 1); f4[~flip] = f4[~flip][:, ::-1]; quads.append(f4)
    quads = np.concatenate(quads); return v, quads[(quads >= 0).all(1)]


def local(right, depth, bearing=-28.):
    b = np.radians(bearing); return right * np.cos(b) + depth * np.sin(b), -right * np.sin(b) + depth * np.cos(b)


def ridged(n): return 1 - 2 * np.abs(np.clip(n * .62, -1, 1))             # sharp crests, -1..1
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)


def canopy(f, ax, x, y, lumps):
    """Shrub cover as one low, lumpy mass on the top plus patches that hang on the right slope (c05, c07, c17), and the leaf cards on it."""
    z = ax[2]; inside = f < 0; top = np.where(inside.any(2), z[inside.shape[2] - 1 - np.argmax(inside[:, :, ::-1], 2)], -9.); soft = nd.gaussian_filter(np.maximum(top, 5), 3); gx, gy = np.gradient(soft, STEP); slope = np.hypot(gx, gy)
    b = np.radians(-28.); X, Y = x[:, :, 0], y[:, :, 0]; right = X * np.cos(b) - Y * np.sin(b); n1, n2 = lumps[:, :, 60], lumps[:, :, 100]; patch = noise((*top.shape, 12), .75, 31)[:, :, 5]
    main = np.clip((top - 8.15 + .30 * n1) / .9, 0, 1) * np.clip((1.9 - slope) / .7, 0, 1) * np.clip((4.0 - right) / .8, 0, 1); hang = np.clip((patch - .35) / .5, 0, 1) * np.clip((top - 6.4) / .6, 0, 1) * np.clip((right - .6) / 1.2, 0, 1) * np.clip((3.4 - slope) / .8, 0, 1) * np.clip((4.6 - right) / .6, 0, 1)
    cover = nd.gaussian_filter(np.maximum(main, .62 * hang), 1.5); tuft = noise((*top.shape, 12), .42, 32)[:, :, 5]; thick = cover * (.12 + .24 * nd.gaussian_filter(main, 2) + .15 * np.clip(n2, -1, 1.5) + .13 * tuft) - .16 * (cover < .12)
    g = np.maximum(z[None, None] - (nd.gaussian_filter(top, 1.2) + thick)[:, :, None], (top - .35)[:, :, None] - z[None, None]).astype(np.float32); g[cover < .10] = .3; g = nd.gaussian_filter(np.clip(g, -.4, .4), 1.1)
    v, q = surface_nets(np.pad(g, 1, constant_values=1), np.array([a[0] - STEP for a in ax])); n = np.zeros_like(v); c = np.cross(v[q[:, 1]] - v[q[:, 0]], v[q[:, 2]] - v[q[:, 0]])
    for k in range(4): np.add.at(n, q[:, k], c)
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9
    if n[:, 2].mean() < 0: n = -n
    n = n + (0, 0, .25); n /= np.linalg.norm(n, axis=1)[:, None]
    return v, q, n, (right, top, cover, slope)


if __name__ == '__main__':
    g, solid = R.hull(); rng = np.random.default_rng(12)
    d = nd.distance_transform_edt(~solid) - nd.distance_transform_edt(solid); d = nd.gaussian_filter(d.astype(np.float32) * R.STEP, (2.0, 2.0, 1.3))
    ax = [np.arange(a, b, STEP) for a, b in ((-12.5, 12.5), (-12.5, 12.5), (-.9, 11.9))]
    x, y, z = np.meshgrid(*ax, indexing='ij', sparse=True); shape = tuple(len(a) for a in ax)
    f = nd.map_coordinates(d, np.meshgrid(*[(a - b[0]) / R.STEP for a, b in zip(ax, g)], indexing='ij'), order=1, mode='constant', cval=9).astype(np.float32)
    lumps, broad, mid, fine = noise(shape, 1.5, 2), noise(shape, .95, 7, 1.7), noise(shape, .48, 1, 2.1), noise(shape, .25, 3, 1.4); beds = noise(shape, .26, 9, 7.); flute = noise((shape[0], shape[1], 24), .42, 21)[:, :, 6:7]; jag = noise(shape, .34, 22)
    edge = z - 4.35 - .35 * lumps; cap = np.clip(edge / .5 + .5, 0, 1); neck = np.clip((z - 1.1) / .4, 0, 1) * (1 - cap); foot = np.clip((1.25 + .30 * mid - z) / .55, 0, 1)
    # weathered cap: crests and horizontal crevices; calm neck with flutes under the overhang; gnawed foot in the tidal band
    f += .17 + .09 * lumps + cap * (-.13 * ridged(broad) - .12 * ridged(mid) - .07 * ridged(fine) + .05 * beds + .16 * np.clip(beds - .75, 0, 1.2) + .06) + neck * (.05 * mid + .025 * fine + .075 * np.abs(flute) * np.clip((z - 1.6) / 1.5, 0, 1)) + foot * (.10 * ridged(jag) + .12 * np.abs(fine) + .04)
    f += .10 * np.exp(-((z - .95) / .22) ** 2) - .34 * np.clip(1 - (z + .1) / .75, 0, 1) ** 1.6 * (1 + .6 * mid)     # wave notch above, root flaring into the shelf below
    for right, depth, height, rx, ry, rz in ((1.05, -3.0, 4.4, .26, .8, .32), (3.2, -2.7, 4.6, .22, .6, .3)):   # dark holes seen in c04, c05 and c08
        hx, hy = local(right, depth, 10.); f = np.maximum(f, .3 - .3 * np.sqrt(((x - hx) / rx) ** 2 + ((y - hy) / ry) ** 2 + ((z - height) / rz) ** 2))
    # reef shelf: main shelf and slabs where c05, c07, c08 and c17 show them, broken edge, pools and crests
    flat = lambda cell, seed: noise((shape[0], shape[1], 12), cell, seed)[:, :, 5:6]; e1, e2, e3, rough, pool = flat(1.4, 5), flat(.6, 6), flat(.3, 8), flat(.45, 11), flat(.9, 13); top = np.full((shape[0], shape[1], 1), -3., np.float32)
    blocks = [((-.4, -.6), (5.0, 3.9), .62), ((-3.6, -7.4), (3.4, 1.5), .85), ((7.4, 1.8), (3.0, 1.5), .62), ((-6.4, 1.2), (2.2, 1.2), .50), ((2.6, 5.2), (2.8, 1.3), .52), ((4.4, -3.6), (2.0, 1.1), .58), ((-5.6, -3.6), (1.6, 1.0), .62)] + [((rng.uniform(-9, 9), rng.uniform(-8, -4.5)), (rng.uniform(.4, .9), rng.uniform(.3, .6)), rng.uniform(.38, .6)) for _ in range(9)]
    for (right, depth), (a, b), h in blocks:
        cx, cy = local(right, depth); b0 = np.radians(-28.); u = (x - cx) * np.cos(b0) - (y - cy) * np.sin(b0); w = (x - cx) * np.sin(b0) + (y - cy) * np.cos(b0)
        r = np.sqrt((u / a) ** 2 + (w / b) ** 2) + (.15 * e1 + .10 * e2) * min(1, 1.6 / a + .35) + .05 * e3; top = np.maximum(top, np.where(r < 1, h * np.clip((1 - r) / .16, 0, 1) ** .45, -3 * (r - 1) - .05))
    top = top + np.where(top > .1, .07 * ridged(rough) + .03 * e3 - .30 * np.clip(pool - .75, 0, .8), 0)
    reef = np.maximum((z - top) * .6 + .03 * ridged(jag) + .03 * np.abs(fine), -(z + .7)); f = smin(f, reef, .30); f = np.maximum(f, -(z + .7))
    f = np.pad(f, 1, constant_values=1); lab, n = nd.label(f < 0); size = nd.sum(f < 0, lab, range(1, n + 1)); small = np.isin(lab, 1 + np.flatnonzero(size < 90)); f[small] = .05
    v, q = surface_nets(f, np.array([a[0] - STEP for a in ax])); cv, cq, cn, (right, height, cover, slope) = canopy(f[1:-1, 1:-1, 1:-1], ax, x, y, lumps)
    up = np.flatnonzero(cn[:, 2] > .12); pick = []; order = rng.permutation(up); cell = {}                                                      # evenly spread leaf cards
    for i in order:
        k = tuple((cv[i] / .30).astype(int))
        if all(np.linalg.norm(cv[i] - cv[j]) > .27 for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for j in cell.get((k[0] + dx, k[1] + dy, k[2] + dz), ())): cell.setdefault(k, []).append(i); pick.append(i)
    rim = np.argwhere((height > 7.6) & (cover < .35) & (slope < 1.6) & (right < .8)); rim = rim[rng.permutation(len(rim))[:110]]; dry = np.c_[ax[0][rim[:, 0]], ax[1][rim[:, 1]], height[rim[:, 0], rim[:, 1]]]      # dry grass on the bare rim (c04, c08)
    np.savez_compressed(sys.argv[1], v=v.astype(np.float32), q=q, cv=cv.astype(np.float32), cq=cq, cp=cv[pick], cn=cn[pick], dry=dry); print(len(v), 'vertices', len(q), 'quads', 'bounds', v.min(0).round(2), v.max(0).round(2), 'canopy', len(cv), 'cards', len(pick), 'dry', len(dry))
