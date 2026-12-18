"""Phase 04D-0 offline GIS audit (read-only on all source data).

Reads the saved OSM snapshot, the 11 published tiles, the region catalog and the
Phase 04B recipe file, and writes evidence to artifacts/phase04d/04d-0/:

  osm-inventory.json   raw OSM tags -> what each pipeline stage keeps (A / C evidence)
  coverage.json        per tile: land, buildings, roads, mapped land use, runtime
                       grass fallback, proposed semantic classes (mapped / inferred / unknown)
  (building-to-road gaps are in coverage.json: buildingRoadGapM, within10mOfBuilding*)
  pilot-area.json      100 x 100 m window search around the City God temple + building list
  harbour-candidate.json  second pilot candidate on the Baisha basin
  *.jpg                runtime-emulation map, semantic proposal map, evidence map, pilot map

Rasters are 0.5 m (tile local metres, row 0 = north). The runtime paints terrain per DEM
vertex (10 m grid), so these rasters are an upper bound of the detail the runtime can show.
Nothing in src/, public/ or data-src/ is written.
"""
from __future__ import annotations

import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/phase04d/04d-0'
RES = 0.5                      # metres per pixel
BAISHA = '3826-E186000-N2472000'
TEMPLE_ID = 727901180          # osm:way, the only building=temple with a Phase 04B recipe
FONT = 'C:/Windows/Fonts/msjh.ttc'

# ---------------------------------------------------------------- projection (port of scripts/project-twd97.mjs)
_A, _E2, _K, _LON0 = 6378137, .00669438002290, .9999, math.radians(121)
_EP2 = _E2 / (1 - _E2)


def twd97(lon: float, lat: float) -> tuple[float, float]:
    p, l = math.radians(lat), math.radians(lon)
    s, c, t = math.sin(p), math.cos(p), math.tan(p)
    N = _A / math.sqrt(1 - _E2 * s * s); T = t * t; C = _EP2 * c * c; D = c * (l - _LON0)
    M = _A * ((1 - _E2 / 4 - 3 * _E2 ** 2 / 64 - 5 * _E2 ** 3 / 256) * p
              - (3 * _E2 / 8 + 3 * _E2 ** 2 / 32 + 45 * _E2 ** 3 / 1024) * math.sin(2 * p)
              + (15 * _E2 ** 2 / 256 + 45 * _E2 ** 3 / 1024) * math.sin(4 * p) - 35 * _E2 ** 3 / 3072 * math.sin(6 * p))
    return (250000 + _K * N * (D + (1 - T + C) * D ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * _EP2) * D ** 5 / 120),
            _K * (M + N * t * (D * D / 2 + (5 - T + 9 * C + 4 * C * C) * D ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * _EP2) * D ** 6 / 720)))


def ring_area(r) -> float:
    return abs(sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r)))) / 2


# ---------------------------------------------------------------- source data
def load():
    osm = json.loads((ROOT / 'src/data/geography/liuqiu-osm.json').read_text(encoding='utf-8'))
    catalog = json.loads((ROOT / 'public/assets/scenes/liu-qiu.catalog.json').read_text(encoding='utf-8'))
    tiles = {m['tileId']: json.loads((ROOT / f"public/assets/scenes/liu-qiu/{m['tileId']}.json").read_text(encoding='utf-8'))
             for m in catalog['manifests']}
    recipes = json.loads((ROOT / f'data-src/phase04/building-appearances/{BAISHA}.json').read_text(encoding='utf-8'))
    env = json.loads((ROOT / 'public/assets/environment/manifest.json').read_text(encoding='utf-8'))
    return osm, catalog, tiles, recipes, env


# Runtime rules, read from code (kept here as data so the report can cite them).
CATALOG_LANDUSE = ['grass', 'farmland', 'orchard', 'forest', 'meadow', 'harbour', 'residential', 'commercial', 'industrial']
CATALOG_NATURAL = ['scrub', 'wood', 'grassland', 'sand', 'beach', 'bare_rock', 'shingle']
CATALOG_SURFACE = re.compile(r'paving_stones|concrete|asphalt|gravel|compacted|rock|sand')


def catalog_keeps(tags: dict) -> bool:
    """scripts/generate-scene-catalog.mjs `areas` filter (closed ways only, natural=water dropped)."""
    if tags.get('natural') == 'water':
        return False
    return (tags.get('landuse') in CATALOG_LANDUSE or tags.get('natural') in CATALOG_NATURAL
            or (tags.get('area') == 'yes' and bool(CATALOG_SURFACE.search(tags.get('surface', '')))))


def road_width(road: dict, tags: dict) -> float:
    """src/scene/structure.ts makeRoads width rule."""
    t = road['highway']
    if road.get('widthM') and road['widthM'] > 1:
        return min(10, max(2, road['widthM']))
    if t in ('footway', 'path', 'steps', 'pedestrian'):
        return 1.65
    if tags.get('lanes'):
        try:
            return min(10, max(3, float(tags['lanes']) * 2.8))
        except ValueError:
            pass
    return 3.2 if t == 'service' else 6.2 if t == 'tertiary' else 4.4


