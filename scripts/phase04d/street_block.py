"""Phase 04D-1: build the StreetBlockRecipe for the pilot block from data already on disk.

Reads data-src/phase04d/pilot/pilot-semantics.json (+ its two PNGs), the Phase 04B recipe set,
the published tile, the RegionProfile and the region street-block rules. Writes
data-src/phase04d/pilot/baisha-pilot-01.street-block.json.

The recipe holds references and claims only. It copies no source geometry: buildings and roads
are referenced by OSM ID, surfaces by file + sha256. Usage: python scripts/phase04d/street_block.py
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PILOT = ROOT / 'data-src/phase04d/pilot'
TILE = '3826-E186000-N2472000'
BLOCK = 'liu-qiu/baisha-pilot-01'


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def fnv1a32(text: str) -> int:
    h = 0x811C9DC5
    for b in text.encode('utf-8'):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def val(x):
    return x.get('value') if isinstance(x, dict) and 'value' in x else x


def main():
    layer_p = PILOT / 'pilot-semantics.json'
    layer = json.loads(layer_p.read_text(encoding='utf-8'))
    recipes_p = ROOT / f'data-src/phase04/building-appearances/{TILE}.json'
    recipes = json.loads(recipes_p.read_text(encoding='utf-8'))
    tile = json.loads((ROOT / f'public/assets/scenes/liu-qiu/{TILE}.json').read_text(encoding='utf-8'))
    osm = json.loads((ROOT / 'src/data/geography/liuqiu-osm.json').read_text(encoding='utf-8'))
    tags = {e['id']: e.get('tags', {}) for e in osm['elements']}
    region = json.loads((ROOT / f"data-src/phase04/region-profiles/{layer['regionProfileId']}.json").read_text(encoding='utf-8'))
    rules = json.loads((ROOT / layer['regionRules']).read_text(encoding='utf-8'))
    x0, y0, x1, y1 = layer['boundsEPSG3826']
    e0, n0 = tile['properties']['gridEasting'], tile['properties']['gridNorthing']
    landmark = set(rules['landmarkTypologies'])

    feats = {f['id']: f for f in layer['features']}
    buildings = []
    for fr in layer['frontages']:
        fid = fr['buildingId']
        r = recipes['recipes'].get(fid, {})
        osm_id = int(fid.split(':')[-1])
        b = next(b for b in tile['buildings'] if b['osmId'] == osm_id)
        ring = b['geometry'][0]
        area = abs(sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))) / 2
        typ = val(r.get('typology'))
        issues = []
        if area < 10:
            issues.append(f'footprint {area:.1f} m2: too small for a building module, keep as shed/annex or drop from frontage')
        if area > 400:
            issues.append(f'footprint {area:.0f} m2: probably several buildings merged in OSM; facade modules must follow party-wall splits, not one facade')
        t = tags.get(osm_id, {})
        poi = [p for p in tile['places'] if abs(p['center'][0] - sum(q[0] for q in ring) / len(ring)) < 6 and abs(p['center'][1] - sum(q[1] for q in ring) / len(ring)) < 6]
        if any(p['tags'].get('amenity') == 'toilets' for p in poi) and typ != 'open-shelter':
            issues.append(f'public toilet POI inside the footprint, recipe typology is {typ}: use mismatch (recipe needs an override)')
        role = 'landmark' if (typ in landmark or t.get('building') in landmark) else 'frontage' if fr['zones'] or fr['frontEdge'] else 'backlot'
        def claim(c, note=None):
            if not isinstance(c, dict):
                return {'value': c, 'evidence': 'unknown'}
            ev = c.get('evidence')
            out = {'value': c.get('value'), 'evidence': ev.get('kind', 'unknown') if isinstance(ev, dict) else (ev or 'unknown')}
            if note or c.get('note'):
                out['note'] = note or c['note']
            return out
        if role == 'landmark' and isinstance(val(r.get('temple')), dict):
            fe_claim = {'value': val(r['temple']).get('frontEdge'), 'evidence': 'data-inferred',
                        'note': 'Phase 04B: short end facing the nearest open approach; index into the counter-clockwise ring (structure.ts)'}
        else:
            fe_claim = claim(r.get('frontEdge'))
        zones = [{'kind': z['kind'], 'fromFacadeM': z['fromFacadeM'], 'toFacadeM': z['toFacadeM'], 'evidence': z['evidence'],
                  'confidence': round(min(feats[i]['confidence'] for i in z['surfaceFeatureIds']), 2) if z['surfaceFeatureIds'] else 0.0,
                  'surfaceFeatureIds': z['surfaceFeatureIds']} for z in fr['zones']]
        if val(r.get('arcade')):
            zones.insert(0, {'kind': 'arcade', 'fromFacadeM': -float(val(r['arcade']).get('depthM', 0)), 'toFacadeM': 0.0,
                             'evidence': r['arcade'].get('evidence', {}).get('kind', 'regional-template') if isinstance(r['arcade'].get('evidence'), dict) else 'regional-template',
                             'confidence': 0.3, 'surfaceFeatureIds': []})
        modules = []
        if role == 'landmark':
            modules = ['temple-column-v1', 'temple-bracket-v1', 'temple-ridge-end-v1', 'temple-eave-v1']
        elif val(r.get('module')) == 'townhouse':
            modules = ['window-frame-v1', 'eave-trim-v1', 'parapet-cap-v1'] + (['balcony-rail-v1'] if val(r.get('balconies')) else []) + \
                      (['arcade-column-v1'] if val(r.get('arcade')) else []) + (['storefront-v1'] if val(r.get('groundFloor')) == 'commercial' else [])
        buildings.append({'featureId': fid, 'role': role, 'recipe': {'set': rel(recipes_p), 'id': fid},
                          'frontEdge': fe_claim, 'frontageZones': zones, 'modules': modules, 'dataIssues': issues})

    streets = []
    for rd in tile['roads']:
        if not any(x0 <= p[0] + e0 < x1 and y0 <= p[1] + n0 < y1 for s in rd['geometry'] for p in s):
            continue
        t = tags.get(rd['osmId'], {})
        car = rd['highway'] not in ('footway', 'path', 'steps', 'pedestrian')
        streets.append({
            'osmWayId': rd['osmId'], 'highway': rd['highway'], 'name': rd.get('name') or '',
            'widthM': {'value': rd['widthM'], 'evidence': 'gis'} if rd.get('widthM') else
                      {'value': None, 'evidence': 'data-inferred', 'note': 'structure.ts width rule by highway class (no width/lanes tag)'},
            'edge': ({'curb': {'value': True, 'evidence': 'data-inferred', 'note': 'R-curb near buildings'},
                      'shoulderM': {'value': rules['edge']['shoulderM'], 'evidence': 'data-inferred'},
                      'drain': {'value': rules['edge']['drainM'], 'evidence': 'data-inferred'}} if car else {}),
        })

    furn = {f['where']: f for f in region.get('streetFurniture', [])}
    props = []
    if 'frontage-parking' in furn:
        props.append({'slot': 'scooter-row', 'anchor': 'surface-class', 'anchorKey': 'scooter-parking', 'assetSlot': 'frontage-parking',
                      'placement': {'mode': 'density', 'density': furn['frontage-parking'].get('density', 0.3), 'clearanceM': 0.6, 'avoid': ['door', 'drain']},
                      'evidence': 'regional-template'})
    if 'road-edge' in furn:
        props.append({'slot': 'street-lamp', 'anchor': 'line-class', 'anchorKey': 'curb', 'assetSlot': 'road-edge',
                      'placement': {'mode': 'spacing', 'spacingM': furn['road-edge'].get('spacingM', 28), 'clearanceM': 0.4, 'avoid': ['door', 'scooter-parking']},
                      'evidence': 'regional-template'})
    if 'doorway' in furn:
        props.append({'slot': 'door-planter', 'anchor': 'surface-class', 'anchorKey': 'planter', 'assetSlot': 'doorway',
                      'placement': {'mode': 'density', 'density': furn['doorway'].get('density', 0.25), 'clearanceM': 0.3, 'avoid': ['door']},
                      'evidence': 'regional-template'})

    veg = region.get('vegetation', {})
    groups = []
    for cls_key, kind, slot, ev in (('vegetation-osm', 'tree-group', 'tree', 'gis'), ('vegetation-survey', 'shrub-bed', 'shrub', 'gis'),
                                    ('planter', 'planter-row', 'groundcover', 'regional-template'), ('vacant', 'groundcover', 'groundcover', 'gis')):
        ids = [f['id'] for f in layer['features'] if f['class'] == cls_key]
        if ids and slot in veg:
            groups.append({'id': f'veg-{cls_key}', 'kind': kind, 'anchor': {'surfaceClass': cls_key, 'featureIds': ids},
                           'speciesSlot': slot, 'density': {'tree-group': 0.04, 'shrub-bed': 0.3, 'planter-row': 1.2, 'groundcover': 0.15}[kind], 'evidence': ev})

    temple = [b for b in buildings if b['role'] == 'landmark']
    sp = layer['provenance']
    recipe = {
        '$type': 'StreetBlockRecipe', 'schemaVersion': 1, 'status': 'candidate', 'blockId': BLOCK,
        'label': '白沙港城隍廟周邊示範街區（04D-1 候選）',
        'regionProfileId': layer['regionProfileId'], 'styleProfileId': recipes['styleProfileId'],
        'crs': 'EPSG:3826', 'boundsEPSG3826': layer['boundsEPSG3826'], 'contextMarginM': 20,
        'tileIds': [TILE], 'seed': {'algorithm': 'fnv1a32', 'input': BLOCK, 'value': fnv1a32(BLOCK)},
        'sources': [
            {'id': 'osm-2026-12-09', 'kind': 'gis', 'license': 'ODbL-1.0', 'attribution': sp['osm']['attribution'],
             'url': 'https://www.openstreetmap.org/copyright', 'snapshot': sp['osm']['snapshot']},
            {'id': 'nlsc-lui-2023', 'kind': 'official-survey', 'license': 'OGDL-Taiwan-1.0',
             'attribution': '內政部國土測繪中心 2023 國土利用現況調查成果（指定坐標查詢 API）, 政府資料開放授權條款-第1版 https://data.gov.tw/license',
             'url': sp['survey']['dataset'], 'snapshot': '2023-08', 'note': 'sampled on a 4 m grid; kept as its own source id'},
            {'id': 'phase04b-recipes', 'kind': 'project-rule', 'license': 'project-owned', 'attribution': 'Saunter Phase 04B generator',
             'note': recipes['provenanceId']},
            {'id': 'street-block-rules', 'kind': 'regional-template', 'license': 'project-owned', 'attribution': 'Saunter Phase 04D region rules',
             'note': layer['regionRules']},
        ],
        'surface': {'layer': {'path': rel(layer_p), 'sha256': sha(layer_p)},
                    'raster': {'path': rel(PILOT / 'pilot-semantics.png'), 'sha256': sha(PILOT / 'pilot-semantics.png')},
                    'features': {'path': rel(PILOT / 'pilot-features.png'), 'sha256': sha(PILOT / 'pilot-features.png')}},
        'buildings': buildings, 'streets': streets, 'props': props, 'vegetation': groups,
        'landmarks': [{'featureId': b['featureId'], 'forecourtClass': 'temple-plaza', 'moduleSet': 'temple-v1',
                       'note': 'front edge faces ~25 deg (NNE), straight onto the street; rule forecourt is small (about 8 m2 inside the block, about 44 m2 with a 30-40 m context margin). The survey marks 公園綠地廣場 beside it; it is kept as its own class, not promoted to plaza.'} for b in temple],
        'policy': {'mappedIsImmutable': True, 'templatesReplaceable': True, 'noNewGeography': True,
                   'realityLabel': 'Only osm-mapped / official-survey records describe what exists. rule-inferred and regional-template records are scene inference and must be shown as such in debug views and docs.'},
        'openQuestions': [
            'Codex: sampling the 0.25 m class raster in the terrain shader vs baking a per-chunk mask (contract C2).',
            'Codex: where the block recipe enters the runtime (only behind ?phase04d=pilot) and who owns the loader.',
            'User: whether a licensed orthophoto becomes available for manual annotation (currently none verified).',
        ],
    }
    out = PILOT / 'baisha-pilot-01.street-block.json'
    out.write_text(json.dumps(recipe, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(out, len(buildings), 'buildings', len(streets), 'streets', len(props), 'prop slots', len(groups), 'vegetation groups')


if __name__ == '__main__':
    main()
