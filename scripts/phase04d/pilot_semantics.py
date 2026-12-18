"""Phase 04D-1: semantic surface layer for the 100 x 100 m pilot block (U-07).

Bounds (EPSG:3826): [186591.0, 2472502.8, 186691.0, 2472602.8], tile 3826-E186000-N2472000.

Reads only published / source data:
  public/assets/scenes/liu-qiu/3826-E186000-N2472000.json   buildings, roads, places, land (OSM-derived)
  public/assets/scenes/liu-qiu.catalog.json                 harbour water
  data-src/phase04/building-appearances/<tile>.json         Phase 04B recipes (frontEdge, typology, groundFloor)
  data-src/phase04d/candidates/liu-qiu.landuse-candidate.json   OSM polygons incl. candidate additions
  data-src/phase04d/candidates/lui/pilot-raw.jsonl          national land-use survey, 4 m samples (lui_sample.py)

Writes data-src/phase04d/pilot/:
  pilot-semantics.json     StreetBlockSurface layer: classes, sources, rules, features (one per connected
                           region of one class+rule), lines (curbs, drains, candidate walls), stats
  pilot-semantics.png      lossless RGB raster, 0.25 m: R = class id, G = source id, B = rule id
  pilot-features.png       lossless 16-bit raster, feature id per pixel (0 = none)
and artifacts/phase04d/04d-1/pilot-semantics.jpg / pilot-evidence.jpg / pilot-lui.jpg (review maps).

No source geometry is modified. Rules only classify ground the source data leaves empty; every
inferred or template value keeps its rule id, a confidence and `replaceable: true`.
No rule mentions a specific building ID: they use typology / groundFloor / geometry only.
"""
from __future__ import annotations

import json
import math
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gis_audit as ga  # noqa: E402

ROOT = ga.ROOT
TILE = '3826-E186000-N2472000'
RES = 0.25
# SAUNTER_BLOCK_AREA = core (default) | context: which area of data-src/phase04d/pilot/areas.json to build.
# core writes the 04D-1 layer (pilot-*) and must stay byte-identical; context writes context-* (Phase 04D-2, U-09).
AREA = os.environ.get('SAUNTER_BLOCK_AREA', 'core')
AREAS = json.loads((ROOT / 'data-src/phase04d/pilot/areas.json').read_text(encoding='utf-8'))
_AREA = next(a for a in AREAS['areas'] if a['role'] == AREA)
BOUNDS = tuple(_AREA['boundsEPSG3826'])
PREFIX = 'pilot' if AREA == 'core' else AREA
# SAUNTER_BLOCK_RULES / SAUNTER_BLOCK_OUT: run the same rules with another region file into another folder
# (used only to show the rules are data; the committed layer uses the default region file).
OUT = Path(os.environ.get('SAUNTER_BLOCK_OUT', ROOT / ('data-src/phase04d/pilot' if AREA == 'core' else f'data-src/phase04d/{AREA}')))
ART = Path(os.environ['SAUNTER_BLOCK_OUT']) if 'SAUNTER_BLOCK_OUT' in os.environ else ROOT / ('artifacts/phase04d/04d-1' if AREA == 'core' else 'artifacts/phase04d/04d-2')
LUI_FILES = ['pilot-raw.jsonl'] + ([] if AREA == 'core' else [f'{AREA}-raw.jsonl'])
REGION_RULES = Path(os.environ.get('SAUNTER_BLOCK_RULES', ROOT / 'data-src/phase04d/region-rules/taiwan-subtropical-island-v1.street-block.json'))
RR = json.loads(REGION_RULES.read_text(encoding='utf-8'))
SR = RR['surfaceRules']

SOURCES = {  # id: (key, zh)
    0: ('none', '無資料'),
    1: ('osm-mapped', 'OSM 繪製（面或足跡）'),
    2: ('osm-centreline', 'OSM 中心線＋推估寬度'),
    3: ('official-survey', '國土利用現況調查（2023，4 m 取樣）'),
    4: ('rule-inferred', '幾何規則推估'),
    5: ('regional-template', '區域樣板推估（美術性）'),
    6: ('manual-annotation', '人工判讀（本輪無：影像授權未確認）'),
}
EVIDENCE = {'none': 'unknown', 'osm-mapped': 'gis', 'osm-centreline': 'gis', 'official-survey': 'gis',
            'rule-inferred': 'data-inferred', 'regional-template': 'regional-template', 'manual-annotation': 'manual'}