# ---------------------------------------------------------------- semantic classes
# id: (zh label, colour, evidence)  evidence: mapped / inferred / unknown / none
CLASSES = {
    0: ('海／圖幅外', (205, 223, 230), 'none'),
    1: ('建物足跡', (120, 96, 90), 'mapped'),
    2: ('車道（OSM 線＋推估寬度）', (70, 72, 78), 'mapped'),
    3: ('人行道／步道／階梯', (150, 140, 128), 'mapped'),
    4: ('停車空間', (95, 110, 150), 'mapped'),
    5: ('廣場／行人區', (196, 160, 112), 'mapped'),
    6: ('水泥硬鋪面（明確 surface）', (170, 170, 165), 'mapped'),
    7: ('港區／工業用地', (140, 150, 160), 'mapped'),
    8: ('農地／果園', (196, 178, 96), 'mapped'),
    9: ('自然植被（林、灌叢、草地）', (86, 140, 80), 'mapped'),
    10: ('墓地', (150, 120, 160), 'mapped'),
    11: ('沙灘、礫灘、岩石', (226, 206, 150), 'mapped'),
    12: ('運動場／泳池／其他已知', (110, 170, 190), 'mapped'),
    13: ('住宅前庭（推估）', (232, 140, 90), 'inferred'),
    14: ('建物周邊硬鋪面（推估）', (236, 190, 150), 'inferred'),
    15: ('港邊作業帶（推估）', (180, 196, 214), 'inferred'),
    16: ('岸邊（推估）', (230, 222, 196), 'inferred'),
    17: ('未知：聚落內', (230, 70, 160), 'unknown'),
    18: ('未知：聚落外', (250, 250, 250), 'unknown'),
    19: ('軍事用地（範圍已知、地表未知）', (160, 160, 120), 'mapped'),
}
REQUIRED = {'道路': [2], '水泥硬鋪面': [6, 7], '住宅前庭': [13], '停車空間': [4], '廣場': [5], '農地': [8],
            '自然植被': [9], '裸地': [11], '岸邊': [11, 16], '未知地表': [17, 18]}

# Runtime emulation (src/scene/surfaces.ts + structure.ts). id: (label, colour)
RUNTIME = {
    0: ('海', (205, 223, 230)), 1: ('建物', (120, 96, 90)), 2: ('道路網格（ribbon）', (70, 72, 78)),
    3: ('明確 surface（mapped）', (170, 170, 165)), 4: ('水泥（regional：港區／工業／港邊 15 m）', (140, 150, 160)),
    5: ('土（regional：農地／果園）', (176, 140, 96)), 6: ('岩石（regional：海岸 30 m）', (200, 190, 170)),
    7: ('草（有 OSM 植被面）', (86, 140, 80)), 8: ('草（fallback：無任何資料）', (150, 200, 90)),
    9: ('草（fallback：落在白名單外的 OSM 面）', (230, 70, 160)),
    10: ('入口鋪面＋路肩排水溝（livingSurfaces，上限估計）', (240, 170, 60)),
}
LIVING_EXCLUDE = re.compile(r'warehouse|industrial|shed|roof|temple|church')


def raw_category(tags: dict) -> int | None:
    """Proposed semantic class for a raw OSM closed way (surface-level evidence only)."""
    if tags.get('amenity') == 'parking' or 'parking' in tags:
        return 4
    if tags.get('highway') == 'pedestrian' or tags.get('place') == 'square':
        return 5
    s = tags.get('surface', '')
    if tags.get('area') == 'yes' and re.search(r'concrete|asphalt|paving_stones|paved|sett|gravel|compacted', s):
        return 6
    lu, nat, lei = tags.get('landuse'), tags.get('natural'), tags.get('leisure')
    if lu in ('harbour', 'industrial', 'commercial', 'port'):
        return 7
    if lu == 'military':
        return 19
    if lu in ('farmland', 'orchard', 'allotments', 'greenhouse_horticulture'):
        return 8
    if lu in ('grass', 'forest', 'meadow', 'village_green') or nat in ('wood', 'scrub', 'grassland', 'heath') or lei in ('park', 'garden'):
        return 9
    if lu == 'cemetery' or tags.get('amenity') == 'grave_yard':
        return 10
    if nat in ('beach', 'sand', 'shingle', 'bare_rock', 'stone', 'scree'):
        return 11
    if lei in ('pitch', 'swimming_pool', 'track', 'playground'):
        return 12
    if nat in ('water', 'wetland'):
        return 0
    return None


