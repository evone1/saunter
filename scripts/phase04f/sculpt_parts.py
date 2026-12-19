"""Phase 04F V2: sculpt temple ornaments as smooth implicit surfaces (original, simplified designs; no real carving is copied).

  python scripts/phase04f/sculpt_parts.py .data/phase04f/parts.npz

Parts stand on z = 0 and face +Y. Blender reduces them to the triangle budget and keeps smooth normals.
"""
import math, sys
import numpy as np
from scipy import ndimage as nd
import vase_rock_mesh as N
TAU = 2 * math.pi; hx = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
P = dict(stone='#b0b3a4', dark='#787c70', green='#4c8b68', lime='#8fb25c', gold='#e3b24d', red='#c9503f', orange='#df8446', cream='#f3e8cf', teal='#3f8a8c', blue='#4a7fa8', pink='#e08b92', white='#f4efe4', black='#33302f', stone2='#c3c3b4')


class Sculpt:
    def __init__(self, lo, hi, step): self.lo, self.step, self.parts = np.array(lo, float), step, []; self.hi = np.array(hi, float)
    def cap(self, a, b, r0, r1=None, c='stone', k=.04): self.parts.append(('cap', np.array(a, float), np.array(b, float), r0, r0 if r1 is None else r1, c, k)); return self
    def ball(self, p, r, c='stone', k=.04): self.parts.append(('ell', np.array(p, float), np.ones(3) * np.array(r, float), c, k)); return self
    def path(self, pts, radii, c, k=.03):
        for i, (a, b) in enumerate(zip(pts, pts[1:])): self.cap(a, b, radii[i], radii[i + 1], c[i % len(c)] if isinstance(c, (list, tuple)) else c, k)
        return self
    def cut(self, p, r, c='dark'): self.parts.append(('cut', np.array(p, float), np.ones(3) * np.array(r, float), c, 0)); return self

    def dist(self, q, x):
        if q[0] == 'cap':
            _, a, b, r0, r1 = q[:5]; d = b - a; t = np.clip(((x - a) @ d) / max(d @ d, 1e-9), 0, 1); return np.linalg.norm(x - a - t[..., None] * d, axis=-1) - (r0 + (r1 - r0) * t)
        e = (x - q[1]) / q[2]; n = np.linalg.norm(e, axis=-1); return (n - 1) * q[2].min()

    def mesh(self, calm=.03):
        """Detailed surface with colours, and a calm one (details smoothed over `calm` metres) that reduces cleanly."""
        s = self.step; ax = [np.arange(a, b + s, s) for a, b in zip(self.lo, self.hi)]; shape = tuple(len(a) for a in ax); f = np.full(shape, 9., np.float32)
        for q in self.parts:                                                # only the box around each primitive is touched
            pts = np.array([q[1], q[2]]) if q[0] == 'cap' else np.array([q[1] - q[2], q[1] + q[2]]); pad = (max(q[3], q[4]) if q[0] == 'cap' else 0) + .16
            sl = tuple(slice(max(0, int((pts[:, i].min() - pad - self.lo[i]) / s)), min(shape[i], int((pts[:, i].max() + pad - self.lo[i]) / s) + 2)) for i in range(3)); g = np.stack(np.meshgrid(*[a[w] for a, w in zip(ax, sl)], indexing='ij'), -1); d = self.dist(q, g).astype(np.float32)
            if q[0] == 'cut': f[sl] = np.maximum(f[sl], -d); continue
            k = q[-1]; h = np.clip(.5 + .5 * (f[sl] - d) / k, 0, 1); f[sl] = f[sl] * (1 - h) + d * h - k * h * (1 - h)
        f = np.pad(f, 1, constant_values=1); N.STEP = s; v, quads = N.surface_nets(f, self.lo - s); g = nd.gaussian_filter(np.clip(f, -.12, .12), calm / s) - calm * .28; lv, lq = N.surface_nets(g, self.lo - s)
        near, col = np.full(len(v), 9.), np.zeros((len(v), 3))
        for q in self.parts:                                                # colour of the closest primitive, softened by two smoothing passes
            d = np.abs(self.dist(q, v)); m = d < near; near[m] = d[m]; col[m] = hx(P[q[-2]])
        for _ in range(2):
            acc, cnt = col.copy(), np.ones(len(v))
            for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)): np.add.at(acc, quads[:, a], col[quads[:, b]]); np.add.at(cnt, quads[:, a], 1)
            col = acc / cnt[:, None]
        return v.astype(np.float32), quads.astype(np.int32), np.clip(col, 0, 1).astype(np.float32), lv.astype(np.float32), lq.astype(np.int32)


