"""Phase 04D-1/2: build the StreetBlockRecipe for the pilot block from data already on disk.

Reads data-src/phase04d/pilot/pilot-semantics.json (+ its two PNGs), the Phase 04B recipe set,
the published tile, the RegionProfile and the region street-block rules. Writes
data-src/phase04d/pilot/baisha-pilot-01.street-block.json.

The recipe holds references and claims only. It copies no source geometry: buildings and roads
are referenced by OSM ID, surfaces by file + sha256. Usage: python scripts/phase04d/street_block.py

SAUNTER_BLOCK_AREA=context (Phase 04D-2, U-09) writes data-src/phase04d/context/baisha-pilot-01.context.street-block.json:
a recipe that `extends` the core recipe (file + sha256) and lists only the buildings and streets the core one does
not. Its module IDs are concrete catalog IDs (data-src/phase04d/modules/street-modules.catalog.json); the core
recipe keeps its 04D-1 names, which the catalog resolves through `aliases`. The core output is unchanged.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PILOT = ROOT / 'data-src/phase04d/pilot'
TILE = '3826-E186000-N2472000'
BLOCK = 'liu-qiu/baisha-pilot-01'
AREA = os.environ.get('SAUNTER_BLOCK_AREA', 'core')
CONTEXT = ROOT / 'data-src/phase04d/context'
CORE_RECIPE = PILOT / 'baisha-pilot-01.street-block.json'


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
    layer_dir, prefix = (PILOT, 'pilot') if AREA == 'core' else (CONTEXT, AREA)
    layer_p = layer_dir / f'{prefix}-semantics.json'
    core = json.loads(CORE_RECIPE.read_text(encoding='utf-8')) if AREA != 'core' else None
    core_buildings = {b['featureId'] for b in core['buildings']} if core else set()
    core_streets = {s['osmWayId'] for s in core['streets']} if core else set()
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
    buildings, unreciped = [], []
    for fr in layer['frontages']:
        fid = fr['buildingId']
        if fid in core_buildings:
            continue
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
        if role == 'landmark' and AREA == 'core':
            modules = ['temple-column-v1', 'temple-bracket-v1', 'temple-ridge-end-v1', 'temple-eave-v1']
        elif role == 'landmark':
            modules = ['temple-column-v1-base', 'temple-column-v2-capital', 'temple-bracket-v2', 'temple-beam-end-v2', 'temple-ridge-end-v1', 'temple-eave-tile-v1']
        elif AREA != 'core' and val(r.get('roof')) == 'temple-canopy':
            role = 'landmark-annex'
            modules = ['temple-column-v1-base', 'temple-column-v2-capital', 'temple-bracket-v2']
        elif val(r.get('module')) == 'townhouse' and AREA == 'core':
            modules = ['window-frame-v1', 'eave-trim-v1', 'parapet-cap-v1'] + (['balcony-rail-v1'] if val(r.get('balconies')) else []) + \
                      (['arcade-column-v1'] if val(r.get('arcade')) else []) + (['storefront-v1'] if val(r.get('groundFloor')) == 'commercial' else [])
        elif val(r.get('module')) == 'townhouse':
            modules = ['window-frame-v1-0912', 'window-frame-v1-1514', 'window-frame-v1-1814', 'eave-trim-v1-head', 'eave-trim-v1-mid', 'eave-trim-v1-tail',
                       'rain-awning-v2-1200', 'parapet-cap-v1'] + \
                      (['balcony-rail-v1-mid', 'balcony-rail-v1-post', 'balcony-bracket-v1'] if val(r.get('balconies')) else []) + \
                      (['arcade-column-v1'] if val(r.get('arcade')) else []) + (['storefront-v1', 'rain-awning-v2-2000'] if val(r.get('groundFloor')) == 'commercial' else [])
        if AREA != 'core' and not r:
            unreciped.append({'featureId': fid, 'dataIssues': issues + ['no Phase 04B recipe for this footprint: typology and modules cannot be chosen until a recipe exists (export-recipes.mjs)']})
            continue
        buildings.append({'featureId': fid, 'role': role, 'recipe': {'set': rel(recipes_p), 'id': fid},
                          'frontEdge': fe_claim, 'frontageZones': zones, 'modules': modules, 'dataIssues': issues})

    streets = []
    for rd in tile['roads']:
        if not any(x0 <= p[0] + e0 < x1 and y0 <= p[1] + n0 < y1 for s in rd['geometry'] for p in s):
            continue
        if rd['osmId'] in core_streets:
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

    if AREA != 'core' and rules.get('modulePools', {}).get('frontage-life'):
        props.append({'slot': 'frontage-life', 'anchor': 'surface-class', 'anchorKey': 'forecourt', 'assetSlot': 'module-pool:frontage-life',
                      'placement': {'mode': 'density', 'density': 0.12, 'clearanceM': 0.5, 'avoid': ['door', 'drain', 'scooter-parking']},
                      'evidence': 'regional-template'})
    if AREA != 'core' and rules.get('modulePools', {}).get('temple-forecourt'):
        props.append({'slot': 'temple-forecourt', 'anchor': 'surface-class', 'anchorKey': 'covered-ground', 'assetSlot': 'module-pool:temple-forecourt',
                      'placement': {'mode': 'density', 'density': 0.02, 'clearanceM': 1.2, 'avoid': ['door']},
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
                    'raster': {'path': rel(layer_dir / f'{prefix}-semantics.png'), 'sha256': sha(layer_dir / f'{prefix}-semantics.png')},
                    'features': {'path': rel(layer_dir / f'{prefix}-features.png'), 'sha256': sha(layer_dir / f'{prefix}-features.png')}},
        'buildings': buildings, 'streets': streets, 'props': props, 'vegetation': groups,
        'landmarks': [{'featureId': b['featureId'], 'forecourtClass': 'temple-plaza', 'moduleSet': 'temple-v1',
                       'note': 'front edge faces ~25 deg (NNE). The forecourt in front is roofed by osm:way:1211555070 (amenity=shelter, recipe open-shelter / temple-canopy): its ground is class covered-ground (85 m2 inside the block, the rest north of it). Rule plaza outside the canopy is small (7 m2 inside). The survey marks 公園綠地廣場 to the east; kept as its own class, not promoted to plaza.'} for b in temple],
        'policy': {'mappedIsImmutable': True, 'templatesReplaceable': True, 'noNewGeography': True,
                   'realityLabel': 'Only osm-mapped / official-survey records describe what exists. rule-inferred and regional-template records are scene inference and must be shown as such in debug views and docs.'},
        'openQuestions': [
            'Codex: sampling the 0.25 m class raster in the terrain shader vs baking a per-chunk mask (contract C2).',
            'Codex: where the block recipe enters the runtime (only behind ?phase04d=pilot) and who owns the loader.',
            'User: whether a licensed orthophoto becomes available for manual annotation (currently none verified).',
        ],
    }
    if AREA != 'core':
        recipe = context_recipe(recipe, core)
        recipe['unrecipedBuildings'] = unreciped
    out = PILOT / 'baisha-pilot-01.street-block.json' if AREA == 'core' else CONTEXT / 'baisha-pilot-01.context.street-block.json'
    out.write_text(json.dumps(recipe, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(out, len(buildings), 'buildings', len(streets), 'streets', len(props), 'prop slots', len(groups), 'vegetation groups')


def context_recipe(recipe, core):
    """Context Area recipe (U-09): extends the core recipe; only what the core recipe does not already hold."""
    areas_p = PILOT / 'areas.json'
    out = {k: v for k, v in recipe.items() if k not in ('contextMarginM', 'openQuestions', 'landmarks')}
    out['blockId'] = BLOCK + '/context'
    out['label'] = '白沙港城隍廟周邊示範街區 Context Area（04D-2 候選，只作脈絡）'
    out['areaRole'] = 'context'
    out['extends'] = {'path': rel(CORE_RECIPE), 'sha256': sha(CORE_RECIPE)}
    out['areaSet'] = {'path': rel(areas_p), 'sha256': sha(areas_p)}
    out['moduleCatalog'] = {'path': rel(ROOT / 'data-src/phase04d/modules/street-modules.catalog.json'),
                            'sha256': sha(ROOT / 'data-src/phase04d/modules/street-modules.catalog.json')}
    out['seed'] = core['seed']
    out['landmarks'] = [{'featureId': lm['featureId'], 'forecourtClass': lm['forecourtClass'], 'moduleSet': 'temple-v1',
                         'note': 'Landmark held by the core recipe. In the context layer the whole canopy osm:way:1211555070 and its covered ground lie inside the area.'}
                        for lm in core.get('landmarks', [])]
    out['openQuestions'] = ['Codex: sample the core and context textures separately, or merge at run time with core priority (docs/phase-04d-2-contract-sync.md Q6).']
    return out


if __name__ == '__main__':
    main()
