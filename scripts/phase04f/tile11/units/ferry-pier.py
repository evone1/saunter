"""Ferry pier waiting shelter (tile 11), level B: blue steel canopy from photos t08 (edge, posts) and t11 (underside, bollards).

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/units/ferry-pier.py
Frame: origin on the quay edge, +Y towards the water, X along the quay.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from unit_kit import *
C.update({k: lin(v) for k, v in dict(frame='#4b8fb4', sheet='#8f989a', sheetdark='#6b7578', fascia='#3f7ea3', bollard='#5a4a44', tyre='#3d3b3d', concrete='#c2bcae', bench='#8fb4c2', noticeboard='#d9b24c').items()})
L, Y0, Y1, E, R = 24.0, -6.6, -1.1, 3.35, 4.15    # length, rear and front eave, front eave height, rear height


def build(k):
    n = 5; xs = np.linspace(-L / 2 + 1.2, L / 2 - 1.2, n); z = lambda y: E + (R - E) * (Y1 - y) / (Y1 - Y0)
    for i, x in enumerate(xs):
        for y in (-2.0, -5.4):
            k.prism(ring((x, y), .13, 8 if k.near else 4), -1.2, z(y) - .25, 'frame', top=False)
            if k.near: k.prism(ring((x, y), .24, 4, math.pi / 4), -1.2, .16, 'concrete'); [k.tube([(x, y, z(y) - 1.0), (x, y + s * .75, z(y + s * .75) - .22)], .05, ['frame'], 4) for s in (1, -1)]
        k.box((x - .07, Y0 + .1, E - .12), (x + .07, Y1 - .1, E + .02), 'frame') if not k.near else k.slab((x - .07, Y0 + .1, R - E), (x - .07, Y1 - .1, 0), E - .24, E - .04, (1, 0, 0), 0, .14, 'frame', back=True)
        k.tube([(x, -5.4, R + h) for h in (-.1, .3, .7, 1.2)], [.15, .19, .21, .13], ['frame'], 6 if k.near else 4)
        for s in (1, -1) if k.near else (): k.tube([(x + s * .1, -5.4, R + .62), (x + s * .34, -5.4, R + .6), (x + s * .6, -5.4, R + .42)], [.13, .09, .02], ['frame'], 4)          # raised post heads with swept fins (t08)
    c = L / .5 if k.near else 1; e = np.linspace(-L / 2, L / 2, int(c) + 1)
    for i, (a, b) in enumerate(zip(e, e[1:])):                                                  # ribbed sheet
        for s, col in ((1, 'sheet'), (-1, 'sheetdark')): k.poly('paint', [(a, Y0, R), (b, Y0, R), (b, Y1, E), (a, Y1, E)], col, (0, .1 * s, s), shade=[.92 + .12 * (i % 2)] * 4)
    for y, h in ((Y1, E), (Y0, R)): k.box((-L / 2 - .05, y - .06, h - .22), (L / 2 + .05, y + .06, h + .05), 'fascia')
    if k.near:
        for y in (-2.4, -3.8, -5.2): k.box((-L / 2, y - .04, z(y) - .12), (L / 2, y + .04, z(y) - .02), 'frame')
        for x in (-7.5, 0, 7.5): k.box((x - 1.2, -5.2, .40), (x + 1.2, -4.75, .47), 'bench'); [k.box((x + s * .95 - .05, -5.15, 0), (x + s * .95 + .05, -4.8, .40), 'frame', skip='zZ') for s in (1, -1)]
        k.slab((xs[1] - .45, -1.86), (xs[1] + .45, -1.86), 1.5, 2.3, Y, 0, .05, 'noticeboard', back=True); k.slab((xs[3] - .45, -1.86), (xs[3] + .45, -1.86), 1.5, 2.9, Y, 0, .05, 'fascia', back=True)  # blank boards
    k.bars((L / 2, -6.45), (-L / 2, -6.45), 0, 1.05, 'whiteTrim', .5)
    for x in (-9.5, -3.2, 3.2, 9.5): k.tube([(x, -.55, h) for h in (-.1, .3, .34, .5, .56)], [.17, .15, .27, .27, .15], ['bollard'], 10 if k.near else 5)
    if k.near:                                                                                  # tyre fenders
        for x in np.arange(-11, 11.5, 2.0): k.tube([(x + .36 * math.cos(a), .14, -.62 + .36 * math.sin(a)) for a in np.linspace(0, TAU, 11)], .12, ['tyre'], 5)


run('ferry-pier', {'p04f-t11-ferry-pier': build}, small=True)