# id: (key, zh, colour, semantic class in docs/phase-04d-surface-semantics.md, surface hint for 04D-1b)
CLASSES = {
    0: ('outside', '範圍外', (255, 255, 255), None, None),
    1: ('water', '水域', (190, 214, 226), 'S01', 'water'),
    2: ('building', '建物足跡', (120, 96, 90), 'S02', None),
    3: ('carriageway', '車道', (70, 72, 78), 'S03', 'asphalt'),
    4: ('footway', '人行通道／步道', (150, 140, 128), 'S04', 'concrete'),
    5: ('shoulder', '路肩', (120, 120, 124), 'S03', 'concrete'),
    6: ('drain', '排水溝', (60, 110, 140), 'S24', 'concrete-drain'),
    7: ('parking', '停車空間（OSM）', (95, 110, 150), 'S05', 'asphalt'),
    8: ('temple-plaza', '廟埕', (214, 120, 90), 'S06', 'paving-stones'),
    9: ('forecourt', '建築前庭', (232, 160, 110), 'S20', 'concrete'),
    10: ('apron', '建物周邊硬鋪面', (236, 200, 160), 'S21', 'concrete'),
    11: ('building-gap', '建築間隙', (176, 150, 130), 'S25', 'unknown-narrow'),
    12: ('scooter-parking', '機車停放帶（樣板）', (150, 130, 200), 'S26', 'concrete'),
    13: ('vegetation-osm', '植栽群落（OSM）', (86, 140, 80), 'S10', 'vegetation'),
    14: ('vegetation-survey', '植被（調查：林地／旱田）', (130, 170, 90), 'S10', 'vegetation'),
    15: ('planter', '花圃／盆栽帶（樣板）', (190, 120, 170), 'S27', 'planter'),
    16: ('vacant', '空置地（調查：未使用地）', (196, 176, 130), 'S28', 'bare-weedy'),
    17: ('construction', '興建中（調查）', (210, 190, 90), 'S29', 'bare'),
    18: ('park-plaza-survey', '公園綠地廣場（調查，地表未定）', (150, 196, 170), 'S10/S06', 'unknown-green-or-paved'),
    19: ('hard-survey', '道路用地內未繪部分（調查）', (140, 140, 150), 'S07', 'concrete'),
    20: ('unknown', '未知地表', (230, 70, 160), 'S30', None),
    21: ('covered-ground', '覆頂地面（開放棚架下）', (200, 150, 120), 'S06', 'paving-stones'),
}
CID = {v[0]: k for k, v in CLASSES.items()}

# Rules: id -> (key, class, source, base confidence, parameters, description)
RULES = {
    0: ('none', None, 0, 0.0, {}, ''),
    1: ('M-building', 'building', 1, 0.95, {}, 'OSM building footprint'),
    2: ('M-road', 'carriageway', 2, 0.7, {'widths': 'structure.ts makeRoads'}, 'OSM car-road centreline buffered by the runtime width rule'),
    3: ('M-footway', 'footway', 2, 0.7, {'widthM': 1.65}, 'OSM footway/path/steps/pedestrian centreline, runtime width'),
    4: ('M-parking', 'parking', 1, 0.9, {}, 'OSM amenity=parking polygon'),
    5: ('M-vegetation', 'vegetation-osm', 1, 0.85, {}, 'OSM natural=wood/scrub, landuse=grass/forest, leisure=park polygon'),
    6: ('M-water', 'water', 1, 0.95, {}, 'outside tile land (harbour basin carved by catalog)'),
    7: ('R-shoulder', 'shoulder', 4, SR['R-shoulder']['baseConfidence'], SR['R-shoulder'],
        'concrete strip outside a car road near buildings; same parameters as livingSurfaces.ts'),
    8: ('R-drain', 'drain', 4, SR['R-drain']['baseConfidence'], SR['R-drain'], 'open drain beyond the shoulder; same parameters as livingSurfaces.ts'),
    9: ('R-landmark-forecourt', 'temple-plaza', 4, SR['R-landmark-forecourt']['baseConfidence'], {**SR['R-landmark-forecourt'], 'typologies': RR['landmarkTypologies']},
        'ground in front of a landmark front edge, up to the first car road'),
    10: ('R-forecourt', 'forecourt', 4, SR['R-forecourt']['baseConfidence'], SR['R-forecourt'],
         'ground between a building front edge and a road'),
    11: ('R-gap', 'building-gap', 4, SR['R-gap']['baseConfidence'], SR['R-gap'], 'narrow ground between two different footprints'),
    12: ('R-apron', 'apron', 4, SR['R-apron']['baseConfidence'], SR['R-apron'], 'remaining strip around a footprint'),
    13: ('T-scooter', 'scooter-parking', 5, SR['T-scooter']['baseConfidence'], {**SR['T-scooter'], 'when': 'groundFloor=commercial or shop POI near the footprint'},
         'scooter strip on the road side of a commercial forecourt (regional template)'),
    14: ('T-planter', 'planter', 5, SR['T-planter']['baseConfidence'], {**SR['T-planter'], 'when': 'groundFloor=residential'},
         'potted-plant strip along a residential facade (regional template)'),
    15: ('S-vegetation', 'vegetation-survey', 3, 0.55, {'codes': '01xxxx, 02xxxx'}, 'survey class forest or farmland'),
    16: ('S-vacant', 'vacant', 3, 0.55, {'codes': '0905xx'}, 'survey class vacant land'),
    17: ('S-construction', 'construction', 3, 0.5, {'codes': '050801'}, 'survey class under construction'),
    18: ('S-park', 'park-plaza-survey', 3, 0.45, {'codes': '070200'}, 'survey class park/green/plaza; surface not implied'),
    19: ('S-road-land', 'hard-survey', 3, 0.5, {'codes': '0305xx'}, 'survey class road land not covered by a mapped road ribbon'),
    20: ('U-unknown', 'unknown', 0, 0.0, {}, 'no evidence'),
    21: ('M-open-shelter', 'covered-ground', 1, 0.8, {'typology': 'open-shelter'},
         'ground under an OSM footprint whose recipe typology is open-shelter (roof on posts, open ground floor); collision is unchanged'),
}
RID = {v[0]: k for k, v in RULES.items()}
# survey categories that support each class (agreement raises, conflict lowers confidence)
SUPPORT = {
    'carriageway': ('0305',), 'footway': ('0305', '05', '0702'), 'shoulder': ('0305', '05'), 'drain': ('0305', '05'),
    'parking': ('0305', '0702', '0905'), 'temple-plaza': ('0506', '0702', '0305'),
    'forecourt': ('05', '0305'), 'apron': ('05', '0305'), 'building-gap': ('05',), 'scooter-parking': ('05', '0305'),
    'planter': ('05',), 'vegetation-osm': ('01', '02', '0702', '0905'), 'building': ('05', '06'),
    'covered-ground': ('05', '0702', '0305'),
}
CAR_EXCLUDE = ('footway', 'path', 'steps', 'pedestrian')
LANDMARK = tuple(RR['landmarkTypologies'])
# Key order of stats.lineLengthM. 04D-1 iterated a Python set here (order varied between runs); the order is now
# fixed to the one in the committed 04D-1 core layer so that file and its sha256 in the recipe stay unchanged.
LINE_ORDER = ('drain', 'curb', 'candidate-wall')


