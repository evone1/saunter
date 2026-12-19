"""Phase 04F-2: Lingshan Temple GLBs. Parametric geometry from footprints and photo measures; no photo pixels enter the model.

  blender --background --factory-startup --python-exit-code 2 --python scripts/phase04f/build_lingshan.py

Blender axes = temple frame: X along the facade, Y outward on the axis (glTF -Z, bearing 40.04), Z above the plaza.
Two assets: `main` (stairs, terrace, front hall, domed hall, link, plaza structures) and `lingxiao` (octagonal hall, two towers).
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from blender_common import ROOT, ART, reset, export
from lingshan_kit import Kit, material, rect, ring, TAU
M = json.loads((ROOT / 'data-src/phase04f/landmarks/lingshan-temple.measures.json').read_text(encoding='utf8')); G, P = M['gis'], M['photo']
PH = math.pi / 8; X = P['camera']['x']; T, H = P['terraceH'], P['hallFloorH']; LOW = -1.


def terrace(k):
    sx0, sx1 = G['stairNotch']['x']; s0, s1 = G['stairNotch']['f']; sc, half = (sx0 + sx1) / 2, 3.45; near = k.lod == 0; b1 = G['mainHall']['f'][1]
    k.box((-14.5, b1, LOW), (10.9, 16.3, T), 'plaster', 'plaster', skip='zy'); k.box((-9.6, 16.3, LOW), (6.3, s0, T), 'plaster', 'plaster', skip='zy')
    for a, b in (((-14.5, 16.3), (-9.6, 16.3)), ((6.3, 16.3), (10.9, 16.3)), ((-9.6, s0), (sc - half - .4, s0)), ((sc + half + .4, s0), (6.3, s0))):
        k.box((a[0], a[1] - .06, T - .28), (b[0], a[1] + .1, T + .01), 'grey', skip='zy'); k.rail([a, b], T)
    for x in (-9.6, 6.3): k.rail([(x, 16.3), (x, s0)], T)
    for x in (-14.5, 10.9): k.rail([(x, b1), (x, 16.3)], T)
    for x, y in ((-8.2, s0), (4.8, s0), (-12.2, 16.3), (8.7, 16.3)): k.window((x - .8, y), (x + .8, y), 1.7, 2.8, (0, 1), 'yellow', 'glass', 1)
    n = 26 if near else 9; dy, dz = (s1 - s0) / n, T / n
    for i in range(n):
        y, z = s1 - dy * i, dz * i; k.poly('paint', [(sc - half, y, z), (sc + half, y, z), (sc + half, y, z + dz), (sc - half, y, z + dz)], 'grey', (0, 1, 0), shade=[.62] * 4); k.poly('paint', [(sc - half, y, z + dz), (sc + half, y, z + dz), (sc + half, y - dy, z + dz), (sc - half, y - dy, z + dz)], 'grey', (0, 0, 1), shade=[1.08] * 4)
    for s in (-1, 1):
        a, b = sc + s * half, sc + s * (half + .4); side = lambda x: [(x, s1 + .15, 0), (x, s0, 0), (x, s0, T + .1), (x, s1 + .15, .25)]
        k.poly('plaster', side(b), 'plaster', (s, 0, 0)); k.poly('paint', side(a), 'plaster', (-s, 0, 0)); k.poly('paint', [(a, s1 + .15, .25), (b, s1 + .15, .25), (b, s0, T + .1), (a, s0, T + .1)], 'grey', (0, .6, 1)); k.poly('paint', [(a, s1 + .15, 0), (b, s1 + .15, 0), (b, s1 + .15, .25), (a, s1 + .15, .25)], 'grey', (0, 1, 0))
        m = (a + b) / 2; k.rail([(m, s1 + (s0 - s1) * i / 5, .25 + (T - .15) * i / 5) for i in range(6)], 0, bay=9); k.lion(sc + s * 4.1, s1 + 1.2, 0)
        k.tube([(sc + s * 5.0, s0 - .5, T), (sc + s * 5.0, s0 - .5, T + 5.0), (sc + s * 4.9, s0 - .2, T + 5.5), (sc + s * 4.7, s0 + .5, T + 5.7)], .06, ['red'], 5 if near else 3)


def front_hall(k):
    near = k.lod == 0; hw = P['hallWidth'] / 2; b1 = G['mainHall']['f'][1]; f1, fw, top, beam = P['hallFrontF'], 10.9, 9.65, P['beamBottomH']; L = 2 * hw
    k.box((X - hw, b1, T), (X + hw, f1, H), 'stone', skip='zy')
    for i in range(4 if near else 2): q = 4 if near else 2; k.box((X - hw + .4, f1, T), (X + hw - .4, f1 + 1.28 * (q - i) / q, T + (H - T) * (i + 1) / (q + 1)), 'stone', skip='zy')
    for s in (-1, 1): k.box((X + s * (hw - .28) - .28, b1, H), (X + s * (hw - .28) + .28, f1 - .1, top), 'granite', skip='zZy', shade=(1.1, .8))
    doors = [(-3.9, 1.5, 2.9), (0, 1.95, 3.05), (3.9, 1.5, 2.9)]; cuts = sorted([X - hw + .5, X + hw - .5] + [X + c + s * w / 2 for c, w, _ in doors for s in (-1, 1)])
    for i in range(0, len(cuts), 2): k.poly('paint', [(cuts[i], fw, H), (cuts[i + 1], fw, H), (cuts[i + 1], fw, top), (cuts[i], fw, top)], 'granite', (0, 1, 0), shade=[1.1, 1.1, .7, .7])
    for c, w, h in doors:
        a, b = X + c - w / 2, X + c + w / 2; k.poly('paint', [(a, fw, H + h), (b, fw, H + h), (b, fw, top), (a, fw, top)], 'granite', (0, 1, 0), shade=[.85, .85, .7, .7]); k.poly('paint', [(a, fw - .5, H), (b, fw - .5, H), (b, fw - .5, H + h), (a, fw - .5, H + h)], 'darkred', (0, 1, 0), shade=[.6, .6, .35, .35])
        for s in (a, b): k.box((s - .13, fw, H), (s + .13, fw + .1, H + h + .15), 'stone', skip='zy')
        k.box((a - .15, fw, H + h), (b + .15, fw + .13, H + h + .22), 'stone', skip='y')
        if near:
            k.poly('paint', [(a, fw - .5, H + h), (b, fw - .5, H + h), (b, fw, H + h), (a, fw, H + h)], 'dark', (0, 0, -1)); k.box((a + .1, fw + .02, H + h + .4), (b - .1, fw + .1, H + h + .95), 'gold', skip='y')
            for s in (a + .04, b - .04): k.box((s - .04, fw - .5, H), (s + .04, fw - .02, H + h), 'red', skip='zZy')
    if near:
        for c in (-1.95, 1.95, -5.35, 5.35): k.poly('paint', [(X + c - .42, fw + .03, H + .7), (X + c + .42, fw + .03, H + .7), (X + c + .42, fw + .03, H + 2.8), (X + c - .42, fw + .03, H + 2.8)], 'darkstone', (0, 1, 0), shade=[1.25] * 4)
    for s in (-1, 1): k.column(X + s * P['columnSpacing'] / 2, f1 - .5, H, beam, .27)
    k.poly('beam', [(X - hw, f1 - .2, beam), (X + hw, f1 - .2, beam), (X + hw, f1 - .2, top), (X - hw, f1 - .2, top)], 'white', (0, 1, 0), uv=[(0, 0), (L / 1.6, 0), (L / 1.6, 1), (0, 1)])
    k.poly('paint', [(X - hw, f1 - .8, beam), (X + hw, f1 - .8, beam), (X + hw, f1 - .2, beam), (X - hw, f1 - .2, beam)], 'darkred', (0, 0, -1)); k.poly('paint', [(X - hw, f1 - .8, beam), (X + hw, f1 - .8, beam), (X + hw, f1 - .8, top), (X - hw, f1 - .8, top)], 'darkred', (0, -1, 0), shade=[.5] * 4)
    if near:
        for i in range(17): x = X - hw + .4 + i * (L - .8) / 16; k.box((x - .12, f1 - .2, top - .28), (x + .12, f1 + .25, top - .02), ['gold', 'red'][i % 2], skip='yZ')
    # three stacked roofs with glazed ridge ornaments
    cy = 11.2; e0, e1, e2 = (w / 2 for w in P['eaveWidth']); h0, h1, h2 = P['eaveH']
    k.roof(rect(X - e0, X + e0, 8.2, 14.5), rect(X - 5.9, X + 5.9, 9.7, 12.8), h0 - .35, 10.85, 'orange', .55, 'orangeRidge'); k.box((X - 5.9, 9.7, 10.6), (X + 5.9, 12.8, 11.15), 'blue', skip='zZ')
    k.roof(rect(X - e1, X + e1, 8.9, 13.7), rect(X - 3.5, X + 3.5, 10.2, 12.4), h1 - .2, 11.85, 'orange', .5, 'orangeRidge'); k.box((X - 3.5, 10.2, 11.7), (X + 3.5, 12.4, 12.2), 'teal', skip='zZ')
    k.roof(rect(X - e2, X + e2, 9.7, 13.0), rect(X - 3.0, X + 3.0, cy - .06, cy + .06), h2 - .35, 12.95, 'orange', .45, 'orangeRidge'); k.box((X - 3.1, cy - .16, 12.85), (X + 3.1, cy + .16, P['ridgeH'] - .1), 'teal', skip='z')
    for s in (-1, 1):
        k.tube([(X + s * 2.9, cy, 13.15), (X + s * 3.5, cy, 13.25), (X + s * 3.95, cy, 13.6), (X + s * 4.15, cy, 14.0)], lambda t: .15 - .11 * t, ['orangeRidge'], 4); k.dragon((X + s * 2.7, cy, 13.2), (X + s * .75, cy, 13.2), .62)
        for x, y, z in ((7.6, 14.0, 10.1), (6.2, 13.3, 11.45), (3.8, 12.7, 12.45)): k.dragon((X + s * (x - 1.8), y - .6, z - .15), (X + s * (x + .1), y, z), .6, .12)
        for x, y, z in ((6.6, 13.6, 10.35), (5.2, 13.0, 11.55), (2.9, 12.4, 12.5), (1.7, cy, 13.2)): k.cluster((X + s * x, y, z), 16, .55, .75)
    for w, y, z, n in ((5.7, 12.85, 10.82, 95), (3.4, 12.45, 11.85, 60), (2.9, cy, 13.2, 45)): k.cluster((X, y, z), n, w, .34, True)
    for i in (-1, 0, 1): k.tube([(X + i * .28, cy, 13.2), (X + i * .28, cy, 13.75 + .12 * (i == 0))], .11, [['gold', 'red', 'blue'][i + 1]], 5 if near else 3)


def domed_hall(k):
    near = k.lod == 0; (x0, x1), (b0, b1) = G['mainHall']['x'], G['mainHall']['f']; W, R = 9.2, P['hallRoofH']
    k.box((x0, 5.6, LOW), (x1, b1, W), 'plaster', 'plaster', skip='zy'); k.box((x0, b0, LOW), (x1, 5.6, R), 'plaster', 'plaster', skip='zZ'); k.box((x0 - .25, 5.5, W - .35), (x1 + .25, b1 + .25, W + .02), 'grey', skip='y')
    for a, b in ((x0, X - 6.6), (X + 6.6, x1)): k.rail([(a, b1), (b, b1)], W, 'stone')
    for x in (x0, x1): k.rail([(x, 5.6), (x, b1)], W, 'stone')
    k.box((x0 - .3, b0 - .3, R - .32), (x1 + .3, 5.9, R), 'stone', skip='Z'); k.poly('paint', [(x0 - .3, b0 - .3, R), (x1 + .3, b0 - .3, R), (x1 + .3, 5.9, R), (x0 - .3, 5.9, R)], 'white', (0, 0, 1), shade=[.95] * 4)
    for lo, hi in (((x0 - .3, b0 - .3), (x1 + .3, b0)), ((x0 - .3, 5.6), (x1 + .3, 5.9)), ((x0 - .3, b0), (x0, 5.6)), ((x1, b0), (x1 + .3, 5.6)), ((x0, -7.6), (x1, -7.3)), ((x0, 3.7), (x1, 4.0)), ((-10.2, b0), (-9.9, 5.6)), ((8.7, b0), (9.0, 5.6))): k.box((*lo, R - .02), (*hi, R + (.3 if hi[0] - lo[0] > 1 else .315)), 'yellow', skip='z')
    for s in (-1, 1):                                                       # chamfered openings beside the front hall
        x, w, z = X + s * 9.1, 1.35, H - .9; k.poly('paint', [(x - w, b1 + .02, z), (x + w, b1 + .02, z), (x + w, b1 + .02, z + 2.0), (x + w - .55, b1 + .02, z + 2.75), (x - w + .55, b1 + .02, z + 2.75), (x - w, b1 + .02, z + 2.0)], 'dark', (0, 1, 0), shade=[1.2, 1.2, .9, .8, .8, .9]); k.box((x - 1.0, b1, z + 3.1), (x + 1.0, b1 + .08, z + 3.6), 'stone', skip='zy')
    for s, x in ((-1, x0), (1, x1)):
        for y in (-6.5, -2.2, 2.1): k.window((x, y - 1.0), (x, y + 1.0), 6.6, 8.4, (s, 0))
    c = np.array([-.6, -1.2]); drum = ring(c, 5.4, 8, PH); z1 = R + P['domeDrumH'] - .1; k.prism(drum, R, z1, 'grey', top=False); eave = ring(c, 6.35, 8, PH); k.prism(eave, z1, z1 + .45, 'stone', bottom=True)
    if near:
        for i in range(8):
            a, b = np.array(drum[i]), np.array(drum[(i + 1) % 8]); o = (a + b) / 2 - c; o /= np.linalg.norm(o); u = (b - a) / np.linalg.norm(b - a) * .42
            for t in (.22, .5, .78): q = a + (b - a) * t + o * .03; k.poly('paint', [(*(q - u), R + .45), (*(q + u), R + .45), (*(q + u), R + 1.75), (*(q + u * .7), R + 2.15), (*q, R + 2.32), (*(q - u * .7), R + 2.15), (*(q - u), R + 1.75)], 'window', (*o, 0))
            a, b = np.array(eave[i]), np.array(eave[(i + 1) % 8]); u = b - a
            for j in range(9): p, q = a + u * (j + .2) / 9 + o * .02, a + u * (j + .8) / 9 + o * .02; k.poly('paint', [(*p, z1 + .1), (*q, z1 + .1), (*q, z1 + .36), (*p, z1 + .36)], 'white', (*o, 0), shade=[.8] * 4)
    r, h, zb = P['domeDiameter'] / 2, P['domeH'], z1 + .45; nu, nv = (48, 7) if near else (12, 3); centre = np.array([*c, zb - 1])
    D = lambda i, j, g=0: (c[0] + (r + g) * math.cos(TAU * i / nu) * math.cos(j / nv * math.pi / 2), c[1] + (r + g) * math.sin(TAU * i / nu) * math.cos(j / nv * math.pi / 2), zb + (h + g) * math.sin(j / nv * math.pi / 2))
    for i in range(nu):
        for j in range(nv):
            q = [D(i, j), D(i + 1, j), D(i + 1, j + 1), D(i, j + 1)][:4 if j < nv - 1 else 3]; k.poly('paint', q, 'dome', np.mean(q, 0) - centre, shade=[.88 + .16 * j / nv] * len(q))
            if near and i % 2 == 0: q = [D(i - .18, j, .07), D(i + .18, j, .07), D(i + .18, j + 1, .07), D(i - .18, j + 1, .07)][:4 if j < nv - 1 else 3]; k.poly('paint', q, 'yellow', np.mean(q, 0) - centre)
    t = zb + h; k.tube([(*c, t + g) for g in (-.1, .25, .6, 1.0, 1.4, 1.9)], [.95, .8, .62, .28, .42, .3], ['red'], 10 if near else 5)


def link(k):
    """Mostly unseen: plain volumes on the footprint, recorded as estimated."""
    (l0, l1), (g0, g1) = G['link']['x'], G['link']['f']; (bx0, bx1), (by0, by1) = G['link']['bump']['x'], G['link']['bump']['f']
    for lo, hi in (((l0, g0, 3), (l1, g1, 17.4)), ((bx0, by0, 3), (bx1, by1, 14.0)), ((l0, g0 + .4, 17.4), (-17.5, g1 - .4, 21.4))):
        k.box(lo, hi, 'plaster', 'plaster', skip='z'); k.box((lo[0] - .2, lo[1] - .2, hi[2] - .25), (hi[0] + .2, hi[1] + .2, hi[2] + .03), 'roofgrey')
    k.rail([(-17.5, g1), (l1, g1), (l1, g0)], 17.43, 'stone'); k.rail([(bx0, by0), (bx0, by1), (bx1, by1), (bx1, by0)], 14.03, 'stone')
    for x in (-24.5, -22, -19.5): k.window((x - .9, g1 - .4), (x + .9, g1 - .4), 18.7, 20.3, (0, 1), 'white', 'turquoise', 1)
    for x in (-13, -10.5, 8, 11.5): k.window((x - .9, g1), (x + .9, g1), 14.7, 16.3, (0, 1), 'white', 'glass', 1)


def plaza(k):
    near = k.lod == 0; bx, by = 10.7, 19.8; k.box((bx - 2.7, by - 2.1, LOW), (bx + 2.7, by + 2.1, 3.3), 'grey', 'plaster', skip='z')
    for i, (a, b, z, z1) in enumerate(((3.8, 3.1, 3.2, 4.2), (3.3, 2.6, 5.0, 5.9), (2.75, 2.1, 6.5, 7.6))):
        ia, ib = (a - 1.35, b - 1.35) if i < 2 else (1.6, .06); k.roof(rect(bx - a, bx + a, by - b, by + b), rect(bx - ia, bx + ia, by - ib, by + ib), z, z1, 'orange', .35, 'orangeRidge')
        if i < 2: k.box((bx - ia, by - ib, z1 - .2), (bx + ia, by + ib, [5.1, 6.6][i]), 'plaster', skip='zZ')
    k.box((bx - 1.7, by - .12, 7.5), (bx + 1.7, by + .12, 7.8), 'orangeRidge', skip='z'); k.tube([(bx - .3 + .45 * math.cos(t * 13), by + .45 * math.sin(t * 13), 7.7 + 2.5 * t) for t in np.linspace(0, 1, 24 if near else 7)], lambda t: .24 - .12 * t, ['green', 'gold', 'red', 'orange'], 5 if near else 3); k.cluster((bx, by, 7.8), 20, 1.2, .5)
    m = (-16.0, 21.0)
    for r0, z0, z1, rr in ((3.9, LOW, 4.2, 3.65), (2.8, 4.2, 7.4, 2.6), (2.0, 7.4, 8.7, 0)):
        k.prism(ring(m, r0, 8, PH), z0, z1, 'grey', 'plaster', upper=ring(m, r0 * .97, 8, PH)); k.prism(ring(m, r0 * 1.03, 8, PH), z1 - .25, z1 + .01, 'stone', bottom=True)
        if rr: q = ring(m, rr, 8, PH); k.rail(q + q[:1], z1, 'stone')
    mx, my = m[0] + 1.0, m[1]; k.box((mx - .75, my - .6, 8.7), (mx + .75, my + .6, 9.2), 'red', skip='z')
    for s in (-1, 1): k.box((mx + s * .5 - .15, my - .25, 9.2), (mx + s * .5 + .15, my + .25, 11.3), 'red', skip='z')
    k.tube([(mx, my, 8.7), (mx, my, 14.5), (mx, my, 19.7)], lambda t: .42 - .2 * t, ['red'], 10 if near else 5)
    for z, w in ((13.2, 1.15), (16.4, 1.05)): k.prism(rect(mx - w * .6, mx + w * .6, my - w * .6, my + w * .6), z, z + .55, 'red', upper=rect(mx - w, mx + w, my - w, my + w), bottom=True)


def main_group(k):
    for part in (terrace, front_hall, domed_hall, link, plaza): part(k)


def lingxiao_group(k):
    near = k.lod == 0; B = P['lingxiaoBaseH']; c = np.array(G['lingxiao']['centre']); F = .9; R = lambda r: ring(c, r, 8, PH); eaves = P['lingxiaoEavesAboveBase']

    def facet(r, i): q = R(r); a, b = np.array(q[i]), np.array(q[(i + 1) % 8]); o = (a + b) / 2 - c; return a, b, o / np.linalg.norm(o)
    front = max(range(8), key=lambda i: facet(1, i)[2][1]); k.prism(R(9.6), B - 6, B + F, 'grey', 'plaster')
    for i in range(8):
        p, q, _ = facet(9.4, i); m, u = (p + q) / 2, (q - p) / np.linalg.norm(q - p)
        for a, b in ((p, m - u * 1.8), (m + u * 1.8, q)) if i == front else ((p, q),): k.rail([tuple(a), tuple(b)], B + F, 'stone')
        if i == front: edge = m[1]
    for i in range(5): k.box((c[0] - 1.8, edge - .1, B - .6), (c[0] + 1.8, edge + .36 * (5 - i), B + F * (i + 1) / 6), 'stone', skip='zy')
    for s in (-1, 1): k.lion(c[0] + s * 2.7, edge + 1.3, B)
    walls, posts, levels = (6.9, 6.8, 6.5), (8.25, 7.5, 7.2), (F, 6.1, 10.3)
    for f, (w, z) in enumerate(zip(walls, levels)):
        k.prism(R(w), B + z, B + eaves[f] + .3, 'grey', 'plaster', top=False); zt = B + eaves[f] - .5
        for i in range(8):
            a, b, o = facet(w, i); d = b - a; at = lambda t: tuple(a + d * t); p, q, _ = facet(posts[f], i); lo = B + z
            if f == 0 and i == front:
                g = o * .03; k.poly('paint', [(*(a + d * .28 + g), lo), (*(a + d * .72 + g), lo), (*(a + d * .72 + g), lo + 2.9), (*(a + d * .28 + g), lo + 2.9)], 'dark', (*o, 0))
                for s, e in ((.04, .2), (.8, .96)): k.window(at(s), at(e), lo + .8, lo + 2.8, o, bars=0)
            elif f == 0:
                for s, e in ((.14, .42), (.58, .86)): k.window(at(s), at(e), lo + .75, lo + 2.75, o)
            else: k.window(at(.14), at(.86), lo + .4, lo + 2.6, o, 'dark', 'window', 3)
            if f == 0: k.column(*p, lo, zt - .75, .26, low='granite', high='teal'); k.poly('beam', [(*p, zt - .75), (*q, zt - .75), (*q, zt + .1), (*p, zt + .1)], 'white', (*o, 0), uv=[(0, 0), (4, 0), (4, 1), (0, 1)])
            else: k.prism(ring(tuple(p), .2, 8 if near else 4), lo, zt, 'red', top=False); k.poly('beam', [(*p, zt - .55), (*q, zt - .55), (*q, zt + .2), (*p, zt + .2)], 'bracket', (*o, 0), uv=[(0, 0), (4, 0), (4, 1), (0, 1)])
            e, _, _ = facet(8.9, i); k.tube([(*e, zt + g) for g in (.15, -.15, -.5, -.75)], [.1, .2, .16, .04], ['darkred', 'gold', 'gold'], 6 if near else 3)
            if near:
                for j in range(7): g = p + (q - p) * (j + .5) / 7; k.box((g[0] - .11, g[1] - .11, zt + .02), (g[0] + .11, g[1] + .11, zt + .28), ['gold', 'teal'][j % 2], skip='zZ')
        if f < 2:
            n = B + levels[f + 1]; k.roof(R(9.6), R(8.0), B + eaves[f] - .3, n - .12, 'green', .8); k.prism(R(8.35), n - .2, n, 'white', bottom=True); q = R(8.2); k.rail(q + q[:1], n, bay=1.5)
        else: k.roof(R(9.6), R(.7), B + eaves[2] - .3, B + 17.2, 'green', .85)
    k.tube([(*c, B + g) for g in (17.0, 17.4, 17.7, P['lingxiaoApexAboveBase'] + .3)], [.75, .4, .5, .06], ['greenRidge', 'gold'], 8 if near else 4)
    for x in P['sideTowerX']:                                               # six sides assumed
        t = np.array([x, P['sideTowerF']]); Q = lambda r: ring(t, r, 6, 0); k.prism(Q(3.5), B - 6, B + .5, 'grey', 'plaster')
        for f, (w, z, e, z2, ro) in enumerate(((2.6, .5, 3.6, 4.35, 4.1), (2.4, 4.3, 6.6, 7.3, 3.8), (2.2, 7.2, 9.0, 11.0, 3.6))):
            k.prism(Q(w), B + z, B + e + .2, 'grey', 'plaster', top=False)
            for i in range(6): a, b = np.array(Q(w)[i]), np.array(Q(w)[(i + 1) % 6]); o = (a + b) / 2 - t; k.window(tuple(a + (b - a) * .25), tuple(a + (b - a) * .75), B + z + (.7 if f == 0 else .45), B + e - .55, o, bars=1)
            k.roof(Q(ro), Q(w + .1 if f < 2 else .35), B + e, B + z2, 'green', .4)
        k.tube([(*t, B + g) for g in (10.9, 11.15, 11.6)], [.35, .26, .04], ['gold'], 6 if near else 3)


reset(); TEX = 'data-src/phase04f/textures/'
MATS = {'paint': material('paint'), 'plaster': material('plaster', TEX + 'plaster-neutral.png', .92), 'tile': material('tile', TEX + 'roof-tile-neutral.png', .72), 'beam': material('beam', TEX + 'painted-beam.png', .8)}
report = {'blender': bpy.app.version_string, 'assets': {}}
for name, fn in (('main', main_group), ('lingxiao', lingxiao_group)):
    entry, centre = {'files': {}}, None
    for lod in (0, 1):
        k = Kit(lod); fn(k); pts = np.concatenate([np.array(v[0]) for v in k.m.values()]); mn, mx = pts.min(0), pts.max(0)
        if centre is None:
            centre = np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]]); entry['originInFrame'] = [round(float(v), 3) for v in centre]; entry['boundsM'] = [round(float(v), 3) for v in (mx[0] - mn[0], mx[2] - mn[2], mx[1] - mn[1])]
        for v in k.m.values(): v[0][:] = [p - centre for p in v[0]]
        obs = k.objects(f'{name}-lod{lod}', MATS); entry['files'][f'lod{lod}'] = {**export(ROOT / f'data-src/phase04f/models/p04f-lingshan-{name}-lod{lod}.glb', obs), 'draws': len(obs)}
    report['assets'][f'p04f-lingshan-{name}'] = entry
(ART / 'build-lingshan.json').write_text(json.dumps(report, indent=1) + '\n', encoding='utf8', newline='\n'); print('REPORT', json.dumps(report))
