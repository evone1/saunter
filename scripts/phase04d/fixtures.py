"""Phase 04D-2: minimal SurfaceSemanticsTile fixtures for the runtime loader (asked by Codex in 14e7c8b).

  python scripts/phase04d/fixtures.py           write data-src/phase04d/fixtures/<case>/
  python scripts/phase04d/fixtures.py --check   exit 1 if anything would change

Each case is a 16 x 16 tile at 0.25 m (4 x 4 m) with the real class / source / rule ids of the pilot layer, plus
expect.json:
  gate     "pass" or the validate-street-block.mjs code that must fire (B10.*, schema)
  runtime  "load" or "fallback" (+ reason): what the loader must do (contract C6 / sync §2.2)
  probes   EPSG:3826 points with the class / source the loader must read there (cell-centre sampling)
`node scripts/phase04d/validate-street-block.mjs --self-test` runs every fixture against its `gate`.
The geometry is synthetic: no fixture describes a real place.
"""
from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'data-src/phase04d/fixtures'
LAYER = json.loads((ROOT / 'data-src/phase04d/pilot/pilot-semantics.json').read_text(encoding='utf-8'))
CID = {c['key']: c['id'] for c in LAYER['classes']}
SID = {s['key']: s['id'] for s in LAYER['sources']}
RID = {r['key']: r['id'] for r in LAYER['rules']}
N, RES = 16, 0.25


def png(arr, mode):
    b = io.BytesIO()
    if mode == 'I;16':
        Image.fromarray(arr.astype(np.uint16)).save(b, format='PNG')
    else:
        Image.fromarray(arr.astype(np.uint8), mode).save(b, format='PNG', optimize=True)
    return b.getvalue()


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def base():
    cls = np.full((N, N), CID['unknown'], np.uint8); src = np.zeros((N, N), np.uint8); rule = np.full((N, N), RID['U-unknown'], np.uint8)
    feat = np.zeros((N, N), np.uint16); hint = np.zeros((N, N), np.uint8)
    return cls, src, rule, feat, hint


def put(a, cls, src, rule, feat, key, source, rkey, fid=0):
    cls[a] = CID[key]; src[a] = SID[source]; rule[a] = RID[rkey]; feat[a] = fid


