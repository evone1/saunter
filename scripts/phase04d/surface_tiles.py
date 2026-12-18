"""Phase 04D-2: SurfaceSemanticsTile descriptors for the Core and Context areas (contract C2/C7 補充).

  python scripts/phase04d/surface_tiles.py          write data-src/phase04d/tiles/*.surface-tile.json and *-hint.png
  python scripts/phase04d/surface_tiles.py --check  exit 1 if anything written would change

For each area of data-src/phase04d/pilot/areas.json:
  * references the area's StreetBlockSurfaceLayer, class raster and feature raster by sha256 (files unchanged);
  * writes a hint raster on the same grid: the ESA WorldCover class at the pixel centre, but only where the
    semantic class is `unknown`; 0 everywhere else. It is the only place WorldCover reaches the block data, and it
    never changes a class (contract C7). Codex may pack it into the A channel of the RGBA mask;
  * records evidence shares, the WorldCover mix under unknown ground, and pixel agreement with the other area.
"""
from __future__ import annotations

import hashlib
import io
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
AREAS = ROOT / 'data-src/phase04d/pilot/areas.json'
OUT = ROOT / 'data-src/phase04d/tiles'
WC_META = ROOT / 'data-src/phase04d/worldcover/liu-qiu.worldcover-v200.json'


