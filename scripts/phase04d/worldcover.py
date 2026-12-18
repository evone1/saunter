"""Phase 04D-2: ESA WorldCover 10 m v200 (2021) as auxiliary land-cover evidence for Liuqiu.

WorldCover is a 10 m satellite classification. It is used only as a coarse hint for land that
OSM, the land-use survey and the block rules leave unknown. It never overrides those sources
and is never treated as a measured surface.

Input: one downloaded tile, passed as an argument and read as untrusted bytes:
  ESA_WorldCover_10m_2021_v200_N21E120_Map.tif
  https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E120_Map.tif
  Licence: CC BY 4.0. Attribution: "© ESA WorldCover project 2021 / Contains modified Copernicus
  Sentinel data (2021) processed by ESA WorldCover consortium". DOI 10.5281/zenodo.7254221.

The tile itself is not committed. Only the small crop and its EPSG:3826 resample are committed,
with attribution, under data-src/phase04d/worldcover/.

No GDAL is needed. The script has a minimal reader for tiled, DEFLATE-compressed GeoTIFFs that
decodes only the tiles over the island.

Usage:
  python scripts/phase04d/worldcover.py <path/to/N21E120.tif>   # write data and the comparison
  python scripts/phase04d/worldcover.py --check                 # check the committed outputs against their metadata
"""
from __future__ import annotations

import hashlib
import json
import math
import struct
import sys
import zlib
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gis_audit as ga  # noqa: E402

ROOT = ga.ROOT
OUT = ROOT / 'data-src/phase04d/worldcover'
ART = ROOT / 'artifacts/phase04d/04d-2'
LUI = ROOT / 'data-src/phase04d/candidates/lui/island-raw.jsonl'
CAND = ROOT / 'data-src/phase04d/candidates/liu-qiu.landuse-candidate.json'
SOURCE_URL = ('https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/'
              'ESA_WorldCover_10m_2021_v200_N21E120_Map.tif')
RES_3826 = 10.0

CLASSES = {
    0: ('no-data', '無資料'),
    10: ('tree-cover', '樹木覆蓋'), 20: ('shrubland', '灌叢'), 30: ('grassland', '草地'),
    40: ('cropland', '農地'), 50: ('built-up', '建成區'), 60: ('bare-sparse', '裸露或稀疏植被'),
    70: ('snow-ice', '冰雪'), 80: ('permanent-water', '永久水體'), 90: ('herbaceous-wetland', '草本濕地'),
    95: ('mangroves', '紅樹林'), 100: ('moss-lichen', '苔蘚地衣'),
}
PALETTE = {0: (0, 0, 0), 10: (0, 100, 0), 20: (255, 187, 34), 30: (255, 255, 76), 40: (240, 150, 255),
           50: (250, 0, 0), 60: (180, 180, 180), 70: (240, 240, 240), 80: (0, 100, 200), 90: (0, 150, 160),
           95: (0, 207, 117), 100: (250, 230, 160)}

# Survey (國土利用調查 C2) → the WorldCover class that would agree with it. None = no single class
# is expected (for example roads are narrower than one 10 m pixel). Used only for the agreement table.
SURVEY_EXPECT = {
    '0101': (40,), '0102': (40, 30, 60), '0103': (40, 50), '0104': (80, 90), '0105': (40, 30, 50),
    '0201': (10,), '0202': (10, 20), '0203': (10, 20, 30, 60),
    '0301': None, '0302': None, '0303': None,
    '0401': (80,), '0402': (80,), '0403': (80, 90), '0404': (80,), '0405': (80, 90, 60), '0406': (80,),
    '0501': (50,), '0502': (50,), '0503': (50,), '0504': (50,), '0505': (50,),
    '0601': (50,), '0602': (50,), '0603': (50,), '0604': (50,), '0605': (50,), '0606': (50,),
    '0701': (50, 30, 10), '0702': (50, 30, 10), '0703': (50, 30, 10),
    '0901': (90, 80), '0902': (30, 20, 60), '0903': (60, 30), '0904': None, '0905': None,
}


# ---------------------------------------------------------------- minimal GeoTIFF reader
TAGS = {256: 'width', 257: 'height', 258: 'bits', 259: 'compression', 277: 'spp', 317: 'predictor',
        322: 'tw', 323: 'th', 324: 'offsets', 325: 'counts', 339: 'format', 33550: 'scale', 33922: 'tie'}