class Pilot:
    def __init__(self):
        x0, y0, x1, y1 = BOUNDS
        self.x0, self.y0 = x0, y0
        self.nc = int(round((x1 - x0) / RES))
        self.nr = int(round((y1 - y0) / RES))
        self.shape = (self.nr, self.nc)

    def px(self, pts, origin):
        ox, oy = origin
        return [((x + ox - self.x0) / RES, (BOUNDS[3] - (y + oy)) / RES) for x, y in pts]

    def poly(self, rings, origin=(0, 0)):
        img = Image.new('1', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for k, r in enumerate(rings):
            if len(r) >= 3:
                d.polygon(self.px(r, origin), fill=0 if k else 1)
        return np.array(img, dtype=bool)

    def label(self, items, origin=(0, 0)):
        img = Image.new('I', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for r, v in items:
            d.polygon(self.px(r, origin), fill=int(v))
        return np.array(img)

    def lines(self, items, origin):
        img = Image.new('1', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for segs, w in items:
            wp = max(1, int(round(w / RES)))
            for seg in segs:
                pts = self.px(seg, origin)
                d.line(pts, fill=1, width=wp)
                for x, y in pts:
                    d.ellipse([x - wp / 2, y - wp / 2, x + wp / 2, y + wp / 2], fill=1)
        return np.array(img, dtype=bool)

    def coords(self):
        j, i = np.meshgrid(np.arange(self.nc), np.arange(self.nr))
        return self.x0 + (j + .5) * RES, BOUNDS[3] - (i + .5) * RES


def edist(mask):
    if not mask.any():
        return np.full(mask.shape, np.inf), None
    d, idx = ndimage.distance_transform_edt(~mask, return_indices=True)
    return d * RES, idx


def front_edge(ring, idx, roads_car):
    """Recipe frontEdge when present (Phase 04B generator), else the edge nearest a road centreline (structure.ts)."""
    pts = list(ring[:-1] if math.dist(ring[0], ring[-1]) < .002 else ring)
    if sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts))) < 0:
        pts.reverse()   # structure.ts: rings are counter-clockwise before frontEdge is indexed
    n = len(pts)
    if idx is None:
        best = (1e9, 0)
        for k in range(n):
            mx, my = (pts[k][0] + pts[(k + 1) % n][0]) / 2, (pts[k][1] + pts[(k + 1) % n][1]) / 2
            for segs in roads_car:
                for s in segs:
                    for a, b in zip(s, s[1:]):
                        best = min(best, (seg_dist((mx, my), a, b), k))
        idx = best[1] if best[0] < 35 else None
        if idx is None:
            return None
    a, b = pts[idx % n], pts[(idx + 1) % n]
    ex, ey = b[0] - a[0], b[1] - a[1]
    L = math.hypot(ex, ey) or 1
    nx, ny = ey / L, -ex / L
    cx, cy = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    if (a[0] - cx) * nx + (a[1] - cy) * ny < 0:   # outward normal
        nx, ny = -nx, -ny
    return a, b, (ex / L, ey / L), (nx, ny), L


