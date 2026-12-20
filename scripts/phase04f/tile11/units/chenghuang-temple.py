"""City God Temple (tile 11), level C: no usable photo. Outlines come from GIS, everything else from regional temple rules.

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/chenghuang-temple.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
W, D = 20.5, 9.7                                  # front hall, building 1211555070
RX, RW, RD = 1.7, 7.2, 14.4                       # rear hall, building 727901180: centre, width, depth (its 5 degree turn is ignored)


def build(k):
    h = W / 2; H = .45; top = 4.5; fw = -1.7
    k.box((-h, -D, -2.0), (h, 0, H), 'stone', skip='z'); k.box((-h, -D, H), (h, fw, top), 'plaster', 'wall', skip='zY'); k.steps(-4.2, 4.2, .9, 0, 0, H, 3, 'stone', 'stone')
    k.front(-h, h, fw, H, top, [(0, 1.9, 3.0), (-3.1, 1.3, 2.7), (3.1, 1.3, 2.7), (-7.4, 1.5, 2.5), (7.4, 1.5, 2.5)], wall='granite', deep=.45, frame='stone')
    for x in (-9.9, -5.2, -1.75, 1.75, 5.2, 9.9): k.prism(ring((x, -.45), .2, 8 if k.near else 5), H + .25, 3.85, 'red', top=False); k.prism(ring((x, -.45), .31, 8 if k.near else 4), H, H + .27, 'stone')
    k.strip('beam', (-h, -.3, 3.8), (h, -.3, 3.8), .5, Y, 2.6); k.strip('bracket', (-h, -.28, 4.3), (h, -.28, 4.3), .45, Y, 3.2, lean=.4); k.poly('paint', [(-h, fw, top), (h, fw, top), (h, -.3, top), (-h, -.3, top)], 'soffit', (0, 0, -1), shade=[.65] * 4); k.slab((-1.1, fw + .1), (1.1, fw + .1), 3.55, 4.05, Y, 0, .1, 'dark')
    r0 = k.hall_roof(0, -D - .6, .75, W + 1.4, (W - 4.6, -4.8, -4.6), 4.75, 2.0, 'orange', up=.55, grid=(4, 14)); r1 = k.hall_roof(0, -7.0, -1.7, 8.6, (5.6, -4.45, -4.25), 6.35, 1.45, 'orange', up=.6, grid=(4, 8)); k.ridge((-2.6, -4.35), (2.6, -4.35), 7.65, .5, .45, 'orangeRidge', .5)
    corner = lambda f, s, t, dz=0.: f(2 if s > 0 else 3, t, 0) + (0, 0, dz)
    for s in (-1, 1): k.sculpt('dragon', (s * 1.5, -4.33, 8.12), s * 90, (.95, 1, 1), (460, 46)); k.sculpt('phoenix', corner(r0, s, .10, .1), -s * 46, .85, (250, 0)); k.lion(s * 5.2, 1.0, 0, s, tris=(700, 60))
    # rear hall on its own outline
    y0, y1 = -D, -D - RD; x0, x1 = RX - RW / 2, RX + RW / 2; k.box((x0, y1, -2.0), (x1, y0, 5.6), 'plaster', 'wall', skip='z'); k.hall_roof(RX, y1 - .5, y0 + .3, RW + 1.2, (RW - 2.4, y1 + 4.2, y0 - 3.8), 5.4, 2.0, 'orange', up=.5, grid=(4, 8))
    for s, x in ((-1, x0), (1, x1)):
        for y in (-13, -16.5, -20): k.window((x, y - .6), (x, y + .6), 2.0, 3.3, (s, 0), 'lattice', 'stone')
    k.tube([(RX, y1 + 4.0, 7.45), (RX, y0 - 3.6, 7.45)], .17, ['orangeRidge'], 6 if k.near else 3)


run('chenghuang-temple', {'p04f-t11-chenghuang-temple': build})
