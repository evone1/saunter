"""Phase 04D-1: pilot camera set C1-C7 with geometric checks (answers Codex 14e7c8b).

Writes data-src/phase04d/pilot/cameras.json. Conventions (also in the file):
  * positions EPSG:3826 metres and tile-local (E - 186000, N - 2472000); Three.js = (x, h, -n)
  * bearing = degrees clockwise from grid north (EPSG:3826 +N), 0 = north, 90 = east
  * eye height = terrain height at the eye (runtime `height(x, n)`) + eyeM; FOV vertical degrees
Checks per pose (from the published tile, read only):
  * the eye / player point is outside every footprint, with >= 0.6 m clearance (player capsule)
  * C2: the target edge is not a party wall (phase04b/index.ts partyEdges: edge midpoint within 0.9 m of a
    neighbour edge -> blank wall), and the sight line eye -> edge midpoint crosses no other footprint
Usage: python scripts/phase04d/cameras.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from matplotlib.path import Path as MPath

ROOT = Path(__file__).resolve().parents[2]
TILE = '3826-E186000-N2472000'
E0, N0 = 186000.0, 2472000.0
BOUNDS = (186591.0, 2472502.8, 186691.0, 2472602.8)


def ccw(ring):
    pts = list(ring[:-1] if math.dist(ring[0], ring[-1]) < .002 else ring)
    if sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts))) < 0:
        pts.reverse()
    return pts


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dy * dy
    t = 0 if not L else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def ring_dist(p, ring):
    return min(seg_dist(p, ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring)))


def bearing(dx, dy):
    return round(math.degrees(math.atan2(dx, dy)) % 360, 1)


def main():
    tile = json.loads((ROOT / f'public/assets/scenes/liu-qiu/{TILE}.json').read_text(encoding='utf-8'))
    cat = json.loads((ROOT / 'public/assets/scenes/liu-qiu.catalog.json').read_text(encoding='utf-8'))
    recipes = json.loads((ROOT / f'data-src/phase04/building-appearances/{TILE}.json').read_text(encoding='utf-8'))['recipes']
    rings = {}
    for b in tile['buildings']:
        whole = cat['wholeBuildings'].get(str(b['osmId']))
        ring = [[x - E0, y - N0] for x, y in whole] if whole else b['geometry'][0]   # structure.ts uses the whole ring
        rings[b['osmId']] = ccw(ring)
    paths = {k: MPath(r) for k, r in rings.items()}

    def clearance(p):
        inside = [k for k, P in paths.items() if P.contains_point(p)]
        return (0.0, inside) if inside else (min(ring_dist(p, r) for r in rings.values()), [])

    def sight_blocked(p, q, own):
        n = int(math.dist(p, q) / 0.2)
        return sorted({k for t in range(1, n) for k, P in paths.items() if k != own and P.contains_point(
            (p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n))})

    def front(osm_id):
        r = recipes[f'osm:way:{osm_id}']
        t = r.get('temple', {})
        idx = (t.get('value') or {}).get('frontEdge') if isinstance(t, dict) else None
        if idx is None:
            idx = r['frontEdge']['value']
        ring = rings[osm_id]
        a, b = ring[idx], ring[(idx + 1) % len(ring)]
        L = math.dist(a, b)
        nx, ny = (b[1] - a[1]) / L, -(b[0] - a[0]) / L        # outward for a counter-clockwise ring
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
        party = any(ring_dist(mid, rings[k]) < 0.9 for k in rings if k != osm_id and math.dist((cx, cy), rings[k][0]) < 60)
        return idx, a, b, L, (nx, ny), mid, party

    report = {}
    # C2 candidates: every pilot building with a recipe front edge, scored by visible detail
    cands = []
    for osm_id, ring in rings.items():
        cx = sum(p[0] for p in ring) / len(ring) + E0; cy = sum(p[1] for p in ring) / len(ring) + N0
        if not (BOUNDS[0] <= cx < BOUNDS[2] and BOUNDS[1] <= cy < BOUNDS[3]) or f'osm:way:{osm_id}' not in recipes:
            continue
        r = recipes[f'osm:way:{osm_id}']
        if (r.get('typology') or {}).get('value') == 'temple' or r.get('frontEdge', {}).get('value') is None:
            continue
        idx, a, b, L, (nx, ny), mid, party = front(osm_id)
        eye = (mid[0] + 4.4 * nx, mid[1] + 4.4 * ny)
        clr, inside = clearance(eye)
        blocked = sight_blocked(eye, mid, osm_id)
        detail = (2 if (r.get('arcade') or {}).get('value') else 0) + (1 if (r.get('balconies') or {}).get('value') else 0) + \
                 (1 if (r.get('groundFloor') or {}).get('value') == 'commercial' else 0) + min(L, 12) / 12
        ok = not party and not inside and not blocked and L >= 4
        cands.append({'featureId': f'osm:way:{osm_id}', 'edge': idx, 'edgeLengthM': round(L, 2), 'partyWall': party,
                      'eyeInsideFootprint': inside, 'sightBlockedBy': blocked, 'detailScore': round(detail, 2), 'usable': ok,
                      'eyeLocal': [round(eye[0], 2), round(eye[1], 2)], 'targetLocal': [round(mid[0], 2), round(mid[1], 2)],
                      'bearingDeg': bearing(-nx, -ny)})
    cands.sort(key=lambda c: (not c['usable'], -c['detailScore']))
    c2 = cands[0]
    old = next(c for c in cands if c['featureId'] == 'osm:way:727901181')

    # C1: player at the temple front, 5 m along the outward normal, facing the temple
    idx, a, b, L, (nx, ny), mid, party = front(727901180)
    c1 = None
    for d in [x / 2 for x in range(6, 41)]:          # 3.0 .. 20.0 m; the canopy in front of the temple is a footprint
        p = (mid[0] + d * nx, mid[1] + d * ny)
        clr, inside = clearance(p)
        if not inside and clr >= 0.6:
            c1 = {'playerLocal': [round(p[0], 2), round(p[1], 2)], 'distanceFromFrontM': d, 'clearanceM': round(clr, 2)}
            break
    old_c1 = clearance((624.0, 580.0))

    def epsg(p):
        return [round(p[0] + E0, 2), round(p[1] + N0, 2)]

    poses = {
        'C1': {'use': '第三人稱正常遊玩', 'kind': 'player', 'positionEPSG3826': epsg(c1['playerLocal']), 'positionLocal': c1['playerLocal'],
               'facingBearingDeg': bearing(-nx, -ny), 'cameraDistanceM': 6.5, 'fovDeg': 36,
               'checks': {'clearanceM': c1['clearanceM'], 'distanceFromFrontM': c1['distanceFromFrontM'], 'insideFootprint': [], 'templeFrontEdge': idx, 'templeFrontBearingDeg': bearing(nx, ny)},
               'note': 'temple front faces 25 deg. The forecourt in front is roofed by osm:way:1211555070 (amenity=shelter, recipe open-shelter / temple-canopy), which is a collision footprint, so the player stands just beyond it and looks back through the canopy at the temple. Outside the pilot north edge by design.'},
        'C2': {'use': '近景建築細節', 'kind': 'free', 'featureId': c2['featureId'], 'edge': c2['edge'],
               'eyeEPSG3826': epsg(c2['eyeLocal']), 'eyeLocal': c2['eyeLocal'], 'targetEPSG3826': epsg(c2['targetLocal']), 'targetLocal': c2['targetLocal'],
               'eyeM': 1.6, 'targetHeightM': 1.6, 'bearingDeg': c2['bearingDeg'], 'fovDeg': 36, 'distanceM': 4.4,
               'checks': {k: c2[k] for k in ('partyWall', 'eyeInsideFootprint', 'sightBlockedBy', 'edgeLengthM', 'detailScore')}},
        'C3': {'use': '街道中景', 'kind': 'free', 'eyeEPSG3826': [186561.5, 2472580.1], 'targetEPSG3826': [186629.2, 2472520.7], 'eyeM': 1.6, 'fovDeg': 36},
        'C4': {'use': '街道中遠景', 'kind': 'free', 'eyeEPSG3826': [186629.2, 2472520.7], 'targetEPSG3826': [186729.2, 2472620.7], 'eyeM': 1.6, 'fovDeg': 36},
        'C5': {'use': '微縮俯瞰', 'kind': 'overview', 'note': 'runtime fitCameraToScene (yaw 0.72, pitch 0.55), unchanged'},
        'C6': {'use': '地表分類正射', 'kind': 'ortho', 'boundsEPSG3826': list(BOUNDS), 'pixelM': 0.1,
               'compareWith': 'data-src/phase04d/pilot/pilot-semantics.png (0.25 m cell centres, see contract C2)'},
        'C7': {'use': '港口參考（不驗收）', 'kind': 'free', 'eyeEPSG3826': [186564.3, 2472699.1], 'targetEPSG3826': [186570.0, 2472820.0], 'eyeM': 1.6, 'fovDeg': 36, 'referenceOnly': True},
    }
    for k in ('C3', 'C4', 'C7'):
        p = (poses[k]['eyeEPSG3826'][0] - E0, poses[k]['eyeEPSG3826'][1] - N0)
        clr, inside = clearance(p)
        poses[k]['checks'] = {'clearanceM': round(clr, 2), 'insideFootprint': inside}
        dx, dy = poses[k]['targetEPSG3826'][0] - poses[k]['eyeEPSG3826'][0], poses[k]['targetEPSG3826'][1] - poses[k]['eyeEPSG3826'][1]
        poses[k]['bearingDeg'] = bearing(dx, dy)

    out = {
        '$type': 'PilotCameraSet', 'schemaVersion': 1, 'status': 'candidate', 'blockId': 'liu-qiu/baisha-pilot-01', 'tileId': TILE,
        'conventions': {'crs': 'EPSG:3826', 'local': 'E - 186000, N - 2472000; Three.js (x, h, -n)',
                        'bearing': 'degrees clockwise from grid north (EPSG:3826 +N)', 'eye': 'terrain height at the eye + eyeM',
                        'fov': 'vertical degrees', 'viewport': '1440x900'},
        'poses': poses,
        'replaced': {
            'C1': {'positionEPSG3826': [186624.0, 2472580.0], 'reason': 'inside footprint ' + ', '.join(f'osm:way:{k}' for k in old_c1[1]) +
                   ' (Codex 14e7c8b: collision rejected); set from the wrong temple orientation (209 deg)'},
            'C2': {'featureId': 'osm:way:727901181', 'edge': old['edge'],
                   'reason': ('party wall by the runtime rule (edge midpoint within 0.9 m of a neighbour) -> blank wall' if old['partyWall'] else
                              'sight line blocked by ' + ', '.join(map(str, old['sightBlockedBy'])) if old['sightBlockedBy'] else
                              'eye inside a footprint' if old['eyeInsideFootprint'] else 'not a party wall and the sight line is clear by footprint geometry, so the blank wall comes from the facade generator (openings planned for that edge), not from the camera; Codex to check planOpenings for this recipe. C2 moves to the highest-detail usable frontage instead'),
                   'check': {k: old[k] for k in ('partyWall', 'eyeInsideFootprint', 'sightBlockedBy', 'edgeLengthM')}},
        },
        'c2Candidates': cands,
    }
    p = ROOT / 'data-src/phase04d/pilot/cameras.json'
    p.write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps({'C1': poses['C1'], 'C2': poses['C2'], 'replaced': out['replaced']}, ensure_ascii=False, indent=1))
    for c in cands[:6]:
        print(c['featureId'], c['usable'], c['partyWall'], c['sightBlockedBy'], c['detailScore'])


if __name__ == '__main__':
    main()
