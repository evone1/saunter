"""Phase 04F-2: photo silhouettes -> solid of the Vase Rock (visual hull with perspective cameras).

  python scripts/phase04f/vase_rock_hull.py <out.npz>

Axes: x east, y north, z up, metres; origin at the neck axis, z = 0 at the low-tide foot.
Nothing here recognises or generates an image: the outlines are hand-traced points.
"""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / 'data-src/phase04f/landmarks/vase-rock.silhouettes.json').read_text(encoding='utf8'))
H, STEP = DATA['scale']['heightM'], .1


def raster(poly, w, h, pad=0):
    """Even-odd fill of a polygon into a (h, w) mask."""
    y, x = np.mgrid[0:h, 0:w] + .5
    hit = np.zeros((h, w), bool); p = np.array(poly, float)
    for a, b in zip(p, np.roll(p, 1, 0)):
        if a[1] == b[1]: continue
        hit ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return hit


def project(view, x, y, z):
    """World metres -> pixels. The picture is treated as level, with the horizon at eye height."""
    view = {**view, **view.get('fitted', {})}
    s = (view['footY'] - view['topY']) / H                       # px per metre at the neck axis
    eye = (view['footY'] - view['horizonY']) / s
    a = np.radians(view['bearingDeg']); fx, fy = np.sin(a), np.cos(a)
    right, depth = x * fy - y * fx, x * fx + y * fy
    k = s * view['distanceM'] / (view['distanceM'] + depth)
    return view['neckX'] + k * right, view['horizonY'] - k * (z - eye)


def plan_limit(g, solid):
    """Mapped outline as a limit on every height. No photo shows the sea (north) side, so there the outline is centred on
    the neck and shrinks with the width the photos show at that height (estimated shape, not evidence)."""
    ring = np.array(DATA['plan']['ringLocal']); ring = ring - (ring.min(0) + ring.max(0)) / 2; n = len(g[0]); tol = round(DATA['plan']['toleranceM'] / STEP)
    mask = lambda r: nd.binary_dilation(raster((r / STEP + n / 2)[:, ::-1], n, n), iterations=tol)       # [x, y]
    base, weight = mask(ring), solid.sum(2); best = max(((weight * nd.shift(base, (i, 0), order=0)).sum(), -abs(i), i) for i in range(-36, 37, 2))
    full = mask(ring + [best[2] * STEP, 0]); hit = solid.any(1); width = np.array([np.ptp(g[0][c]) if c.any() else 0 for c in hit.T]); share = np.clip(nd.gaussian_filter1d(width / width.max(), 3), .2, 1)
    print('plan shift east (m)', best[2] * STEP); depth = np.array([np.max(g[1][c]) if c.any() else 0 for c in full]); north = g[1][None, :] > 0
    return np.stack([full & (~north | (g[1][None, :] <= depth[:, None] * k)) for k in share], 2)


def hull():
    g = [np.arange(-8, 8.01, STEP), np.arange(-8, 8.01, STEP), np.arange(-.6, 12.4, STEP)]
    x, y, z = np.meshgrid(*g, indexing='ij'); solid = np.ones(x.shape, bool)
    for v in DATA['views']:
        w, h = v['image']; mask = raster(v['rock'] + [[v['rock'][-1][0], h - 1], [v['rock'][0][0], h - 1]], w, h)
        # tolerance: bearing and tracing errors must not cut a piece off the rock that another photo shows
        mask = nd.binary_dilation(mask, iterations=max(1, round(.18 * (v['footY'] - v['topY']) / H)))
        u, t = project(v, x, y, z)
        ui, ti = np.clip(u, 0, w - 1).astype(int), np.clip(t, 0, h - 1).astype(int)
        solid &= mask[ti, ui] & (u >= 0) & (u < w) & (t < h)
    if DATA.get('plan'): solid &= plan_limit(g, solid)
    lab, n = nd.label(solid)
    if n > 1: solid = lab == 1 + np.argmax(nd.sum(solid, lab, range(1, n + 1)))
    return g, solid


def report(g, solid):
    print('extent E-W', np.ptp(g[0][solid.any((1, 2))]), 'N-S', np.ptp(g[1][solid.any((0, 2))]), 'top', g[2][solid.any((0, 1))].max())
    for v in DATA['views']:
        w, h = v['image']; traced = raster(v['rock'], w, h); i = np.argwhere(solid); p = [g[k][i[:, k]] for k in range(3)]
        u, t = project(v, *p); m = np.zeros((h, w), bool); ok = (u >= 0) & (u < w) & (t >= 0) & (t < h)
        m[t[ok].astype(int), u[ok].astype(int)] = True
        m = nd.binary_fill_holes(nd.binary_closing(m, iterations=8)); foot = int(v['footY'] - 12); m[foot:] = False; traced[foot:] = False
        print(v['id'], 'overlap (IoU) %.3f' % ((m & traced).sum() / (m | traced).sum()))


if __name__ == '__main__':
    g, solid = hull(); report(g, solid)
    if len(sys.argv) > 1: np.savez_compressed(sys.argv[1], x=g[0], y=g[1], z=g[2], solid=solid)
