"""Phase 04F tile 11: shared frame for unit builders (Blender background mode). Owner: Claude Code.

Unit frame: X along the facade, Y outward (glTF -Z), Z up, origin on the ground at the middle of the facade line.
Seen from the street, +X is on the LEFT. A unit module defines `build(k)` and calls `run(unit, {asset_id: build})`.
Needs the sculpted parts (.data/phase04f/parts.npz and parts_low.npz; see bake_parts.py).
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bpy
import numpy as np
from blender_common import ROOT, reset, export
import lingshan_kit as base
from lingshan_kit import Kit, materials, rect, ring, v3, lin, C, TAU
Y, Z = (0, 1, 0), (0, 0, 1)
C.update({k: lin(v) for k, v in dict(jade='#8d9a8c', darkjade='#667068', marble='#a9b0b4', steel='#c4c7c6', clay='#b8604e', clayRidge='#9c4a40', tread2='#8a5548', riser2='#6e4036', pink='#d8a89a', whiteTrim='#efe9dc', interior='#4a2f2c', goldDeep='#c99a45', bluegreen='#4f8f92').items()})


class UnitKit(Kit):
    eave_tint = 'one'

    def pic(self, region, quad, out, colour='one', *a, **kw):
        super().pic(region, quad, out, self.eave_tint if region.startswith('eave') and colour == 'one' else colour, *a, **kw)

    def front(self, x0, x1, y, z0, z1, doors, wall='granite', deep=.5, frame='stone', leaf='door', dim=.62, sill='darkred', panels=True):
        """Wall facing +Y with recessed openings. doors: (centre, width, height)."""
        cuts = sorted([x0, x1] + [c + s * w / 2 for c, w, _ in doors for s in (-1, 1)]); d = y - deep
        for a, b in zip(cuts[::2], cuts[1::2]):
            if b - a < .02: continue
            self.poly('block', [(a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1)], wall, Y, shade=[.92, .92, 1, 1])
            if panels and self.near and b - a > .8: m = .16; self.pic('carved', [(a + m, y + .03, z0 + .55), (b - m, y + .03, z0 + .55), (b - m, y + .03, min(z1, z0 + 2.7)), (a + m, y + .03, min(z1, z0 + 2.7))], Y, span=(.1, .9)); self.slab((a + m - .06, y), (b - m + .06, y), z0 + .34, z0 + .55, Y, 0, .09, wall)
        for c, w, h in doors:
            a, b, t = c - w / 2, c + w / 2, z0 + h
            self.poly('block', [(a, y, t), (b, y, t), (b, y, z1), (a, y, z1)], wall, Y); self.pic(leaf, [(a, d, z0 + .1), (b, d, z0 + .1), (b, d, t), (a, d, t)], Y, shade=[dim, dim, dim * .8, dim * .8])
            self.box((a, d, z0), (b, y + .05, z0 + .16), sill, skip='zxXy'); self.poly('paint', [(a, d, t), (b, d, t), (b, y, t), (a, y, t)], 'interior', (0, 0, -1), shade=[.7] * 4)
            for x, s in ((a, 1), (b, -1)): self.poly('paint', [(x, d, z0), (x, y, z0), (x, y, t), (x, d, t)], frame, (s, 0, 0), shade=[.7, .9, .9, .7]); self.box((x - .1, y, z0), (x + .1, y + .09, t), frame, skip='zyZ')
            self.box((a - .16, y, t), (b + .16, y + .13, t + .2), frame, skip='y')

    def gold_beam(self, x0, x1, y, z, h=.42, colour='gold', back='bracket'):
        """Gilded relief board over a painted bracket band."""
        self.strip('railPanel', (x0, y, z), (x1, y, z), h, Y, 1.5, colour)
        self.poly('paint', [(x0, y - .5, z), (x1, y - .5, z), (x1, y, z), (x0, y, z)], 'interior', (0, 0, -1), shade=[.8] * 4)
        if back: self.strip(back, (x0, y - .04, z + h), (x1, y - .04, z + h), .5, Y, 3.2, lean=.5)

    def stone_column(self, x, y, z0, z1, yaw=0., stone=(.30, .35, .31), tris=720):
        """Dragon column in one natural stone colour; hollows are darker (the sculpted part itself is painted)."""
        if not self.near: self.box((x - .38, y - .38, z0), (x + .38, y + .38, z0 + .28), 'stone', skip='z'); C['column'] = np.array(stone); self.prism(ring((x, y), .33, 6), z0 + .28, z1, 'column', top=False); return
        n = len(self.sm); self.column(x, y, z0, z1, 'columnTeal', (0, 0)); self.near = False; self.sculpt('columnTeal', (x, y, z0 + .28), yaw, (1, 1, (z1 - z0 - .28) / 3.2), (tris, 0)); self.near = True     # reduced from the full sculpt, not the baked low version
        for i in range(n, len(self.sm)):
            v, f, *_ = self.sm[i]; r = np.hypot(v[:, 0] - x, v[:, 1] - y); lo, hi = np.percentile(r, (8, 92)); t = np.clip((r - lo) / (hi - lo or 1), 0, 1); self.sm[i] = (v, f, np.array(stone) * (.55 + .75 * t)[:, None], None)

    def gold_figures(self, x0, x1, y, z, h, n, colour='gold'):
        """Row of small gilded figures in front of a dark board."""
        self.poly('paint', [(x0, y - .12, z), (x1, y - .12, z), (x1, y - .02, z + h), (x0, y - .02, z + h)], 'interior', Y, shade=[.8] * 4)
        if not self.near: self.strip('railPanel', (x0, y - .06, z + h * .12), (x1, y - .06, z + h * .12), h * .7, Y, 1.2, 'goldDeep'); return
        for i in range(n):
            x = x0 + (x1 - x0) * (i + .5) / n; r = min(.09, (x1 - x0) / n * .34); sq = lambda s: ring((x, y), s, 4, math.pi / 4)
            self.prism(sq(r), z + h * .04, z + h * .62, colour if i % 2 else 'goldDeep', upper=sq(r * .55), top=False); self.prism(sq(r * .75), z + h * .62, z + h * .90, 'gold', upper=sq(r * .35))

    def bars(self, a, b, z, h=.95, colour='steel', step=.24, skip=()):
        """Light metal railing: posts (but not those numbered in `skip`), two rails, thin bars."""
        a, b = v3(a), v3(b); L = np.linalg.norm(b - a); u = (b - a) / L; n = max(1, round(L / 2.4)); up = np.array([0, 0, 1.]); o = np.array([-u[1], u[0], 0])
        if not self.near:
            for g in (1, -1): self.poly('paint', [a + up * (z + h * .78) + g * o * .03, b + up * (z + h * .78) + g * o * .03, b + up * (z + h) + g * o * .03, a + up * (z + h) + g * o * .03], colour, g * o)
            return
        for i in [i for i in range(n + 1) if i not in [n + 1 + j if j < 0 else j for j in skip]]: p = a + u * L * i / n; self.prism(ring(p[:2], .05, 4, math.pi / 4), z, z + h + .08, colour)
        for t in (.12, h - .16, h): self.slab(a, b, z + t - .025, z + t + .025, o, -.025, .025, colour, ends=False, back=True)
        for i in range(round(L / step)):
            p = a + u * step * (i + .5)
            for g in (1, -1): self.poly('paint', [p - u * .016 + up * (z + .12) + g * o * .01, p + u * .016 + up * (z + .12) + g * o * .01, p + u * .016 + up * (z + h - .16) + g * o * .01, p - u * .016 + up * (z + h - .16) + g * o * .01], colour, g * o)

    def lantern(self, x, y, z, r=.2, colour='red'):
        if self.near: self.tube([(x, y, z - g * r / .2) for g in (0, .06, .20, .34, .40, .58)], [.03, r * .6, r, r * .6, .04, .015], ['gold', colour, colour, 'gold', 'gold'], 6)

    def steps(self, x0, x1, y0, y1, z0, z1, n, tread='stone', riser='stone'):
        """Steps from (y0, z0) at the foot up to (y1, z1), running towards -Y."""
        n = n if self.near else max(1, n // 3); dy, dz = (y0 - y1) / n, (z1 - z0) / n
        for i in range(n):
            y, z = y0 - dy * i, z0 + dz * i; self.poly('paint', [(x0, y, z), (x1, y, z), (x1, y, z + dz), (x0, y, z + dz)], riser, Y, shade=[.9, .9, 1, 1]); self.poly('paint', [(x0, y, z + dz), (x1, y, z + dz), (x1, y - dy, z + dz), (x0, y - dy, z + dz)], tread, Z, shade=[1.04, 1.04, .92, .92])

    def hall_roof(self, x, y0, y1, w, inner, z, h, kind, **kw):
        """Hipped tier centred on x: eave rectangle (width w, y0..y1), inner rectangle (width, y0, y1)."""
        iw, i0, i1 = inner; return self.roof(rect(x - w / 2, x + w / 2, y0, y1), rect(x - iw / 2, x + iw / 2, i0, i1), z, z + h, kind, **kw)


def run(unit, builders, small_parts=True, small=False):
    """Build, export and report all assets of one unit. `small` uses the reduced brush sheet for LOD0 as well."""
    reset(); P = ROOT / '.data/phase04f'; Kit.parts, Kit.low = dict(np.load(P / 'parts.npz')), dict(np.load(P / 'parts_low.npz')); near, far = materials(); near = {**near, 'parts': near['parts-small' if small_parts else 'parts'], **({'paint': far['paint']} if small else {})}; out = []
    for name, fn in builders.items():
        entry, centre = {'id': name, 'files': {}}, None
        for lod in (0, 1):
            k = UnitKit(lod); fn(k); pts = np.concatenate([np.array(v[0]) for v in k.m.values()] + [s[0] for s in k.sm]); mn, mx = pts.min(0), pts.max(0)
            if centre is None:
                centre = np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]]); entry['originInFrame'] = [round(float(v), 3) for v in centre]; entry['boundsM'] = [round(float(v), 3) for v in (mx[0] - mn[0], mx[2] - mn[2], mx[1] - mn[1])]
            obs = k.objects(f'{name}-lod{lod}', far if lod else near, centre); entry['files'][f'lod{lod}'] = {**export(ROOT / f'data-src/phase04f/tile11/models/{name}-lod{lod}.glb', obs, 'AUTO'), 'draws': len(obs)}
            print('UNIT', name, lod, {o.name.split('-')[-1]: len(o.data.loop_triangles) for o in obs}, entry['files'][f'lod{lod}']['triangles'], entry['files'][f'lod{lod}']['bytes'], entry['boundsM'])
        out.append(entry)
    d = ROOT / f'artifacts/phase04f/tile11/{unit}'; d.mkdir(parents=True, exist_ok=True); (d / 'build.json').write_text(json.dumps({'unit': unit, 'blender': bpy.app.version_string, 'assets': out}, indent=1) + '\n', encoding='utf8', newline='\n')
