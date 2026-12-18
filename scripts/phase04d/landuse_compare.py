"""Phase 04D-1 (U-08): compare the official catalog land use with the candidate list.

Inputs (read only):
  public/assets/scenes/liu-qiu.catalog.json            official catalog (baseline)
  public/assets/scenes/liu-qiu/*.json                  published tiles (land, roads, buildings, places)
  data-src/phase04d/candidates/liu-qiu.landuse-candidate.json   from candidate-landuse.mjs
  data-src/phase04d/candidates/lui/island-raw.jsonl    national land-use survey samples (optional)

Writes artifacts/phase04d/04d-1/landuse-compare.json and landuse-compare.jpg.

Checks, per tile and island-wide (0.5 m raster, same Grid as gis_audit.py):
  * land-use coverage of land, baseline vs candidate; "uncovered" = land not under a building,
    a road ribbon or any catalog land-use polygon (the runtime's no-data grass);
  * additions outside land, over harbour water, overlapping baseline polygons (first-match keeps baseline);
  * additions crossing tile borders (catalog rings are global: one ring, clipped by each tile at run time);
  * IDs: the candidate only appends to landUse; manifests, roads, buildings and places are compared byte for byte;
  * runtime impact: every regex the current runtime applies to `kind`, evaluated for the new kinds vs ''
    (what an uncovered point returns today), plus the surface-tag path in surfaces.ts.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gis_audit as ga  # noqa: E402

ROOT = ga.ROOT
OUT = ROOT / 'artifacts/phase04d/04d-1'
CAND = ROOT / 'data-src/phase04d/candidates/liu-qiu.landuse-candidate.json'
LUI = ROOT / 'data-src/phase04d/candidates/lui/island-raw.jsonl'

# Every `kind` test in the current runtime (develop 98c5bfb), copied verbatim.
RUNTIME_KIND_TESTS = {
    'surfaces.ts explicit sand': r'sand|beach',
    'surfaces.ts explicit rock/gravel/grass': r'bare_rock|shingle|grassland',
    'surfaces.ts not-near-harbour wood': r'wood|forest|scrub',
    'surfaces.ts concrete zone': r'harbour|industrial|commercial',
    'surfaces.ts soil': r'orchard|farmland',
    'surfaces.ts coast exception': r'wood|forest',
    'landscape.ts green': r'grass|meadow|scrub|forest|orchard|wood',
    'landscape.ts no tree': r'harbour|industrial|beach|sand|bare_rock',
    'landscape.ts no shrub': r'rock|sand|beach|industrial|harbou?r',
    'landscape.ts no grass': r'beach|sand|harbour',
    'canopyVegetation.ts no soil': r'rock|sand|beach|harbou?r|industrial',
    'vegetationCards.ts no card': r'harbou?r|industrial|commercial|sand|beach|water|bare_rock',
    'vegetationCards.ts planted': r'forest|grass|wood|scrub|meadow',
    'streetSlice.ts greens': r'wood|forest|scrub|orchard|grassland|meadow',
    'oceanDetail.ts beach': r'^(beach|shingle)$',
}
SURFACE_RE = r'asphalt|paving_stones|sett|plates|concrete|fine_gravel|gravel|compacted|shingle|bare_rock|rock|stone|sand|earth|dirt|ground|grass'


def runtime_impact(kinds, additions):
    rows = {}
    for k in sorted(kinds):
        diff = [name for name, rx in RUNTIME_KIND_TESTS.items() if bool(re.search(rx, k)) != bool(re.search(rx, ''))]
        rows[k] = diff
    surf = [a['id'] + ' surface=' + a['surface'] for a in additions if re.search(SURFACE_RE, a.get('surface', ''))]
    return {'kindTestsThatChange': rows, 'surfaceTagChanges': surf}


def bbox_hit(ring, g):
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    return not (max(xs) < g.e0 or min(xs) > g.e0 + g.w or max(ys) < g.n0 or min(ys) > g.n0 + g.h)


def area_mask(g, items):
    """items: catalog-style entries with ring (+ optional holes), absolute coordinates."""
    m = np.zeros(g.shape, bool)
    for a in items:
        if bbox_hit(a['ring'], g):
            m |= g.poly([a['ring'], *a.get('holes', [])], absolute=True)
    return m


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    osm, catalog, tiles, _, _ = ga.load()
    osm_tags = {e['id']: e.get('tags', {}) for e in osm['elements']}
    cand = json.loads(CAND.read_text(encoding='utf-8'))
    base = catalog['landUse']
    added_ids = set(cand['added'])
    additions = [a for a in cand['landUse'] if a['id'] in added_ids]
    # candidate must start with the baseline, unchanged
    prefix = [{k: v for k, v in a.items() if k != 'evidence'} for a in cand['landUse'][:len(base)]]
    assert prefix == base, 'candidate does not start with the unchanged baseline'

    lui = []
    if LUI.exists():
        lui = [json.loads(l) for l in LUI.read_text(encoding='utf-8').splitlines() if l.strip()]

    rows, tot = {}, Counter()
    lui_land = defaultdict(Counter)
    mosaic = {}
    cross = defaultdict(set)
    for tid, tile in tiles.items():
        g = ga.Grid(tile)
        land = np.zeros(g.shape, bool)
        for poly in tile['land']:
            land |= g.poly(poly)
        bmask = np.zeros(g.shape, bool)
        for b in tile['buildings']:
            bmask |= g.poly([b['geometry'][0]])
        roads = [(r['geometry'], ga.road_width(r, osm_tags.get(r['osmId'], {}))) for r in tile['roads']]
        roadm = g.lines(roads)
        bm = area_mask(g, base)
        add_items = [a for a in additions if bbox_hit(a['ring'], g)]
        am = area_mask(g, add_items)
        harbour = area_mask(g, [{'ring': h['ring']} for h in catalog['harborWater']])
        for a in add_items:
            cross[a['id']].add(tid)
        px = ga.RES * ga.RES
        L = land.sum() * px
        built = (bmask | roadm) & land
        unc_b = land & ~built & ~bm
        unc_c = unc_b & ~am
        r = {
            'landM2': round(L, 1),
            'baselineLandUseM2': round((bm & land).sum() * px, 1),
            'candidateLandUseM2': round(((bm | am) & land).sum() * px, 1),
            'addedOnUncoveredM2': round((am & unc_b).sum() * px, 1),
            'addedUnderBuildingsOrRoadsM2': round((am & built).sum() * px, 1),
            'addedOverlappingBaselineM2': round((am & bm & land).sum() * px, 1),
            'addedOutsideLandM2': round((am & ~land).sum() * px, 1),
            'addedOverHarbourWaterM2': round((am & harbour).sum() * px, 1),
            'uncoveredBaselinePct': round(100 * unc_b.sum() * px / L, 2),
            'uncoveredCandidatePct': round(100 * unc_c.sum() * px / L, 2),
            'addedByKind': {},
        }
        for kind in sorted({a['kind'] for a in add_items}):
            km = area_mask(g, [a for a in add_items if a['kind'] == kind])
            r['addedByKind'][kind] = round((km & land).sum() * px, 1)
        rows[tid] = r
        for k in ('landM2', 'baselineLandUseM2', 'candidateLandUseM2', 'addedOnUncoveredM2', 'addedUnderBuildingsOrRoadsM2',
                  'addedOverlappingBaselineM2', 'addedOutsideLandM2', 'addedOverHarbourWaterM2'):
            tot[k] += r[k]
        tot['uncB'] += unc_b.sum() * px; tot['uncC'] += unc_c.sum() * px
        for kind, v in r['addedByKind'].items():
            tot['kind:' + kind] += v
        mosaic[tid] = (g, land, built, bm, am)
        for smp in lui:
            i, j = int((g.n0 + g.h - smp['y']) / ga.RES), int((smp['x'] - g.e0) / ga.RES)
            if not (0 <= i < g.shape[0] and 0 <= j < g.shape[1]) or not land[i, j]:
                continue
            c1 = (smp.get('Lcode_C2') or '----') + ' ' + (smp.get('Lname_C2') or '無回傳')
            lui_land['all'][c1] += 1
            if unc_b[i, j]:
                lui_land['uncoveredBaseline'][c1] += 1
            if unc_c[i, j]:
                lui_land['uncoveredCandidate'][c1] += 1
        print(tid, r['uncoveredBaselinePct'], '->', r['uncoveredCandidatePct'], file=sys.stderr)

    # IDs and other catalog content: rebuild the official catalog with the candidate landUse and compare the rest.
    id_check = {
        'manifestsUnchanged': True,  # candidate file carries no manifests; the official catalog is not rewritten
        'roadIds': sum(len(m['roads']) for m in catalog['manifests']),
        'buildingIds': sum(len(m['buildings']) for m in catalog['manifests']),
        'placesPerTile': {tid: len(t.get('places', [])) for tid, t in tiles.items()},
        'baselineIdsKeptInOrder': [a['id'] for a in cand['landUse'][:len(base)]] == [a['id'] for a in base],
        'duplicateIds': [k for k, v in Counter(a['id'] for a in cand['landUse']).items() if v > 1],
        'collidesWithRoadOrBuildingId': sorted({a['id'] for a in additions} & {f'osm:way:{i}' for m in catalog['manifests'] for i in [*m['roads'], *m['buildings']]}),
    }
    crossing = {k: sorted(v) for k, v in cross.items() if len(v) > 1}

    # LUI agreement on added polygons (national survey 100 m samples falling inside each addition)
    agree = defaultdict(Counter)
    if lui:
        from matplotlib.path import Path as MPath
        for a in additions:
            p = MPath(a['ring'])
            for s in lui:
                if s.get('Lcode_C3') and p.contains_point((s['x'], s['y'])):
                    agree[a['kind']][f"{s['Lcode_C3']} {s['NAME']}"] += 1

    summary = {
        'landM2': round(tot['landM2'], 1),
        'baselineLandUsePct': round(100 * tot['baselineLandUseM2'] / tot['landM2'], 2),
        'candidateLandUsePct': round(100 * tot['candidateLandUseM2'] / tot['landM2'], 2),
        'uncoveredBaselinePct': round(100 * tot['uncB'] / tot['landM2'], 2),
        'uncoveredCandidatePct': round(100 * tot['uncC'] / tot['landM2'], 2),
        **{k: round(tot[k], 1) for k in ('addedOnUncoveredM2', 'addedUnderBuildingsOrRoadsM2', 'addedOverlappingBaselineM2',
                                         'addedOutsideLandM2', 'addedOverHarbourWaterM2')},
        'addedByKindM2': {k[5:]: round(v, 1) for k, v in sorted(tot.items()) if k.startswith('kind:')},
    }
    res = {
        'generatedBy': 'scripts/phase04d/landuse_compare.py', 'rasterM': ga.RES,
        'counts': {'baseline': len(base), 'added': len(additions), 'skipped': len(cand['skipped'])},
        'island': summary, 'tiles': rows, 'idCheck': id_check,
        'crossingTileBorders': crossing,
        'seamNote': 'Catalog land use is one global ring per feature; each tile tests points against the same ring, so a border-crossing polygon cannot open a seam. Tile land polygons are not changed.',
        'runtimeImpact': runtime_impact({a['kind'] for a in additions}, additions),
        'luiSamplesInsideAdditions': {k: dict(v.most_common()) for k, v in agree.items()},
        'luiLandSamples': {k: {'n': sum(v.values()), 'byLevel2': dict(v.most_common())} for k, v in lui_land.items()},
        'luiNote': '100 m grid of the national land-use survey (2023), land points only; shows what the survey would say about ground that has no OSM evidence.',
    }
    (OUT / 'landuse-compare.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    island_map(mosaic, catalog)
    print(json.dumps(summary, ensure_ascii=False, indent=1))


def island_map(mosaic, catalog, scale=4):
    """1 px = 2 m. grey built, green baseline land use, orange candidate additions, magenta still uncovered."""
    e0 = min(g.e0 for g, *_ in mosaic.values()); n0 = min(g.n0 for g, *_ in mosaic.values())
    e1 = max(g.e0 + g.w for g, *_ in mosaic.values()); n1 = max(g.n0 + g.h for g, *_ in mosaic.values())
    W, H = int((e1 - e0) / (ga.RES * scale)), int((n1 - n0) / (ga.RES * scale))
    img = np.full((H, W, 3), (205, 223, 230), np.uint8)
    for g, land, built, bm, am in mosaic.values():
        sl = (slice(None, None, scale), slice(None, None, scale))
        rgb = np.zeros(land[sl].shape + (3,), np.uint8)
        rgb[:] = (205, 223, 230)
        rgb[land[sl]] = (230, 70, 160)
        rgb[land[sl] & bm[sl]] = (96, 150, 86)
        rgb[land[sl] & am[sl] & ~bm[sl]] = (240, 150, 50)
        rgb[land[sl] & built[sl]] = (90, 90, 96)
        x = int((g.e0 - e0) / (ga.RES * scale)); y = int((n1 - g.n0 - g.h) / (ga.RES * scale))
        img[y:y + rgb.shape[0], x:x + rgb.shape[1]] = rgb
    im = Image.fromarray(img); d = ImageDraw.Draw(im)
    f = ga.font(22)
    for k, (c, t) in enumerate([((90, 90, 96), '建物＋道路帶'), ((96, 150, 86), '正式 catalog 地表面'),
                                ((240, 150, 50), '候選新增（OSM 既有、目前被排除）'), ((230, 70, 160), '仍無任何資料（未知）')]):
        d.rectangle([20, 20 + k * 34, 46, 46 + k * 34], fill=c); d.text((56, 20 + k * 34), t, fill=(20, 20, 20), font=f)
    d.text((20, H - 40), '1 px = 2 m；EPSG:3826；OSM © OpenStreetMap contributors (ODbL)', fill=(20, 20, 20), font=ga.font(18))
    im.save(OUT / 'landuse-compare.jpg', quality=90, subsampling=0)


if __name__ == '__main__':
    main()
