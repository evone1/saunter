"""Phase 04C-C previews: the same SYNTHETIC village generated under two RegionProfiles.

Schematic massing drawn from the recipes (storeys, heights, roof kind, palette); it is NOT the runtime renderer and
the village is not a real place. Reads artifacts/phase04c/04c-c/synthetic-recipes.json (written by test-region.mjs).
Usage: python scripts/phase04c/region_preview.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

from texture_common import font

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/phase04c/04c-c'
DATA = json.loads((OUT / 'synthetic-recipes.json').read_text(encoding='utf-8'))
GEOM = {int(k): v for k, v in DATA['geometry'].items()}
TITLES = {'island': '台灣亞熱帶離島樣板（taiwan-subtropical-island-v1）', 'village': '台灣本島西南沿海漁村樣板（taiwan-west-coast-fishing-village-v1）'}
DISCLAIMER = '合成測試資料：非真實地點、非重建；示意量體由 recipe 推得，不是執行期渲染畫面。StyleProfile 相同（painted-coast-v1）。'
TYPE_COLORS = {
    'street-house': '#d9a066', 'shophouse': '#e06c5a', 'guesthouse': '#9c6ade', 'detached-house': '#e8c95a', 'bungalow': '#a3a3a3',
    'large-block': '#5a8fd6', 'civic-block': '#5a8fd6', 'metal-shed': '#6fb3b8', 'fishery-shed': '#6fb3b8', 'open-shelter': '#8ccf7e',
    'harbor-shelter': '#8ccf7e', 'temple': '#d8434f', 'brick-courtyard': '#b8553f',
}


def hex_rgb(h: str):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def shade(rgb, k):
    return tuple(max(0, min(255, int(c * k))) for c in rgb)


def height_of(r) -> float:
    if r['module'] == 'temple':
        return r['temple']['value']['wallHeightM'] + 1.2
    if r['module'] == 'shelter':
        return 4.2
    if r['module'] == 'shed':
        return 5.0
    return r['groundStoreyHeightM']['value'] + (r['storeys']['value'] - 1) * r['storeyHeightM']['value'] + 0.9


def obb(ring):
    best = None
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length < .3:
            continue
        ax = ((b[0] - a[0]) / length, (b[1] - a[1]) / length)
        cr = (-ax[1], ax[0])
        us = [p[0] * ax[0] + p[1] * ax[1] for p in ring]
        vs = [p[0] * cr[0] + p[1] * cr[1] for p in ring]
        area = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or area < best[0]:
            best = (area, ax, cr, (min(us), max(us)), (min(vs), max(vs)))
    _, ax, cr, u, v = best
    if v[1] - v[0] > u[1] - u[0]:
        ax, cr, u, v = cr, (-ax[0], -ax[1]), v, (-u[1], -u[0])
    return ax, cr, u, v


class Axo:
    def __init__(self, scale, ox, oy):
        self.s, self.ox, self.oy = scale, ox, oy

    def __call__(self, x, y, z=0.0):
        c, s = math.cos(math.radians(30)), math.sin(math.radians(30))
        return (self.ox + (x - y) * c * self.s, self.oy - ((x + y) * s + z * 1.15) * self.s)


def roof_color(r):
    p, roof = r['palette']['value'], r['roof']['value']
    if roof.startswith('temple'):
        return hex_rgb(p['roof'])
    if 'metal' in roof:
        return hex_rgb(p.get('accent') or '#7f9aa8')
    if 'tile' in roof:
        return hex_rgb(p['roof'])
    return (214, 210, 201)


def wall_color(r):
    p, finish = r['palette']['value'], r['wallFinish']['value']
    if finish == 'brick':
        return (182, 104, 80)
    if finish == 'metal':
        return shade(hex_rgb(p.get('accent') or '#9aa9a4'), 1.15)
    return hex_rgb(p['wall'])


def draw_building(d: ImageDraw.ImageDraw, P: Axo, ring, r):
    h = height_of(r)
    wall = wall_color(r)
    edges = [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
    # back faces first: faces whose outward normal points away from the viewer (viewer is toward -x,-y)
    def facing(e):
        (a, b) = e
        nx, ny = b[1] - a[1], -(b[0] - a[0])
        return nx + ny
    for a, b in sorted(edges, key=lambda e: -((e[0][0] + e[1][0]) + (e[0][1] + e[1][1]))):
        nx, ny = b[1] - a[1], -(b[0] - a[0])
        if nx + ny > 0:
            continue
        k = 0.78 if abs(nx) > abs(ny) else 0.95
        d.polygon([P(*a), P(*b), P(*b, h), P(*a, h)], fill=shade(wall, k), outline=shade(wall, .55))
    if r['arcade']['value'] and r['frontEdge']['value'] is not None:
        a, b = edges[r['frontEdge']['value']]
        d.line([P(*a, r['groundStoreyHeightM']['value']), P(*b, r['groundStoreyHeightM']['value'])], fill=shade(wall, .45), width=2)
    roof = r['roof']['value']
    rc = roof_color(r)
    if roof.startswith('flat'):
        d.polygon([P(x, y, h) for x, y in ring], fill=(214, 210, 201), outline=(120, 118, 112))
        if roof == 'flat-addition':
            ax, cr, u, v = obb(ring)
            uu, vv = (u[0] + (u[1] - u[0]) * .25, u[1] - (u[1] - u[0]) * .1), (v[0] + (v[1] - v[0]) * .15, v[1] - (v[1] - v[0]) * .15)
            corner = lambda s, t: (ax[0] * s + cr[0] * t, ax[1] * s + cr[1] * t)
            box = [corner(uu[0], vv[0]), corner(uu[1], vv[0]), corner(uu[1], vv[1]), corner(uu[0], vv[1])]
            accent = hex_rgb(r['palette']['value'].get('accent') or '#6f8f9c')
            for i in range(4):
                a, b = box[i], box[(i + 1) % 4]
                d.polygon([P(*a, h), P(*b, h), P(*b, h + 2.4), P(*a, h + 2.4)], fill=shade((228, 226, 220), .9), outline=(120, 118, 112))
            d.polygon([P(x, y, h + 2.7) for x, y in box], fill=accent, outline=shade(accent, .6))
        if r['rooftop']['value']['waterTanks']:
            cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
            tank = hex_rgb(r['palette']['value']['tank'])
            x0, y0 = P(cx - 1.2, cy - 2.5, h + 3.2)
            d.ellipse([x0 - 4, y0 - 4, x0 + 4, y0 + 4], fill=tank, outline=shade(tank, .6))
    elif len(ring) == 4 or roof.startswith('temple'):
        ax, cr, u, v = obb(ring)
        rise = (v[1] - v[0]) * (0.42 if roof.startswith('temple') else 0.3) if 'shed' not in roof else 0
        pt = lambda s, t, z: P(ax[0] * s + cr[0] * t, ax[1] * s + cr[1] * t, z)
        vm = (v[0] + v[1]) / 2
        ov = 0.5
        if 'shed' in roof:
            d.polygon([pt(u[0] - ov, v[0] - ov, h), pt(u[1] + ov, v[0] - ov, h), pt(u[1] + ov, v[1] + ov, h + 1.2), pt(u[0] - ov, v[1] + ov, h + 1.2)], fill=rc, outline=shade(rc, .55))
        else:
            for side in (v[0] - ov, v[1] + ov):
                d.polygon([pt(u[0] - ov, side, h), pt(u[1] + ov, side, h), pt(u[1] + ov, vm, h + rise), pt(u[0] - ov, vm, h + rise)],
                          fill=shade(rc, .86 if side < vm else 1.0), outline=shade(rc, .55))
            if roof == 'temple-swallowtail':
                sw = r['temple']['value']['swallowtailM']
                for end in (u[0] - ov - sw * .6, u[1] + ov + sw * .6):
                    d.line([pt((u[0] + u[1]) / 2, vm, h + rise), pt(end, vm, h + rise + sw)], fill=shade(rc, .5), width=3)
    else:
        d.polygon([P(x, y, h + .6) for x, y in ring], fill=rc, outline=shade(rc, .55))


def axo_panel(key: str, size=(1100, 760)):
    img = Image.new('RGB', size, (240, 238, 232))
    d = ImageDraw.Draw(img)
    P = Axo(2.55, size[0] * 0.38, size[1] * 0.93)
    for road in DATA['roads']:
        pts = [P(x, y, 0) for x, y in road['line']]
        d.line(pts, fill=(170, 166, 158), width=7)
    d.polygon([P(-10, -40), P(310, -40), P(310, 6), P(-10, 6)], fill=(171, 203, 214))
    recipes = DATA[key]
    order = sorted(recipes, key=lambda r: -sum(p[0] + p[1] for p in GEOM[int(r['geographicFeatureId'].split(':')[-1])]) / 4)
    for r in order:
        draw_building(d, P, GEOM[int(r['geographicFeatureId'].split(':')[-1])], r)
    d.rectangle([0, 0, size[0], 40], fill=(48, 52, 58))
    d.text((14, 9), TITLES[key], fill=(255, 255, 255), font=font(20))
    return img


def plan_panel(key: str, size=(1100, 600)):
    img = Image.new('RGB', size, (250, 249, 245))
    d = ImageDraw.Draw(img)
    s, ox, oy = 2.35, 40, size[1] - 70
    T = lambda x, y: (ox + x * s, oy - y * s)
    d.rectangle([T(-10, 6), T(310, -20)], fill=(171, 203, 214))
    for road in DATA['roads']:
        d.line([T(x, y) for x, y in road['line']], fill=(190, 186, 178), width=6)
    counts: dict[str, int] = {}
    for r in DATA[key]:
        ring = GEOM[int(r['geographicFeatureId'].split(':')[-1])]
        t = r['typology']['value']
        counts[t] = counts.get(t, 0) + 1
        d.polygon([T(*p) for p in ring], fill=hex_rgb(TYPE_COLORS.get(t, '#cccccc')), outline=(60, 60, 60))
        cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
        if r['module'] != 'shed' or True:
            d.text(T(cx - 1.3, cy + 2), str(r['storeys']['value']), fill=(30, 30, 30), font=font(11))
    d.rectangle([0, 0, size[0], 34], fill=(48, 52, 58))
    d.text((14, 6), TITLES[key] + '：類型（數字＝樓層）', fill=(255, 255, 255), font=font(17))
    y = 46
    for t, n in sorted(counts.items(), key=lambda kv: -kv[1]):
        d.rectangle([size[0] - 250, y, size[0] - 232, y + 14], fill=hex_rgb(TYPE_COLORS.get(t, '#cccccc')), outline=(60, 60, 60))
        d.text((size[0] - 225, y - 2), f'{t}  {n}', fill=(30, 30, 30), font=font(14))
        y += 20
    return img


def stack(images, footer: str):
    w = sum(i.width for i in images) + 10 * (len(images) - 1)
    h = max(i.height for i in images) + 44
    out = Image.new('RGB', (w, h), (255, 255, 255))
    x = 0
    for i in images:
        out.paste(i, (x, 0)); x += i.width + 10
    d = ImageDraw.Draw(out)
    d.text((14, h - 34), footer, fill=(140, 40, 30), font=font(18))
    return out


if __name__ == '__main__':
    stack([axo_panel('island'), axo_panel('village')], DISCLAIMER).save(OUT / 'synthetic-massing.jpg', quality=88)
    stack([plan_panel('island'), plan_panel('village')], DISCLAIMER).save(OUT / 'synthetic-typology-map.jpg', quality=88)
    print('wrote', OUT / 'synthetic-massing.jpg', OUT / 'synthetic-typology-map.jpg')
