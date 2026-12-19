"""Phase 04F-2: solid -> high-resolution surface of the rock and its tidal ledge (surface nets, no external library).

  python scripts/phase04f/vase_rock_mesh.py <out.npz>

Large shapes come from the photo hull. Relief below about 0.5 m (layers, pits) is noise in the style of the photos, not a survey.
"""
import sys
import numpy as np
from scipy import ndimage as nd
import vase_rock_hull as R

STEP = .08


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


if __name__ == '__main__':
    g, solid = R.hull(); k = R.STEP / STEP
    d = nd.distance_transform_edt(~solid) - nd.distance_transform_edt(solid); d = nd.gaussian_filter(d.astype(np.float32) * R.STEP, (2.2, 2.2, 1.6))
    ax = [np.arange(a, b, STEP) for a, b in ((-12.5, 12.5), (-12.5, 12.5), (-.9, 11.5))]
    x, y, z = np.meshgrid(*ax, indexing='ij', sparse=True); shape = tuple(len(a) for a in ax)
    f = nd.map_coordinates(d, np.meshgrid(*[(a - b[0]) / R.STEP for a, b in zip(ax, g)], indexing='ij'), order=1, mode='constant', cval=9).astype(np.float32)
    layers, lumps, grain = noise(shape, .55, 1, 2.6), noise(shape, 1.5, 2), noise(shape, .26, 3, 1.5)
    ridge = np.abs(noise(shape, .8, 7, 1.8)); pits = np.clip(noise(shape, .30, 8, 2.2) - 1.15, 0, .9); beds = noise(shape, .22, 9, 6.); cap = np.clip((z - 3.6) / 1.5, 0, 1)
    f += .10 * layers + .11 * lumps + .09 * np.abs(grain) + (.05 + .13 * cap) * (ridge - .6) + (.04 + .16 * cap) * pits + (.02 + .055 * cap) * beds + .10
    for right, depth, height, rx, ry, rz in ((1.05, -3.0, 4.4, .26, .8, .32), (3.2, -2.7, 4.6, .22, .6, .3)):   # dark holes seen in c04, c05 and c08
        hx, hy = local(right, depth, 10.); f = np.maximum(f, .3 - .3 * np.sqrt(((x - hx) / rx) ** 2 + ((y - hy) / ry) ** 2 + ((z - height) / rz) ** 2))
    # tidal ledge: low, flat slabs placed from c05, c07 and c08
    edge = noise((shape[0], shape[1], 12), .9, 5)[:, :, 5:6]; top = np.full((shape[0], shape[1], 1), -3., np.float32)
    for (right, depth), (a, b), h in (((-.6, -.4), (4.9, 4.0), .42), ((-3.6, -7.4), (3.4, 1.5), .75), ((7.4, 1.8), (3.0, 1.5), .5), ((-6.2, 1.4), (2.0, 1.1), .35), ((2.6, 5.2), (2.8, 1.3), .4)):
        cx, cy = local(right, depth); b0 = np.radians(-28.); u = (x - cx) * np.cos(b0) - (y - cy) * np.sin(b0); w = (x - cx) * np.sin(b0) + (y - cy) * np.cos(b0)
        r = np.sqrt((u / a) ** 2 + (w / b) ** 2) + .16 * edge; top = np.maximum(top, np.where(r < 1, h * np.clip((1 - r) / .28, 0, 1) ** .5, -3 * (r - 1) - .05))
    reef = np.maximum((z - top) * .6 + .06 * lumps + .07 * np.abs(grain) + .05 * layers, -(z + .7))
    f = np.minimum(f, reef); f = np.maximum(f, -(z + .7))
    f = np.pad(f, 1, constant_values=1); lab, n = nd.label(f < 0); size = nd.sum(f < 0, lab, range(1, n + 1)); small = np.isin(lab, 1 + np.flatnonzero(size < 60)); f[small] = .05
    v, q = surface_nets(f, np.array([a[0] - STEP for a in ax]))
    np.savez_compressed(sys.argv[1], v=v, q=q); print(len(v), 'vertices', len(q), 'quads', 'bounds', v.min(0).round(2), v.max(0).round(2))
