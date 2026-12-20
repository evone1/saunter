"""Shuixian Temple (tile 11). Two-storey front from photos t02 and t03; sides, rear and roof depth are estimates.

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/shuixian-temple.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
W, D, H, F2 = 13.31, 15.83, .35, 4.55            # footprint width and depth; ground floor; balcony floor
FW = -2.2                                        # wall line behind the porch


def storey(k, z0, z1, doors, beam):
    h = W / 2; k.front(-h + .45, h - .45, FW, z0, z1, doors, wall='marble', deep=.55, frame='pink', sill='red')
    for s in (-1, 1):
        x = s * (h - .28); k.box((x - .28, FW, z0), (x + .28, -.25, z1), 'marble', skip='zZy'); k.pic('carved', [(x - .22, -.235, z0 + .3), (x + .22, -.235, z0 + .3), (x + .22, -.235, z1 - .5), (x - .22, -.235, z1 - .5)], Y, 'one', span=(.2, .8))
        k.stone_column(s * 2.65, -.62, z0, beam, yaw=-s * 20, stone=(.42, .46, .50))
    for a, b in ((-h, -2.65), (-2.65, 2.65), (2.65, h)): k.strip('beam', (a, -.28, beam), (b, -.28, beam), .55, Y, 2.6); k.poly('paint', [(a, -.8, beam), (b, -.8, beam), (b, -.28, beam), (a, -.28, beam)], 'darkred', (0, 0, -1), shade=[.7] * 4)
    k.poly('paint', [(-h + .5, FW, z1 - .02), (h - .5, FW, z1 - .02), (h - .5, -.3, z1 - .02), (-h + .5, -.3, z1 - .02)], 'soffit', (0, 0, -1), shade=[.62] * 4)


def build(k):
    h = W / 2; C['lionstone'] = lin('#7d6038'); k.box((-h, -D, -.8), (h, 0, 0), 'stone', skip='zZ')     # foundation below the sloping ground
    k.box((-h, -D, 0), (h, FW, F2), 'marble', 'wall', skip='zYZ'); k.box((-h, -D, F2), (h, FW, 8.5), 'plaster', 'wall', skip='zY'); k.box((-h - .25, FW, 0), (h + .25, .35, H), 'pink', skip='zy'); k.steps(-h + .6, h - .6, 1.05, .35, 0, H - .05, 2, 'pink', 'clay')
    doors = [(0, 1.75, 2.95), (-1.75, 1.15, 2.6), (1.75, 1.15, 2.6), (-4.35, 1.5, 2.75), (4.35, 1.5, 2.75)]
    storey(k, H, 4.2, doors, 3.55); storey(k, F2 + .02, 8.35, [(c, w, h_ - .25) for c, w, h_ in doors], F2 + 2.75)
    # balcony slab with key pattern, light metal railing, blank sign board
    k.box((-h - .75, FW, 4.18), (h + .75, 1.0, F2), 'stone', skip='y'); k.strip('key', (-h - .75, 1.01, 4.24), (h + .75, 1.01, 4.24), .26, Y, 3.2)
    k.bars((-h - .65, .9), (h + .65, .9), F2)
    for s in (-1, 1): k.bars((s * (h + .65), FW + .1), (s * (h + .65), .9), F2, skip=(-1,))
    k.slab((-1.75, -.2), (1.75, -.2), 3.62, 4.02, Y, 0, .16, 'dark')
    for x in np.linspace(-5.6, 5.6, 10): k.lantern(float(x), -.05, 3.6, .2, 'red'); k.lantern(float(x), -.15, 7.25, .16, 'red' if round(x * 10) % 2 else 'lantern')
    # gilded carving above the upper beam
    k.strip('bracket', (-h + .1, -.3, 7.88), (h - .1, -.3, 7.88), .72, Y, 3.2, lean=.5); k.strip('railPanel', (-2.5, -.22, 7.95), (2.5, -.22, 7.95), .42, Y, 1.7, 'goldDeep')
    # lower eave, painted panels, upper roof
    r0 = k.hall_roof(0, -8.6, 1.35, 15.2, (10.3, -5.6, -1.15), 8.15, 1.15, 'orange', up=.95, grid=(5, 14)); k.box((-5.1, -5.5, 9.1), (5.1, -1.2, 10.75), 'red', skip='zZ')
    for s in (-1, 1): k.slab((s * 2.6, -1.2), (s * 4.95, -1.2), 9.42, 10.38, Y, 0, .07, 'gold'); k.poly('paint', [(s * 2.7, -1.12, 9.50), (s * 4.85, -1.12, 9.50), (s * 4.85, -1.12, 10.30), (s * 2.7, -1.12, 10.30)], 'under', Y, shade=[.75, .75, 1.1, 1.1]); k.sculpt('figures', (s * 2.45, -1.0, 9.35), 0, (.8, 1, 1.3), (320, 0))
    k.pic('plaque', [(-1.05, -1.02, 9.55), (1.05, -1.02, 9.55), (1.05, -1.02, 10.25), (-1.05, -1.02, 10.25)], Y); k.strip('railPanel', (-2.4, -1.15, 9.42), (2.4, -1.15, 9.42), .9, Y, 2.4, 'goldDeep')
    r1 = k.hall_roof(0, -6.9, .25, 12.9, (8.6, -3.45, -3.25), 10.55, 1.75, 'orange', up=.95, grid=(5, 12)); k.ridge((-4.1, -3.35), (4.1, -3.35), 12.15, .5, .5, 'orangeRidge', .5)
    k.sculpt('figures', (0, -3.33, 12.62), 0, 1.45, (320, 34)); corner = lambda f, s, t, dz=0.: f(2 if s > 0 else 3, t, 0) + (0, 0, dz)
    for s in (-1, 1):
        k.sculpt('dragon', (s * 1.95, -3.33, 12.6), s * 90, (1.0, 1.1, 1.15), (560, 56)); k.sculpt('dragon', corner(r1, s, .18, .05), -s * 46, (1.05, .95, 1.25), (460, 46)); k.sculpt('phoenix', corner(r0, s, .12, .1), -s * 46, 1.05, (250, 30)); k.sculpt('flowers', corner(r0, s, .55), s * 45, (1.1, 1.2, 1.2), (180, 0)); k.sculpt('flowers', (s * 3.2, -3.3, 12.6), 0, (1.1, 1.2, 1.0), (180, 0))
        k.lion(s * (h - .1), 1.35, 0, s, colour=(.86, .66, .34))
        for y in (-5.2, -8.6, -12.2):                                        # side windows are estimates
            for z in (1.5, 5.9): k.window((s * h, y - .7), (s * h, y + .7), z, z + 1.35, (s, 0), 'windowTeal', 'whiteTrim')
    # flat rear roof with parapet (estimate)
    k.poly('paint', [(-h, -D, 8.53), (h, -D, 8.53), (h, -7.5, 8.53), (-h, -7.5, 8.53)], 'roofgrey', Z); k.slab((h, -D + .2), (-h, -D + .2), 8.5, 9.2, (0, -1, 0), 0, .2, 'cream', back=True)
    for s in (-1, 1): k.slab((s * (h - .2), -D + .2), (s * (h - .2), -8.2), 8.5, 9.2, (s, 0), 0, .2, 'cream', back=True)


run('shuixian-temple', {'p04f-t11-shuixian-temple': build})