def seg_dist(p, a, b):
    ax, ay = a; bx, by = b; px_, py_ = p
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((px_ - ax) * dx + (py_ - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px_ - ax - t * dx, py_ - ay - t * dy)


def offset_lines(road_segs, width, offset, keep, origin, step=1.0, test_offset=None):
    """Polylines at +/- offset from each centreline, cut into `step` m pieces kept where keep(x, y) holds."""
    out = []
    ox, oy = origin
    for segs in road_segs:
        for s in segs:
            for side in (1, -1):
                cur = []
                for a, b in zip(s, s[1:]):
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    L = math.hypot(dx, dy)
                    if L < 1e-6:
                        continue
                    nx, ny = -dy / L * side, dx / L * side
                    k = max(1, int(L / step))
                    for t in range(k + 1):
                        x = a[0] + dx * t / k + nx * offset + ox; y = a[1] + dy * t / k + ny * offset + oy
                        to = offset if test_offset is None else test_offset
                        if keep(a[0] + dx * t / k + nx * to + ox, a[1] + dy * t / k + ny * to + oy):
                            cur.append((round(x, 2), round(y, 2)))
                        elif len(cur) >= 2:
                            out.append(cur); cur = []
                        else:
                            cur = []
                if len(cur) >= 2:
                    out.append(cur)
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True); ART.mkdir(parents=True, exist_ok=True)
    osm, catalog, tiles, recipes, _ = ga.load()
    tile = tiles[TILE]
    osm_tags = {e['id']: e.get('tags', {}) for e in osm['elements']}
    cand = json.loads((ROOT / 'data-src/phase04d/candidates/liu-qiu.landuse-candidate.json').read_text(encoding='utf-8'))
    lui = [json.loads(l) for fn in LUI_FILES for l in (ROOT / 'data-src/phase04d/candidates/lui' / fn).read_text(encoding='utf-8').splitlines() if l.strip()]
    rec = recipes['recipes']
    origin = (tile['properties']['gridEasting'], tile['properties']['gridNorthing'])
    P = Pilot()
    X, Y = P.coords()

    cls = np.full(P.shape, CID['unknown'], np.uint8)
    rule = np.full(P.shape, RID['U-unknown'], np.uint8)
    free = np.ones(P.shape, bool)

    def put(mask, cname, rname):
        m = mask & free
        cls[m] = CID[cname]; rule[m] = RID[rname]; free[m] = False
        return m

    land = np.zeros(P.shape, bool)
    for poly in tile['land']:
        land |= P.poly(poly, origin)
    put(~land, 'water', 'M-water')

    # buildings in or touching the block
    near = []
    for b in tile['buildings']:
        r = b['geometry'][0]
        if any(BOUNDS[0] - 40 <= x + origin[0] <= BOUNDS[2] + 40 and BOUNDS[1] - 40 <= y + origin[1] <= BOUNDS[3] + 40 for x, y in r):
            near.append(b)
    blab = P.label([(b['geometry'][0], k + 1) for k, b in enumerate(near)], origin).astype(np.int32)
    bmask = blab > 0
    def typ_of(b):
        t = rec.get(f"osm:way:{b['osmId']}", {}).get('typology')
        return t.get('value') if isinstance(t, dict) else t
    shelter = np.isin(blab, [k + 1 for k, b in enumerate(near) if typ_of(b) == 'open-shelter'])
    put(shelter & land, 'covered-ground', 'M-open-shelter')
    put(bmask, 'building', 'M-building')

    car, foot, car_q = [], [], []
    for r in tile['roads']:
        w = ga.road_width(r, osm_tags.get(r['osmId'], {}))
        if r['highway'] in CAR_EXCLUDE:
            foot.append((r['geometry'], w))
        else:
            car.append((r['geometry'], w))
            if w >= SR['R-shoulder']['minRoadWidthM']:
                car_q.append((r['geometry'], w))
    carm = P.lines(car, origin); footm = P.lines(foot, origin)
    put(carm, 'carriageway', 'M-road')
    put(footm, 'footway', 'M-footway')

    # mapped OSM polygons (candidate list, so currently excluded tags are visible); smaller polygon wins
    polys = []
    for a in cand['landUse']:
        kind = a['kind']
        cname = 'parking' if kind == 'parking' else 'vegetation-osm' if kind in ('wood', 'scrub', 'grass', 'forest', 'meadow', 'park', 'grassland') else None
        if not cname:
            continue
        m = P.poly([[(x - origin[0], y - origin[1]) for x, y in a['ring']]], origin)
        if m.any():
            polys.append((int(m.sum()), m, cname, a['id']))
    for _, m, cname, _ in sorted(polys, key=lambda t: t[0]):
        put(m, cname, 'M-parking' if cname == 'parking' else 'M-vegetation')

    # distances
    d_b, idx_b = edist(bmask)
    nearest_b = blab[idx_b[0], idx_b[1]]
    d_car_q, _ = edist(P.lines(car_q, origin))
    d_road, _ = edist(carm | footm)

    # second-nearest building distance (for gaps): distance to footprints other than the nearest one
    d_b2 = np.full(P.shape, np.inf)
    for k in range(1, len(near) + 1):
        mk = blab == k
        if not mk.any():
            continue
        dk, _ = edist(mk)
        other = nearest_b != k
        d_b2 = np.where(other, np.minimum(d_b2, dk), d_b2)
    # d_b2 above holds min distance to a footprint that is not the nearest one

    # shoulders and drains (livingSurfaces parameters)
    sw, dw = SR['R-shoulder']['widthM'], SR['R-drain']['widthM']
    near_b = d_b < SR['R-shoulder']['nearBuildingM']
    put((d_car_q > 0) & (d_car_q <= sw) & near_b & land, 'shoulder', 'R-shoulder')
    put((d_car_q > sw) & (d_car_q <= sw + dw) & near_b & land, 'drain', 'R-drain')

    # fronts
    fronts = {}
    for k, b in enumerate(near, start=1):
        r = rec.get(f"osm:way:{b['osmId']}", {})
        fe = (r.get('temple') or {}).get('frontEdge')
        if fe is None:
            fe = (r.get('frontEdge') or {}).get('value') if isinstance(r.get('frontEdge'), dict) else r.get('frontEdge')
        fronts[k] = (front_edge(b['geometry'][0], fe, [c[0] for c in car]), r)

    def typology(r):
        t = r.get('typology')
        return t.get('value') if isinstance(t, dict) else t

    def ground_floor(r):
        g = r.get('groundFloor')
        return g.get('value') if isinstance(g, dict) else g

    # landmark forecourt
    for k, (f, r) in fronts.items():
        if not f or (typology(r) or '') not in LANDMARK and osm_tags.get(near[k - 1]['osmId'], {}).get('building') not in LANDMARK:
            continue
        a, b, (ux, uy), (nx, ny), L = f
        ax, ay = a[0] + origin[0], a[1] + origin[1]
        along = (X - ax) * ux + (Y - ay) * uy
        depth = (X - ax) * nx + (Y - ay) * ny
        lm = SR['R-landmark-forecourt']; side, maxd = lm['sideMarginM'], lm['maxDepthM']
        box = (along > -side) & (along < L + side) & (depth > 0) & (depth < maxd)
        stop = np.full(int(L + 2 * side + 2) + 1, float(maxd))
        road_in = box & carm
        if road_in.any():
            bins = np.clip((along[road_in] + side).astype(int), 0, len(stop) - 1)
            np.minimum.at(stop, bins, depth[road_in])
        lim = stop[np.clip((along + side).astype(int), 0, len(stop) - 1)]
        put(box & (depth < lim) & land, 'temple-plaza', 'R-landmark-forecourt')

    # forecourt: in front half-plane of the nearest building
    in_front = np.zeros(P.shape, bool)
    depth_front = np.full(P.shape, np.inf)
    for k, (f, r) in fronts.items():
        if not f:
            continue
        a, b, (ux, uy), (nx, ny), L = f
        ax, ay = a[0] + origin[0], a[1] + origin[1]
        along = (X - ax) * ux + (Y - ay) * uy
        depth = (X - ax) * nx + (Y - ay) * ny
        m = (nearest_b == k) & (along > -1) & (along < L + 1) & (depth > 0)
        in_front |= m
        depth_front = np.where(m, depth, depth_front)
    fr = SR['R-forecourt']
    fc = (d_b <= fr['maxBuildingM']) & (d_road <= fr['maxRoadM']) & (d_b + d_road <= fr['maxSumM']) & in_front & land
    fmask = put(fc, 'forecourt', 'R-forecourt')
    put((d_b <= SR['R-gap']['maxEachM']) & (d_b2 <= SR['R-gap']['maxEachM']) & land, 'building-gap', 'R-gap')
    put((d_b <= SR['R-apron']['maxBuildingM']) & land, 'apron', 'R-apron')

    # templates inside forecourts (they replace forecourt pixels, keeping the rule id)
    shops = [p for p in tile['places'] if 'shop' in p['tags'] or p['tags'].get('amenity') in ('restaurant', 'cafe', 'bar', 'fast_food')]
    shop_b = set()
    for p in shops:
        x, y = p['center'][0] + origin[0], p['center'][1] + origin[1]
        i, j = int((BOUNDS[3] - y) / RES), int((x - BOUNDS[0]) / RES)
        if 0 <= i < P.nr and 0 <= j < P.nc and d_b[i, j] <= SR['T-scooter']['shopPoiWithinM']:
            shop_b.add(int(nearest_b[i, j]))
    for k, (f, r) in fronts.items():
        if not f:
            continue
        mine = fmask & (nearest_b == k)
        if not mine.any():
            continue
        if ground_floor(r) == 'commercial' or k in shop_b:
            m = mine & (d_road <= SR['T-scooter']['stripM'])
            cls[m] = CID['scooter-parking']; rule[m] = RID['T-scooter']
        elif ground_floor(r) == 'residential' and np.nanmax(np.where(mine, depth_front, 0)) >= SR['T-planter']['minDepthM']:
            m = mine & (depth_front <= SR['T-planter']['stripM'])
            cls[m] = CID['planter']; rule[m] = RID['T-planter']

    # survey (national land-use survey, 4 m cells): fills unknown; overrides inferred/template where it is surface-determining
    lui_code = np.full(P.shape, '', dtype=object)
    for s in lui:
        i0 = int((BOUNDS[3] - (s['y'] + 2)) / RES); j0 = int((s['x'] - 2 - BOUNDS[0]) / RES)
        lui_code[max(0, i0):i0 + 16, max(0, j0):j0 + 16] = s.get('Lcode_C3') or ''
    lui_str = lui_code.astype(str)
    starts = lambda pfx: np.char.startswith(lui_str, pfx)
    overridable = np.isin(rule, [RID[r] for r in ('R-forecourt', 'R-gap', 'R-apron', 'T-scooter', 'T-planter', 'U-unknown')])
    overrides = Counter()
    for cname, rname, mask in (('vegetation-survey', 'S-vegetation', starts('01') | starts('02')),
                               ('vacant', 'S-vacant', starts('0905')),
                               ('construction', 'S-construction', starts('050801'))):
        m = mask & overridable & land
        for rr, n in Counter(rule[m].tolist()).items():
            overrides[f'{RULES[rr][0]}->{rname}'] += n
        cls[m] = CID[cname]; rule[m] = RID[rname]; free[m] = False
    unk = rule == RID['U-unknown']
    for cname, rname, mask in (('park-plaza-survey', 'S-park', starts('0702')), ('hard-survey', 'S-road-land', starts('0305'))):
        m = mask & unk & land
        cls[m] = CID[cname]; rule[m] = RID[rname]; unk &= ~m

    src = np.vectorize(lambda r: RULES[r][2])(rule).astype(np.uint8)

    # features: connected regions per (class, rule)
    feat = np.zeros(P.shape, np.uint16)
    features = []
    fid = 0
    px2 = RES * RES
    for rr in sorted(set(rule[land | (cls == CID['water'])].tolist())):
        lab, n = ndimage.label(rule == rr)
        for k, sl in enumerate(ndimage.find_objects(lab), start=1):
            m = lab[sl] == k
            area = float(m.sum() * px2)
            if area < 0.5:   # drains (0.18 m) are kept as lines, not as raster features
                continue
            fid += 1
            feat[sl][m] = fid
            ii, jj = np.nonzero(m)
            ys, xs = Y[sl][m], X[sl][m]
            cname = RULES[rr][1]
            codes = Counter(c[:4] for c in lui_str[sl][m] if c)
            n_c = sum(codes.values())
            sup = SUPPORT.get(cname)
            agree = None
            conf = RULES[rr][3]
            if sup and n_c:
                agree = sum(v for c, v in codes.items() if c.startswith(sup)) / n_c
                conf = conf + 0.15 if agree >= 0.6 else conf - 0.15 if agree < 0.2 else conf
            if RULES[rr][2] == 5:
                conf = min(conf, 0.5)   # a regional template never outranks a geometric rule
            bid = None
            if cname in ('building',):
                bid = f"osm:way:{near[int(np.bincount(blab[sl][m]).argmax()) - 1]['osmId']}"
            features.append({
                'id': f'pf-{fid:04d}', 'class': cname, 'rule': RULES[rr][0], 'source': SOURCES[RULES[rr][2]][0],
                'confidence': round(max(0.0, min(1.0, conf)), 2), 'replaceable': RULES[rr][2] not in (1,),
                'areaM2': round(area, 2),
                'centroidEPSG3826': [round(float(xs.mean()), 2), round(float(ys.mean()), 2)],
                'bboxEPSG3826': [round(float(xs.min() - RES / 2), 2), round(float(ys.min() - RES / 2), 2),
                                 round(float(xs.max() + RES / 2), 2), round(float(ys.max() + RES / 2), 2)],
                'surveyCodes': dict(codes.most_common(4)), 'surveyAgreement': None if agree is None else round(agree, 2),
                **({'derivedFrom': bid} if bid else {}),
            })

    # frontages: per building with a front edge, which zones lie in front of it and how deep (metres from the facade)
    frontages = []
    zone_of = {'forecourt': 'forecourt', 'scooter-parking': 'scooter', 'planter': 'planter', 'temple-plaza': 'forecourt'}
    for k, (f, r) in fronts.items():
        b = near[k - 1]
        c = [sum(p[0] for p in b['geometry'][0]) / len(b['geometry'][0]) + origin[0],
             sum(p[1] for p in b['geometry'][0]) / len(b['geometry'][0]) + origin[1]]
        if not (BOUNDS[0] <= c[0] < BOUNDS[2] and BOUNDS[1] <= c[1] < BOUNDS[3]):
            continue
        entry = {'buildingId': f"osm:way:{b['osmId']}", 'frontEdge': None, 'zones': []}
        if f:
            a, _, _, (nx, ny), L = f
            entry['frontEdge'] = {'lengthM': round(L, 2), 'outwardBearingDeg': round(math.degrees(math.atan2(nx, ny)) % 360)}
            ax, ay = a[0] + origin[0], a[1] + origin[1]
            depth = (X - ax) * nx + (Y - ay) * ny
            for cname, zk in zone_of.items():
                m = (cls == CID[cname]) & (nearest_b == k) & in_front
                if cname == 'temple-plaza':
                    m = (cls == CID[cname]) & (depth > 0)
                    if (typology(r) or '') not in LANDMARK:
                        continue
                if m.sum() * px2 < 0.5:
                    continue
                ids = sorted({f'pf-{int(v):04d}' for v in np.unique(feat[m]) if v})
                rid = int(np.bincount(rule[m]).argmax())
                entry['zones'].append({'kind': zk, 'class': cname, 'fromFacadeM': round(float(depth[m].min()), 2),
                                       'toFacadeM': round(float(depth[m].max()), 2), 'areaM2': round(float(m.sum() * px2), 2),
                                       'evidence': EVIDENCE[SOURCES[RULES[rid][2]][0]], 'rule': RULES[rid][0], 'surfaceFeatureIds': ids})
        frontages.append(entry)

    # lines: curbs, drains (vector, 1 m pieces) and candidate walls
    def keep_factory(require_free_ground):
        def keep(x, y):
            j, i = int((x - BOUNDS[0]) / RES), int((BOUNDS[3] - y) / RES)
            if not (0 <= i < P.nr and 0 <= j < P.nc):
                return False
            if carm[i, j] or bmask[i, j] or not land[i, j] or d_b[i, j] >= SR['R-shoulder']['nearBuildingM']:
                return False
            return True
        return keep
    lines = []
    for segs, w in car_q:
        for pl in offset_lines([segs], w, w / 2, keep_factory(True), origin, test_offset=w / 2 + sw + dw / 2):
            lines.append({'class': 'curb', 'rule': 'R-curb', 'source': 'rule-inferred', 'confidence': 0.45, 'replaceable': True,
                          'heightM': RR['edge']['curbHeightM'], 'polylineEPSG3826': pl})
        for pl in offset_lines([segs], w, w / 2 + sw + dw / 2, keep_factory(True), origin):
            lines.append({'class': 'drain', 'rule': 'R-drain', 'source': 'rule-inferred', 'confidence': 0.4, 'replaceable': True,
                          'widthM': dw, 'polylineEPSG3826': pl})
    # candidate walls: boundary between forecourts of two different residential buildings
    walls = defaultdict(list)
    fore = (cls == CID['forecourt']) | (cls == CID['planter'])
    for di, dj in ((0, 1), (1, 0)):
        a = fore[:P.nr - di, :P.nc - dj] & fore[di:, dj:]
        la, lb = nearest_b[:P.nr - di, :P.nc - dj], nearest_b[di:, dj:]
        m = a & (la != lb)
        for i, j in zip(*np.nonzero(m)):
            ka, kb = sorted((int(la[i, j]), int(lb[i, j])))
            ra, rb = fronts[ka][1], fronts[kb][1]
            if ground_floor(ra) == 'residential' and ground_floor(rb) == 'residential':
                walls[(ka, kb)].append((X[i, j], Y[i, j]))
    for (ka, kb), pts in walls.items():
        if len(pts) < SR['T-lot-wall']['minPixels']:
            continue
        A = np.array(pts); c = A.mean(0); u = np.linalg.svd(A - c)[2][0]
        t = (A - c) @ u
        p0, p1 = c + u * t.min(), c + u * t.max()
        if math.dist(p0, p1) < SR['T-lot-wall']['minLengthM']:
            continue
        lines.append({'class': 'candidate-wall', 'rule': 'T-lot-wall', 'source': 'regional-template', 'confidence': SR['T-lot-wall']['baseConfidence'], 'replaceable': True,
                      'heightM': round(sum(RR['frontage']['lotWallHeightM']) / 2, 2), 'between': [f"osm:way:{near[ka - 1]['osmId']}", f"osm:way:{near[kb - 1]['osmId']}"],
                      'polylineEPSG3826': [[round(float(p0[0]), 2), round(float(p0[1]), 2)], [round(float(p1[0]), 2), round(float(p1[1]), 2)]]})

    # stats
    total = float(P.nr * P.nc * px2)
    by_class = {CLASSES[c][0]: round(float((cls == c).sum() * px2), 1) for c in CLASSES if (cls == c).any()}
    by_source = {SOURCES[s][0]: round(float(((src == s) & land).sum() * px2), 1) for s in SOURCES}
    land_m2 = float(land.sum() * px2)
    lui_hist = Counter((s.get('Lcode_C3') or 'none') + ' ' + (s.get('NAME') or '') for s in lui)
    stats = {
        'areaM2': total, 'landM2': round(land_m2, 1), 'byClassM2': by_class,
        'bySourceLandPct': {k: round(100 * v / land_m2, 2) for k, v in by_source.items()},
        'unknownLandPct': round(100 * float(((cls == CID['unknown']) & land).sum() * px2) / land_m2, 2),
        'unknownBySurveyM2': {k: round(v * px2, 1) for k, v in Counter(
            (c[:4] if c else 'none') for c in lui_str[(cls == CID['unknown']) & land]).most_common()},
        'surveyOverridesPx': dict(overrides), 'surveySamples': len(lui), 'surveyHistogram': dict(lui_hist.most_common()),
        'lines': dict(Counter(l['class'] for l in lines)),
        'lineLengthM': {k: round(sum(sum(math.dist(a, b) for a, b in zip(l['polylineEPSG3826'], l['polylineEPSG3826'][1:])) for l in lines if l['class'] == k), 1)
                        for k in LINE_ORDER if any(l['class'] == k for l in lines)},
        'features': len(features),
    }
    doc = {
        '$type': 'StreetBlockSurfaceLayer', 'schemaVersion': 1, 'status': 'candidate',
        'blockId': 'liu-qiu/baisha-pilot-01', 'regionProfileId': recipes['regionProfileId'], 'tileId': TILE,
        'regionRules': REGION_RULES.resolve().relative_to(ROOT).as_posix() if REGION_RULES.resolve().is_relative_to(ROOT) else REGION_RULES.name,
        'crs': 'EPSG:3826', 'boundsEPSG3826': list(BOUNDS), 'resolutionM': RES,
        'raster': {'classes': f'{PREFIX}-semantics.png (R=class, G=source, B=rule)', 'features': f'{PREFIX}-features.png (uint16 feature index, 0 = none)',
                   'origin': 'top-left = (minE, maxN)', 'rows': P.nr, 'cols': P.nc},
        'classes': [{'id': k, 'key': v[0], 'label': v[1], 'semantic': v[3], 'surfaceHint': v[4]} for k, v in CLASSES.items()],
        'sources': [{'id': k, 'key': v[0], 'label': v[1], 'phase04Evidence': EVIDENCE[v[0]]} for k, v in SOURCES.items()],
        'rules': [{'id': k, 'key': v[0], 'class': v[1], 'source': SOURCES[v[2]][0], 'baseConfidence': v[3], 'parameters': v[4], 'description': v[5]}
                  for k, v in RULES.items() if k],
        'confidence': 'rule base value; +0.15 when >= 60% of survey samples in the feature support the class, -0.15 when < 20%',
        'provenance': {
            'osm': {'snapshot': '2026-12-09T17:20:05Z', 'license': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors'},
            'survey': {'name': '國土利用現況調查成果（指定坐標查詢 API）', 'provider': '內政部國土測繪中心', 'dataset': 'https://data.gov.tw/dataset/168062',
                       'license': '政府資料開放授權條款-第1版', 'surveyYear': sorted({s.get('LYEAR') for s in lui if s.get('LYEAR')}),
                       'sampling': '4 m grid, cell = nearest sample', 'kept': 'separate layer (source id 3); never merged into OSM-derived records'},
            'recipes': recipes['provenanceId'],
            'manualAnnotation': 'none: no orthophoto with a verified open licence (docs/phase-04d-data-sources.md)',
        },
        'stats': stats, 'frontages': frontages, 'features': features, 'lines': lines,
    }
    if AREA != 'core':
        doc = {**doc, 'areaRole': AREA, 'areaId': _AREA['id'], 'areaSet': 'data-src/phase04d/pilot/areas.json'}
    (OUT / f'{PREFIX}-semantics.json').write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    Image.fromarray(np.dstack([cls, src, rule]).astype(np.uint8), 'RGB').save(OUT / f'{PREFIX}-semantics.png', optimize=True)
    Image.fromarray(feat.astype(np.uint16)).save(OUT / f'{PREFIX}-features.png')
    maps(P, cls, src, lui_str, lines, land, X, Y)
    print(json.dumps(stats, ensure_ascii=False, indent=1))


def maps(P, cls, src, lui_str, lines, land, X, Y, scale=3):
    def up(rgb):
        return Image.fromarray(rgb).resize((P.nc * scale // 2, P.nr * scale // 2), Image.NEAREST)

    def draw_lines(im, wall_only=False):
        d = ImageDraw.Draw(im); s = scale / 2 / RES
        col = {'curb': (255, 255, 255), 'drain': (40, 90, 200), 'candidate-wall': (20, 20, 20)}
        for l in lines:
            if wall_only and l['class'] != 'candidate-wall':
                continue
            pts = [((x - BOUNDS[0]) * s, (BOUNDS[3] - y) * s) for x, y in l['polylineEPSG3826']]
            d.line(pts, fill=col[l['class']], width=2 if l['class'] != 'candidate-wall' else 3)
        return d

    def legend(im, items, title):
        W = im.width + 420
        out = Image.new('RGB', (W, max(im.height, 40 + 28 * len(items))), (255, 255, 255)); out.paste(im, (0, 0))
        d = ImageDraw.Draw(out); f = ga.font(18)
        d.text((im.width + 16, 10), title, fill=(0, 0, 0), font=ga.font(20))
        for k, (c, t) in enumerate(items):
            y = 44 + k * 28
            d.rectangle([im.width + 16, y, im.width + 38, y + 20], fill=c, outline=(60, 60, 60))
            d.text((im.width + 48, y), t, fill=(0, 0, 0), font=f)
        w_m, h_m = BOUNDS[2] - BOUNDS[0], BOUNDS[3] - BOUNDS[1]
        d.text((10, im.height - 26), f'{w_m:.0f} × {h_m:.0f} m｜EPSG:3826 [{BOUNDS[0]}, {BOUNDS[1]}, {BOUNDS[2]}, {BOUNDS[3]}]', fill=(0, 0, 0), font=ga.font(16))
        return out

    pal = np.array([CLASSES[k][2] if k in CLASSES else (0, 0, 0) for k in range(256)], np.uint8)
    im = up(pal[cls]); draw_lines(im)
    present = sorted(set(cls.flatten().tolist()) - {0})
    items = [(CLASSES[k][2], CLASSES[k][1]) for k in present] + [((255, 255, 255), '線：路緣（推估）'), ((40, 90, 200), '線：排水溝（推估）'), ((20, 20, 20), '線：候選圍牆（樣板）')]
    legend(im, items, '示範街區語意圖（候選）' if AREA == 'core' else 'Context Area 語意圖（候選）').save(ART / f'{PREFIX}-semantics.jpg', quality=92, subsampling=0)

    spal = {0: (230, 70, 160), 1: (40, 120, 60), 2: (90, 150, 110), 3: (60, 110, 210), 4: (245, 170, 60), 5: (200, 90, 200), 6: (0, 0, 0)}
    sp = np.array([spal.get(k, (0, 0, 0)) for k in range(256)], np.uint8)
    rgb = sp[src]; rgb[~land] = (205, 223, 230)
    im = up(rgb); draw_lines(im, wall_only=True)
    legend(im, [(spal[k], SOURCES[k][1]) for k in range(6)] + [((205, 223, 230), '水域')], '證據來源分布').save(ART / f'{PREFIX}-evidence.jpg', quality=92, subsampling=0)

    groups = [('0305', (110, 110, 120), '0305 道路及相關設施'), ('0501', (230, 140, 80), '0501 商業'), ('0502', (240, 200, 120), '0502 純住宅'),
              ('0503', (240, 170, 110), '0503 混合使用住宅'), ('0505', (170, 140, 120), '0505 倉儲'), ('0506', (210, 90, 80), '0506 宗教'),
              ('0508', (220, 200, 90), '0508 興建中'), ('0606', (120, 150, 170), '0606 環保設施'), ('0702', (120, 190, 150), '0702 公園綠地廣場'),
              ('0905', (200, 180, 140), '0905 空置地'), ('02', (60, 130, 70), '02 森林'), ('01', (170, 190, 80), '01 農業')]
    rgb = np.full(P.shape + (3,), (205, 223, 230), np.uint8)
    for pfx, c, _ in groups:
        rgb[np.char.startswith(lui_str, pfx)] = c
    bm = cls == CID['building']
    edge = bm & ~ndimage.binary_erosion(bm)
    rgb[edge] = (0, 0, 0)
    legend(up(rgb), [(c, t) for _, c, t in groups] + [((205, 223, 230), '無回傳（圖斑間隙或查無資料）'), ((0, 0, 0), '建物外框（OSM）')],
           '國土利用現況調查 2023（4 m 取樣）').save(ART / f'{PREFIX}-lui.jpg', quality=92, subsampling=0)


if __name__ == '__main__':
    main()