# ---------------------------------------------------------------- raster helpers
class Grid:
    def __init__(self, tile: dict):
        p = tile['properties']
        self.e0, self.n0 = p['gridEasting'], p['gridNorthing']
        self.w, self.h = p.get('widthMeters', 1000), p.get('heightMeters', 1000)
        self.shape = (int(self.h / RES), int(self.w / RES))

    def px(self, pts, absolute=False):
        o = (self.e0, self.n0) if absolute else (0, 0)
        return [((x - o[0]) / RES, (self.h - (y - o[1])) / RES) for x, y in pts]

    def poly(self, rings, absolute=False):
        img = Image.new('1', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for k, r in enumerate(rings):
            if len(r) >= 3:
                d.polygon(self.px(r, absolute), fill=0 if k else 1)
        return np.array(img, dtype=bool)

    def lines(self, items):
        """items: [(segments, width_m)]; round joints like the runtime miter (approx)."""
        img = Image.new('1', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for segs, w in items:
            wp = max(1, int(round(w / RES)))
            for seg in segs:
                pts = self.px(seg)
                d.line(pts, fill=1, width=wp)
                for x, y in pts:
                    d.ellipse([x - wp / 2, y - wp / 2, x + wp / 2, y + wp / 2], fill=1)
        return np.array(img, dtype=bool)

    def label(self, items, absolute=False, mode='I'):
        """items: [(ring, value)] drawn in order; later items overwrite earlier ones."""
        img = Image.new(mode, self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for r, v in items:
            if len(r) >= 3:
                d.polygon(self.px(r, absolute), fill=int(v))
        return np.array(img)

    def polyline(self, rings, absolute=True):
        img = Image.new('1', self.shape[::-1], 0); d = ImageDraw.Draw(img)
        for r in rings:
            d.line(self.px(r, absolute), fill=1, width=1)
        return np.array(img, dtype=bool)

    def height(self, tile):
        t = tile['terrain']; step = t['sampleSpacingMeters']
        H = np.array([[v if v is not None else np.nan for v in row] for row in t['heightsMeters']], dtype=float)
        H = np.where(np.isnan(H), np.nanmean(H), H)
        rows, cols = self.shape
        n = self.h - (np.arange(rows) + .5) * RES; e = (np.arange(cols) + .5) * RES
        yy, xx = np.meshgrid(np.clip(n / step, 0, H.shape[0] - 1), np.clip(e / step, 0, H.shape[1] - 1), indexing='ij')
        return ndimage.map_coordinates(H, [yy, xx], order=1, mode='nearest')


def dist(mask: np.ndarray) -> np.ndarray:
    """Distance (m) to the nearest True pixel; inf if none."""
    if not mask.any():
        return np.full(mask.shape, np.inf)
    return ndimage.distance_transform_edt(~mask) * RES


# ---------------------------------------------------------------- per tile
def analyse_tile(tid, tile, catalog, osm_ways, osm_tags, rows_out):
    g = Grid(tile)
    land = np.zeros(g.shape, bool)
    for poly in tile['land']:
        land |= g.poly(poly)
    bids = [b['osmId'] for b in tile['buildings']]
    labels = g.label([(b['geometry'][0], k + 1) for k, b in enumerate(tile['buildings'])]).astype(np.int32)
    bmask = labels > 0
    car, foot = [], []
    hw = Counter(); hw_len = Counter()
    for r in tile['roads']:
        w = road_width(r, osm_tags.get(r['osmId'], {}))
        (foot if r['highway'] in ('footway', 'path', 'steps', 'pedestrian') else car).append((r['geometry'], w))
        L = sum(math.dist(s[i], s[i + 1]) for s in r['geometry'] for i in range(len(s) - 1))
        hw[r['highway']] += 1; hw_len[r['highway']] += L
    carm, footm = g.lines(car), g.lines(foot)
    roadm = carm | footm

    # catalog land use (what the runtime sees), sorted like surfaces.ts: explicit first, then smaller bbox first
    lu_kept = []
    for a in catalog['landUse']:
        xs = [p[0] for p in a['ring']]; ys = [p[1] for p in a['ring']]
        if max(xs) < g.e0 or min(xs) > g.e0 + g.w or max(ys) < g.n0 or min(ys) > g.n0 + g.h:
            continue
        explicit = bool(re.search(r'asphalt|paving_stones|sett|plates|concrete|gravel|compacted|shingle|rock|stone|sand|earth|dirt|ground|grass', a.get('surface', ''))) \
            or bool(re.search(r'sand|beach|bare_rock|shingle|grassland', a['kind']))
        lu_kept.append((not explicit, (max(xs) - min(xs)) * (max(ys) - min(ys)), a, explicit))
    lu_kept.sort(key=lambda t: (t[0], t[1]))
    harbor = g.polyline([h['ring'] for h in catalog['harborWater']])
    coast = g.polyline(catalog['coastline'])
    hd, cd = dist(harbor), dist(coast)
    hgt = g.height(tile)

    # ---- runtime emulation (surfaces.ts order)
    rt = np.full(g.shape, 8, np.uint8)
    lu_idx = g.label([(a['ring'], k + 1) for k, (_, _, a, _) in reversed(list(enumerate(lu_kept)))], True)  # first match wins
    assigned = lu_idx > 0
    kinds = np.array([''] + [a['kind'] for _, _, a, _ in lu_kept], dtype=object)
    expl = np.array([False] + [e for _, _, _, e in lu_kept])
    kind = kinds[lu_idx]
    rt[expl[lu_idx]] = 3
    is_wood = np.isin(kind, ['wood', 'forest', 'scrub'])
    hard = np.isin(kind, ['harbour', 'industrial', 'commercial'])
    rest = rt != 3
    m = rest & (((hd < 15) & (hgt < 5) & ~is_wood) | hard); rt[m] = 4; rest &= ~m
    m = rest & np.isin(kind, ['orchard', 'farmland']); rt[m] = 5; rest &= ~m
    m = rest & (cd < 30) & ~np.isin(kind, ['wood', 'forest']); rt[m] = 6; rest &= ~m
    m = rest & assigned; rt[m] = 7
    # raw OSM closed ways the catalog dropped (still grass in the runtime)
    dropped_by = Counter(); dropped_area = Counter(); drop_items = []; drop_keys = []
    raw_layers = []
    for w in osm_ways:
        cat = raw_category(w['tags'])
        if cat is None:
            continue
        ring = w['ring']
        xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
        if max(xs) < g.e0 or min(xs) > g.e0 + g.w or max(ys) < g.n0 or min(ys) > g.n0 + g.h:
            continue
        raw_layers.append((ring_area(ring), cat, w))
        if not catalog_keeps(w['tags']):
            key = tag_key(w['tags'])
            if key not in drop_keys:
                drop_keys.append(key)
            drop_items.append((ring, drop_keys.index(key) + 1)); dropped_by[key] += 1
    drop_idx = g.label(drop_items, True)
    dropped = (drop_idx > 0) & land
    for k, key in enumerate(drop_keys):
        dropped_area[key] = float(((drop_idx == k + 1) & land).sum() * RES * RES)
    rt[(rt == 8) & dropped] = 9
    rt[~land] = 0
    rt[bmask & land] = 1
    rt[roadm & land] = 2
    terrain_rt = rt.copy()

    # ---- livingSurfaces.ts overlay (default runtime), UPPER BOUND:
    # entrance aprons are assumed for every eligible building (the runtime also needs a door opening and
    # draws a tapered patch <= 0.96 x frontage); urban road shoulder 0.58 m + drain 0.18 m per side.
    centre = g.lines([(r['geometry'], RES) for r in tile['roads']])
    dc = dist(centre)
    rows_n, cols_n = g.shape
    def at(arr, p):
        i = int((g.h - p[1]) / RES); j = int(p[0] / RES)
        return arr[min(max(i, 0), rows_n - 1), min(max(j, 0), cols_n - 1)]
    db0 = dist(bmask)
    shoulders = []
    for r in tile['roads']:
        w = road_width(r, osm_tags.get(r['osmId'], {}))
        if w < 3.1:
            continue
        for seg in r['geometry']:
            for a, b in zip(seg, seg[1:]):
                if math.dist(a, b) < 2.2:
                    continue
                mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                if at(db0, mid) < 13 or at(hd, mid) < 12:
                    shoulders.append(([[a, b]], w + 2 * .76))
    aprons = []
    for k, b in enumerate(tile['buildings']):
        if LIVING_EXCLUDE.search(osm_tags.get(b['osmId'], {}).get('building', '')):
            continue
        ring = b['geometry'][0]; best = None
        for i in range(len(ring)):
            a, c = ring[i], ring[(i + 1) % len(ring)]
            if math.dist(a, c) < 2.4:
                continue
            d = at(dc, ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2))
            if d < 35 and (best is None or d < best[0]):
                best = (d, a, c)
        if best is None or best[0] > 12:
            continue
        d, a, c = best; span = math.dist(a, c)
        if span < 2.3:
            continue
        dx, dn = (c[0] - a[0]) / span, (c[1] - a[1]) / span
        nx, ny = dn, -dx
        mid = ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
        if at(labels, (mid[0] + nx, mid[1] + ny)) == k + 1:   # normal points inside: flip
            nx, ny = -nx, -ny
        depth = min(8, max(1.4, d + .25))
        P = lambda u, v: (a[0] + dx * u + nx * v, a[1] + dn * u + ny * v)
        aprons.append(([P(span * .02, .02), P(span * .98, .02), P(span * .98, depth), P(span * .02, depth)], 1))
    living = (g.lines(shoulders) | (g.label(aprons) > 0)) & land & ~bmask & ~roadm
    rt[living] = 10

    # ---- semantic proposal (priority: water > building > carriageway > footway > smaller mapped polygon > inferred > unknown)
    # larger first, smaller overwrite = smaller wins; 255 = no mapped polygon
    sem = g.label([(w['ring'], cat + 1) for _, cat, w in sorted(raw_layers, key=lambda t: -t[0])], True).astype(np.int32) - 1
    sem = np.where(sem < 0, 255, sem).astype(np.uint8)
    db, dr = dist(bmask), dist(roadm)
    unk = sem == 255
    # inferred forecourt: between a building and a road, both within 8 m and the pair within 12 m
    fore = unk & (db <= 8) & (dr <= 8) & (db + dr <= 12)
    sem[fore] = 13; unk &= ~fore
    apron = unk & (db <= 2); sem[apron] = 14; unk &= ~apron
    hz = unk & (hd < 15) & (hgt < 5); sem[hz] = 15; unk &= ~hz
    sh = unk & (cd < 30); sem[sh] = 16; unk &= ~sh
    settle = unk & (db <= 30); sem[settle] = 17; unk &= ~settle
    sem[unk] = 18
    sem[footm] = 3; sem[carm] = 2; sem[bmask] = 1; sem[~land] = 0

    px_area = RES * RES
    pub_land = sum(ring_area(p[0]) - sum(ring_area(h) for h in p[1:]) for p in tile['land'])
    land_m2 = float(land.sum() * px_area)
    rt_counts = {RUNTIME[k][0]: round(float((rt == k).sum() * px_area), 1) for k in RUNTIME if k}
    sem_counts = {CLASSES[k][0]: round(float((sem == k).sum() * px_area), 1) for k in CLASSES if k}
    ev = Counter()
    for k, (_, _, e) in CLASSES.items():
        if k:
            ev[e] += float((sem == k).sum() * px_area)

    # building-to-road gaps
    gaps = []
    if bids:
        mind = ndimage.minimum(dr, labels, index=np.arange(1, len(bids) + 1))
        for k, d in enumerate(np.atleast_1d(mind)):
            if np.isfinite(d):
                gaps.append(float(d))
    near_b = land & ~bmask & ~roadm & (db <= 10)
    grass_near = near_b & np.isin(rt, [8, 9])
    grass_near_terrain = near_b & np.isin(terrain_rt, [8, 9])
    # empty land for the overview: > 50 m from any building, road or mapped polygon
    anything = bmask | roadm | assigned | (sem <= 12) & (sem > 0)
    empty = land & (dist(anything) > 50)

    rows_out[tid] = {
        'tileId': tid, 'sizeM': [g.w, g.h], 'landM2': round(land_m2, 1),
        'gridLandM2': tile['properties']['landAreaM2'], 'publishedLandPolygonM2': round(pub_land, 1),
        'harbourWaterCarvedM2': round(tile['properties']['landAreaM2'] - pub_land, 1),
        'rasterLandErrorPct': round(100 * (land_m2 / pub_land - 1), 2),
        'buildings': len(tile['buildings']), 'buildingFootprintM2': round(float((bmask & land).sum() * px_area), 1),
        'roads': len(tile['roads']), 'roadLengthMByHighway': {k: round(v, 1) for k, v in hw_len.most_common()},
        'roadSurfaceM2': round(float((roadm & land).sum() * px_area), 1),
        'catalogLandUsePolygons': len(lu_kept), 'catalogLandUseM2': round(float((assigned & land).sum() * px_area), 1),
        'droppedOsmPolygons': dict(dropped_by), 'droppedOsmM2': {k: round(v, 1) for k, v in dropped_area.items()},
        'runtimeM2': rt_counts,
        'runtimeGrassFallbackPct': round(100 * float(((rt == 8) | (rt == 9)).sum() * px_area) / land_m2, 1) if land_m2 else None,
        'terrainGrassFallbackPct': round(100 * float(((terrain_rt == 8) | (terrain_rt == 9)).sum() * px_area) / land_m2, 1) if land_m2 else None,
        'livingSurfacesUpperBoundM2': round(float(living.sum() * px_area), 1),
        'semanticM2': sem_counts,
        'evidencePct': {k: round(100 * v / land_m2, 1) for k, v in ev.items()} if land_m2 else {},
        'buildingRoadGapM': hist(gaps, [0, .5, 2, 5, 10, 20, 50, 1e9]),
        'within10mOfBuildingM2': round(float(near_b.sum() * px_area), 1),
        'within10mOfBuildingRuntimeGrassPct': round(100 * float(grass_near.sum()) / max(1, float(near_b.sum())), 1),
        'within10mOfBuildingTerrainGrassPct': round(100 * float(grass_near_terrain.sum()) / max(1, float(near_b.sum())), 1),
        'emptyOver50mM2': round(float(empty.sum() * px_area), 1),
        'emptyOver50mPctOfLand': round(100 * float(empty.sum() * px_area) / land_m2, 1) if land_m2 else None,
        'places': len(tile['places']), 'landcoverCentres': len(tile['landcover']),
        'buildingTags': building_tags(tile, osm_tags),
    }
    return g, sem, rt, land, bmask, roadm, labels, bids, hd


def tag_key(t):
    for k in ('landuse', 'natural', 'leisure', 'amenity', 'highway', 'area'):
        if k in t:
            return f'{k}={t[k]}'
    return 'other'


def hist(values, edges):
    out = {}
    for a, b in zip(edges, edges[1:]):
        out[f'{a:g}-{b:g}' if b < 1e8 else f'>{a:g}'] = sum(1 for v in values if a <= v < b)
    if values:
        out['median'] = round(float(np.median(values)), 2)
    return out


def building_tags(tile, osm_tags):
    c = Counter(); n = len(tile['buildings'])
    for b in tile['buildings']:
        t = osm_tags.get(b['osmId'], {})
        c['building=' + t.get('building', '?')] += 1
        for k in ('building:levels', 'height', 'roof:shape', 'roof:colour', 'building:material', 'name', 'addr:housenumber', 'shop', 'amenity'):
            if k in t:
                c['has:' + k] += 1
    return {'total': n, **dict(c.most_common())}


# ---------------------------------------------------------------- raw OSM inventory
def inventory(osm, tiles, catalog):
    E = osm['elements']
    keys = ['building', 'highway', 'surface', 'landuse', 'natural', 'amenity', 'leisure', 'barrier', 'parking',
            'pedestrian', 'harbour', 'coastline', 'man_made', 'place', 'shop', 'tourism', 'historic', 'waterway',
            'area', 'service', 'footway', 'sidewalk', 'width', 'lanes', 'building:levels', 'height', 'roof:shape',
            'roof:colour', 'building:material', 'seamark:type', 'religion', 'craft', 'office', 'power', 'natural=tree']
    out = {'snapshot': osm['osm3s']['timestamp_osm_base'], 'elements': dict(Counter(e['type'] for e in E)), 'keys': {}}
    for k in keys:
        if '=' in k:
            a, b = k.split('=')
            out['keys'][k] = sum(1 for e in E if e.get('tags', {}).get(a) == b)
            continue
        c = Counter(e.get('tags', {}).get(k) for e in E if k in e.get('tags', {}))
        geom = Counter(e['type'] + ('-closed' if e['type'] == 'way' and closed(e) else '') for e in E if k in e.get('tags', {}))
        out['keys'][k] = {'count': sum(c.values()), 'values': dict(c.most_common(20)), 'geometry': dict(geom)}
    rel = [e for e in E if e['type'] == 'relation']
    out['relations'] = [{'id': r['id'], 'tags': r.get('tags', {}), 'members': len(r.get('members', []))} for r in rel]
    # pipeline stages per feature family
    in_tiles = {'roads': set(), 'buildings': set(), 'landcover': set(), 'places': set()}
    for t in tiles.values():
        for k in in_tiles:
            in_tiles[k] |= {x['osmId'] for x in t[k]}
    cat_ids = {int(a['id'].split(':')[-1]) for a in catalog['landUse']}
    fam = defaultdict(lambda: Counter())
    for e in E:
        t = e.get('tags', {})
        if not t:
            continue
        for key in ('landuse', 'natural', 'leisure', 'amenity', 'highway', 'building', 'area', 'man_made', 'barrier', 'parking'):
            if key not in t:
                continue
            fk = f'{key}={t[key]}' if key not in ('building', 'highway') else key
            c = fam[fk]
            c['raw'] += 1
            c['raw:' + e['type'] + ('-closed' if e['type'] == 'way' and closed(e) else '')] += 1
            for st, ids in in_tiles.items():
                if e['id'] in ids:
                    c['tile:' + st] += 1
            if e['id'] in cat_ids:
                c['catalog:landUse(polygon)'] += 1
    out['stages'] = {k: dict(v) for k, v in sorted(fam.items(), key=lambda kv: -kv[1]['raw'])}
    return out


def closed(e):
    g = e.get('geometry') or []
    return len(g) >= 4 and g[0]['lat'] == g[-1]['lat'] and g[0]['lon'] == g[-1]['lon']


# ---------------------------------------------------------------- drawing
def font(sz):
    try:
        return ImageFont.truetype(FONT, sz)
    except OSError:
        return ImageFont.load_default()


def colourise(arr, palette, inferred_ids=()):
    rgb = np.zeros(arr.shape + (3,), np.uint8)
    for k, (_, col, *_r) in palette.items():
        rgb[arr == k] = col
    if inferred_ids:   # diagonal hatch on inferred classes so inferred never reads as mapped
        yy, xx = np.indices(arr.shape)
        hatch = ((xx + yy) % 8) < 2
        m = np.isin(arr, list(inferred_ids)) & hatch
        rgb[m] = (rgb[m] * .55).astype(np.uint8)
    return rgb


def legend(img, palette, title, items=None, x=None):
    d = ImageDraw.Draw(img); f = font(15); ft = font(18)
    W, H = img.size
    x = W - 330 if x is None else x
    keys = items or [k for k in palette if k]
    h = 34 + 22 * len(keys)
    d.rectangle([x - 8, 8, W - 8, 8 + h], fill=(255, 255, 255))
    d.text((x, 12), title, fill=(0, 0, 0), font=ft)
    for i, k in enumerate(keys):
        y = 40 + 22 * i
        d.rectangle([x, y, x + 16, y + 16], fill=palette[k][1], outline=(60, 60, 60))
        lab = palette[k][0] + ('' if len(palette[k]) < 3 or palette[k][2] != 'inferred' else '（斜線）')
        d.text((x + 24, y - 2), lab, fill=(20, 20, 20), font=f)


def scalebar(img, m_per_px, metres, y_off=40):
    d = ImageDraw.Draw(img); f = font(14)
    L = metres / m_per_px; x0, y0 = 20, img.size[1] - y_off
    d.rectangle([x0 - 6, y0 - 22, x0 + L + 60, y0 + 12], fill=(255, 255, 255))
    d.line([x0, y0, x0 + L, y0], fill=(0, 0, 0), width=4)
    d.text((x0 + L + 6, y0 - 10), f'{metres} m', fill=(0, 0, 0), font=f)


def save_maps(tid, g, sem, rt, land):
    step = 4   # 2 m per output pixel
    s = sem[::step, ::step]; r = rt[::step, ::step]
    inferred = [k for k, v in CLASSES.items() if v[2] == 'inferred']
    a = Image.fromarray(colourise(s, CLASSES, inferred)); legend(a, CLASSES, f'語意提案 {tid}'); scalebar(a, RES * step, 200)
    a.save(OUT / f'semantic-{tid}.jpg', quality=92, subsampling=0)
    b = Image.fromarray(colourise(r, RUNTIME)); legend(b, RUNTIME, f'執行期地表重現 {tid}'); scalebar(b, RES * step, 200)
    b.save(OUT / f'runtime-surface-{tid}.jpg', quality=92, subsampling=0)
    ev = np.zeros(s.shape + (3,), np.uint8); ev[:] = (205, 223, 230)
    for k, (_, _, e) in CLASSES.items():
        if k:
            ev[s == k] = {'mapped': (60, 120, 200), 'inferred': (240, 170, 60), 'unknown': (230, 70, 160)}[e]
    c = Image.fromarray(ev)
    legend(c, {1: ('真實資料（OSM 面／線）', (60, 120, 200)), 2: ('推估（規則）', (240, 170, 60)), 3: ('未知', (230, 70, 160))}, f'證據來源 {tid}')
    scalebar(c, RES * step, 200)
    c.save(OUT / f'evidence-{tid}.jpg', quality=92, subsampling=0)


# ---------------------------------------------------------------- pilot window search
def pilot(tile, g, sem, bmask, roadm, labels, bids, osm_tags, recipes, hd):
    rec = recipes['recipes']
    idx = {b['osmId']: k for k, b in enumerate(tile['buildings'])}
    temple = tile['buildings'][idx[TEMPLE_ID]]
    tr = temple['geometry'][0]
    tc = (sum(p[0] for p in tr) / len(tr), sum(p[1] for p in tr) / len(tr))
    cent = {}
    areas = {}
    for k, b in enumerate(tile['buildings']):
        r = b['geometry'][0]
        cent[b['osmId']] = (sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
        areas[b['osmId']] = ring_area(r)
    # party walls: footprints that touch another footprint (0.6 m dilation) -> row houses
    touching = Counter()
    sl = ndimage.find_objects(labels)
    for k, s in enumerate(sl):
        if s is None:
            continue
        sub = labels[s] == k + 1
        grown = ndimage.binary_dilation(sub, iterations=2)
        others = set(np.unique(labels[s][grown & ~sub])) - {0, k + 1}
        touching[bids[k]] = len(others)
    places = tile['places']

    def window(cx, cy, size=100):
        x0, y0, x1, y1 = cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2
        inside = [bid for bid, (x, y) in cent.items() if x0 <= x < x1 and y0 <= y < y1]
        poi = [p for p in places if x0 <= p['center'][0] < x1 and y0 <= p['center'][1] < y1]
        i0, i1 = int((g.h - y1) / RES), int((g.h - y0) / RES); j0, j1 = int(x0 / RES), int(x1 / RES)
        sub = sem[max(0, i0):i1, max(0, j0):j1]
        cnt = {CLASSES[k][0]: round(float((sub == k).sum() * RES * RES), 1) for k in np.unique(sub) if k in CLASSES}
        roads = [r for r in tile['roads'] if any(x0 <= p[0] < x1 and y0 <= p[1] < y1 for s in r['geometry'] for p in s)]
        commercial_poi = [p for p in poi if any(k in p['tags'] for k in ('shop',)) or p['tags'].get('amenity') in ('restaurant', 'cafe', 'bar', 'fast_food') or p['tags'].get('tourism') in ('hotel', 'hostel', 'guest_house')]
        rows = [bid for bid in inside if touching[bid] >= 1 and areas[bid] < 400]
        detached = [bid for bid in inside if touching[bid] == 0 and 30 <= areas[bid] <= 250]
        veg = cnt.get(CLASSES[9][0], 0) + cnt.get(CLASSES[8][0], 0)
        checks = {
            '廟宇': TEMPLE_ID in inside,
            '連棟街屋（足跡相鄰）': len(rows),
            '一般住宅（獨棟 30–250 m²）': len(detached),
            '道路': sum(1 for r in roads if r['highway'] not in ('footway', 'path', 'steps')),
            '巷弄／步道': sum(1 for r in roads if r['highway'] in ('service', 'footway', 'path', 'steps', 'pedestrian')),
            '前庭（推估 m²）': cnt.get(CLASSES[13][0], 0),
            '商業 POI（OSM）': len(commercial_poi),
            '植栽或自然（OSM 面 m²）': veg,
        }
        ok = (checks['廟宇'] and checks['連棟街屋（足跡相鄰）'] >= 3 and checks['一般住宅（獨棟 30–250 m²）'] >= 1 and
              checks['道路'] >= 1 and checks['巷弄／步道'] >= 1 and checks['前庭（推估 m²）'] > 50 and
              checks['商業 POI（OSM）'] >= 1 and checks['植栽或自然（OSM 面 m²）'] > 0)
        score = (int(checks['廟宇']) * 4 + min(checks['連棟街屋（足跡相鄰）'], 10) / 5 + min(checks['一般住宅（獨棟 30–250 m²）'], 4) / 2
                 + min(checks['道路'], 3) / 3 + min(checks['巷弄／步道'], 3) / 3 + min(checks['前庭（推估 m²）'], 600) / 600
                 + min(checks['商業 POI（OSM）'], 4) / 2 + min(veg, 400) / 200)
        return {'centreLocal': [round(cx, 1), round(cy, 1)], 'centreEPSG3826': [round(g.e0 + cx, 1), round(g.n0 + cy, 1)],
                'boundsEPSG3826': [round(g.e0 + x0, 1), round(g.n0 + y0, 1), round(g.e0 + x1, 1), round(g.n0 + y1, 1)],
                'buildings': inside, 'checks': checks, 'meetsAll': bool(ok), 'score': round(score, 2), 'surfaceM2': cnt,
                'roads': [{'osmId': r['osmId'], 'highway': r['highway'], 'name': r['name']} for r in roads],
                'pois': [{'osmId': p['osmId'], **{k: v for k, v in p['tags'].items() if k in ('amenity', 'shop', 'tourism', 'name', 'religion', 'parking')}} for p in poi]}

    base = window(*tc)
    cands = []
    for dx in range(-120, 121, 10):
        for dy in range(-120, 121, 10):
            w = window(tc[0] + dx, tc[1] + dy)
            if w['checks']['廟宇']:
                cands.append(w)
    best = max(cands, key=lambda w: (w['meetsAll'], w['score']))
    rec_ids = {int(k.split(':')[-1]): v for k, v in rec.items()}

    def blist(w):
        out = []
        for bid in w['buildings']:
            t = osm_tags.get(bid, {}); r = rec_ids.get(bid)
            out.append({'id': f'osm:way:{bid}', 'footprintM2': round(areas[bid], 1), 'touchingFootprints': touching[bid],
                        'osm': {k: v for k, v in t.items() if k in ('building', 'name', 'building:levels', 'height', 'roof:shape', 'amenity', 'shop', 'religion', 'tourism')},
                        'recipe': None if r is None else {k: (r[k]['value'] if isinstance(r[k], dict) and 'value' in r[k] else r[k]) for k in ('typology', 'module', 'storeys', 'roof', 'groundFloor', 'arcade', 'wallFinish')},
                        'recipeEvidence': None if r is None else {k: r[k]['evidence']['kind'] for k in ('typology', 'storeys', 'roof', 'groundFloor') if isinstance(r[k], dict)}})
        return out
    base['buildingList'] = blist(base); best['buildingList'] = blist(best)
    return tc, base, best, cands


def pilot_map(tile, g, sem, tc, base, best, harbour):
    span = 260; cx, cy = tc[0] + 20, tc[1] + 20
    i0, i1 = int((g.h - (cy + span / 2)) / RES), int((g.h - (cy - span / 2)) / RES)
    j0, j1 = int((cx - span / 2) / RES), int((cx + span / 2) / RES)
    inferred = [k for k, v in CLASSES.items() if v[2] == 'inferred']
    sub = sem[i0:i1, j0:j1]
    img = Image.fromarray(colourise(sub, CLASSES, inferred)).resize((sub.shape[1] * 2, sub.shape[0] * 2), Image.NEAREST)
    canvas = Image.new('RGB', (img.size[0] + 360, img.size[1]), (255, 255, 255)); canvas.paste(img, (0, 0))
    d = ImageDraw.Draw(canvas); f = font(13)
    to = lambda x, y: ((x - (cx - span / 2)) / RES * 2, ((cy + span / 2) - y) / RES * 2)
    for w, col, lab in ((base, (0, 0, 0), '廟為中心 100×100 m'), (best, (220, 0, 0), '建議範圍')):
        b = w['boundsEPSG3826']; a = to(b[0] - g.e0, b[3] - g.n0); c = to(b[2] - g.e0, b[1] - g.n0)
        d.rectangle([a, c], outline=col, width=3); d.text((a[0] + 4, a[1] + 4), lab, fill=col, font=font(16))
    for n, bb in enumerate(best['buildingList']):
        bid = int(bb['id'].split(':')[-1]); b = next(x for x in tile['buildings'] if x['osmId'] == bid)
        r = b['geometry'][0]; x, y = to(sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
        d.text((x - 6, y - 7), str(n + 1), fill=(255, 255, 255), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
    legend(canvas, CLASSES, '示範街區候選', x=img.size[0] + 14)
    scalebar(canvas, RES / 2, 50)
    canvas.save(OUT / 'pilot-area.jpg', quality=92, subsampling=0)


def harbour_candidate(tile, g, catalog, osm_tags, env):
    """Short quay stretch of the Baisha basin with the most mapped harbour features."""
    basin = next(h for h in catalog['harborWater'] if h['id'] == 'osm:way:232294174')
    ring = [(x - g.e0, y - g.n0) for x, y in basin['ring']]
    pts = []
    for a, b in zip(ring, ring[1:]):
        L = math.dist(a, b)
        for t in np.arange(0, L, 10):
            pts.append((a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L))
    best = None
    for cx, cy in pts:
        x0, y0, x1, y1 = cx - 50, cy - 50, cx + 50, cy + 50
        poi = [p for p in tile['places'] if x0 <= p['center'][0] < x1 and y0 <= p['center'][1] < y1]
        b = [x for x in tile['buildings'] if x0 <= x['geometry'][0][0][0] < x1 and y0 <= x['geometry'][0][0][1] < y1]
        roads = [r for r in tile['roads'] if any(x0 <= p[0] < x1 and y0 <= p[1] < y1 for s in r['geometry'] for p in s)]
        score = 2 * sum(1 for p in poi if p['tags'].get('amenity') == 'ferry_terminal' or 'seamark:type' in p['tags']) + len(poi) * .5 + len(b) * .2 + len(roads) * .2
        if best is None or score > best[0]:
            best = (score, cx, cy, poi, b, roads)
    _, cx, cy, poi, b, roads = best
    placements = [p for p in env.get('regionPlacements', {}).get(BAISHA, []) if p.get('assetId') in ('fishing-boat', 'port-fixture')]
    return {'basin': basin['id'], 'centreEPSG3826': [round(g.e0 + cx, 1), round(g.n0 + cy, 1)],
            'boundsEPSG3826': [round(g.e0 + cx - 50, 1), round(g.n0 + cy - 50, 1), round(g.e0 + cx + 50, 1), round(g.n0 + cy + 50, 1)],
            'pois': [{'osmId': p['osmId'], **p['tags']} for p in poi], 'buildings': [f"osm:way:{x['osmId']}" for x in b],
            'roads': [{'osmId': r['osmId'], 'highway': r['highway'], 'name': r['name']} for r in roads],
            'osmHarbourObjects': {k: sum(1 for t in osm_tags.values() if k in t) for k in ('man_made', 'mooring', 'seamark:type', 'bollard', 'pier', 'breakwater')},
            'runtimeHarbourPlacementsInTile': [{'assetId': p.get('assetId'), 'local': p.get('position') or p.get('local')} for p in placements],
            'note': 'Second pilot candidate only. No harbour build in 04D-0.'}


def island_mosaic(results, catalog):
    e0 = min(r['g'].e0 for r in results.values()); n1 = max(r['g'].n0 + r['g'].h for r in results.values())
    e1 = max(r['g'].e0 + r['g'].w for r in results.values()); n0 = min(r['g'].n0 for r in results.values())
    step = 8   # 4 m per pixel
    W, H = int((e1 - e0) / (RES * step)), int((n1 - n0) / (RES * step))
    canvas = np.zeros((H, W, 3), np.uint8); canvas[:] = (205, 223, 230)
    for tid, r in results.items():
        g = r['g']; s = r['sem'][::step, ::step]
        ev = np.zeros(s.shape + (3,), np.uint8); ev[:] = (205, 223, 230)
        for k, (_, _, e) in CLASSES.items():
            if k:
                ev[s == k] = {'mapped': (60, 120, 200), 'inferred': (240, 170, 60), 'unknown': (230, 70, 160)}[e]
        ev[s == 1] = (30, 30, 30); ev[(s == 2) | (s == 3)] = (90, 90, 90)
        x = int((g.e0 - e0) / (RES * step)); y = int((n1 - (g.n0 + g.h)) / (RES * step))
        land = s != 0
        sub = canvas[y:y + s.shape[0], x:x + s.shape[1]]
        sub[land] = ev[land]
    img = Image.fromarray(canvas); d = ImageDraw.Draw(img); f = font(13)
    for tid, r in results.items():
        g = r['g']; x = (g.e0 - e0) / (RES * step); y = (n1 - (g.n0 + g.h)) / (RES * step)
        d.rectangle([x, y, x + g.w / (RES * step), y + g.h / (RES * step)], outline=(0, 0, 0))
        d.text((x + 4, y + 4), tid.replace('3826-', ''), fill=(0, 0, 0), font=f)
    pal = {1: ('建物', (30, 30, 30)), 2: ('道路／步道', (90, 90, 90)), 3: ('真實資料（OSM 面）', (60, 120, 200)),
           4: ('推估（規則）', (240, 170, 60)), 5: ('未知（執行期顯示為草）', (230, 70, 160))}
    big = img.resize((img.size[0] * 2, img.size[1] * 2), Image.NEAREST)
    legend(big, pal, '全島地表證據（11 圖幅）'); scalebar(big, RES * step / 2, 500)
    big.save(OUT / 'island-evidence.jpg', quality=92, subsampling=0)


# ---------------------------------------------------------------- main
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    osm, catalog, tiles, recipes, env = load()
    osm_tags = {e['id']: e.get('tags', {}) for e in osm['elements']}
    ways = []
    for e in osm['elements']:
        if e['type'] == 'way' and closed(e) and e.get('tags'):
            ways.append({'id': e['id'], 'tags': e['tags'], 'ring': [twd97(p['lon'], p['lat']) for p in e['geometry'][:-1]]})
        if e['type'] == 'relation':   # the single untagged multipolygon: keep members as evidence only
            pass
    inv = inventory(osm, tiles, catalog)
    (OUT / 'osm-inventory.json').write_text(json.dumps(inv, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    rows, results = {}, {}
    for tid, tile in tiles.items():
        g, sem, rt, land, bmask, roadm, labels, bids, hd = analyse_tile(tid, tile, catalog, ways, osm_tags, rows)
        results[tid] = {'g': g, 'sem': sem}
        if tid == BAISHA:
            save_maps(tid, g, sem, rt, land)
            tc, base, best, cands = pilot(tile, g, sem, bmask, roadm, labels, bids, osm_tags, recipes, hd)
            harbour = harbour_candidate(tile, g, catalog, osm_tags, env)
            pilot_map(tile, g, sem, tc, base, best, harbour)
            (OUT / 'pilot-area.json').write_text(json.dumps({
                'templeCentroidEPSG3826': [round(g.e0 + tc[0], 1), round(g.n0 + tc[1], 1)],
                'phase04bPilotCentreLocal': recipes['center'], 'phase04bRecipeRadiusM': recipes['radiusM'],
                'templeCentred': base, 'recommended': best,
                'windowsSearched': len(cands), 'windowsMeetingAll': sum(1 for c in cands if c['meetsAll'])},
                ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
            (OUT / 'harbour-candidate.json').write_text(json.dumps(harbour, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
        print(tid, 'grass-fallback %', rows[tid]['runtimeGrassFallbackPct'], 'evidence', rows[tid]['evidencePct'], file=sys.stderr)
    island_mosaic(results, catalog)
    tot = defaultdict(float)
    for r in rows.values():
        tot['landM2'] += r['landM2']
        for k, v in r['semanticM2'].items():
            tot['sem:' + k] += v
        for k, v in r['runtimeM2'].items():
            tot['rt:' + k] += v
    summary = {'landM2': round(tot['landM2'], 1),
               'semanticPct': {k[4:]: round(100 * v / tot['landM2'], 2) for k, v in tot.items() if k.startswith('sem:')},
               'runtimePct': {k[3:]: round(100 * v / tot['landM2'], 2) for k, v in tot.items() if k.startswith('rt:')}}
    cov = {'generatedBy': 'scripts/phase04d/gis_audit.py', 'rasterM': RES,
           'note': ('Runtime terrain is painted per DEM vertex (10 m). These 0.5 m rasters are the most detail the data could support. '
             'runtime* figures include an UPPER-BOUND emulation of livingSurfaces.ts (aprons for every eligible building, '
             'urban shoulders and drains); terrain* figures are the terrain classification alone. The true runtime value lies between them.'),
           'classes': {CLASSES[k][0]: CLASSES[k][2] for k in CLASSES if k}, 'requiredClasses': {k: [CLASSES[i][0] for i in v] for k, v in REQUIRED.items()},
           'island': summary, 'tiles': rows}
    (OUT / 'coverage.json').write_text(json.dumps(cov, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    print(json.dumps(summary, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