def lion(sign):
    s = Sculpt((-.62, -.85, 0), (.62, 1.0, 2.0), .019); rng = np.random.default_rng(3)
    s.ball((0, -.36, .42), (.40, .42, .40)).cap((0, -.22, .62), (0, .20, 1.12), .36, .33).ball((0, .30, .95), (.31, .26, .30))
    for g in (-1, 1): s.ball((g * .30, -.30, .30), (.19, .34, .28)).cap((g * .34, -.05, .10), (g * .34, .16, .09), .11, .10)             # haunch, hind paw
    s.cap((-sign * .23, .28, .95), (-sign * .25, .44, .14), .14, .11).ball((-sign * .25, .52, .10), (.13, .17, .10))                    # straight foreleg
    s.cap((sign * .23, .28, .95), (sign * .30, .55, .55), .14, .11).ball((sign * .30, .62, .22), .22, 'stone2', .01).ball((sign * .30, .66, .46), (.12, .15, .08))   # paw on the ball
    s.ball((0, .38, 1.45), (.36, .36, .34)).ball((0, .70, 1.45), (.23, .20, .14)).cap((-.12, .72, 1.22), (.12, .72, 1.22), .085, None, 'stone', .03).ball((0, .60, 1.20), (.21, .18, .07))
    s.cut((0, .80, 1.325), (.18, .24, .062)).ball((0, .88, 1.53), (.10, .06, .06), 'stone2', .02)
    for g in (-1, 1):
        s.ball((g * .15, .66, 1.63), .075, 'stone2', .012).ball((g * .15, .725, 1.63), .030, 'black', .005).cap((g * .05, .68, 1.72), (g * .25, .58, 1.76), .045, .05, 'dark', .02).cap((g * .27, .34, 1.72), (g * .40, .24, 1.86), .08, .03).ball((g * .19, .78, 1.45), (.07, .06, .05), 'stone', .02)
        for i in range(4): s.ball((g * (.06 + .05 * i), .86, 1.36 - .005 * i), (.018, .02, .035), 'white', .004)                          # teeth
    for i in range(45):                                                     # curled mane over the neck and back of the head
        row = i // 9; a = -2.15 + 4.3 * ((i % 9) + .5 * (row % 2)) / 8.5; t = row / 4; r = .36 + .05 * t; z = 1.74 - .92 * t; d = np.array([math.sin(a), -math.cos(a) * .95, .25 - .3 * t]); d /= np.linalg.norm(d); p = np.array([math.sin(a) * r, .30 - .26 * t - math.cos(a) * r * .95, z])
        s.ball(p, .088, 'stone', .012); u = np.cross(d, [0, 0, 1.]); u /= np.linalg.norm(u); w = np.cross(d, u); g = 1 if a > 0 else -1; curl = [p + d * (.070 + .022 * q) + (u * g * math.cos(q * 9) + w * math.sin(q * 9)) * .066 * (1 - q * .85) for q in np.linspace(0, 1, 11)]; s.path(curl, [.021] * 11, 'stone2', .004)
    s.path([(0, -.74, .45), (0, -.90 + .06, .70), (.04, -.74, .95), (.02, -.58, 1.12), (0, -.48, 1.02), (0, -.56, .92)], [.10, .09, .11, .09, .07, .04], 'stone2', .02)
    s.cap((-.10, .56, .98), (.10, .56, .98), .05, None, 'dark', .01).ball((0, .60, .92), .065, 'stone2', .008)                           # bell on the chest
    for g in (-1, 1):                                                      # brow curls, beard locks, fur on the legs
        for q in range(4): s.cap((g * (.05 + .07 * q), .62 - .02 * q, 1.13), (g * (.06 + .08 * q), .70 - .03 * q, .98 + .02 * q), .035, .012, 'stone2', .008)
        s.path([(g * .10, .70, 1.74), (g * .20, .66, 1.80), (g * .28, .58, 1.79), (g * .26, .60, 1.72)], [.04, .04, .035, .02], 'stone2', .006)
        for q in range(3): s.path([(g * .33, -.30 + .10 * q, .72 - .12 * q), (g * .42, -.34 + .10 * q, .64 - .12 * q), (g * .41, -.42 + .10 * q, .70 - .12 * q)], [.045, .04, .02], 'stone2', .008)
    s.path([(-.26, .46, 1.06), (-.14, .60, .99), (0, .64, .97), (.14, .60, .99), (.26, .46, 1.06)], [.035] * 5, 'dark', .006)
    return s.mesh(0.045)


