"""Phase 04F V2: building parts for the Lingshan Temple models (Blender axes, Z up, hand-painted sheets x vertex colour).

Material keys: paint, wall, block, tile, pave (tiling), atlas, trim (ornament sheets). A key ending in `~` is welded and shaded smooth, then joined.
"""
import json, math
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from blender_common import ROOT, obj_from, image, only, decimate
TAU = 2 * math.pi; TEX = 'data-src/phase04f/textures/v2/'; SHEETS = json.loads((ROOT / TEX / 'sheets.json').read_text(encoding='utf8'))
SCALE = dict(paint=2., wall=4., block=3.2, pave=4., tile=1.4)                                          # metres per texture repeat
FLAT = dict(wall=(.80, .71, .58), block=(.74, .65, .52), pave=(.53, .45, .36))                           # mean linear colour, used where LOD1 drops the sheet


def lin(h):
    return np.array([(c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))])


C = {k: lin(v) for k, v in dict(
    one='#ffffff', orange='#ee9a5c', orangeRidge='#d4763f', green='#6a9d7c', greenRidge='#4c7d61', gold='#e6bd62', red='#cf5344', darkred='#a54c42', teal='#448a8a', blue='#4a709c', white='#f6f2e7',
    grey='#cfc8bb', stone='#bdb6a8', darkstone='#7b7673', granite='#858079', plaster='#f3e9d9', cream='#f7ecd8', yellow='#e6c069', dome='#cfc3ae', window='#574c58', dark='#403a42', roofgrey='#9a958d', mortar='#a9a093',
    lionstone='#aeb1a4', soffit='#c98068', under='#8cbcc6', tread='#e7f1ef', riser='#cadfe0', lantern='#f2c34a', slate='#9aa3aa', moss='#97997f', bronze='#8a7047').items()}


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def ring(centre, r, n, phase=0.):
    return [(centre[0] + r * math.cos(phase + TAU * i / n), centre[1] + r * math.sin(phase + TAU * i / n)) for i in range(n)]


def v3(p, z=0.):
    return np.array(p if len(p) == 3 else (*p, z), float)