TYPES = {1: ('B', 1), 2: ('c', 1), 3: ('H', 2), 4: ('I', 4), 5: ('II', 8), 12: ('d', 8), 16: ('Q', 8)}


def read_ifd(buf: bytes) -> dict:
    """First IFD of a little-endian classic TIFF or BigTIFF. Overviews (later IFDs) are ignored."""
    if buf[:2] != b'II':
        raise ValueError('only little-endian TIFF is supported')
    magic = struct.unpack_from('<H', buf, 2)[0]
    big = magic == 43
    if magic not in (42, 43):
        raise ValueError(f'not a TIFF (magic {magic})')
    off = struct.unpack_from('<Q', buf, 8)[0] if big else struct.unpack_from('<I', buf, 4)[0]
    n = struct.unpack_from('<Q' if big else '<H', buf, off)[0]
    pos = off + (8 if big else 2)
    ent, inline = (20, 8) if big else (12, 4)
    out = {}
    for _ in range(n):
        tag, typ = struct.unpack_from('<HH', buf, pos)
        cnt = struct.unpack_from('<Q' if big else '<I', buf, pos + 4)[0]
        fmt, size = TYPES.get(typ, (None, 0))
        if tag in TAGS and fmt:
            total = size * cnt
            vpos = pos + (12 if big else 8)
            if total > inline:
                vpos = struct.unpack_from('<Q' if big else '<I', buf, vpos)[0]
            if typ == 5:
                vals = struct.unpack_from('<' + 'I' * (2 * cnt), buf, vpos)
                vals = [vals[i] / vals[i + 1] for i in range(0, len(vals), 2)]
            else:
                vals = list(struct.unpack_from('<' + fmt * cnt, buf, vpos))
            out[TAGS[tag]] = vals if len(vals) > 1 or tag in (324, 325, 33550, 33922) else vals[0]
        pos += ent
    return out