def dragon():
    """Ridge dragon, 2.2 m along +Y, head up."""
    s = Sculpt((-.45, -1.2, 0), (.45, 1.35, 1.65), .020); t = np.linspace(0, 1, 30); y = -1.05 + 1.75 * t + .10 * np.sin(t * 12); z = .26 + .26 * np.sin(t * 11.5 - .6) * (1 - .5 * t) + .70 * np.clip(t - .62, 0, 1) ** 1.2 * 2.4; x = .12 * np.sin(t * 8)
    rad = .045 + .11 * np.sin(np.pi * np.clip(t * .86 + .12, 0, 1)) ** .8; p = np.c_[x, y, z]; s.path(p, rad, ['green', 'green', 'teal'], .03); s.path(p[6:-2] - [0, 0, 0] + np.c_[np.zeros(22), np.gradient(p[6:-2, 2]) * 1.2, -rad[6:-2] * .75], rad[6:-2] * .55, 'gold', .015)
    for i in range(2, 29): q = p[i]; g = p[min(i + 1, 29)] - p[i - 1]; g /= np.linalg.norm(g); u = np.array([0, -g[2], g[1]]); s.cap(q + u * rad[i] * .7, q + u * (rad[i] + .13) - g * .06, .032, .008, 'red' if i % 2 else 'orange', .01)
    h = p[-1]; s.ball(h + [0, .06, .05], (.145, .19, .135), 'green', .04).ball(h + [0, .28, .06], (.10, .17, .065), 'lime', .03).ball(h + [0, .43, .09], (.085, .06, .055), 'gold', .02).cap(h + [0, .10, -.07], h + [0, .36, -.10], .055, .035, 'orange', .02).cap(h + [0, .16, -.005], h + [0, .40, -.02], .03, .015, 'red', .005)
    for g in (-1, 1):
        s.ball(h + [g * .085, .18, .15], .042, 'white', .006).ball(h + [g * .10, .212, .155], .020, 'black', .003).path([h + [g * .07, .0, .15], h + [g * .13, -.16, .30], h + [g * .10, -.22, .44]], [.035, .026, .008], 'gold', .01).cap(h + [g * .10, -.02, .09], h + [g * .25, -.17, .12], .05, .01, 'red', .01)
        s.path([h + [g * .07, .42, .10], h + [g * .20, .52, .20], h + [g * .24, .44, .34]], [.018, .014, .006], 'gold', .005)
        for j in (9, 19): q = p[j]; s.path([q, q + [g * .22, .06, .02], q + [g * .27, .16, -.16]], [.07, .05, .035], 'green', .02); e = q + [g * .27, .16, -.16]; [s.cap(e, e + [g * .05 * w, .09, -.03], .024, .008, 'gold', .006) for w in (-1, 0, 1)]
    for i in range(5): s.path([p[0], p[0] + [.05 * (i - 2), -.14, .12 + .05 * i], p[0] + [.08 * (i - 2), -.12 - .02 * i, .30 + .05 * i]], [.04, .035, .006], 'red' if i % 2 else 'gold', .01)
    for i in range(13): a = i * .9; s.ball((.16 * math.sin(a), -1.0 + i * .145, .07 + .04 * math.cos(a * 2)), .085, ['white', 'blue', 'cream'][i % 3], .02)                # clouds under the body
    return s.mesh(0.022)


