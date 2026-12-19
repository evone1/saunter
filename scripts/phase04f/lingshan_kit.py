"""Phase 04F-2: parametric building parts for the Lingshan Temple models (Blender axes, Z up, vertex colours, tiling textures)."""
import math
import bpy
import numpy as np
from blender_common import obj_from, image
TAU = 2 * math.pi


def lin(h):
    return np.array([(c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))])


C = {k: lin(v) for k, v in dict(
    orange='#e08a4c', orangeRidge='#c9683a', green='#4f7f63', greenRidge='#3c6650', gold='#d8ab4e', red='#c9503f', darkred='#8f3a33', teal='#3d7f80', blue='#3f6591', white='#f2efe6',
    grey='#c6c0b4', stone='#b5afa3', darkstone='#6d6967', granite='#625e63', plaster='#dfd2bf', yellow='#dfb659', dome='#a59d90', window='#4b4450', glass='#6d8390',
    turquoise='#79b7ab', dark='#37333a', roofgrey='#8e8a84', lionstone='#a3a69d', soffit='#7a4a42', under='#5f8291', bracket='#d59a86').items()}


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def ring(centre, r, n, phase=0.):
    return [(centre[0] + r * math.cos(phase + TAU * i / n), centre[1] + r * math.sin(phase + TAU * i / n)) for i in range(n)]