def read_window(buf: bytes, ifd: dict, c0: int, r0: int, c1: int, r1: int) -> np.ndarray:
    """Pixels [r0, r1) × [c0, c1) of band 1 (uint8), decoding only the tiles that touch the window."""
    if ifd.get('compression') not in (1, 8, 32946) or ifd.get('bits', 8) != 8 or ifd.get('spp', 1) != 1:
        raise ValueError(f"unsupported layout {ifd.get('compression')=} {ifd.get('bits')=} {ifd.get('spp')=}")
    tw, th, W = ifd['tw'], ifd['th'], ifd['width']
    across = math.ceil(W / tw)
    out = np.zeros((r1 - r0, c1 - c0), np.uint8)
    for ty in range(r0 // th, (r1 - 1) // th + 1):
        for tx in range(c0 // tw, (c1 - 1) // tw + 1):
            k = ty * across + tx
            raw = buf[ifd['offsets'][k]: ifd['offsets'][k] + ifd['counts'][k]]
            data = raw if ifd['compression'] == 1 else zlib.decompress(raw)
            tile = np.frombuffer(data, np.uint8)[: tw * th].reshape(th, tw).copy()
            if ifd.get('predictor', 1) == 2:
                tile = np.cumsum(tile, axis=1, dtype=np.uint8)
            ys, xs = ty * th, tx * tw
            a0, a1 = max(r0, ys), min(r1, ys + th)
            b0, b1 = max(c0, xs), min(c1, xs + tw)
            out[a0 - r0:a1 - r0, b0 - c0:b1 - c0] = tile[a0 - ys:a1 - ys, b0 - xs:b1 - xs]
    return out


# ---------------------------------------------------------------- projection (vectorised port of ga.twd97 and its inverse)
def twd97_np(lon, lat):
    A, E2, K, L0, EP2 = ga._A, ga._E2, ga._K, ga._LON0, ga._EP2
    p, l = np.radians(lat), np.radians(lon)
    s, c, t = np.sin(p), np.cos(p), np.tan(p)
    N = A / np.sqrt(1 - E2 * s * s); T = t * t; C = EP2 * c * c; D = c * (l - L0)
    M = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p
             - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * np.sin(2 * p)
             + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * np.sin(4 * p) - 35 * E2 ** 3 / 3072 * np.sin(6 * p))
    x = 250000 + K * N * (D + (1 - T + C) * D ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * D ** 5 / 120)
    y = K * (M + N * t * (D * D / 2 + (5 - T + 9 * C + 4 * C * C) * D ** 4 / 24
                          + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * D ** 6 / 720))
    return x, y


def inverse_twd97(x, y, lon0: float, lat0: float):
    """Newton iteration from (lon0, lat0) with a finite-difference Jacobian. Converges to < 1 mm in 4 steps here."""
    lon = np.full_like(x, lon0, dtype=np.float64); lat = np.full_like(x, lat0, dtype=np.float64)
    h = 1e-6
    for _ in range(6):
        fx, fy = twd97_np(lon, lat)
        ax, ay = twd97_np(lon + h, lat); bx, by = twd97_np(lon, lat + h)
        j11, j12, j21, j22 = (ax - fx) / h, (bx - fx) / h, (ay - fy) / h, (by - fy) / h
        det = j11 * j22 - j12 * j21
        ex, ey = x - fx, y - fy
        lon += (j22 * ex - j12 * ey) / det
        lat += (-j21 * ex + j11 * ey) / det
    fx, fy = twd97_np(lon, lat)
    return lon, lat, float(np.max(np.hypot(fx - x, fy - y)))


# ---------------------------------------------------------------- helpers
def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def write_json(p: Path, obj) -> None:
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write('\n')


def island_extent(catalog, tiles):
    """EPSG:3826 extent of all published tiles, snapped outward to RES_3826."""
    xs, ys = [], []
    for t in tiles.values():
        p = t['properties']
        xs += [p['gridEasting'], p['gridEasting'] + p['widthMeters']]
        ys += [p['gridNorthing'], p['gridNorthing'] + p['heightMeters']]
    r = RES_3826
    return (math.floor(min(xs) / r) * r, math.floor(min(ys) / r) * r, math.ceil(max(xs) / r) * r, math.ceil(max(ys) / r) * r)


def land_mask(tiles, ext, res):
    """Land at the 3826 grid cell centres, from the published tile land polygons (same source the runtime uses)."""
    W, H = int((ext[2] - ext[0]) / res), int((ext[3] - ext[1]) / res)
    img = Image.new('L', (W, H), 0); d = ImageDraw.Draw(img)
    for t in tiles.values():
        o = (t['properties']['gridEasting'], t['properties']['gridNorthing'])
        for poly in t.get('land', []):
            for k, ring in enumerate(poly):
                pts = [((x + o[0] - ext[0]) / res - .5, (ext[3] - y - o[1]) / res - .5) for x, y in ring]
                if len(pts) >= 3:
                    d.polygon(pts, fill=0 if k else 1)
    return np.array(img, bool)


# ---------------------------------------------------------------- main
def build(src: Path):
    buf = src.read_bytes()
    ifd = read_ifd(buf)
    sx, sy = ifd['scale'][0], ifd['scale'][1]
    lon_o, lat_o = ifd['tie'][3], ifd['tie'][4]          # upper-left corner of pixel (0, 0)
    osm, catalog, tiles, _, _ = ga.load()
    ext = island_extent(catalog, tiles)

    # 1. native crop in EPSG:4326 covering the island extent (+2 pixels)
    corners = [(ext[0], ext[1]), (ext[2], ext[1]), (ext[0], ext[3]), (ext[2], ext[3])]
    lon_c, lat_c, _ = inverse_twd97(np.array([c[0] for c in corners], float), np.array([c[1] for c in corners], float), 120.37, 22.34)
    c0 = int(math.floor((lon_c.min() - lon_o) / sx)) - 2; c1 = int(math.ceil((lon_c.max() - lon_o) / sx)) + 2
    r0 = int(math.floor((lat_o - lat_c.max()) / sy)) - 2; r1 = int(math.ceil((lat_o - lat_c.min()) / sy)) + 2
    crop = read_window(buf, ifd, c0, r0, c1, r1)
    crop_bounds = [lon_o + c0 * sx, lat_o - r1 * sy, lon_o + c1 * sx, lat_o - r0 * sy]

    # 2. nearest-neighbour resample to an EPSG:3826 grid (cell centres), 10 m
    W, H = int((ext[2] - ext[0]) / RES_3826), int((ext[3] - ext[1]) / RES_3826)
    gx = ext[0] + (np.arange(W) + .5) * RES_3826
    gy = ext[3] - (np.arange(H) + .5) * RES_3826
    X, Y = np.meshgrid(gx, gy)
    lon, lat, err = inverse_twd97(X, Y, 120.37, 22.34)
    ci = np.floor((lon - crop_bounds[0]) / sx).astype(int)
    ri = np.floor((crop_bounds[3] - lat) / sy).astype(int)
    inside = (ci >= 0) & (ci < crop.shape[1]) & (ri >= 0) & (ri < crop.shape[0])
    grid = np.zeros((H, W), np.uint8)
    grid[inside] = crop[ri[inside], ci[inside]]

    OUT.mkdir(parents=True, exist_ok=True); ART.mkdir(parents=True, exist_ok=True)
    p_crop = OUT / 'liu-qiu.worldcover-v200-4326.png'
    p_grid = OUT / 'liu-qiu.worldcover-v200-3826-10m.png'
    Image.fromarray(crop, 'L').save(p_crop, optimize=True)
    Image.fromarray(grid, 'L').save(p_grid, optimize=True)

    land = land_mask(tiles, ext, RES_3826)
    hist_all = Counter(int(v) for v in grid.ravel())
    hist_land = Counter(int(v) for v in grid[land].ravel())
    meta = {
        '$type': 'AuxiliaryLandCover',
        'schemaVersion': 1,
        'id': 'liu-qiu/esa-worldcover-v200-2021',
        'status': 'candidate',
        'evidence': 'remote-sensing-classification',
        'use': ('只作大範圍土地覆蓋的輔助證據：在 OSM、國土利用調查與街區規則都沒有答案的地方，提供 10 m 等級的覆蓋傾向。'
                '不得覆寫其他來源，不得當成地表實測，也不得用來決定 10 m 以下的細節。'),
        'source': {
            'name': 'ESA WorldCover 10m 2021 v200',
            'producer': 'ESA WorldCover consortium',
            'version': 'v200', 'referenceYear': 2021,
            'doi': '10.5281/zenodo.7254221',
            'url': SOURCE_URL,
            'tile': 'N21E120',
            'tileSha256': sha256(src),
            'tileBytes': len(buf),
            'license': 'CC-BY-4.0',
            'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
            'attribution': '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
            'nativeResolution': '1/12000° (≈ 10 m at the equator; ≈ 9.3 × 10.3 m here)',
            'nativeCrs': 'EPSG:4326',
            'accuracyNote': 'ESA 公布的全球整體準確度約 76.7%（v200 產品驗證報告）。單一像素的類別不可靠，只適合看區域傾向。',
        },
        'classes': [{'value': v, 'id': k, 'label': z} for v, (k, z) in CLASSES.items()],
        'files': {
            'crop4326': {'path': p_crop.relative_to(ROOT).as_posix(), 'sha256': sha256(p_crop), 'encoding': 'PNG 8-bit grey; value = WorldCover class',
                         'width': int(crop.shape[1]), 'height': int(crop.shape[0]),
                         'boundsLonLat': [round(v, 9) for v in crop_bounds], 'pixelDeg': [sx, sy],
                         'window': {'col0': c0, 'row0': r0, 'col1': c1, 'row1': r1}},
            'grid3826': {'path': p_grid.relative_to(ROOT).as_posix(), 'sha256': sha256(p_grid), 'encoding': 'PNG 8-bit grey; value = WorldCover class; 0 = outside the source',
                         'width': W, 'height': H, 'boundsEPSG3826': list(ext), 'resolutionM': RES_3826,
                         'rowOrder': 'north-to-south', 'sample': 'nearest neighbour at the cell centre',
                         'inverseProjectionMaxErrorM': round(err, 6)},
        },
        'stats': {
            'cells': int(W * H), 'landCells': int(land.sum()),
            'histogramAll': {CLASSES[k][0]: n for k, n in sorted(hist_all.items())},
            'histogramLand': {CLASSES[k][0]: n for k, n in sorted(hist_land.items())},
        },
        'generator': 'scripts/phase04d/worldcover.py',
    }
    write_json(OUT / 'liu-qiu.worldcover-v200.json', meta)
    compare(grid, ext, land, tiles, meta)
    print(json.dumps(meta['stats'], ensure_ascii=False))


def compare(grid, ext, land, tiles, meta):
    """Agreement with the land-use survey samples, and what WorldCover says about the uncovered land."""
    def cell(x, y):
        c = int((x - ext[0]) // RES_3826); r = int((ext[3] - y) // RES_3826)
        return (r, c) if 0 <= r < grid.shape[0] and 0 <= c < grid.shape[1] else None

    samples = [json.loads(l) for l in LUI.read_text(encoding='utf-8').splitlines() if l.strip()]
    cross = defaultdict(Counter); agree = Counter(); tested = Counter()
    for s in samples:
        rc = cell(s['x'], s['y'])
        if not rc or not s.get('Lcode_C2') or s['Lcode_C2'] == '0406':
            continue
        if not land[rc]:
            continue
        wc = int(grid[rc])
        key = f"{s['Lcode_C2']} {s.get('Lname_C2', '')}"
        cross[key][CLASSES.get(wc, (str(wc),))[0]] += 1
        exp = SURVEY_EXPECT.get(s['Lcode_C2'], 'unmapped')
        if exp is None or exp == 'unmapped':
            continue
        tested[key] += 1
        if wc in exp:
            agree[key] += 1

    # uncovered land (no building, road or catalog land-use polygon), from the 04D-1 comparison
    cand = json.loads(CAND.read_text(encoding='utf-8'))
    W, H = grid.shape[1], grid.shape[0]

    def poly_mask(rings_list):
        img = Image.new('L', (W, H), 0); d = ImageDraw.Draw(img)
        for ring in rings_list:
            pts = [((x - ext[0]) / RES_3826 - .5, (ext[3] - y) / RES_3826 - .5) for x, y in ring]
            if len(pts) >= 3:
                d.polygon(pts, fill=1)
        return np.array(img, bool)

    base = poly_mask([a['ring'] for a in cand['landUse'] if 'semantic' not in a])
    full = poly_mask([a['ring'] for a in cand['landUse']])
    bld = poly_mask([[(x + t['properties']['gridEasting'], y + t['properties']['gridNorthing']) for x, y in b['geometry'][0]]
                     for t in tiles.values() for b in t['buildings']])
    unc_base = land & ~base & ~bld
    unc_cand = land & ~full & ~bld

    def hist(mask):
        c = Counter(int(v) for v in grid[mask].ravel()); n = max(1, int(mask.sum()))
        return {CLASSES.get(k, (str(k),))[0]: {'cells': v, 'share': round(v / n, 4)} for k, v in c.most_common()}

    total_t = sum(tested.values()); total_a = sum(agree.values())
    report = {
        'note': ('10 m 柵格以格心取樣，國土利用調查為點查詢。比對只在陸地上進行，海面樣本略過。道路類（0301–0303）比單一像素窄，'
                 '不列入一致率。這份比對用來判斷 WorldCover 適合補哪一種空白，不用來修正其他來源。'),
        'surveyAgreement': {
            'tested': total_t, 'agree': total_a, 'rate': round(total_a / max(1, total_t), 4),
            'byClass': {k: {'tested': tested[k], 'agree': agree[k], 'rate': round(agree[k] / tested[k], 3)} for k in sorted(tested)},
        },
        'crossTab': {k: dict(v.most_common()) for k, v in sorted(cross.items())},
        'uncoveredLand': {
            'baselineCells': int(unc_base.sum()), 'candidateCells': int(unc_cand.sum()),
            'baseline': hist(unc_base), 'candidate': hist(unc_cand),
        },
        'source': meta['source']['attribution'],
    }
    write_json(ART / 'worldcover-compare.json', report)

    # map: WorldCover over land, uncovered (candidate) land outlined darker
    rgb = np.zeros((H, W, 3), np.uint8)
    for v, col in PALETTE.items():
        rgb[grid == v] = col
    rgb[~land] = (rgb[~land] * .35 + np.array([20, 40, 70]) * .65).astype(np.uint8)
    rgb[unc_cand] = (rgb[unc_cand] * .75).astype(np.uint8)
    img = Image.fromarray(rgb).resize((W * 3, H * 3), Image.NEAREST)
    ga.legend(img, {v: (CLASSES[v][1], PALETTE[v]) for v in (10, 20, 30, 40, 50, 60, 80, 90)},
              'WorldCover 2021（10 m）', x=img.size[0] - 250)
    ImageDraw.Draw(img).text((12, img.size[1] - 26), '較暗＝候選土地利用後仍未覆蓋的陸地。' + meta['source']['attribution'],
                             fill=(255, 255, 255), font=ga.font(14))
    img.convert('RGB').save(ART / 'worldcover-island.jpg', quality=88)


def check():
    meta = json.loads((OUT / 'liu-qiu.worldcover-v200.json').read_text(encoding='utf-8'))
    bad = [f['path'] for f in meta['files'].values() if sha256(ROOT / f['path']) != f['sha256']]
    if bad:
        print('STALE', bad); sys.exit(1)
    print('worldcover outputs match metadata')


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--check':
        check()
    elif len(sys.argv) > 1:
        build(Path(sys.argv[1]))
    else:
        print(__doc__); sys.exit(2)
