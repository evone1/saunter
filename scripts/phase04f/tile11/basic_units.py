"""Phase 04F tile 11, level C: estimated basic buildings for POIs without a usable photo. Owner: Claude Code (shared tool).

  blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/basic_units.py -- <unit> [<unit> ...]

Reads `basic` from each unit.json (written by basic-specs.mjs). Nothing here shows a real facade: only outline and position
come from GIS. Signs stay blank.
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from unit_kit import *
C.update({k: lin(v) for k, v in dict(paleyellow='#f2dfa6', palegrey='#d5d3cb', palepink='#ecc9bd', paleblue='#c6d9dd', offwhite='#f4efe4', beige='#dcc9a8', awningblue='#4f83a8', awninggreen='#5f9479', awningred='#c4665a', awningsand='#d9b877', glass='#5f7f88', glassdark='#3d4c52', shutter='#b9b7ae', sign='#f0e6cf', signframe='#8a7a66', timber='#a9794f', leaf='#6f9a5c', pot='#b8735a', ac='#e4e2da', tank='#c3c9ca').items()})


class Wall:
    """Coordinates on one outer wall: u along the wall from its first corner, z up, d outwards."""
    def __init__(self, k, a, b):
        self.k, self.a, self.b = k, np.array(a, float), np.array(b, float); self.L = float(np.linalg.norm(self.b - self.a)); self.t = (self.b - self.a) / (self.L or 1); self.o = np.array([self.t[1], -self.t[0]]); self.n = (*self.o, 0)

    def p(self, u, z, d=0.): return (*(self.a + self.t * u + self.o * d), z)

    def quad(self, u0, u1, z0, z1, colour, d=0., shade=None, mat='paint'): self.k.poly(mat, [self.p(u0, z0, d), self.p(u1, z0, d), self.p(u1, z1, d), self.p(u0, z1, d)], colour, self.n, shade=shade)

    def board(self, u0, u1, z0, z1, d0, d1, colour, ends=True): self.k.slab(self.p(u0, 0)[:2], self.p(u1, 0)[:2], z0, z1, self.n, d0, d1, colour, ends=ends)

    def window(self, u, z, w, h, frame='offwhite', leaves=2):
        a, b = u - w / 2, u + w / 2
        if not self.k.near: self.quad(a, b, z, z + h, 'glass', .03); return
        self.quad(a, b, z, z + h, 'glass', .02, [.72, .72, 1.12, 1.12])
        for x in np.linspace(a, b, leaves + 1): self.quad(x - .03, x + .03, z, z + h, frame, .05)
        self.board(a - .08, b + .08, z + h, z + h + .10, 0, .09, frame); self.board(a - .1, b + .1, z - .10, z, 0, .14, frame)
        for x in (a - .08, b + .02): self.board(x, x + .06, z, z + h, 0, .07, frame, ends=False)

    def door(self, u, z, w, h, colour='timber'):
        self.quad(u - w / 2, u + w / 2, z, z + h, colour, .03, [.8, .8, 1, 1])
        if self.k.near: self.quad(u - w * .3, u + w * .3, z + h * .45, z + h * .9, 'glass', .05); self.board(u - w / 2 - .08, u + w / 2 + .08, z + h, z + h + .12, 0, .1, 'offwhite')

    def awning(self, u0, u1, z, colour, out=1.0, drop=.45):
        k = self.k; A, B, c, e = self.p(u0, z, .03), self.p(u1, z, .03), self.p(u1, z - drop, out), self.p(u0, z - drop, out); k.poly('paint', [A, B, c, e], colour, (*self.o * .4, 1), shade=[1, 1, .9, .9]); k.poly('paint', [A, B, c, e], colour, (*self.o * -.4, -1), shade=[.5, .5, .7, .7]); self.quad(u0, u1, z - drop - .2, z - drop, colour, out, [.85, .85, .95, .95])
        if k.near:
            n = max(2, round((u1 - u0) / .55))
            for i in range(0, n, 2): x0, x1 = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n; k.poly('paint', [self.p(x0, z + .012, .03), self.p(x1, z + .012, .03), self.p(x1, z - drop + .012, out), self.p(x0, z - drop + .012, out)], 'offwhite', (*self.o * .4, 1)); self.quad(x0, x1, z - drop - .2, z - drop, 'offwhite', out + .01)

    def sign(self, u0, u1, z0, z1, d=.16): self.board(u0, u1, z0, z1, 0, d, 'signframe'); self.quad(u0 + .08, u1 - .08, z0 + .08, z1 - .08, 'sign', d + .012)

    def balcony(self, u0, u1, z, wall, bars, out=.85):
        k = self.k; k.poly('paint', [self.p(u0, z - .12, 0), self.p(u1, z - .12, 0), self.p(u1, z - .12, out), self.p(u0, z - .12, out)], 'palegrey', (0, 0, -1), shade=[.6] * 4); k.poly('paint', [self.p(u0, z + .02, 0), self.p(u1, z + .02, 0), self.p(u1, z + .02, out), self.p(u0, z + .02, out)], 'palegrey', Z); self.quad(u0, u1, z - .12, z + .06, 'offwhite', out)
        for x, s in ((u0, -1), (u1, 1)): k.poly('paint', [self.p(x, z - .12, 0), self.p(x, z - .12, out), self.p(x, z + .06, out), self.p(x, z + .06, 0)], 'offwhite', (*self.t * s, 0))
        corners = [self.p(u0, 0, .04)[:2], self.p(u0, 0, out - .05)[:2], self.p(u1, 0, out - .05)[:2], self.p(u1, 0, .04)[:2]]
        if bars and k.near:
            for i, (a, b) in enumerate(zip(corners, corners[1:])): k.bars(a, b, z + .04, .95, 'steel', .2, skip=() if i == 1 else (0,) if i else (-1,))
        else:
            for a, b in zip(corners, corners[1:]): v = np.array(b) - a; v = v / np.linalg.norm(v); k.slab(a, b, z + .04, z + .98, (-v[1], v[0], 0) if np.dot((-v[1], v[0]), self.o) + .01 > 0 else (v[1], -v[0], 0), -.04, .05, wall, ends=False, back=True)


def inner_points(ring, gap):
    """Grid points inside the outline that keep `gap` metres from every wall, farthest from the facade first."""
    P = np.array(ring); lo, hi = P.min(0), P.max(0); out = []
    for x in np.arange(lo[0] + .5, hi[0], .5):
        for y in np.arange(lo[1] + .5, hi[1], .5):
            c, near = False, 1e9
            for a, b in zip(P, np.roll(P, -1, 0)):
                if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]: c = not c
                d = b - a; s = np.clip(((x, y) - a) @ d / (d @ d or 1), 0, 1); near = min(near, np.hypot(*((x, y) - a - s * d)))
            if c and near >= gap: out.append((y, x))
    return [(x, y) for y, x in sorted(out)]


def building(spec):
    s = spec['basic']; ring, kind, style, wall = s['ring'], s['kind'], s['style'], s['wall']; bands = [0] + [s['groundFloorM'] + s['floorM'] * i for i in range(s['floors'])]; top = bands[-1]; H = top + .95

    def build(k):
        rng = np.random.default_rng(s['seed']); walls = [Wall(k, a, b) for a, b in zip(ring, ring[1:] + ring[:1])]; base = -s['foundationM']; g = s['groundAboveM']
        for i, (w, party) in enumerate(zip(walls, s['party'])):
            if w.L < .05: continue
            if k.near:
                w.quad(0, w.L, base, .25, 'stone'); [w.quad(0, w.L, max(z0, .25), z1, wall, 0, [.9, .9, 1, 1], 'wall') for z0, z1 in zip(bands, bands[1:])]; w.quad(0, w.L, top, H, wall, 0, None, 'wall'); w.board(0, w.L, H, H + .08, -.16, .05, 'offwhite', ends=False)
                if not party: [w.board(0, w.L, z - .09, z + .07, 0, .05, 'offwhite', ends=False) for z in bands[1:]]
            else: w.quad(0, w.L, base, H + .05, wall, 0, [.84, .84, 1, 1])
            k.poly('paint', [w.p(0, top, -.14), w.p(w.L, top, -.14), w.p(w.L, H, -.14), w.p(0, H, -.14)], wall, tuple(-np.array(w.n)), shade=[.7, .7, .95, .95])
            if party or i == 0 or w.L < 2.6: continue
            rear = w.n[1] < -.6; n = max(1, int(w.L / (3.4 if rear else 4.6 if w.L < 20 else 5.8)))                  # sides and rear: a few plain windows
            for f, z in enumerate(bands[:-1]):
                if f == 0 and (z + 1.0 < g or not k.near): continue
                if not k.near and not rear: continue
                for j in range(n):
                    if rng.random() < .22: continue
                    u = w.L * (j + .5) / n; w.window(u, z + 1.05, 1.2, 1.2)
                    if k.near and rng.random() < .35: w.board(u + .85, u + 1.55, z + .55, z + 1.05, .02, .38, 'ac')
        k.poly('paint', [(*p, top) for p in ring], 'roofgrey', Z)
        facade(k, walls[0], rng); roof(k, rng)

    def facade(k, w, rng):
        L = w.L; n = max(1, round(L / 3.1)); bay = L / n; z2 = s['groundFloorM']; m = .3
        if kind == 'lodging':
            d = n // 2; w.door(bay * (d + .5), .12, min(1.7, bay * .6), 2.35); w.board(bay * (d + .5) - 1.1, bay * (d + .5) + 1.1, 0, .12, 0, .7, 'stone')
            for j in range(n):
                if j != d: w.window(bay * (j + .5), .75, min(2.1, bay * .68), 1.75, leaves=3)
            w.awning(max(m, bay * (d + .5) - 1.4), min(L - m, bay * (d + .5) + 1.4), 3.05, s['awning'], .9, .3); w.sign(max(m, bay * (d + .5) - 1.2), min(L - m, bay * (d + .5) + 1.2), 3.1, 3.5)
            for f, z in enumerate(bands[1:-1]):
                if style == 0: w.balcony(.12, L - .12, z, wall, False)
                for j in range(n):
                    u = bay * (j + .5)
                    if style == 2: w.window(u, z + .85, min(1.9, bay * .62), 1.45, leaves=3)
                    else: w.window(u, z + .12, min(1.9, bay * .62), 2.15, leaves=2)
                    if style == 1: w.balcony(u - bay * .40, u + bay * .40, z, wall, True)
                if style == 2 and k.near: [w.board(x - .07, x + .07, z, z + s['floorM'], 0, .16, 'offwhite', ends=False) for x in np.linspace(.1, L - .1, n + 1)]
        else:
            glass = 'glass' if kind == 'cafe' else 'glassdark'; w.quad(m, L - m, .12, 2.65, glass, .02, [.75, .75, 1.05, 1.05]); w.board(m - .15, L - m + .15, 0, .12, 0, .55, 'stone')
            if k.near:
                for x in np.linspace(m, L - m, max(2, round((L - 2 * m) / 1.15)) + 1): w.board(x - .04, x + .04, .12, 2.65, 0, .08, 'timber' if kind == 'cafe' else 'shutter', ends=False)
                w.board(m - .1, L - m + .1, 2.65, 2.78, 0, .1, 'offwhite')
                if kind == 'food': w.board(m, m + min(2.0, L * .42), .12, 1.02, .05, .5, 'steel')
                if kind == 'cafe':
                    w.board(L * .5, L - m, .95, 1.07, .05, .42, 'timber'); w.board(L * .5, L - m, .12, .95, .05, .34, 'timber')
                    for x in (m + .1, m + .75): q = w.p(x, 0, .36); k.prism(ring6(q, .17), .12, .5, 'pot'); k.tube([(q[0], q[1], h) for h in (.46, .75, 1.05, 1.25)], [.12, .28, .22, .03], ['leaf'], 6)
            w.awning(m - .1, L - m + .1, 2.95, s['awning']); w.sign(m - .1, L - m + .1, 3.02, 3.55)
            for z in bands[1:-1]:
                for j in range(n): w.window(bay * (j + .5), z + .85, min(1.8, bay * .6), 1.4, leaves=3)
        if len(bands) > 2 and L > 4 and k.near:                                              # blank vertical sign
            q = w.t; z0, z1 = bands[1] + .5, min(top - .3, bands[1] + 2.9); a, b = np.array(w.p(L - .12, 0, .05)[:2]), np.array(w.p(L - .12, 0, .75)[:2]); k.slab(a, b, z0, z1, (*q, 0), -.07, .07, 'signframe', back=True)
            for e in (1, -1): k.poly('paint', [(*(a + w.o * .07 + q * e * .08), z0 + .07), (*(b - w.o * .07 + q * e * .08), z0 + .07), (*(b - w.o * .07 + q * e * .08), z1 - .07), (*(a + w.o * .07 + q * e * .08), z1 - .07)], 'sign', (*q * e, 0))

    def roof(k, rng):
        pts = inner_points(ring, 1.35); stair = len(pts) > 14 and s['floors'] > 1
        if stair:
            x, y = pts[len(pts) // 5]; k.box((x - 1.2, y - 1.2, top), (x + 1.2, y + 1.2, top + 2.4), wall, skip='z'); k.box((x - 1.35, y - 1.35, top + 2.4), (x + 1.35, y + 1.35, top + 2.52), 'offwhite'); pts = [p for p in pts if max(abs(p[0] - x), abs(p[1] - y)) > 2.1]
        for _ in range(2 if len(pts) > 20 else 1):
            if not pts: break
            x, y = pts[int(rng.integers(0, max(1, len(pts) // 2)))]; pts = [p for p in pts if np.hypot(p[0] - x, p[1] - y) > 1.7]; k.box((x - .6, y - .6, top), (x + .6, y + .6, top + .45), 'palegrey', skip='z')
            k.tube([(x, y, top + h) for h in (.45, .5, 1.75, 1.95, 2.0)] if k.near else [(x, y, top + h) for h in (.45, 1.9)], [.5, .58, .58, .3, .05] if k.near else [.55, .4], ['tank'], 10 if k.near else 5)
    return build


ring6 = lambda q, r: ring(q[:2], r, 6)

if __name__ == '__main__':
    for unit in sys.argv[sys.argv.index('--') + 1:]:
        spec = json.loads((ROOT / f'data-src/phase04f/tile11/units/{unit}/unit.json').read_text(encoding='utf8'))
        if spec.get('level') != 'C' or 'basic' not in spec: raise SystemExit(f'{unit}: not a level C unit with a basic spec')
        run(unit, {spec['assets'][0]: building(spec)}, small=True)