def phoenix():
    s = Sculpt((-.75, -1.0, 0), (.75, .75, 1.5), .021); s.ball((0, 0, .62), (.17, .28, .17), 'orange').path([(0, .18, .70), (0, .30, .92), (0, .24, 1.10), (0, .30, 1.24)], [.12, .08, .06, .07], ['orange', 'gold', 'red'], .03).cap((0, .34, 1.25), (0, .50, 1.20), .035, .008, 'gold', .01)
    for g in (-1, 1):
        s.ball((g * .05, .33, 1.27), .02, 'black', .003).cap((g * .07, .05, .45), (g * .09, .10, .05), .03, .03, 'gold', .01)
        for i in range(6): a = .25 + i * .23; e = np.array([g * (.16 + .50 * math.cos(a)), -.12 - .04 * i, .70 + .62 * math.sin(a)]); s.path([np.array([g * .13, 0, .68]), (np.array([g * .13, 0, .68]) + e) / 2 + [0, .04, .05], e], [.06, .065, .015], ['red', 'orange'] if i % 2 else ['green', 'gold'], .012)
    for i in range(3): s.cap((0, .27, 1.29), (.04 * (i - 1), .16 - .03 * i, 1.46), .022, .012, 'red', .005)
    for i in range(5): w = i - 2; s.path([(0, -.22, .62), (w * .07, -.46, .78), (w * .13, -.66, 1.05 - .03 * abs(w)), (w * .16, -.64, 1.28 - .06 * abs(w))], [.06, .05, .055, .02], [['red', 'gold', 'teal'], ['green', 'orange', 'gold'], ['orange', 'red', 'blue']][i % 3], .012)
    for i in range(9): a = i * .7; s.ball((.17 * math.cos(a), .17 * math.sin(a), .07), .10, ['white', 'teal', 'cream'][i % 3], .02)
    return s.mesh(0.028)


def flowers():
    """Mound of porcelain peonies and leaves, 1.1 m wide."""
    s = Sculpt((-.62, -.24, 0), (.62, .24, .78), .017); rng = np.random.default_rng(5)
    for i in range(26): x = rng.uniform(-.48, .48); z = rng.uniform(.04, 1) * .55 * (1 - abs(x) * 1.2) + .06; a = rng.uniform(0, TAU); p = np.array([x, rng.uniform(-.06, .06), z]); s.cap(p, p + [.13 * math.cos(a), rng.uniform(-.08, .08), .13 * math.sin(a)], .035, .01, ['green', 'lime', 'teal'][i % 3], .012)
    for i in range(15):
        x = -.46 + .92 * i / 14; z = .10 + .46 * (1 - abs(x) * 1.5) * (.45 + .55 * (i * 5 % 4) / 3); y = .11 * (1 if i % 2 else -1); c = ['red', 'white', 'pink', 'orange', 'gold', 'blue'][i % 6]; [s.ball((x + .052 * math.cos(a), y * 1.1, z + .052 * math.sin(a)), (.044, .05, .044), c, .008) for a in np.arange(6) * TAU / 6]; s.ball((x, y * 1.45, z), .032, 'gold', .005)
    s.cap((-.5, 0, .04), (.5, 0, .04), .10, .10, 'green', .03); return s.mesh(0.045)


