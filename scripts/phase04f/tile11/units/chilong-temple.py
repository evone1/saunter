"""Chilong Temple (tile 11). Front from photo t04 (wide angle); facing (north-west side), sides, rear hall and step count are estimates.

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/chilong-temple.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
W, D, T = 18.72, 21.89, 2.72                      # footprint width and depth; terrace above the forecourt
B = T + 3.75                                      # balcony floor above the side halls
CX, OX = 2.12, 3.92                               # dragon columns and outer red columns


def tower(k, x):
    """Two-tier pavilion on the balcony roof."""
    c = (x, -4.2); near = k.near
    for i in range(6) if near else (0, 1, 2): p = ring(c, 1.75, 6, math.pi / 6)[i]; k.prism(ring(p, .14, 6 if near else 4), B, B + 2.15, 'red', top=False)
    k.prism(ring(c, 1.05, 6, math.pi / 6), B, B + 2.2, 'interior', top=False); q = ring(c, 1.82, 6, math.pi / 6)
    for i in range(6): a, b = np.array(q[i]), np.array(q[(i + 1) % 6]); o = (a + b) / 2 - c; k.strip('railPanel', (*a, B + 1.85), (*b, B + 1.85), .32, (*o, 0), 1.8, 'goldDeep')
    r0 = k.roof(ring(c, 2.65, 6, math.pi / 6), ring(c, 1.35, 6, math.pi / 6), B + 2.35, B + 3.15, 'orange', up=.5, size=.8, grid=(3, 6), hips=near); k.prism(ring(c, 1.3, 6, math.pi / 6), B + 3.0, B + 3.55, 'teal', top=False)
    r1 = k.roof(ring(c, 2.15, 6, math.pi / 6), ring(c, .12, 6, math.pi / 6), B + 3.55, B + 4.65, 'orange', up=.5, size=.8, grid=(3, 6), hips=near); k.tube([(*c, B + 4.55 + g) for g in ((0, .14, .30, .44, .58, .72, 1.0) if near else (0, .3, 1.0))], [.10, .22, .20, .08, .15, .12, .02] if near else [.15, .2, .02], ['red'], 6 if near else 3)
    for i in range(6):
        a = 30 + 60 * i; u = (math.cos(math.radians(a)), math.sin(math.radians(a))); s1 = r1(i, .12, 0)
        if near and u[1] > -.2: k.sculpt('dragon', s1 + (0, 0, .03), a - 90, (.5, .48, .62), (300, 0))


def build(k):
    h = W / 2; near = k.near; fy, fw = -1.6, -4.4                            # column line and wall line
    k.box((-h, -D, -1.3), (h, 0, T), 'jade', 'block', skip='z'); k.slab((-h, 0), (-5.4, 0), T - .22, T + .02, Y, -.05, .12, 'darkjade'); k.slab((5.4, 0), (h, 0), T - .22, T + .02, Y, -.05, .12, 'darkjade')
    # broad flight in dark red stone
    n, y0 = 16, 5.15; k.steps(-5.0, 5.0, y0, 0, 0, T, n, 'tread2', 'riser2')
    for s in (-1, 1):
        a, b = s * 5.0, s * 5.4; m = (a + b) / 2
        for x, o in ((a, -s), (b, s)): k.poly('block' if o == s else 'paint', [(x, y0 + .2, 0), (x, 0, 0), (x, 0, T + .12), (x, y0 + .2, .28)], 'jade', (o, 0, 0))
        k.poly('paint', [(a, y0 + .2, .28), (b, y0 + .2, .28), (b, 0, T + .12), (a, 0, T + .12)], 'jade', (0, .5, 1)); k.poly('paint', [(a, y0 + .2, 0), (b, y0 + .2, 0), (b, y0 + .2, .28), (a, y0 + .2, .28)], 'jade', Y)
        k.rail([(m, y0 + .1 - y0 * i / 4, .28 + (T - .16) * i / 4) for i in range(5)], colour='jade', bay=9); k.rail([(m, -.05), (s * (h - .1), -.05)], T + .02, 'jade'); k.rail([(s * (h - .1), -.05), (s * (h - .1), -D + .2)], T + .02, 'jade', bay=4.6)
        k.lion(s * 6.7, y0 - .6, 0, s, colour=(.92, .95, .88)); k.box((s * 6.7 - .9, y0 - 1.6, 0), (s * 6.7 + .9, y0 + .4, .10), 'darkjade', skip='z')
    # carved screen at the stair head
    k.box((-1.75, -.35, T), (1.75, -.05, T + .85), 'jade', skip='z'); k.strip('railPanel', (-1.65, -.04, T + .12), (1.65, -.04, T + .12), .62, Y, 1.65, 'jade'); scroll = [(0, 1.02), (.22, .88), (.34, .62), (.55, .52), (.8, .66), (1.05, .60), (1.2, .40), (1.45, .46), (1.6, .22)]; scroll = scroll if near else scroll[::4]
    for s in (-1, 1):
        for (a, p), (b, q) in zip(scroll, scroll[1:]):
            for y, o in ((-.12, 1), (-.28, -1)): k.poly('paint', [(s * a, y, T + .85), (s * b, y, T + .85), (s * b, y, T + .85 + q), (s * a, y, T + .85 + p)], 'jade', (0, o, 0), shade=[.82, .82, 1, 1])
            if near: k.poly('paint', [(s * a, -.28, T + .85 + p), (s * b, -.28, T + .85 + q), (s * b, -.12, T + .85 + q), (s * a, -.12, T + .85 + p)], 'jade', Z)
    if near: k.tube([(0, -1.0, T + g) for g in (0, .4, .6, 1.0, 1.35, 1.5, 1.9, 2.1)], [.34, .2, .4, .5, .36, .5, .2, .04], ['bronze'], 8)
    # centre hall front
    k.box((-OX - .6, -12.2, T), (OX + .6, fw, T + 6.2), 'darkjade', 'block', skip='zY'); k.front(-OX - .6, OX + .6, fw, T, T + 4.64, [(0, 1.9, 3.1), (-2.6, 1.3, 2.8), (2.6, 1.3, 2.8)], wall='darkjade', deep=.6, frame='jade')
    for s in (-1, 1):
        k.stone_column(s * CX, fy, T, T + 3.75, yaw=-s * 20, tris=430); k.prism(ring((s * OX, fy), .27, 10 if near else 6), T + .25, T + 4.2, 'red', top=False); k.prism(ring((s * OX, fy), .42, 8), T, T + .28, 'jade', upper=ring((s * OX, fy), .32, 8))
        if near: k.slab((s * OX - .16, fy + .25), (s * OX + .16, fy + .25), T + 1.0, T + 3.5, Y, 0, .07, 'dark')
    k.gold_beam(-OX - .4, OX + .4, fy + .3, T + 3.75, .62, back=None); k.gold_figures(-OX - .4, OX + .4, fy + .5, T + 4.4, .72, 26); k.slab((-1.75, fy + .34), (1.75, fy + .34), T + 3.4, T + 3.75, Y, 0, .12, 'dark')
    k.poly('paint', [(-OX - .5, fw, T + 4.62), (OX + .5, fw, T + 4.62), (OX + .5, fy + .3, T + 4.62), (-OX - .5, fy + .3, T + 4.62)], 'interior', (0, 0, -1), shade=[.8] * 4)
    # side halls and balcony
    for s in (-1, 1):
        x0, x1 = sorted((s * (OX + .6), s * (h - 1.4))); c = (x0 + x1) / 2; k.box((x0, -12.2, T), (x1, fw + .3, B - .3), 'darkjade', 'block', skip='zY'); k.front(x0, x1, fw + .3, T, B - .3, [(c, 1.8, 2.6)], wall='darkjade', deep=.5, frame='jade', leaf='lattice', dim=.8)
        e0, e1 = sorted((s * (OX + .5), s * (h - .45))); k.box((e0, -13.0, B - .32), (e1, -1.2, B), 'jade', skip='z'); k.poly('paint', [(e0, fw, B - .33), (e1, fw, B - .33), (e1, -1.2, B - .33), (e0, -1.2, B - .33)], 'cream', (0, 0, -1), shade=[.55] * 4); k.strip('railPanel', (e0, -1.19, B - .3), (e1, -1.19, B - .3), .24, Y, 2.0, 'goldDeep')
        o = s * (h - .55); i = s * (OX + .8); k.rail([(i, -1.3), (o, -1.3)], B, 'jade'); k.rail([(o, -1.3), (o, -12.9)], B, 'jade', bay=5.5); k.prism(ring((s * (h - 1.1), -1.75), .2, 4, math.pi / 4), T, B - .3, 'darkjade', top=False); tower(k, s * 6.5)
    # stacked roofs of the centre hall
    r0 = k.hall_roof(0, -8.2, -.1, 10.8, (6.7, -5.6, -1.9), T + 5.25, 1.05, 'orange', up=.95, grid=(5, 12)); k.box((-3.25, -5.5, T + 6.1), (3.25, -1.95, T + 7.15), 'darkred', skip='zZ'); k.strip('railPanel', (-3.25, -1.9, T + 6.3), (3.25, -1.9, T + 6.3), .55, Y, 1.75, 'goldDeep'); k.pic('plaque', [(-.95, -1.8, T + 6.3), (.95, -1.8, T + 6.3), (.95, -1.8, T + 6.9), (-.95, -1.8, T + 6.9)], Y)
    r1 = k.hall_roof(0, -6.6, -.75, 7.7, (4.7, -3.75, -3.55), T + 7.05, 1.5, 'orange', up=.9, grid=(5, 10)); k.ridge((-2.35, -3.65), (2.35, -3.65), T + 8.4, .9, .5, 'bluegreen', .8); k.sculpt('figures', (0, -3.63, T + 9.28), 0, 1.35, (320, 0)); corner = lambda f, s, t, dz=0.: f(2 if s > 0 else 3, t, 0) + (0, 0, dz)
    for s in (-1, 1): k.sculpt('dragon', (s * 1.5, -3.63, T + 9.25), s * 90, (1.05, 1.0, 1.3), (560, 56)); k.sculpt('dragon', corner(r0, s, .28, .05), -s * 46, (1.0, .95, 1.1), (460, 46)); k.sculpt('phoenix', corner(r1, s, .08, .1), -s * 45, .9, (250, 0));
    # rear hall: hidden in the photo, plain estimate
    k.box((-6.6, -D + .9, T), (6.6, -12.2, T + 5.2), 'darkjade', 'block', skip='zY'); k.hall_roof(0, -D + .1, -9.4, 14.6, (8.6, -15.7, -15.5), T + 5.15, 2.6, 'orange', up=.8, grid=(4, 8), hips=near); near and k.ridge((-4.1, -15.6), (4.1, -15.6), T + 7.6, .5, .5, 'orangeRidge', .5)
    for s in (-1, 1):
        for y in (-6.6, -10.0) if near else (): k.window((s * (h - 1.4), y - .7), (s * (h - 1.4), y + .7), T + 1.1, T + 2.6, (s, 0), 'lattice', 'jade')


run('chilong-temple', {'p04f-t11-chilong-temple': build}, small_parts=True)