class Kit:
    def __init__(self, lod):
        self.lod, self.m, self.rng, self.posts = lod, {}, np.random.default_rng(7), set()

    def poly(self, mat, pts, colour, out=None, uv=None, shade=None):
        """Planar polygon facing `out`; `shade` multiplies the colour per corner."""
        p = [np.array(q, float) for q in pts]; c = C[colour]; n = np.zeros(3)
        for a, b in zip(p, p[1:] + p[:1]): n += np.cross(a, b)          # Newell normal
        if np.linalg.norm(n) < 1e-7: return
        uv = list(uv) if uv is not None else None; shade = list(shade or [1] * len(p)); n /= np.linalg.norm(n)
        if uv is None:
            a = np.array([1, 0, 0.]) if abs(n[0]) < .75 else np.array([0, 1, 0.]); b = np.array([0, 0, 1.]) if abs(n[2]) < .75 else np.array([0, 1, 0.]); uv = [(np.dot(q, a) / 3.2, np.dot(q, b) / 3.2) for q in p]
        if out is not None and np.dot(n, np.asarray(out, float)) < 0: p.reverse(); uv.reverse(); shade.reverse()
        V, F, U, K = self.m.setdefault(mat, ([], [], [], [])); i = len(V); V += p; F.append(tuple(range(i, i + len(p)))); U += uv; K += [np.clip(c * s, 0, 1) for s in shade]

    def box(self, lo, hi, colour, mat='paint', skip='', shade=(.8, 1.)):
        """Axis-aligned box. `skip`: lower case = minus side, upper case = plus side."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi; a, b = shade
        for k, pts, o in (('x', [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)), ('X', [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
                          ('y', [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)), ('Y', [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
                          ('z', [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)), ('Z', [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1))):
            if k not in skip: self.poly(mat, pts, colour, o, shade=[a] * 4 if k == 'z' else [1] * 4 if k == 'Z' else [a, a, b, b])

    def prism(self, base, z0, z1, colour, mat='paint', top=True, bottom=False, upper=None, shade=(.8, 1.)):
        upper = upper or base; c = np.mean(base, 0); n = len(base)
        for i in range(n):
            a, b, d, e = base[i], base[(i + 1) % n], upper[(i + 1) % n], upper[i]; mid = (np.array(a) + b) / 2 - c
            self.poly(mat, [(*a, z0), (*b, z0), (*d, z1), (*e, z1)], colour, (*mid, 0), shade=[shade[0]] * 2 + [shade[1]] * 2)
        if top: self.poly(mat, [(*p, z1) for p in upper], colour, (0, 0, 1))
        if bottom: self.poly(mat, [(*p, z0) for p in base], colour, (0, 0, -1), shade=[.6] * n)

    def tube(self, path, radius, colours, sides=5):
        """Sweep along a path: ridges, dragons, finials, posts."""
        path = [np.array(p, float) for p in path]; rings = []; n = len(path)
        for i, p in enumerate(path):
            t = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]; t = t / (np.linalg.norm(t) or 1); s = np.cross(t, (0, 0, 1) if abs(t[2]) < .9 else (1, 0, 0)); s = s / np.linalg.norm(s); u = np.cross(s, t)
            r = radius(i / (n - 1)) if callable(radius) else radius[i] if isinstance(radius, (list, tuple)) else radius
            rings.append([p + r * (math.cos(TAU * k / sides) * s + math.sin(TAU * k / sides) * u) for k in range(sides)])
        for i in range(n - 1):
            mid = (path[i] + path[i + 1]) / 2
            for k in range(sides):
                q = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]]
                self.poly('paint', q, colours[i % len(colours)], np.mean(q, 0) - mid, shade=[.85 + .2 * math.sin(TAU * (k + .5) / sides)] * 4)

    def roof(self, outer, inner, z0, z1, kind, up=.45, trim='gold'):
        """Concave hipped tier between two polygons, corners raised; tiles run down the slope."""
        n = len(outer); N, Q = (5, 8) if self.lod == 0 else (2, 2); outer = [np.array(p, float) for p in outer]; inner = [np.array(p, float) for p in inner]; c = np.mean(outer, 0)

        def at(i, t, w):
            j = (i + 1) % n; o = outer[i] * (1 - w) + outer[j] * w; q = inner[i] * (1 - w) + inner[j] * w; r = o * (1 - t) + q * t; corner = abs(2 * w - 1) ** 4 * (1 - t) ** 2
            r = r + (r - c) / (np.linalg.norm(r - c) or 1) * .12 * corner; return np.array([*r, z0 + (z1 - z0) * (.55 * t + .45 * t * t) + up * corner])
        for i in range(n):
            j = (i + 1) % n; side = np.linalg.norm(outer[j] - outer[i]); run = math.hypot(np.linalg.norm((outer[i] + outer[j] - inner[i] - inner[j]) / 2), z1 - z0); out = np.array([*((outer[i] + outer[j]) / 2 - c), 0]); out /= np.linalg.norm(out) or 1
            for a in range(N):
                for b in range(Q):
                    t0, t1, w0, w1 = a / N, (a + 1) / N, b / Q, (b + 1) / Q; uv = [(w * side / 1.75, t * run / 1.7) for t, w in ((t0, w0), (t0, w1), (t1, w1), (t1, w0))]
                    self.poly('tile', [at(i, t0, w0), at(i, t0, w1), at(i, t1, w1), at(i, t1, w0)], kind, out + (0, 0, 1.5), uv=uv, shade=[1.06 - .14 * t0] * 2 + [1.06 - .14 * t1] * 2)
            d = np.array([0, 0, .16])
            for b in range(Q):                                              # eave edge and soffit
                w0, w1 = b / Q, (b + 1) / Q; p, q = at(i, 0, w0), at(i, 0, w1); self.poly('paint', [p, q, q - d, p - d], trim, out); low = d
                if self.lod == 0: low = d * 1.9; self.poly('paint', [p - d, q - d, q - low, p - low], 'red' if kind == 'green' else 'gold', out)
                s0, s1 = at(i, .8, w0), at(i, .8, w1); s0[2] = s1[2] = z0 - .12; self.poly('paint', [p - low, q - low, s1, s0], 'under' if kind == 'green' else 'soffit', (0, 0, -1), shade=[.85, .85, .5, .5])
            path = [at(i, t, 0) + (0, 0, .07) for t in np.linspace(0, 1, N + 1)]; tip = path[0] + (path[0] - path[1]) * .28 + (0, 0, .30); self.tube([tip] + path, lambda t: .05 + .09 * min(1, t * 3), [kind + 'Ridge'], 4 if self.lod == 0 else 3)

    def rail(self, pts, z, colour='white', bay=1.75, height=1.0):
        """Stone balustrade with capped posts, panel and hand rail; points may carry their own height."""
        pts = [np.array(p if len(p) == 3 else (*p, z), float) for p in pts]; up = np.array([0, 0, height])
        for a, b in zip(pts, pts[1:]):
            d = b - a; L = np.linalg.norm(d[:2])
            if L < .05: continue
            h = d / L; s = np.array([-h[1], h[0], 0])
            for lo, hi, w in ((.12, .66, .05), (.80, .93, .075)) if self.lod == 0 else ((.1, .93, .06),):
                o = s * w
                for g in (1, -1): self.poly('paint', [a + g * o + up * lo, b + g * o + up * lo, b + g * o + up * hi, a + g * o + up * hi], colour, g * s, shade=[.82, .82, 1, 1])
                self.poly('paint', [a - o + up * hi, b - o + up * hi, b + o + up * hi, a + o + up * hi], colour, (0, 0, 1))
            if self.lod == 0:
                k = max(1, round(L / bay))
                for i in range(k + 1):
                    x, y, q = a + d * i / k; key = (round(x, 2), round(y, 2), round(q, 1))
                    if key in self.posts: continue
                    self.posts.add(key); self.box((x - .1, y - .1, q), (x + .1, y + .1, q + height * 1.04), colour, skip='zZ'); self.box((x - .085, y - .085, q + height * 1.04), (x + .085, y + .085, q + height * 1.26), colour, skip='z')

    def dragon(self, a, b, height, size=.13):
        """Glazed ridge dragon reduced to a winding body, fins and head."""
        a, b = np.array(a, float), np.array(b, float); near = self.lod == 0; n = 10 if near else 4
        path = [a + (b - a) * t + (0, 0, height * (.45 + .4 * math.sin(t * 9) * (1 - .4 * t) + .75 * t ** 3)) for t in np.linspace(0, 1, n + 1)]
        self.tube(path, lambda t: size * (.45 + 1.1 * math.sin(math.pi * min(.93, .12 + t * .85))), ['green', 'gold', 'red', 'green'], 5 if near else 3)
        if near:
            d = (b - a) / np.linalg.norm(b - a); s = np.array([-d[1], d[0], 0]); z = np.array([0, 0, size])
            for p, q in list(zip(path, path[1:]))[1::2]:
                for g in (1, -1): self.poly('paint', [p + z * .6, q + z * .6, (p + q) / 2 + z * 2.4], 'red', g * s)
            h = path[-1]; self.tube([h, h + d * size * 2.2 + z * .5, h + d * size * 3.6], lambda t: size * (1.5 - 1.1 * t), ['gold', 'red'], 5)

    def cluster(self, p, n, r, rise=.55, flat=False):
        """Cut-porcelain ornament as a bank of small coloured points standing on the ridge (no real figure is copied)."""
        n = n if self.lod == 0 else max(2, n // 9)
        for _ in range(n):
            dx = self.rng.uniform(-1, 1); q = np.array(p) + (dx * r, self.rng.uniform(-.14, .14), -.12); top = rise * (self.rng.uniform(.45, 1) if flat else max(.2, 1 - abs(dx)) * self.rng.uniform(.75, 1.1)) + .12; s = self.rng.uniform(.10, .17) * (1 if self.lod == 0 else 2.2)
            k = ['red', 'gold', 'orange', 'orange', 'green', 'teal', 'red', 'white'][self.rng.integers(8)]; tip = [q + np.array(v) * s for v in ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0))]
            for i in range(4): self.poly('paint', [tip[i], tip[(i + 1) % 4], q + (0, 0, top)], k, (tip[i] + tip[(i + 1) % 4]) / 2 - q + (0, 0, .02), shade=[.75, .75, 1.1])

    def window(self, a, b, z0, z1, out, frame='window', glass='glass', bars=2):
        """Framed window on a wall between two plan points."""
        a, b, o = np.array([*a, 0.]), np.array([*b, 0.]), np.array([*out, 0.]); o /= np.linalg.norm(o); d = b - a; z = np.array([0, 0, 1.])
        self.poly('paint', [a + z * z0 + o * .03, b + z * z0 + o * .03, b + z * z1 + o * .03, a + z * z1 + o * .03], glass, o, shade=[.75, .75, 1, 1])
        if self.lod: return
        L = np.linalg.norm(d); u = d / L; w = .07; bar = z0 + (z1 - z0) * .62
        for s, e, lo, hi in [(0, L, z0, z0 + w), (0, L, z1 - w, z1), (0, L, bar, bar + w * .7)] + [(L * i / (bars + 1) - w / 2, L * i / (bars + 1) + w / 2, z0, z1) for i in range(bars + 2)]:
            g = o * (.06 if hi - lo < .1 else .066); self.poly('paint', [a + u * s + z * lo + g, a + u * e + z * lo + g, a + u * e + z * hi + g, a + u * s + z * hi + g], frame, o)

    def column(self, x, y, z0, z1, r, low='red', high='lionstone'):
        """Two-tone column with a coiling dragon."""
        n = 10 if self.lod == 0 else 5; mid = z0 + (z1 - z0) * .48; q = ring((x, y), r, n); self.box((x - r * 1.5, y - r * 1.5, z0), (x + r * 1.5, y + r * 1.5, z0 + .28), 'stone', skip='z'); self.prism(q, z0 + .28, mid, low, top=False); self.prism(q, mid, z1, high, top=False)
        if self.lod == 0: self.tube([(x + r * 1.12 * math.cos(t * TAU * 2.4), y + r * 1.12 * math.sin(t * TAU * 2.4), z0 + .4 + (z1 - z0 - .7) * t) for t in np.linspace(0, 1, 22)], r * .34, [low] * 10 + [high] * 11, 4)

    def lion(self, x, y, z):
        self.box((x - .48, y - .6, z), (x + .48, y + .6, z + .25), 'stone', skip='z'); self.box((x - .38, y - .5, z + .25), (x + .38, y + .5, z + 1.15), 'stone', skip='zZ'); self.box((x - .46, y - .58, z + 1.15), (x + .46, y + .58, z + 1.3), 'stone'); k = ['lionstone']
        if self.lod: self.box((x - .3, y - .4, z + 1.3), (x + .3, y + .45, z + 2.6), 'lionstone', skip='z'); return
        self.tube([(x, y - .38, z + 1.3), (x, y - .30, z + 1.75), (x, y - .02, z + 2.1), (x, y + .12, z + 2.35)], lambda t: .40 - .10 * t, k, 7); self.tube([(x, y - .2, z + 2.35), (x, y - .05, z + 2.45), (x, y + .15, z + 2.48), (x, y + .40, z + 2.40), (x, y + .55, z + 2.34)], [.05, .34, .38, .28, .05], k, 7)
        for s in (-1, 1): self.tube([(x + s * .22, y + .22, z + 2.0), (x + s * .24, y + .36, z + 1.6), (x + s * .24, y + .42, z + 1.3)], .11, k, 5)

    def objects(self, name, mats):
        obs = []
        for mat, (V, F, U, K) in sorted(self.m.items()):
            ob = obj_from(f'{name}-{mat}', V, F, mats[mat]); me = ob.data; loops = np.array([l.vertex_index for l in me.loops]); uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.array(U, float)[loops].ravel())
            ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.c_[np.array(K)[loops], np.ones(len(loops))].ravel()); obs.append(ob)
        return obs


def material(name, tex=None, rough=.88):
    m = bpy.data.materials.new('landmark-' + name); m.use_nodes = True; m.use_backface_culling = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
    if tex:
        t = n.new('ShaderNodeTexImage'); t.image = image(tex); x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; l.new(t.outputs[0], x.inputs[6]); l.new(a.outputs[0], x.inputs[7]); l.new(x.outputs[2], b.inputs['Base Color'])
    else: l.new(a.outputs[0], b.inputs['Base Color'])
    return m