def make(name, bounds, note, builder, gate='pass', runtime=('load', None), probes=(), mutate=None, other=None):
    cls, src, rule, feat, hint = base()
    builder(cls, src, rule, feat, hint)
    hint = np.where((cls == CID['unknown']) & (hint == 0), 50, hint) if name != 'hint-leak' else hint
    d = OUT / name
    files = {'classes.png': png(np.dstack([cls, src, rule]), 'RGB'), 'features.png': png(feat, 'I;16'), 'hint.png': png(hint, 'L')}
    layer = {'$type': 'StreetBlockSurfaceLayer', 'schemaVersion': 1, 'fixture': True, 'classes': LAYER['classes'], 'sources': LAYER['sources'],
             'rules': [{'id': r['id'], 'key': r['key']} for r in LAYER['rules']], 'boundsEPSG3826': bounds, 'resolutionM': RES}
    files['layer.json'] = (json.dumps(layer, ensure_ascii=False, indent=1) + '\n').encode('utf-8')
    rp = lambda f: (d / f).relative_to(ROOT).as_posix()
    areas_p = ROOT / 'data-src/phase04d/pilot/areas.json'
    tile = {
        '$type': 'SurfaceSemanticsTile', 'schemaVersion': 1, 'status': 'candidate', 'tileId': f'fixture/{name}/core', 'areaRole': 'core',
        'blockId': f'fixture/{name}', 'areaSet': {'path': areas_p.relative_to(ROOT).as_posix(), 'sha256': sha(areas_p.read_bytes())},
        'crs': 'EPSG:3826', 'boundsEPSG3826': bounds, 'resolutionM': RES, 'rows': N, 'cols': N,
        'grid': {'origin': 'top-left = (minE, maxN)', 'sample': 'cell centre', 'extent': 'half-open'},
        'layers': {'semantics': {'path': rp('layer.json'), 'sha256': sha(files['layer.json'])},
                   'classes': {'path': rp('classes.png'), 'sha256': sha(files['classes.png']), 'encoding': 'PNG RGB8: R class, G source, B rule'},
                   'features': {'path': rp('features.png'), 'sha256': sha(files['features.png']), 'encoding': 'PNG grey 16-bit: feature index'}},
        'auxiliary': [{'id': 'fixture-hint', 'kind': 'AuxiliaryLandCover', 'meta': {'path': 'data-src/phase04d/worldcover/liu-qiu.worldcover-v200.json',
                       'sha256': sha((ROOT / 'data-src/phase04d/worldcover/liu-qiu.worldcover-v200.json').read_bytes())},
                       'hintRaster': {'path': rp('hint.png'), 'sha256': sha(files['hint.png']), 'encoding': 'PNG grey 8-bit: WorldCover class where unknown'},
                       'use': 'neutral-tint-hint-only', 'appliesToClasses': ['unknown'], 'minBlendM': 10, 'license': 'CC-BY-4.0',
                       'attribution': '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium'}],
        'evidenceSummary': {'landM2': 16.0, 'unknownLandPct': 0, 'bySourceLandPct': {}},
        'overlap': [other or {'withArea': 'none', 'aligned': True}],
        'runtime': {'priority': 'core', 'fallback': 'disable this area and keep current rules'},
        'generator': 'scripts/phase04d/fixtures.py',
    }
    if mutate:
        mutate(tile, files)
    files['tile.json'] = (json.dumps(tile, ensure_ascii=False, indent=1) + '\n').encode('utf-8')
    expect = {'case': name, 'note': note, 'gate': gate, 'runtime': runtime[0], 'reason': runtime[1],
              'probes': [{'E': e, 'N': n, 'class': c, 'source': s} for e, n, c, s in probes]}
    files['expect.json'] = (json.dumps(expect, ensure_ascii=False, indent=1) + '\n').encode('utf-8')
    return d, files


X0, Y0 = 186600.0, 2472500.0                      # inside tile 3826-E186000-N2472000
B = [X0, Y0, X0 + 4.0, Y0 + 4.0]
cen = lambda i, j, b=B: (round(b[0] + (j + .5) * RES, 3), round(b[3] - (i + .5) * RES, 3))