def column(low, high):
    """Dragon column, 3.2 m, radius .27: coil, clouds and a head near the top, facing +Y."""
    s = Sculpt((-.48, -.48, 0), (.48, .56, 3.2), .022); s.cap((0, 0, .1), (0, 0, 1.5), .235, .225, low, .01).cap((0, 0, 1.5), (0, 0, 3.1), .225, .225, high, .01).cap((0, 0, .06), (0, 0, .12), .31, None, low, .01).cap((0, 0, 3.08), (0, 0, 3.14), .30, None, high, .01)
    t = np.linspace(0, 1, 60); a = t * TAU * 2.3 + math.pi * .1; p = np.c_[.265 * np.cos(a), .265 * np.sin(a), .35 + 2.15 * t]; cols = [low if z < 1.5 else high for z in p[:, 2]]
    for i in range(59): s.cap(p[i], p[i + 1], .055 + .035 * math.sin(math.pi * t[i]), None, cols[i], .02)
    for i in range(2, 58, 2): o = np.array([math.cos(a[i]), math.sin(a[i]), .5]); s.cap(p[i] + o * .06, p[i] + o * .13, .025, .008, 'gold' if i % 4 else cols[i], .008)
    h = np.array([.05, .34, 2.60]); s.path([p[-1], (p[-1] + h) / 2 + [0, .10, .06], h], [.08, .085, .08], high, .03).ball(h + [0, .05, 0], (.11, .13, .10), high).ball(h + [0, .15, -.02], (.075, .09, .05), 'gold', .02)
    for g in (-1, 1): s.ball(h + [g * .06, .11, .07], .026, 'white', .004).cap(h + [g * .05, 0, .07], h + [g * .13, -.06, .24], .025, .008, 'gold', .008)
    for i in range(12): b = TAU * i / 12; s.ball((.25 * math.cos(b), .25 * math.sin(b), 1.5 + .05 * (i % 2)), (.085, .085, .06), 'gold' if low == 'red' else 'stone', .01)
    rng = np.random.default_rng(6)
    for i in range(34):                                                    # cloud scrolls in low relief on the shaft
        b, z, g = i * 2.4, .30 + 2.6 * (i + .5) / 34, 1 if i % 2 else -1; s.path([(.232 * math.cos(b + g * w), .232 * math.sin(b + g * w), z + e) for w, e in ((-.34, -.02), (-.12, .02), (.10, .05), (.22, .01), (.12, -.03), (.02, 0))], [.018, .026, .028, .026, .022, .016], low if z < 1.5 else high, .006)
    return s.mesh(0.032)


def figures():
    """Three plain robed figures on the main ridge."""
    s = Sculpt((-.5, -.2, 0), (.5, .22, .86), .016)
    for x, c, k in ((-.28, 'gold', 'red'), (0, 'red', 'gold'), (.28, 'teal', 'gold')): s.cap((x, 0, .06), (x, 0, .42), .115, .075, c, .02).cap((x - .09, .03, .36), (x + .09, .03, .36), .045, None, k, .015).ball((x, .02, .57), (.062, .062, .072), 'cream', .01).cap((x, 0, .64), (x, 0, .72), .060, .030, k, .008).cap((x, .07, .52), (x, .085, .42), .028, .008, 'white', .006)
    return s.mesh(0.016)


def gourd():
    s = Sculpt((-1., -1., 0), (1., 1., 2.1), .05); s.cap((0, 0, .04), (0, 0, .14), .80, .62, 'red', .05).ball((0, 0, .52), (.48, .48, .40), 'red', .08).ball((0, 0, 1.06), (.30, .30, .27), 'red', .10).cap((0, 0, 1.25), (0, 0, 1.72), .15, .20, 'red', .08).cap((0, 0, 1.76), (0, 0, 1.82), .24, .2, 'red', .03).cap((0, 0, .80), (0, 0, .83), .27, None, 'gold', .01); return s.mesh()


out = {}
for name, (v, q, c, lv, lq) in dict(lionL=lion(1), lionR=lion(-1), dragon=dragon(), phoenix=phoenix(), flowers=flowers(), columnRed=column('red', 'stone'), columnTeal=column('stone2', 'teal'), figures=figures(), gourd=gourd()).items(): out.update({name + '_v': v, name + '_q': q, name + '_c': c, name + '_lv': lv, name + '_lq': lq}); print(name, len(v), v.min(0).round(2), v.max(0).round(2))
np.savez_compressed(sys.argv[1], **out)