class Kit:
    parts, low, cache = None, None, {}

    def __init__(self, lod):
        self.lod, self.m, self.sm, self.posts, self.ground = lod, {}, [], set(), []; self.near = lod == 0

    def add(self, mat, p, uv, k):
        V, F, U, K = self.m.setdefault(mat, ([], [], [], [])); i = len(V); V += p; F.append(tuple(range(i, i + len(p)))); U += uv; K += [np.clip(c, 0, 1) for c in k]

    def poly(self, mat, pts, colour, out=None, uv=None, shade=None):
        """Planar polygon facing `out`; `shade` multiplies the colour per corner; large textured quads are split so that painted shadow has room."""
        p = [np.array(q, float) for q in pts]; base = mat.rstrip('~'); c = C[colour]; n = np.zeros(3)
        for a, b in zip(p, p[1:] + p[:1]): n += np.cross(a, b)          # Newell normal
        if np.linalg.norm(n) < 1e-7: return
        if not self.near and base in FLAT: c = c * FLAT[base]; mat = base = 'paint'
        uv = list(uv) if uv is not None else None; shade = list(shade or [1] * len(p)); n /= np.linalg.norm(n)
        if uv is None:
            a = np.array([1, 0, 0.]) if abs(n[0]) < .75 else np.array([0, 1, 0.]); b = np.array([0, 0, 1.]) if abs(n[2]) < .75 else np.array([0, 1, 0.]); s = SCALE.get(base, 2.); uv = [(np.dot(q, a) / s, np.dot(q, b) / s) for q in p]
        if out is not None and np.dot(n, np.asarray(out, float)) < 0: p.reverse(); uv.reverse(); shade.reverse()
        if self.near and len(p) == 4 and base in ('wall', 'block', 'pave'):
            e = lambda i, j: np.linalg.norm(p[i] - p[j]); nu, nv = max(1, math.ceil(max(e(0, 1), e(3, 2)) / 3.4)), max(1, math.ceil(max(e(1, 2), e(0, 3)) / 3.4)); P, T, H = np.array(p), np.array(uv), np.array(shade, float)
            at = lambda A, s, t: (A[0] * (1 - s) + A[1] * s) * (1 - t) + (A[3] * (1 - s) + A[2] * s) * t
            for i in range(nu):
                for j in range(nv): q = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]; self.add(mat, [at(P, *s) for s in q], [tuple(at(T, *s)) for s in q], [c * at(H, *s) for s in q])
            return
        self.add(mat, p, uv, [c * s for s in shade])

    def pic(self, region, quad, out, colour='one', shade=None, span=(0, 1), sheet=None, rise=(0, 1)):
        """Quad (bottom-left, bottom-right, top-right, top-left) showing one region of an ornament sheet."""
        sheet = sheet or ('trim' if region in SHEETS['trim']['regions'] else 'atlas'); W, H = SHEETS[sheet]['size']; x, y, w, h = SHEETS[sheet]['regions'][region]; e = 1.5
        u = [(x + e + (w - 2 * e) * s) / W for s in span]; v = [1 - (y + h - e - (h - 2 * e) * t) / H for t in rise]; self.poly(sheet, quad, colour, out, uv=[(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], shade=shade)

    def strip(self, region, a, b, h, out, metres, colour='one', shade=None, down=False, lean=0.):
        """Repeat a region along a -> b, whole repeats of `metres`; lies above the line, or below it with `down`."""
        a, b = v3(a), v3(b); L = np.linalg.norm(b - a); n = max(1, round(L / metres)) if self.near or L > 2.5 * metres else 1; up = np.array([0, 0, h]); o = v3(out) * lean; lo, hi = ((-up + o, np.zeros(3)) if down else (np.zeros(3), up + o))
        for i in range(n): p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; self.pic(region, [p + lo, q + lo, q + hi, p + hi], out, colour, shade, span=(0, 1) if L > metres * .6 else (0, round(6 * L / metres) / 6 or 1 / 6))

    def box(self, lo, hi, colour, mat='paint', skip='', shade=(.88, 1.)):
        """Axis-aligned box. `skip`: lower case = minus side, upper case = plus side."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi; a, b = shade
        for k, pts, o in (('x', [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)), ('X', [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
                          ('y', [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)), ('Y', [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
                          ('z', [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)), ('Z', [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1))):
            if k not in skip: self.poly(mat, pts, colour, o, shade=[a] * 4 if k == 'z' else [1] * 4 if k == 'Z' else [a, a, b, b])

    def prism(self, base, z0, z1, colour, mat='paint', top=True, bottom=False, upper=None, shade=(.88, 1.)):
        upper = upper or base; c = np.mean(base, 0); n = len(base)
        for i in range(n):
            a, b, d, e = base[i], base[(i + 1) % n], upper[(i + 1) % n], upper[i]; mid = (np.array(a) + b) / 2 - c
            self.poly(mat, [(*a, z0), (*b, z0), (*d, z1), (*e, z1)], colour, (*mid, 0), shade=[shade[0]] * 2 + [shade[1]] * 2)
        if top: self.poly(mat.rstrip('~'), [(*p, z1) for p in upper], colour, (0, 0, 1))
        if bottom: self.poly(mat.rstrip('~'), [(*p, z0) for p in base], colour, (0, 0, -1), shade=[.7] * n)

    def slab(self, a, b, z0, z1, out, d0, d1, colour, ends=True, back=False, top=True):
        """Board along a wall: from a to b (points may differ in height), between two offsets from the wall plane."""
        a, b, o = v3(a), v3(b), v3(out); o = o / np.linalg.norm(o); z = np.array([0, 0, 1.]); u = (b - a) / np.linalg.norm(b - a)
        f = lambda p, d, h: p + o * d + z * h
        self.poly('paint', [f(a, d1, z0), f(b, d1, z0), f(b, d1, z1), f(a, d1, z1)], colour, o, shade=[.92, .92, 1, 1])
        if top: self.poly('paint', [f(a, d0, z1), f(b, d0, z1), f(b, d1, z1), f(a, d1, z1)], colour, z)
        if self.near: self.poly('paint', [f(a, d0, z0), f(b, d0, z0), f(b, d1, z0), f(a, d1, z0)], colour, -z, shade=[.7] * 4)
        if back: self.poly('paint', [f(a, d0, z0), f(b, d0, z0), f(b, d0, z1), f(a, d0, z1)], colour, -o, shade=[.92, .92, 1, 1])
        if ends and self.near:
            for p, s in ((a, -u), (b, u)): self.poly('paint', [f(p, d0, z0), f(p, d1, z0), f(p, d1, z1), f(p, d0, z1)], colour, s)

    def tube(self, path, radius, colours, sides=6, smooth=True):
        path = [np.array(p, float) for p in path]; rings = []; n = len(path)
        for i, p in enumerate(path):
            t = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]; t = t / (np.linalg.norm(t) or 1); s = np.cross(t, (0, 0, 1) if abs(t[2]) < .9 else (1, 0, 0)); s = s / np.linalg.norm(s); u = np.cross(s, t)
            r = radius(i / (n - 1)) if callable(radius) else radius[i] if isinstance(radius, (list, tuple)) else radius
            rings.append([p + r * (math.cos(TAU * k / sides) * s + math.sin(TAU * k / sides) * u) for k in range(sides)])
        for i in range(n - 1):
            mid = (path[i] + path[i + 1]) / 2
            for k in range(sides): q = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]]; self.poly('paint~' if smooth else 'paint', q, colours[i % len(colours)], np.mean(q, 0) - mid)

    def sculpt(self, name, pos, yaw=0., scale=1., tris=(500, 50), tint=(1, 1, 1), flip=False):
        """Place a carved part (faces +Y, stands on z = 0); `yaw` in degrees turns it counter-clockwise."""
        n = tris[self.lod]
        if not n: return
        s = np.ones(3) * scale; a = math.radians(yaw); R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); place = lambda v: (v * s * ([-1, 1, 1] if flip else 1)) @ R.T + np.array(pos, float)
        if self.near: v, f, uv = (self.low[name + k] for k in ('_v', '_f', '_uv')); e = -1 if flip else 1; self.sm.append((place(v.astype(float)), [tuple(t[::e]) for t in f], np.ones((len(v), 3)) * np.array(tint), uv[:, ::e])); return
        if (name, n) not in self.cache:
            q = self.parts; sv = q[name + '_v']; ob = obj_from('tmp', q[name + '_lv'], q[name + '_lq'], smooth=True); c = q[name + '_c'].astype(float); c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
            if n <= 100 or name == 'flowers': only(ob); m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .08 if n <= 100 else .02; bpy.ops.object.modifier_apply(modifier='r')      # loose pieces would block the reduction
            decimate(ob, n); me = ob.data; me.calc_loop_triangles(); kd = KDTree(len(sv)); [kd.insert(p, i) for i, p in enumerate(sv)]; kd.balance(); near = 3 if n > 100 else 30
            self.cache[name, n] = np.array([list(v.co) for v in me.vertices]), [tuple(t.vertices) for t in me.loop_triangles], np.array([c[[i for _, i, _ in kd.find_n(v.co, near)]].mean(0) for v in me.vertices]); bpy.data.objects.remove(ob)
        v, f, c = self.cache[name, n]; self.sm.append((place(v), [t[::-1] for t in f] if flip else f, np.clip(c * np.array(tint), 0, 1), None))

    # ---------------------------------------------------------------- roofs
    def roof(self, outer, inner, z0, z1, kind, up=.45, size=1., hips=True, grid=None, eave=.46):
        """Concave hipped tier: the eave line bows out and sweeps up towards each corner, tile courses run down the slope."""
        n = len(outer); N, Q = grid or (6, 10); N, Q = (N, Q) if self.near else (2, 4 if size >= 1 else 2); outer = [np.array(p, float) for p in outer]; inner = [np.array(p, float) for p in inner]; c = np.mean(outer, 0)

        def at(i, t, w):
            j = (i + 1) % n; r = (outer[i] * (1 - w) + outer[j] * w) * (1 - t) + (inner[i] * (1 - w) + inner[j] * w) * t; corner = abs(2 * w - 1) ** 2.8 * (1 - t) ** 1.8
            r = r + (r - c) / (np.linalg.norm(r - c) or 1) * .30 * size * corner; return np.array([*r, z0 + (z1 - z0) * (.42 * t + .58 * t ** 1.9) + up * corner])
        orange = kind == 'orange'; trim = 'eaveOrange' if orange else 'eaveGreen'
        for i in range(n):
            j = (i + 1) % n; side = np.linalg.norm(outer[j] - outer[i]); run = math.hypot(np.linalg.norm((outer[i] + outer[j] - inner[i] - inner[j]) / 2), z1 - z0); out = np.array([*((outer[i] + outer[j]) / 2 - c), 0]); out /= np.linalg.norm(out) or 1; taps = max(1, round(side / 1.68 * 6)) / 6
            grid_uv = [.5 + .5 * math.copysign(abs(2 * b / Q - 1) ** .8, 2 * b / Q - 1) for b in range(Q + 1)]                # columns are denser where the corner turns up
            for a in range(N):
                for w0, w1 in zip(grid_uv, grid_uv[1:]):
                    t0, t1 = a / N, (a + 1) / N; uv = [((w - .5) * np.linalg.norm((at(i, t, 1) - at(i, t, 0))[:2]) / 1.4, t * run / 1.4) for t, w in ((t0, w0), (t0, w1), (t1, w1), (t1, w0))]
                    self.poly('tile~', [at(i, t0, w0), at(i, t0, w1), at(i, t1, w1), at(i, t1, w0)], kind, out + (0, 0, 1.5), uv=uv, shade=[1.04 - .16 * t0] * 2 + [1.04 - .16 * t1] * 2)
            for w0, w1 in zip(grid_uv, grid_uv[1:]):
                p, q = at(i, 0, w0), at(i, 0, w1); d = np.array([0, 0, eave]); e = np.array([0, 0, .09]); s0, s1 = w0 * taps, w1 * taps; k = math.floor(s0 + 1e-6); parts = [(p, q, s0 - k, s1 - k) if self.near else (p, q, 0, 1)]
                if self.near and s1 - k > 1 + 1e-6:                                         # split where the painted strip repeats
                    f = (k + 1 - s0) / (s1 - s0); m = p + (q - p) * f; parts = [(p, m, s0 - k, 1), (m, q, 0, s1 - k - 1)]
                for a0, a1, u0, u1 in parts: self.pic(trim, [a0 + e - d, a1 + e - d, a1 + e, a0 + e], out, span=(u0, u1))
            for w0, w1 in zip(grid_uv[::2], grid_uv[2::2]):
                d = np.array([0, 0, eave - .09]); a0, a1 = at(i, .82, w0), at(i, .82, w1); a0[2] = a1[2] = z0 - .10; self.pic('pillar', [at(i, 0, w0) - d, at(i, 0, w1) - d, a1, a0], (0, 0, -1), 'soffit' if orange else 'under', shade=[.8, .8, .5, .5])
            if hips:
                path = [at(i, t, 0) + (0, 0, .08 * size) for t in np.linspace(0, 1, (5 if size >= 1 else 3) if self.near else 2)]; d = path[0] - path[1]; d[2] = 0; d /= np.linalg.norm(d); tip = [path[0] + d * .42 * size + (0, 0, .42 * size), path[0] + d * .24 * size + (0, 0, .14 * size)]
                self.tube((tip if self.near else tip[:1]) + path, lambda t: size * (.03 + .10 * min(1, t * 3.5)), [kind + 'Ridge'], (5 if size >= 1 else 4) if self.near else 3)
        return at

    def ridge(self, a, b, z, h, sweep, kind='orangeRidge', flower=.5):
        """Main ridge with swallow-tail ends: painted band, cap, porcelain flower frieze."""
        a, b = np.array(a, float), np.array(b, float); n = 12 if self.near else 4; s = np.linspace(-1, 1, n + 1); p = [np.array([*(a + (b - a) * (t + 1) / 2), z + sweep * abs(t) ** 3]) for t in s]; u = (b - a) / np.linalg.norm(b - a); o = np.array([-u[1], u[0], 0]); L = np.linalg.norm(b - a); up = np.array([0, 0, h])
        for i in range(n):
            s0, s1 = (i * 2 / n) % 1, (i * 2 / n) % 1 + 2 / n; s1 = min(1, s1)
            for g in (1, -1): self.pic('beam', [p[i] + o * g * .13, p[i + 1] + o * g * .13, p[i + 1] + o * g * .13 + up, p[i] + o * g * .13 + up], o * g, span=(s0, s1))
            if self.near and flower: w = p[i] + up, p[i + 1] + up; self.pic('frieze', [w[0], w[1], w[1] + (0, 0, flower), w[0] + (0, 0, flower)], o, span=(i / n, (i + 1) / n))
        for g in (0, -1): d = np.array([*u, 0]) * (1 if g else -1); q = p[g] + up; p2 = [q + d * .32 + (0, 0, .22), q + d * .55 + (0, 0, .58), q + d * .38 + (0, 0, .80), q + d * .22 + (0, 0, .62)]; self.tube([q - d * .05, *p2[:4 if self.near else 2]], lambda t: .15 - .11 * t, [kind], 6 if self.near else 3)
        self.tube([q + up for q in p], .16, [kind], 6 if self.near else 3); return p

    # ---------------------------------------------------------------- openings, rails, columns
    def window(self, a, b, z0, z1, out, region='lattice', frame='window', deep=.11, sides=True):
        """Painted sash behind a projecting frame and sill."""
        a, b, o = v3(a), v3(b), v3(out); o = o / np.linalg.norm(o); z = np.array([0, 0, 1.]); g = o * .02; u = (b - a) / np.linalg.norm(b - a); w = .08
        self.pic(region, [a + z * z0 + g, b + z * z0 + g, b + z * z1 + g, a + z * z1 + g], o)
        if not self.near: return
        for p, q, lo, hi, d in ((a - u * w, b + u * w, z1 - .01, z1 + w, deep), (a - u * .14, b + u * .14, z0 - .10, z0 + .01, deep + .08)): self.slab(p, q, lo, hi, o, 0, d, frame)
        for p in (a - u * w, b) if sides else (): self.slab(p, p + u * w, z0, z1, o, 0, deep, frame, top=False)

    def rail(self, pts, z=0., colour='white', bay=1.75, height=1.0, post=None, caps=2):
        """Carved balustrade: plinth, panel per bay, hand rail, capped posts. Points may carry their own height."""
        pts = [v3(p, z) for p in pts]; post = post or colour; zz = np.array([0, 0, 1.]); H = height
        for a, b in zip(pts, pts[1:]):
            d = b - a; L = np.linalg.norm(d[:2])
            if L < .05: continue
            s = np.array([-d[1], d[0], 0]) / L; k = max(1, round(L / bay))
            if not self.near:
                for g in (1, -1): self.poly('paint', [a + g * s * .06 + zz * .05, b + g * s * .06 + zz * .05, b + g * s * .06 + zz * H * .93, a + g * s * .06 + zz * H * .93], colour, g * s, shade=[.8, .8, 1, 1])
                continue
            for lo, hi, w in ((0, .13, .09), (.80 * H, .93 * H, .085)):
                for g in (1, -1): self.poly('paint', [a + g * s * w + zz * lo, b + g * s * w + zz * lo, b + g * s * w + zz * hi, a + g * s * w + zz * hi], colour, g * s, shade=[.9, .9, 1, 1])
                self.poly('paint', [a - s * w + zz * hi, b - s * w + zz * hi, b + s * w + zz * hi, a + s * w + zz * hi], colour, zz)
            self.poly('paint', [a - s * .085 + zz * .80 * H, b - s * .085 + zz * .80 * H, b + s * .085 + zz * .80 * H, a + s * .085 + zz * .80 * H], colour, -zz, shade=[.6] * 4)
            for i in range(k):
                p, q = a + d * i / k, a + d * (i + 1) / k; p, q = p + (q - p) * .07, q - (q - p) * .07
                for g in (1, -1): self.pic('railPanel', [p + g * s * .045 + zz * .13, q + g * s * .045 + zz * .13, q + g * s * .045 + zz * .70 * H, p + g * s * .045 + zz * .70 * H], g * s, 'one' if colour == 'white' else colour)
            h = d / L
            for i in range(k + 1):
                x, y, q = a + d * i / k; key = (round(x, 1), round(y, 1), round(q, 1))
                if key in self.posts: continue
                self.posts.add(key); r = .115; sq = lambda r: [(x + r * (c * h[0] - e * h[1]), y + r * (c * h[1] + e * h[0])) for c, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                self.prism(sq(r), q, q + H * 1.05, post, top=not caps)
                if caps == 1: self.prism(sq(r * 1.2), q + H * 1.05, q + H * 1.36, post, upper=sq(r * .45), shade=(1, 1.04))
                if caps == 2: self.prism(sq(r * 1.2), q + H * 1.05, q + H * 1.30, post, upper=sq(r * .82), top=False); self.prism(sq(r * .82), q + H * 1.30, q + H * 1.40, post, upper=sq(r * .2), top=False, shade=(1, 1.04))

    def column(self, x, y, z0, z1, part, tris, yaw=0., tint=(1, 1, 1)):
        """Stone base and carved dragon column, sculpted 3.2 m tall."""
        r = .42
        for lo, hi, w in ((0, .14, 1.), (.14, .28, .78)) if self.near else ((0, .28, .9),): self.box((x - r * w, y - r * w, z0 + lo), (x + r * w, y + r * w, z0 + hi), 'stone', skip='z')
        self.sculpt(part, (x, y, z0 + .28), yaw, (1, 1, (z1 - z0 - .28) / 3.2), tris, tint)

    def lion(self, x, y, z, side, yaw=0., tris=(900, 60), colour=(1, 1, 1)):
        """Guardian lion on a moulded pedestal; `side` picks the mirrored partner."""
        for lo, hi, w, l in ((0, .12, .58, .72), (.12, .24, .50, .64), (.24, .34, .44, .57), (.98, 1.08, .46, .60), (1.08, 1.24, .54, .68)) if self.near else ((0, .24, .54, .68), (1.0, 1.24, .52, .66)): self.box((x - w, y - l, z + lo), (x + w, y + l, z + hi), 'lionstone', skip='z')
        self.box((x - .40, y - .53, z + (.34 if self.near else .24)), (x + .40, y + .53, z + (.98 if self.near else 1.0)), 'lionstone', skip='zZ')
        if self.near:
            for o, p, q in (((0, 1), (x - .34, y + .53), (x + .34, y + .53)), ((1, 0), (x + .40, y - .45), (x + .40, y + .45)), ((-1, 0), (x - .40, y - .45), (x - .40, y + .45))): o = np.array([*o, 0.]); p, q = v3(p) + o * .015, v3(q) + o * .015; self.pic('railPanel', [p + (0, 0, z + .40), q + (0, 0, z + .40), q + (0, 0, z + .92), p + (0, 0, z + .92)], o, 'lionstone')
        self.sculpt('lionL', (x, y - .04, z + 1.23), yaw, (.86, .78, .80), tris, colour, flip=side < 0)

    def lamp(self, x, y, z, toward, h=5.0):
        """Red lamp post with a yellow lantern (c28)."""
        s = 6 if self.near else 3; self.prism(ring((x, y), .16, 6, 0), z, z + .5, 'red', upper=ring((x, y), .09, 6, 0)); self.tube([(x, y, z + .4), (x, y, z + h), (x + toward * .12, y + .15, z + h + .4), (x + toward * .4, y + .5, z + h + .55)], .05, ['red'], s); q = np.array([x + toward * .4, y + .5, z + h + .55])
        self.tube([q - (0, 0, g) for g in (.05, .12, .30, .48, .66, .73, .95)], [.08, .22, .36, .36, .22, .08, .03], ['red', 'lantern', 'lantern', 'lantern', 'red', 'red'], 10 if self.near else 4)

    # ---------------------------------------------------------------- shading and output
    def objects(self, name, mats, shift, ao=True):
        """Join everything per material; multiply a soft, cool contact shadow into the vertex colours."""
        V, F = [], []
        for v, f, *_ in [*self.m.values(), *self.sm]: i = len(V); V += [tuple(p) for p in v]; F += [tuple(i + k for k in q) for q in f]
        for g in self.ground: i = len(V); V += [tuple(map(float, p)) for p in g]; F.append(tuple(range(i, i + len(g))))
        tree = BVHTree.FromPolygons(V, F, epsilon=0); rng = np.random.default_rng(4); R = 18; u = (np.arange(R) + .5) / R; a = np.arange(R) * 2.39996; disc = np.c_[np.sqrt(u) * np.cos(a), np.sqrt(u) * np.sin(a), np.sqrt(1 - u)]; FAR = 2.8

        def dark(p, n):
            s = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0)); s = s / np.linalg.norm(s); t = np.cross(n, s); q = Vector(p + n * .025); k = 0.
            for x, y, z in disc:
                hit = tree.ray_cast(q, Vector(x * s + y * t + z * n), FAR)
                if hit[0] is not None: k += (1 - hit[3] / FAR) ** .7
            return k / R
        low = np.array([.60, .54, .55]); obs = {}
        for mat, (v, f, U, K) in sorted(self.m.items()):
            base = mat.rstrip('~'); P = np.array(v); col = np.array(K); memo = {}
            if ao:
                for q in f:
                    q = list(q); n = np.zeros(3)
                    for i, j in zip(q, q[1:] + q[:1]): n += np.cross(P[i], P[j])
                    n /= np.linalg.norm(n) or 1; mid = P[q].mean(0)
                    if base == 'trim': n = n + (0, 0, .4); n /= np.linalg.norm(n)
                    for i in q:
                        e = mid - P[i]; p = P[i] + e * min(.12, .12 / (np.linalg.norm(e) or 1)); key = (*np.round(p, 2), *np.round(n, 1)); k = memo[key] if key in memo else memo.setdefault(key, dark(p, n)); col[i] *= 1 - (1 - low) * min(1, k * 1.15)
            ob = obj_from(f'{name}-{mat}', P - shift, f, mats[base], smooth=mat.endswith('~')); me = ob.data; loops = np.array([l.vertex_index for l in me.loops]); uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.array(U, float)[loops].ravel())
            ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.c_[col[loops], np.ones(len(loops))].ravel())
            if mat.endswith('~'):
                only(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.002); bpy.ops.object.mode_set(mode='OBJECT'); me.set_sharp_from_angle(angle=math.radians(52))
            obs.setdefault(base, []).append(ob)
        for v, f, c, own in self.sm:
            base = 'paint' if own is None else 'parts'; ob = obj_from(f'{name}-sculpt', v - shift, f, mats[base], smooth=True); me = ob.data; c = c.copy(); ns = np.array([list(x.normal) for x in me.vertices])
            if ao:
                for i in range(len(v)): c[i] *= 1 - (1 - low) * min(1, dark(v[i] + ns[i] * .01, ns[i]) * 1.0)
            loops = np.array([l.vertex_index for l in me.loops]); uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', (np.c_[v[:, 0] + v[:, 1], v[:, 2]] / 1.3)[loops].ravel() if own is None else own.ravel()); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.c_[c[loops], np.ones(len(loops))].ravel()); obs.setdefault(base, []).append(ob)
        done = []
        for mat, group in obs.items():
            only(*group)
            if len(group) > 1: bpy.ops.object.join()
            done.append(group[-1]); group[-1].name = f'{name}-{mat}'
        return done


def material(name, tex, normal=None, cut=False, rough=.95, strength=.7):
    m = bpy.data.materials.new('landmark-' + name); m.use_nodes = True; m.use_backface_culling = not cut; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = 0; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
    t = n.new('ShaderNodeTexImage'); t.image = image(tex); x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; l.new(t.outputs[0], x.inputs[6]); l.new(a.outputs[0], x.inputs[7]); l.new(x.outputs[2], b.inputs['Base Color'])
    if cut: g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .5; l.new(t.outputs[1], g.inputs[0]); l.new(g.outputs[0], b.inputs['Alpha'])
    if normal: q = n.new('ShaderNodeTexImage'); q.image = image(normal); q.image.colorspace_settings.name = 'Non-Color'; nm = n.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = strength; l.new(q.outputs[0], nm.inputs['Color']); l.new(nm.outputs[0], b.inputs['Normal'])
    return m


def materials():
    S = TEX + 'small/'
    near = {k: material(k, f'{TEX}{k if k != "paint" else "brush"}.jpg', TEX + 'tile-normal.jpg' if k == 'tile' else None, rough=.82 if k == 'tile' else .95) for k in ('paint', 'wall', 'block', 'pave', 'tile', 'atlas')}; near['parts'] = material('parts', TEX + 'parts-color.jpg', TEX + 'parts-normal.jpg', strength=1., rough=.9); near['parts-small'] = material('parts-small', S + 'parts-color.jpg', S + 'parts-normal.jpg', strength=1., rough=.9); near['trim'] = material('trim', TEX + 'trim.png', cut=True)
    far = {k: material(k + '-lod1', f'{S}{k if k != "paint" else "brush"}.jpg') for k in ('paint', 'tile', 'atlas')}; far['trim'] = material('trim-lod1', S + 'trim.png', cut=True); return near, far
