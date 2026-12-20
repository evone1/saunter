"""Fuquan Temple (tile 11). Front from photo t01; the second roof behind from t09 and t10; sides and rear are estimates.

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/fuquan-temple.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
W, D, H = 5.96, 12.28, .45                       # footprint width and depth; floor above the street


def pavilion(k):
    """Small open shrine on the left of the facade (photo t01): brown posts, red tiled gable towards the street."""
    x, w, y0, y1, e, r = 5.25, 1.95, -3.6, .1, 2.75, 4.3; k.box((x - w, y0, 0), (x + w, y1, .14), 'stone', skip='z')
    k.poly('paint', [(x - w, y0, .14), (x + w, y0, .14), (x + w, y0, e), (x - w, y0, e)], 'cream', Y, shade=[.75] * 4); k.box((x - w, y0, .14), (x - w + .12, y1 - 1.0, e), 'cream', skip='zZ'); k.box((x + w - .12, y0, .14), (x + w, y1 - 1.0, e), 'cream', skip='zZ')
    for s in (-1, 1): k.prism(ring((x + s * 1.7, y1 - .25), .10, 6), .14, e, 'darkred'); k.prism(ring((x + s * 1.7, y1 - .25), .17, 6), .14, .40, 'jade', upper=ring((x + s * 1.7, y1 - .25), .12, 6))
    k.strip('railPanel', (x - 1.75, y1 - .2, e - .42), (x + 1.75, y1 - .2, e - .42), .22, Y, 1.75, 'goldDeep'); k.slab((x - 1.8, y1 - .3), (x + 1.8, y1 - .3), e - .18, e + .02, Y, 0, .16, 'darkred')
    n = 5 if k.near else 2; P = lambda s, t, y: (x + s * (w + .45) * (1 - t), y, e - .05 + (r - e) * (t * .75 + .25 * t * t)); y2 = y1 + .55
    for s in (-1, 1):
        for i in range(n):
            a, b = i / n, (i + 1) / n; k.poly('tile~', [P(s, a, y2), P(s, a, y0 - .2), P(s, b, y0 - .2), P(s, b, y2)], 'clay', (s * .6, 0, 1), uv=[(0, a * 2), (3, a * 2), (3, b * 2), (0, b * 2)])
            q = lambda t, d: np.array(P(s, t, y2)) - (0, 0, d); k.poly('paint', [q(a, .3), q(b, .3), q(b, -.06), q(a, -.06)], 'clayRidge', Y); k.poly('paint', [q(a, .3) - (0, .5, 0), q(b, .3) - (0, .5, 0), q(b, .3), q(a, .3)], 'darkred', (0, 0, -1), shade=[.7] * 4)
        k.poly('paint', [P(s, 0, y2 - .06), P(s, 1, y2 - .06), (x, y2 - .06, e)], 'darkred', Y, shade=[.8] * 3)
    k.strip('railPanel', (x - .8, y2 + .02, e + .32), (x + .8, y2 + .02, e + .32), .34, Y, 1.6, 'goldDeep')
    k.tube([(x, y2 + .1, r + .12), (x, y0 - .2, r + .12)], .13, ['clayRidge'], 6 if k.near else 3); k.sculpt('flowers', (x, y2 - .3, r + .08), 0, (.8, .8, .7), (180, 0))


def build(k):
    C['orange'], C['orangeRidge'] = C['clay'], C['clayRidge']; k.eave_tint = 'pink'; h = W / 2; top, fw = 5.3, -2.35
    # body: porch in front, hall behind; the foundation reaches below the sloping ground
    k.box((-h, -D, -.7), (h, 0, 0), 'stone', skip='zZ')
    k.box((-h, -D, 0), (h, fw, 5.2), 'plaster', 'wall', skip='zY'); k.box((-h, -D, 5.2), (h, -5.0, 6.4), 'plaster', 'wall', skip='zZ'); k.box((-h, fw, 0), (h, 0, H), 'jade', skip='zy'); k.steps(-h - .1, h + .35, .85, .05, 0, H - .1, 2, 'clayRidge', 'clayRidge'); k.box((-h - .1, 0, 0), (h + .35, .06, H), 'darkjade', skip='zy')
    k.front(-h + .2, h - .2, fw, H, top, [(0, 1.45, 3.0), (-1.98, .78, 2.6), (1.98, .78, 2.6)], wall='darkjade', deep=.6, frame='goldDeep')
    k.pic('plaque', [(-.42, fw + .16, H + 3.25), (.42, fw + .16, H + 3.25), (.42, fw + .16, H + 3.8), (-.42, fw + .16, H + 3.8)], Y)
    for s in (-1, 1):
        k.box((s * h - (.0 if s < 0 else .22), fw, H), (s * h + (.22 if s < 0 else 0), -.75, top), 'darkjade', skip='zZ'); k.stone_column(s * 2.55, -.42, H, 4.35, yaw=-s * 15); k.prism(ring((s * 2.55, -.42), .46, 8), 4.3, 4.62, 'jade')
    # gilded beams, hanging carvings, name board
    k.gold_beam(-h - .15, h + .15, -.10, 4.35, .42, back=None); k.gold_figures(-h - .15, h + .15, .05, 4.77, .62, 22)
    k.poly('paint', [(-h, fw, top), (h, fw, top), (h, .1, top), (-h, .1, top)], 'interior', (0, 0, -1), shade=[.7] * 4)
    for s in (-1, 1):
        if k.near: k.tube([(s * 3.05, .12, 5.05 - g) for g in (0, .14, .5, .62, .85)], [.06, .2, .2, .1, .02], ['goldDeep', 'gold', 'goldDeep', 'gold'], 6); k.tube([(s * 1.55, -.08, 4.4 - g) for g in (0, .1, .34, .5)], [.05, .14, .12, .02], ['gold', 'goldDeep', 'gold'], 6)
        k.lantern(s * 1.25, -1.6, 3.9, .2, 'lantern')
    # two stacked roofs with strongly lifted corners
    k.gold_figures(-h + .1, -1.05, .30, 6.22, .55, 8); k.gold_figures(1.05, h - .1, .30, 6.22, .55, 8); k.box((-h + .1, -2.0, 5.9), (h - .1, .08, 6.95), 'darkred', skip='zZ'); k.pic('plaque', [(-.95, .34, 6.3), (.95, .34, 6.3), (.95, .40, 6.72), (-.95, .40, 6.72)], Y, 'one')
    r0 = k.hall_roof(0, -3.4, 1.35, 8.5, (5.6, -2.0, .08), 5.48, .85, 'orange', up=.85, grid=(4, 12)); r1 = k.hall_roof(0, -2.9, .95, 6.8, (4.6, -1.05, -.9), 6.85, 1.25, 'orange', up=.85, grid=(5, 10))
    k.ridge((-2.2, -.98), (2.2, -.98), 8.0, 1.0, .5, 'bluegreen', .85); k.box((-2.1, -1.2, 7.75), (2.1, -.76, 8.05), 'bluegreen', skip='z')
    k.sculpt('figures', (0, -.96, 9.0), 0, (1.25, 1.2, 1.2), (320, 34)); [k.sculpt('flowers', (x, -.62, 7.85 + .1 * abs(x)), 0, (1.0, 1.1, 1.25), (180, 0)) for x in (-1.0, 0, 1.0)]; corner = lambda f, s, t, dz=0.: f(2 if s > 0 else 3, t, 0) + (0, 0, dz)
    for s in (-1, 1):
        k.sculpt('dragon', (s * 1.5, -.96, 8.98), s * 90, (1.1, 1.05, 1.4), (560, 56)); k.sculpt('flowers', (s * 1.9, -.55, 7.75), 0, (1.0, 1.2, 1.1), (180, 20))
        k.sculpt('dragon', corner(r0, s, .30, .04), -s * 48, (.9, .85, 1.0), (460, 46)); k.sculpt('lionL', corner(r1, s, .16, .02), -s * 40, (.62, .52, .62), (420, 40), (.62, 1.0, .55), flip=s < 0); k.sculpt('flowers', corner(r0, s, .72), s * 45, (.9, 1.2, 1.1), (180, 0)); k.sculpt('flowers', corner(r1, s, .5), s * 45, (.9, 1.2, 1.2), (180, 0))
    # rear hall: a second, higher roof is visible from the harbour; its details are estimated
    r2 = k.hall_roof(0, -D - .5, -4.5, 7.6, (4.6, -8.65, -8.45), 6.2, 1.9, 'orange', up=.75, grid=(4, 8)); k.ridge((-2.2, -8.55), (2.2, -8.55), 7.95, .5, .45, 'bluegreen', .5)
    for s in (-1, 1): k.sculpt('dragon', (s * 1.5, -8.55, 8.42), s * 90, (.85, .9, 1.0), (500, 46)); k.sculpt('phoenix', corner(r2, s, .05, .1), -s * 45, .7, (250, 0))
    for s in (-1, 1):
        for y in (-5.2, -9.2): k.window((s * h, y - .55), (s * h, y + .55), 2.0, 3.2, (s, 0), 'lattice', 'stone')
    pavilion(k)


run('fuquan-temple', {'p04f-t11-fuquan-temple': build})
