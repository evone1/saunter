"""Phase 04F V2: Lingshan Temple GLBs. Parametric geometry from footprints and photo measures; no photo pixels enter the model.

  python scripts/phase04f/paint_textures.py ; python scripts/phase04f/sculpt_parts.py .data/phase04f/parts.npz ; blender ... --python scripts/phase04f/bake_parts.py -- .data/phase04f/parts.npz .data/phase04f/parts_low.npz
  blender --background --factory-startup --python-exit-code 2 --python scripts/phase04f/build_lingshan.py -- .data/phase04f/parts.npz

Blender axes = temple frame: X along the facade, Y outward on the axis (glTF -Z, bearing 40.04), Z above the plaza.
Three assets: `main` (stairs, terrace, front hall, domed hall, link, plaza structures), `lingxiao` (octagonal hall, two towers)
and `grounds` (stairs, retaining walls and courts between them: plan lines of the stairs are mapped in OSM, everything else is an estimate).
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from blender_common import ROOT, ART, reset, export
from lingshan_kit import Kit, materials, rect, ring, v3, TAU
M = json.loads((ROOT / 'data-src/phase04f/landmarks/lingshan-temple.measures.json').read_text(encoding='utf8')); G, P = M['gis'], M['photo']
PH = math.pi / 8; X = P['camera']['x']; T, H = P['terraceH'], P['hallFloorH']; LOW = -1.; B = P['lingxiaoBaseH']; Z3 = np.array([0, 0, 1.])


def terrace(k):
    sx0, sx1 = G['stairNotch']['x']; s0, s1 = G['stairNotch']['f']; sc, half = (sx0 + sx1) / 2, 3.45; b1 = G['mainHall']['f'][1]
    k.box((-14.5, b1, LOW), (10.9, 16.3, T), 'plaster', 'block', skip='zy'); k.box((-9.6, 16.3, LOW), (6.3, s0, T), 'plaster', 'block', skip='zy')
    for a, b in (((-14.5, 16.3), (-9.6, 16.3)), ((6.3, 16.3), (10.9, 16.3)), ((-9.6, s0), (sc - half - .4, s0)), ((sc + half + .4, s0), (6.3, s0))):
        k.slab(v3(a), v3(b), T - .30, T + .02, (0, 1, 0), -.05, .14, 'grey'); k.slab(v3(a), v3(b), 0, .35, (0, 1, 0), -.02, .07, 'mortar'); k.rail([a, b], T + .02)
    for x in (-9.6, 6.3): k.rail([(x, 16.3), (x, s0)], T + .02)
    for x in (-14.5, 10.9): k.rail([(x, b1), (x, 16.3)], T + .02)
    for x, y in ((-8.2, s0), (4.8, s0), (-12.2, 16.3), (8.7, 16.3)): k.window((x - .8, y), (x + .8, y), 1.65, 2.95, (0, 1), 'windowYellow', 'yellow')
    n = 26 if k.near else 9; dy, dz = (s1 - s0) / n, T / n
    for i in range(n):                                                      # pale blue-white paint of 2022 (c28)
        y, z = s1 - dy * i, dz * i; k.poly('paint', [(sc - half, y, z), (sc + half, y, z), (sc + half, y, z + dz), (sc - half, y, z + dz)], 'riser', (0, 1, 0), shade=[.94, .94, 1, 1]); k.poly('paint', [(sc - half, y, z + dz), (sc + half, y, z + dz), (sc + half, y - dy, z + dz), (sc - half, y - dy, z + dz)], 'tread', (0, 0, 1), shade=[1.04, 1.04, .94, .94])
    for s in (-1, 1):
        a, b = sc + s * half, sc + s * (half + .4); side = lambda x: [(x, s1 + .15, 0), (x, s0, 0), (x, s0, T + .1), (x, s1 + .15, .25)]
        k.poly('block', side(b), 'plaster', (s, 0, 0)); k.poly('paint', side(a), 'white', (-s, 0, 0)); k.poly('paint', [(a, s1 + .15, .25), (b, s1 + .15, .25), (b, s0, T + .1), (a, s0, T + .1)], 'white', (0, .6, 1)); k.poly('paint', [(a, s1 + .15, 0), (b, s1 + .15, 0), (b, s1 + .15, .25), (a, s1 + .15, .25)], 'white', (0, 1, 0))
        m = (a + b) / 2; k.rail([(m, s1 + (s0 - s1) * i / 4, .25 + (T - .15) * i / 4) for i in range(5)], bay=9); k.lion(sc + s * 4.1, s1 + 1.2, 0, s); k.lamp(sc + s * 5.0, s0 - .5, T, -s)
    if k.near:                                                              # offering rail and burner at the stair head (c28, c14)
        k.rail([(X - 1.2, 16.2), (X + 1.2, 16.2)], T, height=.85, bay=1.2); k.box((X - .5, 14.95, T), (X + .5, 15.55, T + .15), 'darkstone', skip='z'); k.tube([(X, 15.25, T + g) for g in (.12, .3, .45, .75, .95, 1.0)], [.30, .16, .34, .44, .36, .42], ['bronze'], 10)
        for s in (-1, 1): k.tube([(X + s * .40, 15.25, T + .85), (X + s * .60, 15.25, T + 1.02), (X + s * .56, 15.25, T + 1.22)], .045, ['bronze'], 5)


def front_hall(k):
    near = k.near; hw = P['hallWidth'] / 2; b1 = G['mainHall']['f'][1]; f1, fw, top, beam = P['hallFrontF'], 10.9, 9.65, P['beamBottomH']; L = 2 * hw; Y = (0, 1, 0)
    k.box((X - hw, b1, T), (X + hw, f1, H), 'stone', 'block', skip='zy')
    for i in range(4 if near else 2): q = 4 if near else 2; k.box((X - hw + .4, f1, T), (X + hw - .4, f1 + 1.28 * (q - i) / q, T + (H - T) * (i + 1) / (q + 1)), 'stone', skip='zy')
    for s in (-1, 1):
        x = X + s * (hw - .28); k.box((x - .28, b1, H), (x + .28, f1 - .1, top), 'granite', skip='zZy', shade=(1.1, .9))
        if near:
            k.pic('carved', [(x - .24, f1 - .085, H + .25), (x + .24, f1 - .085, H + .25), (x + .24, f1 - .085, beam - .1), (x - .24, f1 - .085, beam - .1)], Y, span=(.15, .85))
            for y in (9.6, 11.2): k.pic('carved', [(x - s * .29, y, H + .3), (x - s * .29, y + 1.4, H + .3), (x - s * .29, y + 1.4, H + 3.1), (x - s * .29, y, H + 3.1)], (-s, 0, 0))
    doors = [(-3.9, 1.5, 2.9), (0, 1.95, 3.05), (3.9, 1.5, 2.9)]; cuts = sorted([X - hw + .5, X + hw - .5] + [X + c + s * w / 2 for c, w, _ in doors for s in (-1, 1)])
    for i in range(0, len(cuts), 2): k.poly('paint', [(cuts[i], fw, H), (cuts[i + 1], fw, H), (cuts[i + 1], fw, top), (cuts[i], fw, top)], 'granite', Y)
    for c, w, h in doors:                                                   # leaves stand 0.45 m behind the wall
        a, b = X + c - w / 2, X + c + w / 2; d = fw - .45; zt = H + h; k.poly('paint', [(a, fw, zt), (b, fw, zt), (b, fw, top), (a, fw, top)], 'granite', Y); k.pic('door', [(a, d, H + .12), (b, d, H + .12), (b, d, zt), (a, d, zt)], Y)
        k.box((a, d, H), (b, fw + .06, H + .13), 'darkstone', skip='zxXy'); k.poly('paint', [(a, d, zt), (b, d, zt), (b, fw, zt), (a, fw, zt)], 'darkred', (0, 0, -1), shade=[.6] * 4)
        for x, s in ((a, 1), (b, -1)): k.poly('paint', [(x, d, H), (x, fw, H), (x, fw, zt), (x, d, zt)], 'darkred', (s, 0, 0)); k.box((x - .14, fw, H), (x + .14, fw + .12, zt + .02), 'stone', skip='zyZ')
        k.box((a - .2, fw, zt), (b + .2, fw + .16, zt + .22), 'stone', skip='y')
        if near:
            k.slab((a + .05, fw), (b - .05, fw), zt + .28, zt + .86, Y, 0, .10, 'gold'); k.pic('plaque', [(a + .08, fw + .105, zt + .30), (b - .08, fw + .105, zt + .30), (b - .08, fw + .105, zt + .84), (a + .08, fw + .105, zt + .84)], Y)
            for s in (a - .42, b + .42): k.tube([(s, fw + .35, zt + .5 - g) for g in (0, .08, .26, .44, .52, .75)], [.05, .15, .23, .15, .05, .02], ['gold', 'red', 'red', 'gold', 'gold'], 6)
    for c in (-1.95, 1.95, -5.22, 5.22) if near else (): w = .55 if abs(c) < 3 else .34; k.slab((X + c - w - .06, fw), (X + c + w + .06, fw), H + .30, H + .62, Y, 0, .12, 'darkstone'); k.slab((X + c - w - .06, fw), (X + c + w + .06, fw), H + 3.0, H + 3.12, Y, 0, .12, 'darkstone'); k.pic('carved', [(X + c - w, fw + .04, H + .62), (X + c + w, fw + .04, H + .62), (X + c + w, fw + .04, H + 3.0), (X + c - w, fw + .04, H + 3.0)], Y, span=(.12, .88))
    if near: k.poly('paint', [(X - hw + .5, fw, top - .05), (X + hw - .5, fw, top - .05), (X + hw - .5, f1 - .3, top - .05), (X - hw + .5, f1 - .3, top - .05)], 'soffit', (0, 0, -1), shade=[.6] * 4)
    for s in (-1, 1): k.column(X + s * P['columnSpacing'] / 2, f1 - .5, H, beam, 'columnRed', (800, 60), yaw=-s * 20)
    mid = beam + .46
    for y, o in ((f1 - .2, 1), (f1 - .8, -1)): k.strip('beam', (X - hw, y, beam), (X + hw, y, beam), mid - beam, (0, o, 0), 2.55)
    k.strip('bracket', (X - hw, f1 - .18, mid), (X + hw, f1 - .18, mid), .62, Y, 3.2, lean=.45); k.poly('paint', [(X - hw, f1 - .8, beam), (X + hw, f1 - .8, beam), (X + hw, f1 - .2, beam), (X - hw, f1 - .2, beam)], 'darkred', (0, 0, -1))
    if near:
        for s in (-1, 1):                                                   # carved corbels under the beam beside each column
            c = X + s * P['columnSpacing'] / 2
            for g in (-1, 1): k.poly('paint', [(c + g * .2, f1 - .28, beam), (c + g * 1.0, f1 - .28, beam), (c + g * .55, f1 - .28, beam - .25), (c + g * .2, f1 - .28, beam - .55)], 'gold', Y); k.poly('paint', [(c + g * .2, f1 - .72, beam), (c + g * 1.0, f1 - .72, beam), (c + g * .55, f1 - .72, beam - .25), (c + g * .2, f1 - .72, beam - .55)], 'gold', (0, -1, 0)); k.poly('paint', [(c + g * 1.0, f1 - .28, beam), (c + g * 1.0, f1 - .72, beam), (c + g * .55, f1 - .72, beam - .25), (c + g * .55, f1 - .28, beam - .25)], 'red', (g * .5, 0, -1)); k.poly('paint', [(c + g * .2, f1 - .28, beam - .55), (c + g * .2, f1 - .72, beam - .55), (c + g * .55, f1 - .72, beam - .25), (c + g * .55, f1 - .28, beam - .25)], 'red', (g, 0, -1))
    # three stacked roofs, porcelain ridge ornaments
    cy = 11.2; e0, e1, e2 = (w / 2 for w in P['eaveWidth']); h0, h1, h2 = P['eaveH']; n0, n1 = 10.95, 12.0
    hips = [k.roof(rect(X - e0, X + e0, 8.2, 14.5), rect(X - 5.9, X + 5.9, 9.7, 12.8), h0 - .48, n0 - .25, 'orange', .70, grid=(5, 12)), k.roof(rect(X - e1, X + e1, 8.9, 13.7), rect(X - 3.5, X + 3.5, 10.2, 12.4), h1 - .40, n1 - .25, 'orange', .65, grid=(4, 10)),
            k.roof(rect(X - e2, X + e2, 9.7, 13.0), rect(X - 3.0, X + 3.0, cy - .06, cy + .06), h2 - .42, 12.85, 'orange', .55, grid=(5, 8))]
    for (x0, x1, y0, y1), z0, z1 in (((X - 5.9, X + 5.9, 9.7, 12.8), n0 - .45, n0 + .22), ((X - 3.5, X + 3.5, 10.2, 12.4), n1 - .45, n1 + .18)):
        for a, b, o in (((x0, y1), (x1, y1), (0, 1, 0)), ((x1, y0), (x0, y0), (0, -1, 0)), ((x1, y1), (x1, y0), (1, 0, 0)), ((x0, y0), (x0, y1), (-1, 0, 0))): k.strip('beam', (*a, z0), (*b, z0), z1 - z0, o, 2.6)
    k.ridge((X - 2.9, cy), (X + 2.9, cy), 12.74, .42, .42); r = 13.14; k.sculpt('figures', (X, cy, r), 0, 1.1, (320, 34))
    on = lambda tier, s, t, dz=0.: hips[tier](2 if s > 0 else 3, t, 0) + (0, 0, dz)                        # point on a front hip, t = 0 at the eave corner
    for s in (-1, 1):
        k.sculpt('dragon', (X + s * 1.75, cy, r - .02), s * 90, (.85, .9, .95), (560, 56)); k.sculpt('dragon', on(0, s, .42, .02), -s * 46, (1., .86, 1.), (460, 46)); k.sculpt('phoenix', on(0, s, .04, .12), -s * 46, .72, (250, 30)); k.sculpt('flowers', on(0, s, .80, .0), s * 45, (.95, 1.2, 1.2), (180, 20))
        k.sculpt('phoenix', on(1, s, .05, .12), -s * 45, .70, (250, 30)); k.sculpt('flowers', on(1, s, .50, .0), s * 45, (1.05, 1.2, 1.35), (180, 20)); k.sculpt('dragon', on(2, s, .22, .06), -s * 40, (.62, .55, .66), (300, 34))



def domed_hall(k):
    near = k.near; (x0, x1), (b0, b1) = G['mainHall']['x'], G['mainHall']['f']; W, R = 9.2, P['hallRoofH']
    k.box((x0, 5.6, LOW), (x1, b1, W), 'plaster', 'wall', skip='zy'); k.box((x0, b0, LOW), (x1, 5.6, R), 'plaster', 'wall', skip='zZ'); k.box((x0 - .25, 5.5, W - .35), (x1 + .25, b1 + .25, W + .02), 'grey', skip='yz' if not near else 'y')
    for a, b in ((x0, X - 6.6), (X + 6.6, x1)):
        k.rail([(a, b1), (b, b1)], W, 'grey', post='white', bay=2.2, caps=1); k.slab((a, b1), (b, b1), W - .62, W - .50, (0, 1, 0), -.02, .10, 'grey')
    for x in (x0, x1): k.rail([(x, 5.6), (x, b1)], W, 'grey', post='white', caps=1)
    k.box((x0 - .3, b0 - .3, R - .32), (x1 + .3, 5.9, R), 'stone', skip='Z'); gx, gy = np.linspace(x0 - .3, x1 + .3, 9 if near else 3), np.linspace(b0 - .3, 5.9, 5 if near else 3)
    for p, q in zip(gx, gx[1:]):                                            # white roof deck in small fields, so that contact shadow stays at the curbs
        for s, e in zip(gy, gy[1:]): k.poly('paint', [(p, s, R), (q, s, R), (q, e, R), (p, e, R)], 'white', (0, 0, 1))
    for lo, hi in (((x0 - .3, b0 - .3), (x1 + .3, b0)), ((x0 - .3, 5.6), (x1 + .3, 5.9)), ((x0 - .3, b0), (x0, 5.6)), ((x1, b0), (x1 + .3, 5.6)), ((x0, -7.6), (x1, -7.3)), ((x0, 3.7), (x1, 4.0)), ((-10.2, b0), (-9.9, 5.6)), ((8.7, b0), (9.0, 5.6))): k.box((*lo, R - .02), (*hi, R + (.3 if hi[0] - lo[0] > 1 else .315)), 'yellow', skip='z')
    for s in (-1, 1):                                                       # chamfered openings beside the front hall
        x, w, z, y = X + s * 9.1, 1.35, H - .9, b1 + .02; shape = lambda g, y: [(x - w - g, y, z), (x + w + g, y, z), (x + w + g, y, z + 2.0 + g * .4), (x + w - .55 + g * .4, y, z + 2.75 + g), (x - w + .55 - g * .4, y, z + 2.75 + g), (x - w - g, y, z + 2.0 + g * .4)]
        k.poly('paint', shape(0, y), 'dark', (0, 1, 0)); k.slab((x - 1.0, b1), (x + 1.0, b1), z + 3.15, z + 3.65, (0, 1, 0), 0, .10, 'stone')
        if near:
            a, b = shape(0, b1), shape(.16, b1); up = np.array([0, .14, 0])
            for i in range(1, 6): j = (i + 1) % 6; q = [np.array(a[i]) + up, np.array(a[j]) + up, np.array(b[j]) + up, np.array(b[i]) + up]; k.poly('paint', q, 'grey', (0, 1, 0)); k.poly('paint', [a[i], a[j], q[1], q[0]], 'grey', np.array([x, b1, z + 1.3]) - (np.array(a[i]) + a[j]) / 2, shade=[.7, .7, 1, 1]); k.poly('paint', [b[i], b[j], q[2], q[3]], 'grey', (np.array(a[i]) + a[j]) / 2 - np.array([x, b1, z + 1.3]))
            k.pic('lattice', [(x - .9, y + .02, z + .9), (x + .9, y + .02, z + .9), (x + .9, y + .02, z + 2.5), (x - .9, y + .02, z + 2.5)], (0, 1, 0), shade=[.75] * 4)
    for s, x in ((-1, x0), (1, x1)):
        for y in (-6.5, -2.2, 2.1): k.window((x, y - 1.0), (x, y + 1.0), 6.6, 8.3, (s, 0), 'windowTeal', 'white')
    c = np.array([-.6, -1.2]); drum = ring(c, 5.4, 8, PH); z1 = R + P['domeDrumH'] - .1; k.prism(drum, R, z1, 'cream', 'wall', top=False); eave = ring(c, 6.35, 8, PH); k.prism(eave, z1, z1 + .45, 'stone', bottom=True)
    for i in range(8):
        a, b = np.array(drum[i]), np.array(drum[(i + 1) % 8]); o = (a + b) / 2 - c; o /= np.linalg.norm(o); u = (b - a) / np.linalg.norm(b - a) * .60; oo = np.array([*o, 0])
        for t in (.18, .5, .82): q = a + (b - a) * t + o * .03; k.pic('arch', [(*(q - u), R + .08), (*(q + u), R + .08), (*(q + u), R + 2.45), (*(q - u), R + 2.45)], oo)
        if near:
            for t in (0, .34, .66): q = a + (b - a) * t; e = u / .60 * .07; k.slab(v3(q - e, 0), v3(q + e, 0), R, z1, oo, 0, .14, 'cream', top=False)
        a, b = np.array(eave[i]), np.array(eave[(i + 1) % 8]); a, b = v3(a + o * .02), v3(b + o * .02); k.pic('key', [a + Z3 * (z1 + .03), b + Z3 * (z1 + .03), b + Z3 * (z1 + .42), a + Z3 * (z1 + .42)], oo)
    r, h, zb = P['domeDiameter'] / 2, P['domeH'], z1 + .45; nu, nv = (48, 7) if near else (16, 4); centre = np.array([*c, zb - 1]); k.prism(ring(c, r + .16, 16 if near else 8), zb, zb + .16, 'yellow', bottom=False)
    D = lambda i, j, g=0: (c[0] + (r + g) * math.cos(TAU * i / nu) * math.cos(j / nv * math.pi / 2), c[1] + (r + g) * math.sin(TAU * i / nu) * math.cos(j / nv * math.pi / 2), zb + (h + g) * math.sin(j / nv * math.pi / 2))
    for i in range(nu):
        for j in range(nv):
            q = [D(i, j), D(i + 1, j), D(i + 1, j + 1), D(i, j + 1)][:4 if j < nv - 1 else 3]; k.poly('paint~', q, 'dome', np.mean(q, 0) - centre, shade=[.92 + .12 * j / nv] * len(q), uv=[(i / 6 + (n in (1, 2)) / 6, (j + (n > 1)) / 3) for n in range(len(q))])
            if near and i % 2 == 0 and j < nv - 1:
                e = .13; f = min(.5, e / max(.18, math.cos((j + 1) / nv * math.pi / 2))); g = min(.5, e / max(.18, math.cos(j / nv * math.pi / 2))); n = np.array(D(i, j + .5)) - centre; k.poly('paint~', [D(i - g, j, .05), D(i + g, j, .05), D(i + f, j + 1, .05), D(i - f, j + 1, .05)], 'yellow', n)
    k.sculpt('gourd', (*c, zb + h - .18), 0, (1.05, 1.05, 1.06), (240, 40))


def link(k):
    """Mostly unseen: plain volumes on the footprint, recorded as estimated."""
    (l0, l1), (g0, g1) = G['link']['x'], G['link']['f']; (bx0, bx1), (by0, by1) = G['link']['bump']['x'], G['link']['bump']['f']; near = k.near
    for lo, hi in (((l0, g0, 8.6), (l1, g1, 17.4)), ((bx0, by0, 8.6), (bx1, by1, 14.0)), ((l0, g0 + .4, 17.4), (-17.5, g1 - .4, 21.4))):
        k.box(lo, hi, 'plaster', 'wall', skip='zZ'); k.box((lo[0] - .2, lo[1] - .2, hi[2] - .25), (hi[0] + .2, hi[1] + .2, hi[2] + .03), 'roofgrey')
    k.rail([(-17.5, g1), (l1, g1), (l1, g0)], 17.43, 'grey', post='white', bay=3.2, caps=1); k.rail([(bx0, by0), (bx0, by1), (bx1, by1), (bx1, by0)], 14.03, 'grey', post='white', bay=3, caps=1)
    for x in (-24.5, -22, -19.5): k.window((x - .9, g1 - .4), (x + .9, g1 - .4), 18.6, 20.3, (0, 1), 'windowTeal', 'white')
    for x in (-13, -10.5, 8, 11.5): k.window((x - .9, g1), (x + .9, g1), 14.7, 16.3, (0, 1), 'windowTeal', 'white')
    c = (-22.4, -26.); R = lambda r: ring(c, r, 6, 0)                        # small green pavilion on the tall block (c28)
    k.prism(R(2.0), 21.4, 21.62, 'stone'); k.prism(R(1.15), 21.6, 23.6, 'cream', 'wall', top=False)
    for p in R(1.7): k.tube([(*p, 21.6), (*p, 23.6)], .09, ['red'], 6 if near else 3)
    k.roof(R(2.6), R(.25), 23.5, 25.0, 'green', .34, .6, grid=(2, 4), eave=.30); k.tube([(*c, g) for g in (24.9, 25.15, 25.55)], [.28, .20, .03], ['gold'], 6 if near else 3)


def plaza(k):
    near = k.near; bx, by = 10.7, 19.8; k.box((bx - 2.7, by - 2.1, LOW), (bx + 2.7, by + 2.1, 3.3), 'plaster', 'block', skip='z'); k.box((bx - 2.85, by - 2.25, LOW), (bx + 2.85, by + 2.25, .4), 'mortar', skip='z')
    k.window((bx - 2.7, by + .7), (bx - 2.7, by - .7), 1.0, 2.4, (-1, 0), 'shutter', 'darkred'); k.window((bx - .75, by + 2.1), (bx + .75, by + 2.1), .9, 2.3, (0, 1), 'shutter', 'darkred')
    for i, (a, b, z, z1) in enumerate(((3.8, 3.1, 3.2, 4.2), (3.3, 2.6, 5.0, 5.9), (2.75, 2.1, 6.5, 7.6))):
        ia, ib = (a - 1.35, b - 1.35) if i < 2 else (1.6, .06); k.roof(rect(bx - a, bx + a, by - b, by + b), rect(bx - ia, bx + ia, by - ib, by + ib), z - .06, z1, 'orange', .42, .85, grid=(3, 6), eave=.38)
        if i < 2: k.box((bx - ia, by - ib, z1 - .2), (bx + ia, by + ib, [5.1, 6.6][i]), 'plaster', 'block', skip='zZ')
    k.ridge((bx - 1.5, by), (bx + 1.5, by), 7.52, .28, .22, flower=.35); k.sculpt('dragon', (bx, by, 7.9), 0, (1.15, .8, 1.5), (440, 50))
    for s in (-1, 1): k.sculpt('flowers', (bx + s * .75, by, 7.75), 0, (.8, 1, .95), (150, 0))
    m = (-16.0, 21.0); Q = lambda r: ring(m, r, 8, PH)                       # stepped monument
    k.prism(Q(4.15), LOW, .55, 'stone', upper=Q(4.0)); k.prism(Q(4.0), .55, 1.0, 'grey', upper=Q(3.55)); k.prism(Q(3.55), 1.0, 3.5, 'plaster', 'block', top=False); k.prism(Q(3.55), 3.5, 3.95, 'grey', upper=Q(4.0), top=False); k.prism(Q(4.05), 3.95, 4.2, 'stone'); q = Q(3.75); k.rail(q + q[:1], 4.2, 'grey', post='white', bay=1.6, caps=1)
    k.prism(Q(2.75), 4.2, 4.6, 'stone', upper=Q(2.6)); k.prism(Q(2.55), 4.6, 6.9, 'plaster', 'block', top=False); k.prism(Q(2.55), 6.9, 7.2, 'grey', upper=Q(2.85), top=False); k.prism(Q(2.88), 7.2, 7.4, 'stone'); q = Q(2.62); k.rail(q + q[:1], 7.4, 'grey', post='white', bay=2.2, height=.9, caps=1); k.prism(Q(1.95), 7.4, 8.7, 'plaster', 'block', upper=Q(1.85))
    mx, my = m[0] + 1.0, m[1]; k.box((mx - .75, my - .6, 8.7), (mx + .75, my + .6, 9.2), 'red', skip='z')
    for s in (-1, 1): k.prism(rect(mx + s * .5 - .18, mx + s * .5 + .18, my - .28, my + .28), 9.2, 11.4, 'red', upper=rect(mx + s * .42 - .13, mx + s * .42 + .13, my - .22, my + .22))
    k.tube([(mx, my, 8.7), (mx, my, 14.5), (mx, my, 19.7)], lambda t: .42 - .2 * t, ['red'], 12 if near else 5)
    for z, w in ((13.2, 1.15), (16.4, 1.05)): k.prism(rect(mx - w * .5, mx + w * .5, my - w * .5, my + w * .5), z, z + .5, 'red', upper=rect(mx - w, mx + w, my - w, my + w), bottom=True, top=False); k.box((mx - w, my - w, z + .5), (mx + w, my + w, z + .62), 'red', skip='z')


def main_group(k):
    k.ground = [[(-60, -60, -.02), (60, -60, -.02), (60, 60, -.02), (-60, 60, -.02)], [(-26, -19.3, 9.6), (17, -19.3, 9.6), (17, -9.05, 9.6), (-26, -9.05, 9.6)]]
    for part in (terrace, front_hall, domed_hall, link, plaza): part(k)


def lingxiao_group(k):
    near = k.near; c = np.array(G['lingxiao']['centre']); F = .9; R = lambda r: ring(c, r, 8, PH); eaves = P['lingxiaoEavesAboveBase']; k.ground = [[(-30, -70, B), (30, -70, B), (30, -33, B), (-30, -33, B)]]

    def facet(r, i): q = R(r); a, b = np.array(q[i]), np.array(q[(i + 1) % 8]); o = (a + b) / 2 - c; return a, b, o / np.linalg.norm(o)
    front = max(range(8), key=lambda i: facet(1, i)[2][1]); k.prism(R(9.6), B - 1.2, B + F, 'plaster', 'block'); k.prism(R(9.72), B + F - .16, B + F + .02, 'grey', bottom=near)
    for i in range(8):
        p, q, _ = facet(9.4, i); m, u = (p + q) / 2, (q - p) / np.linalg.norm(q - p)
        for a, b in ((p, m - u * 1.8), (m + u * 1.8, q)) if i == front else ((p, q),): k.rail([tuple(a), tuple(b)], B + F + .02, 'grey', post='white', bay=2.4)
        if i == front: edge = m[1]
    for i in range(5): k.box((c[0] - 1.8, edge - .1, B - .6), (c[0] + 1.8, edge + .36 * (5 - i), B + F * (i + 1) / 6), 'stone', skip='zy')
    for s in (-1, 1):
        k.lion(c[0] + s * 2.7, edge + 1.3, B, s, tris=(560, 46), colour=(1.05, .96, .88)); a = (c[0] + s * 1.8, edge + 1.9, B); k.rail([(c[0] + s * 1.95, edge - .1, B + F), (c[0] + s * 1.95, edge + 1.9, B + .1)], 0, 'grey', post='white', bay=3, caps=1)
    walls, posts, levels = (6.9, 6.8, 6.5), (8.25, 7.5, 7.2), (F, 6.1, 10.3)
    for f, (w, z) in enumerate(zip(walls, levels)):
        k.prism(R(w), B + z, B + eaves[f] + .3, 'plaster', 'block', top=False); zt = B + eaves[f] - .5
        for i in range(8):
            a, b, o = facet(w, i); d = b - a; at = lambda t: a + d * t; p, q, _ = facet(posts[f], i); lo = B + z; oo = np.array([*o, 0.]); g = o * .03
            if f == 0 and i == front:
                x, y = at(.27), at(.73); k.pic('door', [(*(x + g), lo + .12), (*(y + g), lo + .12), (*(y + g), lo + 3.0), (*(x + g), lo + 3.0)], oo); u = d / np.linalg.norm(d) * .16
                for s, e, z0, z1, dp in ((x - u, x, lo, lo + 3.0, .30), (y, y + u, lo, lo + 3.0, .30), (x - u * 1.6, y + u * 1.6, lo + 3.0, lo + 3.25, .38), (x - u, y + u, lo, lo + .13, .34)): k.slab(s, e, z0, z1, oo, 0, dp, 'stone')
                for s, e in ((.05, .20), (.80, .95)): k.window(at(s), at(e), lo + .8, lo + 2.8, o)
            elif f == 0:
                for s, e in ((.14, .42), (.58, .86)): k.window(at(s), at(e), lo + .75, lo + 2.75, o)
            else: k.window(at(.14), at(.86), lo + .4, lo + 2.6, o, 'shutter', 'window')
            if near: k.slab(a, b, lo, lo + .22, oo, -.03, .06, 'darkstone')
            if f == 0: k.column(*p, lo, zt - .75, 'columnTeal', (260, 26), yaw=math.degrees(math.atan2(p[1] - c[1], p[0] - c[0])) - 90); k.strip('beam', (*p, zt - .75), (*q, zt - .75), .62, oo, 2.2); k.strip('bracket', (*p, zt - .13), (*q, zt - .13), .40, oo, 3.2, lean=.3); k.strip('beam', (*(q - o * .3), zt - .75), (*(p - o * .3), zt - .75), .62, -oo, 3.2, shade=[.6] * 4) if near else None; k.poly('paint', [(*p, zt - .75), (*q, zt - .75), (*(q - o * .3), zt - .75), (*(p - o * .3), zt - .75)], 'darkred', (0, 0, -1), shade=[.7] * 4)
            else: k.tube([(*p, lo), (*p, zt)], .17, ['red'], 8 if near else 4); k.strip('bracket', (*p, zt - .48), (*q, zt - .48), .74, oo, 3.2, lean=.3)
            e, _, _ = facet(8.9, i)
            if near: k.tube([(*e, zt + g) for g in (.15, -.14, -.40, -.66)], [.09, .20, .18, .03], ['darkred', 'gold', 'red'], 4)
        if f < 2:
            n = B + levels[f + 1]; k.roof(R(9.6), R(8.0), B + eaves[f] - .42, n - .12, 'green', .90, grid=(4, 8)); k.prism(R(8.35), n - .2, n, 'white', bottom=True); q = R(8.2); k.rail(q + q[:1], n, bay=2.1)
        else: k.roof(R(9.6), R(.6), B + eaves[2] - .42, B + 17.2, 'green', .98, grid=(6, 8))
    k.tube([(*c, B + g) for g in (16.9, 17.15, 17.35, 17.55, 17.8, 18.05, P['lingxiaoApexAboveBase'] + .45)], [.80, .62, .34, .48, .46, .2, .03], ['greenRidge', 'greenRidge', 'gold'], 10 if near else 4)
    for x in P['sideTowerX']:                                               # six sides assumed
        t = np.array([x, P['sideTowerF']]); Q = lambda r: ring(t, r, 6, 0); k.prism(Q(3.5), B - 1.2, B + .5, 'plaster', 'block'); k.prism(Q(3.6), B + .36, B + .52, 'grey')
        for f, (w, z, e, z2, ro) in enumerate(((2.6, .5, 3.6, 4.35, 4.1), (2.4, 4.3, 6.6, 7.3, 3.8), (2.2, 7.2, 9.0, 11.0, 3.6))):
            k.prism(Q(w), B + z, B + e + .2, 'plaster', 'block', top=False)
            for i in range(6):
                a, b = np.array(Q(w)[i]), np.array(Q(w)[(i + 1) % 6]); o = (a + b) / 2 - t; o /= np.linalg.norm(o); k.window(a + (b - a) * .25, a + (b - a) * .75, B + z + (.7 if f == 0 else .45), B + e - .55, o, deep=.08, sides=False)
                if near: k.strip('bracket', (*(a + o * .04), B + e - .38), (*(b + o * .04), B + e - .38), .5, (*o, 0), 2.4, lean=.25)
            k.roof(Q(ro), Q(w + .1 if f < 2 else .30), B + e - .08, B + z2, 'green', .48, .75, grid=(3, 4), eave=.36)
        k.tube([(*t, B + g) for g in (10.85, 11.1, 11.25, 11.65)], [.38, .22, .28, .03], ['greenRidge', 'gold', 'gold'], 8 if near else 3)


# -------------------------------------------------------------------- grounds: estimated, except the plan lines of the stairs
TILE = json.loads((ROOT / 'public/assets/scenes/liu-qiu/3826-E186000-N2472000.json').read_text(encoding='utf8'))['terrain']['heightsMeters']
def dem(x, f):
    """Scene terrain above the plaza, bilinear (10 m grid, row = north, column = east)."""
    (oe, on), (xe, xn), (fe, fn) = M['frame']['originLocal'], (.7656, -.6434), (.6434, .7656); e, n = (oe + x * xe + f * fe) / 10, (on + x * xn + f * fn) / 10; i, j = int(n), int(e); a, b = n - i, e - j; q = TILE
    return (q[i][j] * (1 - b) + q[i][j + 1] * b) * (1 - a) + (q[i + 1][j] * (1 - b) + q[i + 1][j + 1] * b) * a - M['frame']['plazaHeightM']
ROUTE = {'lower': ((22.7, 13.0), (19.5, -14.5)), 'upper': ((24.8, -19.8), (23.9, -33.7))}                  # osm way 1299511312 and 80635287 in the temple frame
COURT = dict(x=(-22., 25.4), f=(-58.6, -33.2)); YARD = dict(x=(-17.6, 17.6), f=(-19.2, -9.05), h=9.6)


def grounds_group(k):
    near = k.near; g = [round(dem(*ROUTE['lower'][0]), 1), round(dem(*ROUTE['lower'][1]), 1), round(dem(*ROUTE['upper'][0]), 1), B]; FACTS['grounds'] = {'stairHeightsAbovePlazaM': g, 'courtM': B, 'yardM': YARD['h']}

    def wall(a, b, low, high, out, cap=True, deep=.45):
        """Retaining wall from a to b; `low`/`high` are functions of the parameter t; weathered face, coping, back face hidden in the slope."""
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); n = max(1, math.ceil(L / (5. if near else 14))); o = np.array([*out, 0.])
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n; p, q = v3(a + (b - a) * t0), v3(a + (b - a) * t1); k.poly('block', [p + Z3 * low(t0), q + Z3 * low(t1), q + Z3 * high(t1), p + Z3 * high(t0)], 'plaster', o, shade=[.84, .84, 1, 1])
            if cap: k.slab(p + Z3 * high(t0), q + Z3 * high(t1), -.02, .16, o, -deep, .10, 'grey', ends=i in (0, n - 1), back=True)
            if near and high(t0) - low(t0) > 2.5 and i: u = (q - p) / np.linalg.norm(q - p) * .28; zt = high(t0) - .35; k.poly('block', [p - u + o * .55 + Z3 * low(t0), p + u + o * .55 + Z3 * low(t0), p + u + o * .16 + Z3 * zt, p - u + o * .16 + Z3 * zt], 'plaster', o); [k.poly('block', [p + s * u + Z3 * low(t0), p + s * u + o * .55 + Z3 * low(t0), p + s * u + o * .16 + Z3 * zt, p + s * u + Z3 * zt], 'plaster', s * u) for s in (-1, 1)]; k.poly('paint', [p - u + Z3 * zt, p + u + Z3 * zt, p + u + o * .16 + Z3 * zt, p - u + o * .16 + Z3 * zt], 'grey', Z3)

    def stairs(a, b, z0, z1, half=1.2, landing=2.):
        """Flight with two landings on the mapped line, cheek walls and red rails."""
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); u = (b - a) / L; s = np.array([-u[1], u[0]]); flights = 3; run = (L - landing * (flights - 1)) / flights; rise = (z1 - z0) / flights; n = max(3, round(rise / .165)) if near else 5
        P3 = lambda d, w, z: np.array([*(a + u * d + s * w), z])
        for f in range(flights):
            d0, h0 = f * (run + landing), z0 + f * rise; dd, dz = run / n, rise / n
            for i in range(n):
                d, z = d0 + i * dd, h0 + i * dz; k.poly('paint', [P3(d, -half, z), P3(d, half, z), P3(d, half, z + dz), P3(d, -half, z + dz)], 'stone', (*-u, 0), shade=[.8] * 4); k.poly('paint', [P3(d, -half, z + dz), P3(d, half, z + dz), P3(d + dd, half, z + dz), P3(d + dd, -half, z + dz)], 'grey', Z3)
            if f < flights - 1: k.poly('pave', [P3(d0 + run, -half, h0 + rise), P3(d0 + run, half, h0 + rise), P3(d0 + run + landing, half, h0 + rise), P3(d0 + run + landing, -half, h0 + rise)], 'one', Z3)
            for e in (-1, 1):
                for x0, x1, y0, y1 in ((d0, d0 + run, h0, h0 + rise),) + (((d0 + run, d0 + run + landing, h0 + rise, h0 + rise),) if f < flights - 1 else ()):
                    lo0, lo1 = (min(y, dem(*(a + u * x + s * e * half))) - 1.2 for x, y in ((x0, y0), (x1, y1))); p, q = P3(x0, e * (half + .24), 0), P3(x1, e * (half + .24), 0); o = np.array([*(s * e), 0]); r0, r1 = y0 + .38, y1 + .38
                    k.poly('block', [p + Z3 * lo0, q + Z3 * lo1, q + Z3 * r1, p + Z3 * r0], 'plaster', o); p2, q2 = p - o * .24, q - o * .24; k.poly('paint', [p2 + Z3 * y0, q2 + Z3 * y1, q2 + Z3 * r1, p2 + Z3 * r0], 'grey', -o); k.poly('paint', [p + Z3 * r0, q + Z3 * r1, q2 + Z3 * r1, p2 + Z3 * r0], 'grey', Z3)
                    if near: m = max(1, round(np.linalg.norm(q - p) / 2.4)); c0, c1 = p - o * .12 + Z3 * r0, q - o * .12 + Z3 * r1; [k.pic('grille', [c0 + (c1 - c0) * i / m, c0 + (c1 - c0) * (i + 1) / m, c0 + (c1 - c0) * (i + 1) / m + Z3 * .78, c0 + (c1 - c0) * i / m + Z3 * .78], o) for i in range(m)]
        for d, z in ((-1.2, z0), (L, z1)): k.poly('pave', [P3(d, -half - .24, z), P3(d, half + .24, z), P3(d + 1.2, half + .24, z), P3(d + 1.2, -half - .24, z)], 'one', Z3); [k.poly('block', [P3(d, e * (half + .24), z - 1.6), P3(d + 1.2, e * (half + .24), z - 1.6), P3(d + 1.2, e * (half + .24), z), P3(d, e * (half + .24), z)], 'plaster', (*(s * e), 0)) for e in (-1, 1)]
        k.poly('block', [P3(-1.2, -half - .24, z0 - 1.6), P3(-1.2, half + .24, z0 - 1.6), P3(-1.2, half + .24, z0), P3(-1.2, -half - .24, z0)], 'plaster', (*-u, 0))
    stairs(*ROUTE['lower'], g[0], g[1]); stairs(*ROUTE['upper'], g[2], g[3])
    # Lingxiao court: paving, front wall above the link, side and rear walls where the hillside is higher
    (x0, x1), (f0, f1) = COURT['x'], COURT['f']; sx = ROUTE['upper'][1][0]; k.poly('pave', [(x0, f0, B - .02), (x1, f0, B - .02), (x1, f1, B - .02), (x0, f1, B - .02)], 'one', Z3); e0, e1 = sx - 1.5, sx + 1.5
    wall((x0, f1), (e0, f1), lambda t: (14.5 if x0 + (e0 - x0) * t < 16 else dem(x0 + (e0 - x0) * t, f1) - 1.5), lambda t: B, (0, 1)); k.rail([(x0, f1 - .18), (e0, f1 - .18)], B + .14, 'grey', post='white', bay=2.6, caps=1)
    side = lambda x: (lambda t: max(B, dem(x, f1 + (f0 - f1) * t) + .25))
    for x, s in ((x0, 1), (x1, -1)): wall((x, f1), (x, f0), lambda t: B - .1, side(x), (s, 0), deep=.4); n = 6 if near else 2; ts = np.linspace(0, 1, n + 1); X0 = x - s * .4; [k.poly('block', [(X0, f1 + (f0 - f1) * a, dem(x, f1 + (f0 - f1) * a) - 2), (X0, f1 + (f0 - f1) * b, dem(x, f1 + (f0 - f1) * b) - 2), (X0, f1 + (f0 - f1) * b, side(x)(b)), (X0, f1 + (f0 - f1) * a, side(x)(a))], 'plaster', (-s, 0, 0)) for a, b in zip(ts, ts[1:])]
    wall((x0, f0), (x1, f0), lambda t: B - .1, lambda t: max(B, dem(x0 + (x1 - x0) * t, f0) + .25), (0, 1))
    # yard between the domed hall and the link
    (x0, x1), (f0, f1) = YARD['x'], YARD['f']; h = YARD['h']; k.poly('pave', [(x0, f0, h), (x1, f0, h), (x1, f1, h), (x0, f1, h)], 'one', Z3)
    for x, s in ((x0, 1), (x1, -1)): wall((x, f1), (x, f0), lambda t: h - .1, lambda t: dem(x, f1 + (f0 - f1) * t) + .25, (s, 0))
    k.ground = []


reset(); ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['.data/phase04f/parts.npz']; Kit.parts, Kit.low = dict(np.load(ROOT / ARGS[0])), dict(np.load(ROOT / ARGS[0].replace('.npz', '_low.npz'))); NEAR, FAR = materials(); FACTS = {}
report = {'blender': bpy.app.version_string, 'assets': {}}
for name, fn in (('main', main_group), ('lingxiao', lingxiao_group), ('grounds', grounds_group)):
    if len(ARGS) > 1 and name not in ARGS[1:]: report['assets'][f'p04f-lingshan-{name}'] = json.loads((ART / 'build-lingshan.json').read_text())['assets'][f'p04f-lingshan-{name}']; continue
    entry, centre = {'files': {}}, None
    for lod in (0, 1):
        k = Kit(lod); fn(k); pts = np.concatenate([np.array(v[0]) for v in k.m.values()] + [s[0] for s in k.sm]); mn, mx = pts.min(0), pts.max(0)
        if centre is None:
            centre = np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]]); entry['originInFrame'] = [round(float(v), 3) for v in centre]; entry['boundsM'] = [round(float(v), 3) for v in (mx[0] - mn[0], mx[2] - mn[2], mx[1] - mn[1])]
        obs = k.objects(f'{name}-lod{lod}', FAR if lod else {**NEAR, 'parts': NEAR['parts-small' if name == 'lingxiao' else 'parts']}, centre); entry['files'][f'lod{lod}'] = {**export(ROOT / f'data-src/phase04f/models/p04f-lingshan-{name}-lod{lod}.glb', obs, 'AUTO'), 'draws': len(obs)}
        print(name, lod, {o.name.split('-')[-1]: len(o.data.loop_triangles) for o in obs}, 'sculpt', sum(len(s[1]) for s in k.sm), entry['files'][f'lod{lod}']['bytes'])
    report['assets'][f'p04f-lingshan-{name}'] = {**entry, **FACTS.get(name, {})}
(ART / 'build-lingshan.json').write_text(json.dumps(report, indent=1) + '\n', encoding='utf8', newline='\n')
