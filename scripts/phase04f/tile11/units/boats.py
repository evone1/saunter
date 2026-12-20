"""Two sightseeing boats (tile 11), level C: no usable photo. Generic small passenger boats; names and logos stay blank.

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/boats.py
Boat frame: bow towards +Y (glTF -Z), z = 0 at the waterline.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
C.update({k: lin(v) for k, v in dict(hull='#f3f1ea', sea='#3f7fa6', keel='#8d4a3f', deck='#b9c4c0', glass='#486a75', canopy='#5b93b5', canopy2='#e6c069', rub='#4a4a4c', buoy='#e2703f').items()})


def hull(k, L, W, free, draft, stripe):
    """Simple planing hull from cross sections: keel, chine, waterline, stripe, deck edge."""
    n = 14 if k.near else 6; S = []
    for i in range(n + 1):
        t = i / n; y = -L / 2 + L * t; w = W / 2 * (1 - max(0, (t - .55) / .45) ** 2.2 * .96); s = free * (1 + .55 * max(0, t - .5) ** 1.5 * 2); d = draft * (1 - max(0, (t - .7) / .3) ** 2 * .9); S.append([(0, y, -d), (w * .78, y, -d * .35), (w * .93, y, .12), (w * .97, y, s * .62), (w, y, s * .82), (w, y, s)])
    cols = ['keel', 'keel', 'hull', stripe, 'hull']
    for a, b in zip(S, S[1:]):
        for j, c in enumerate(cols):
            for s in (1, -1): f = lambda p: (p[0] * s, p[1], p[2]); k.poly('paint', [f(a[j]), f(b[j]), f(b[j + 1]), f(a[j + 1])], c, (s, .15, -.35 if j < 2 else .05))
        k.poly('paint', [(-a[5][0], a[5][1], a[5][2] - .1), (a[5][0], a[5][1], a[5][2] - .1), (b[5][0], b[5][1], b[5][2] - .1), (-b[5][0], b[5][1], b[5][2] - .1)], 'deck', Z)
        if k.near:
            for s in (1, -1): k.tube([(a[5][0] * s, a[5][1], a[5][2]), (b[5][0] * s, b[5][1], b[5][2])], .07, ['rub'], 4)
    q = S[0]; pts = [(p[0], p[1], p[2]) for p in q] + [(-p[0], p[1], p[2]) for p in q[:0:-1]]; k.poly('paint', pts, 'hull', (0, -1, 0)); return S


def cabin(k, w, y0, y1, z0, z1, rake, glass0, glass1, bays):
    k.poly('paint', [(-w, y0, z0), (w, y0, z0), (w, y0, z1), (-w, y0, z1)], 'hull', (0, -1, 0)); k.poly('paint', [(-w, y1, z0), (w, y1, z0), (w, y1 - rake, z1), (-w, y1 - rake, z1)], 'hull', (0, 1, .3)); k.poly('paint', [(-w - .1, y0 - .15, z1), (w + .1, y0 - .15, z1), (w + .1, y1 - rake + .15, z1), (-w - .1, y1 - rake + .15, z1)], 'hull', Z)
    at = lambda z: y1 - rake * (z - z0) / (z1 - z0)
    k.poly('paint', [(-w * .9, at(glass0) + .03, glass0), (w * .9, at(glass0) + .03, glass0), (w * .9, at(glass1) + .03, glass1), (-w * .9, at(glass1) + .03, glass1)], 'glass', (0, 1, .3))
    for s in (1, -1):
        k.poly('paint', [(s * w, y0, z0), (s * w, y1, z0), (s * w, y1 - rake, z1), (s * w, y0, z1)], 'hull', (s, 0, 0)); ys = np.linspace(y0 + .3, at(glass1) - .35, bays + 1)
        for a, b in zip(ys, ys[1:]): k.poly('paint', [(s * (w + .02), a + .1, glass0), (s * (w + .02), b - .1, glass0), (s * (w + .02), b - .1, glass1), (s * (w + .02), a + .1, glass1)], 'glass', (s, 0, 0), shade=[.8, .8, 1.1, 1.1])


def canopy(k, w, y0, y1, z0, z1, colour):
    for s in (1, -1):
        for y in np.linspace(y0 + .1, y1 - .1, 4 if k.near else 2): k.prism(ring((s * (w - .1), y), .04, 4), z0, z1, 'steel', top=False)
    k.box((-w, y0, z1), (w, y1, z1 + .12), colour)


def rails(k, S, z, i0, i1):
    for s in (1, -1):
        for a, b in zip(S[i0:i1], S[i0 + 1:i1 + 1]): k.tube([(s * (a[5][0] - .08), a[5][1], a[5][2] + z), (s * (b[5][0] - .08), b[5][1], b[5][2] + z)], .025, ['steel'], 4); k.tube([(s * (a[5][0] - .08), a[5][1], a[5][2]), (s * (a[5][0] - .08), a[5][1], a[5][2] + z)], .025, ['steel'], 4)


def semi_submarine(k):
    S = hull(k, 17.0, 4.8, 1.25, 1.7, 'sea'); cabin(k, 1.75, -4.6, 4.4, 1.15, 3.2, 1.1, 1.95, 2.8, 6 if k.near else 1); canopy(k, 2.0, -7.6, -4.4, 1.15, 3.2, 'canopy')
    k.box((-1.3, .3, 3.2), (1.3, 2.3, 3.35), 'canopy')
    for s in (1, -1): k.box((s * 1.0 - .45, -7.4, 1.15), (s * 1.0 + .45, -4.8, 1.6), 'canopy', skip='z')                # benches
    if k.near: rails(k, S, .8, 9, 13); k.tube([(0, 1.2, 3.35), (0, 1.0, 4.9)], .05, ['steel'], 5); k.tube([(0, 1.1, 4.4), (0, 1.1, 4.75)], .16, ['hull'], 6); k.tube([(0, 6.8, 1.45), (0, 6.8, 1.85)], .12, ['rub'], 6)


def glass_boat(k):
    S = hull(k, 12.5, 4.2, 1.05, .8, 'canopy2'); canopy(k, 1.85, -5.2, 2.4, .95, 3.05, 'canopy2'); cabin(k, 1.2, 2.2, 4.0, .95, 2.5, .6, 1.5, 2.25, 2 if k.near else 1)
    k.box((-.75, -4.4, .95), (.75, 1.4, 1.42), 'hull', skip='z'); k.poly('paint', [(-.6, -4.2, 1.43), (.6, -4.2, 1.43), (.6, 1.2, 1.43), (-.6, 1.2, 1.43)], 'glass', Z)                  # viewing well
    for s in (1, -1): k.box((s * 1.45 - .25, -4.6, .95), (s * 1.45 + .25, 1.6, 1.38), 'deck', skip='z')
    if k.near: rails(k, S, .75, 10, 13); [k.box((x - .22, -6.75, -.3), (x + .22, -6.25, 1.5), 'rub') for x in (-.6, .6)]


run('blue-whale-boat', {'p04f-t11-blue-whale-boat': semi_submarine}, small=True)
run('glass-boat', {'p04f-t11-glass-boat': glass_boat}, small=True)