def cases():
    out = []

    def valid(c, s, r, f, h):
        put(np.s_[0:8, :], c, s, r, f, 'carriageway', 'osm-centreline', 'M-road', 1)
        put(np.s_[8:16, 0:8], c, s, r, f, 'building', 'osm-mapped', 'M-building', 2)
    out.append(make('valid-minimal', B, '最小合格圖幅：北半車道、西南建物、東南未知（附 WorldCover 提示 50＝建成區）。', valid,
                    probes=[(*cen(2, 2), 'carriageway', 'osm-centreline'), (*cen(12, 2), 'building', 'osm-mapped'), (*cen(12, 12), 'unknown', 'none')]))

    def hole(c, s, r, f, h):
        put(np.s_[2:14, 2:14], c, s, r, f, 'building', 'osm-mapped', 'M-building', 1)
        c[6:10, 6:10] = CID['unknown']; s[6:10, 6:10] = 0; r[6:10, 6:10] = RID['U-unknown']; f[6:10, 6:10] = 0
    out.append(make('hole', B, '中庭孔洞：外環為建物，孔內必須維持 unknown，不得填成建物或草。', hole,
                    probes=[(*cen(3, 3), 'building', 'osm-mapped'), (*cen(8, 8), 'unknown', 'none')]))

    def overlap(c, s, r, f, h):
        put(np.s_[:, :], c, s, r, f, 'park-plaza-survey', 'official-survey', 'S-park', 1)
        put(np.s_[4:12, 4:12], c, s, r, f, 'parking', 'osm-mapped', 'M-parking', 2)
    out.append(make('overlap', B, '重疊面：小面優先（停車 8×8 px 蓋在調查面上）。要素柵格在重疊處是小面的序號。', overlap,
                    probes=[(*cen(8, 8), 'parking', 'osm-mapped'), (*cen(1, 1), 'park-plaza-survey', 'official-survey')]))

    def harbour(c, s, r, f, h):
        put(np.s_[:, 0:6], c, s, r, f, 'water', 'osm-mapped', 'M-water', 0)
        put(np.s_[:, 6:10], c, s, r, f, 'apron', 'rule-inferred', 'R-apron', 1)
        put(np.s_[:, 10:16], c, s, r, f, 'building', 'osm-mapped', 'M-building', 2)
    out.append(make('harbour-entrance', B, '港池旁入口：水域（class water）緊鄰建物周邊鋪面；水域不是 unknown，不放物件、不畫地表。', harbour,
                    probes=[(*cen(8, 2), 'water', 'osm-mapped'), (*cen(8, 7), 'apron', 'rule-inferred')]))

    BX = [186998.0, 2472500.0, 187002.0, 2472504.0]
    def cross(c, s, r, f, h):
        put(np.s_[:, :], c, s, r, f, 'building', 'osm-mapped', 'M-building', 1)
    out.append(make('cross-tile', BX, '跨圖幅：範圍跨過 E187000 圖幅線。柵格以自身範圍為原點，不依圖幅切開；建物序號兩側相同。', cross,
                    probes=[(*cen(8, 2, BX), 'building', 'osm-mapped'), (*cen(8, 13, BX), 'building', 'osm-mapped')]))

    def empty(c, s, r, f, h):
        put(np.s_[:, :], c, s, r, f, 'footway', 'osm-centreline', 'M-footway', 1)
    out.append(make('empty-class', B, '空類別：類別表照常宣告，但多數類別沒有像素。這是合格資料，不得視為缺檔。', empty,
                    probes=[(*cen(8, 8), 'footway', 'osm-centreline')]))

    out.append(make('wrong-version', B, '錯誤版本：schemaVersion 2。執行期退回現行規則。', valid, gate='schema', runtime=('fallback', 'schemaVersion'),
                    mutate=lambda t, f: t.update(schemaVersion=2)))

    def stale(t, f):
        t['layers']['classes']['sha256'] = '0' * 64
    out.append(make('sha-mismatch', B, '雜湊不符：檔案與描述不一致。退回現行規則，不得讀成 unknown。', valid, gate='B10.sha256', runtime=('fallback', 'sha256'), mutate=stale))

    out.append(make('misaligned', B, '格線不對齊：與另一範圍差 0.1 m。停用該範圍。', valid, gate='B10.overlap', runtime=('fallback', 'grid'),
                    other={'withArea': 'fixture/other/context', 'aligned': False}))

    def leak(c, s, r, f, h):
        valid(c, s, r, f, h)
        h[:, :] = 10
    out.append(make('hint-leak', B, '提示越界：WorldCover 提示出現在非 unknown 像素。輔助資料不得影響已有類別，整個範圍停用。', leak, gate='B10.aux-scope', runtime=('fallback', 'aux-scope')))

    def missing(t, f):
        t['layers']['features']['path'] = t['layers']['features']['path'].replace('features.png', 'features-missing.png')
    out.append(make('missing-file', B, '檔案缺失：要素柵格不存在。退回現行規則；不得把缺檔當成 class 20 unknown。', valid, gate='B10.sha256', runtime=('fallback', 'missing'), mutate=missing))
    return out


def main(check: bool):
    stale = []
    allf = []
    for d, files in cases():
        for name, b in files.items():
            allf.append((d / name, b))
    for p, b in allf:
        if not p.exists() or p.read_bytes() != b:
            stale.append(p)
    if check:
        for p in stale:
            print('STALE', p.relative_to(ROOT).as_posix())
        print(f'{len(allf)} fixture files: ' + ('stale' if stale else 'fresh'))
        sys.exit(1 if stale else 0)
    for p, b in allf:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b)
    print(len({p.parent for p, _ in allf}), 'fixtures written')


if __name__ == '__main__':
    main('--check' in sys.argv)