def sha_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha(p: Path) -> str:
    return sha_bytes(p.read_bytes())


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def png_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8), 'L').save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def main(check: bool):
    areas = json.loads(AREAS.read_text(encoding='utf-8'))
    wc = json.loads(WC_META.read_text(encoding='utf-8'))
    g = wc['files']['grid3826']
    wc_grid = np.array(Image.open(ROOT / g['path']))
    ext, wres = g['boundsEPSG3826'], g['resolutionM']
    names = {c['value']: c['id'] for c in wc['classes']}

    data = {}
    for a in areas['areas']:
        layer_p = ROOT / a['surfaceLayer']
        layer = json.loads(layer_p.read_text(encoding='utf-8'))
        stem = layer_p.name.replace('-semantics.json', '')
        cls_p, feat_p = layer_p.with_name(f'{stem}-semantics.png'), layer_p.with_name(f'{stem}-features.png')
        rgb = np.array(Image.open(cls_p))
        x0, y0, x1, y1 = layer['boundsEPSG3826']; res = layer['resolutionM']
        rows, cols = rgb.shape[:2]
        assert (rows, cols) == (round((y1 - y0) / res), round((x1 - x0) / res)), a['id']
        unknown_id = next(c['id'] for c in layer['classes'] if c['key'] == 'unknown')
        water_id = next(c['id'] for c in layer['classes'] if c['key'] == 'water')
        E = x0 + (np.arange(cols) + .5) * res
        N = y1 - (np.arange(rows) + .5) * res
        ci = np.floor((E - ext[0]) / wres).astype(int)
        ri = np.floor((ext[3] - N) / wres).astype(int)
        wc_at = wc_grid[np.ix_(ri, ci)]
        unknown = rgb[..., 0] == unknown_id
        hint = np.where(unknown, wc_at, 0).astype(np.uint8)
        data[a['role']] = dict(area=a, layer=layer, layer_p=layer_p, cls_p=cls_p, feat_p=feat_p, rgb=rgb, hint=hint,
                               unknown=unknown, land=(rgb[..., 0] != water_id) & (rgb[..., 0] != 0), bounds=(x0, y0, x1, y1), res=res)

    def overlap(a, b):
        """Pixel agreement where the two grids overlap (they must be aligned)."""
        A, B = data[a], data[b]
        res = A['res']
        dx = (B['bounds'][0] - A['bounds'][0]) / res; dy = (A['bounds'][3] - B['bounds'][3]) / res
        if abs(dx - round(dx)) > 1e-6 or abs(dy - round(dy)) > 1e-6:
            return {'withArea': B['area']['id'], 'aligned': False}
        dx, dy = round(dx), round(dy)
        r0, c0 = max(0, dy), max(0, dx)
        r1, c1 = min(A['rgb'].shape[0], dy + B['rgb'].shape[0]), min(A['rgb'].shape[1], dx + B['rgb'].shape[1])
        sa = A['rgb'][r0:r1, c0:c1]; sb = B['rgb'][r0 - dy:r1 - dy, c0 - dx:c1 - dx]
        diff = (sa != sb).any(axis=2)
        ys, xs = np.nonzero(diff)
        h, w = diff.shape
        dist = np.minimum.reduce([ys, h - 1 - ys, xs, w - 1 - xs]) * res if len(ys) else np.array([0.0])
        return {'withArea': B['area']['id'], 'aligned': True, 'pixels': int(diff.size),
                'identical': {k: round(float((sa[..., i] == sb[..., i]).mean()), 5) for i, k in enumerate(('class', 'source', 'rule'))},
                'differingPx': int(diff.sum()), 'differingMedianDistanceToOverlapEdgeM': round(float(np.median(dist)), 2),
                'note': '差異來自 Context 看得到 Core 外的鄰接要素（建物、道路、調查樣本），所以邊界附近的推估可能不同。執行期在 Core 內一律讀 Core 圖層。'}

    other = {'core': 'context', 'context': 'core'}
    written = []
    for role, d in data.items():
        a, layer = d['area'], d['layer']
        hint_png = png_bytes(d['hint'])
        hint_p = OUT / f'{role}-hint.png'
        px2 = d['res'] ** 2
        land = d['land']
        hint_hist = Counter(int(v) for v in d['hint'][d['unknown'] & land].ravel())
        n_unknown = int((d['unknown'] & land).sum())
        doc = {
            '$type': 'SurfaceSemanticsTile', 'schemaVersion': 1, 'status': 'candidate',
            'tileId': a['id'], 'areaRole': role, 'blockId': areas['blockId'],
            'areaSet': {'path': rel(AREAS), 'sha256': sha(AREAS)},
            'crs': 'EPSG:3826', 'boundsEPSG3826': list(d['bounds']), 'resolutionM': d['res'],
            'rows': int(d['rgb'].shape[0]), 'cols': int(d['rgb'].shape[1]),
            'grid': {'origin': 'top-left = (minE, maxN); row 0 = north edge, column 0 = west edge',
                     'sample': 'value of the cell centre; cell (i, j) covers E in [minE + res*j, minE + res*(j+1)), N in (maxN - res*(i+1), maxN - res*i]',
                     'extent': 'half-open [minE, maxE) x [minN, maxN)'},
            'layers': {
                'semantics': {'path': rel(d['layer_p']), 'sha256': sha(d['layer_p'])},
                'classes': {'path': rel(d['cls_p']), 'sha256': sha(d['cls_p']), 'encoding': 'PNG RGB8: R = class id, G = source id, B = rule id (ids in the semantics JSON)'},
                'features': {'path': rel(d['feat_p']), 'sha256': sha(d['feat_p']), 'encoding': 'PNG grey 16-bit big-endian: feature index, 0 = none'},
            },
            'auxiliary': [{
                'id': wc['id'], 'kind': 'AuxiliaryLandCover', 'meta': {'path': rel(WC_META), 'sha256': sha(WC_META)},
                'hintRaster': {'path': rel(hint_p), 'sha256': sha_bytes(hint_png),
                               'encoding': 'PNG grey 8-bit on this grid: WorldCover class value at the pixel centre where the class is unknown; 0 elsewhere'},
                'use': 'neutral-tint-hint-only',
                'appliesToClasses': ['unknown'],
                'sourceResolutionM': wc['files']['grid3826']['resolutionM'],
                'minBlendM': 10,
                'license': wc['source']['license'], 'attribution': wc['source']['attribution'],
                'rules': ['不得改變類別、來源或證據等級', '不得畫出 10 m 方格邊界（過渡至少 10 m）', '不得決定 10 m 以下的細節'],
            }],
            'evidenceSummary': {
                'landM2': round(float(land.sum() * px2), 1),
                'unknownLandPct': layer['stats']['unknownLandPct'],
                'bySourceLandPct': layer['stats']['bySourceLandPct'],
            },
            'unknownHint': {
                'unknownLandPx': n_unknown,
                'byWorldCover': {names.get(k, str(k)): {'px': v, 'share': round(v / max(1, n_unknown), 4)} for k, v in hint_hist.most_common()},
            },
            'overlap': [overlap(role, other[role])],
            'runtime': {
                'texture': 'Codex 896e633: single RGBA mask, nearest sampling, no mip, NoColorSpace. Suggested packing R class, G source, B rule, A hint (from hintRaster).',
                'bytesRGBA': int(d['rgb'].shape[0] * d['rgb'].shape[1] * 4),
                'priority': 'core inside core bounds; context only outside core and inside context bounds; current rules outside context',
                'fallback': '任一 sha256 不符、schemaVersion 不是 1，或兩個範圍的格線不對齊時，只停用該範圍並退回現行規則。Core 失效時 Context 一起停用。',
            },
            'generator': 'scripts/phase04d/surface_tiles.py',
        }
        text = json.dumps(doc, ensure_ascii=False, indent=1) + '\n'
        out_p = OUT / f'{role}.surface-tile.json'
        written.append((hint_p, hint_png)); written.append((out_p, text.encode('utf-8')))

    stale = [p for p, b in written if not p.exists() or p.read_bytes() != b]
    if check:
        for p in stale:
            print('STALE', rel(p))
        print(f'{len(written)} files: ' + ('stale' if stale else 'fresh'))
        sys.exit(1 if stale else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for p, b in written:
        p.write_bytes(b)
    for role, d in data.items():
        print(role, d['rgb'].shape, 'unknown land px', int((d['unknown'] & d['land']).sum()))


if __name__ == '__main__':
    main('--check' in sys.argv)
