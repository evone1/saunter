"""Phase 04D-1: sample the national land-use survey (國土利用現況調查) point-query API.

Source: 內政部國土測繪中心「指定坐標回傳國土利用現況調查成果圖的屬性」
        https://data.gov.tw/dataset/168062  (政府資料開放授權條款-第1版, free)
        endpoint https://api.nlsc.gov.tw/other/LandUsePointQuery/{x}/{y}/3826

The API returns attributes for one point. We sample two regular grids in EPSG:3826:
  pilot  : 4 m grid over the 04D pilot block (U-07)     -> 25 x 25 = 625 points
  island : 100 m grid over the 11 published tiles         -> 1,100 points (sea points return nothing)
  context: 4 m grid over the 04D-2 Context Area minus the pilot (U-09), same lattice as pilot

Raw answers are cached, one line per point, so reruns never re-query a point.
Output goes to data-src/phase04d/candidates/lui/ (a separate, non-OSM layer; see the source audit).
The script is polite: sequential, one request every 0.3 s, stops on repeated errors.

Usage:  python scripts/phase04d/lui_sample.py [pilot|island|context|all]
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'data-src/phase04d/candidates/lui'
API = 'https://api.nlsc.gov.tw/other/LandUsePointQuery/{x:.1f}/{y:.1f}/3826'
PILOT = (186591.0, 2472502.8, 186691.0, 2472602.8)
CONTEXT = (186571.0, 2472482.8, 186711.0, 2472642.8)   # data-src/phase04d/pilot/areas.json
FIELDS = ('YEAR', 'LYEAR', 'LMONTH', 'Lcode_C1', 'Lname_C1', 'Lcode_C2', 'Lname_C2', 'Lcode_C3', 'NAME')


def grid(kind: str):
    if kind == 'pilot':
        x0, y0, x1, y1 = PILOT
        step = 4.0
        return [(x0 + step / 2 + i * step, y0 + step / 2 + j * step)
                for j in range(int((y1 - y0) / step)) for i in range(int((x1 - x0) / step))]
    if kind == 'context':
        x0, y0, x1, y1 = CONTEXT
        step = 4.0
        inner = lambda x, y: PILOT[0] <= x < PILOT[2] and PILOT[1] <= y < PILOT[3]
        return [(x, y) for j in range(int((y1 - y0) / step)) for i in range(int((x1 - x0) / step))
                for x, y in [(x0 + step / 2 + i * step, y0 + step / 2 + j * step)] if not inner(x, y)]
    cat = json.loads((ROOT / 'public/assets/scenes/liu-qiu.catalog.json').read_text(encoding='utf-8'))
    pts = []
    for m in cat['manifests']:
        e, n = (int(v) for v in re.match(r'3826-E(\d+)-N(\d+)', m['tileId']).groups())
        pts += [(e + 50 + i * 100, n + 50 + j * 100) for j in range(10) for i in range(10)]
    return sorted(set(pts))


def parse(xml: str) -> dict:
    item = re.search(r'<ITEM>(.*?)</ITEM>', xml, re.S)
    if not item:
        return {}
    return {f: (m.group(1) if (m := re.search(rf'<{f}>([^<]*)</{f}>', item.group(1))) else None) for f in FIELDS}


def run(kind: str):
    OUT.mkdir(parents=True, exist_ok=True)
    cache = OUT / f'{kind}-raw.jsonl'
    done = {}
    if cache.exists():
        for line in cache.read_text(encoding='utf-8').splitlines():
            r = json.loads(line)
            done[(r['x'], r['y'])] = r
    pts = [p for p in grid(kind) if (round(p[0], 1), round(p[1], 1)) not in done]
    print(f'{kind}: {len(done)} cached, {len(pts)} to query', flush=True)
    errors = 0
    with cache.open('a', encoding='utf-8', newline='\n') as fh:
        for k, (x, y) in enumerate(pts):
            try:
                req = urllib.request.Request(API.format(x=x, y=y), headers={'User-Agent': 'saunter-phase04d-sampler'})
                with urllib.request.urlopen(req, timeout=20) as r:
                    attrs = parse(r.read().decode('utf-8'))
                errors = 0
            except Exception as exc:  # network hiccup: retry later run
                errors += 1
                print('error', x, y, exc, flush=True)
                if errors >= 5:
                    sys.exit('too many consecutive errors, stopping')
                time.sleep(2)
                continue
            fh.write(json.dumps({'x': round(x, 1), 'y': round(y, 1), **attrs}, ensure_ascii=False) + '\n')
            fh.flush()
            if k % 100 == 0:
                print(kind, k, '/', len(pts), flush=True)
            time.sleep(0.3)


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    for kind in (['pilot', 'island', 'context'] if which == 'all' else [which]):
        run(kind)
