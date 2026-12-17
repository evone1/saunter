"""04C-G: read-only inventory of every building-related art asset already in the repository.

Reads manifests and records, probes the real files (size, format, pixel size, alpha, GLB triangles) and
writes artifacts/phase04c/04c-g/inventory.json plus a contact sheet. Nothing under public/ or data-src/ is
modified. Usage: python scripts/phase04c/g_inventory.py <repo-root>
"""
import json, struct, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()
PUB = ROOT / 'public'
OUT = ROOT / 'artifacts/phase04c/04c-g'

# Library role of each existing asset (declared here, verified against code by grep in the report).
ENV_MATERIALS = {
    'plaster': 'wall', 'tile': 'wall', 'brick': 'wall', 'concrete': 'wall/roof', 'metal': 'metal parts',
    'wood': 'doors/wood', 'roof-red-tile': 'pitched roof', 'roof-corrugated-metal': 'shed roof / rooftop addition',
    'awning-fabric': 'fabric awning',
}
BUILDING_MODELS = ['water-tank', 'air-conditioner', 'garden-wall', 'planter-concrete']
# Phase 04B painted path (src/scene/phase04b/paint.ts ids) -> phase04 TextureAsset id.
PAINT_KEYS = {
    'brick': 'p04-tex-temple-brick-v1', 'tile-roof': 'p04-tex-temple-roof-tile-v1', 'plaster': 'p04-tex-plaster-warm-v1',
    'tile': 'p04-tex-mosaic-tile-v1', 'concrete': 'p04-tex-roof-concrete-v1', 'beam': 'p04-card-painted-beam-v1',
    'ridge': 'p04-card-swallowtail-ridge-v1',
}


def probe(path):
    p = PUB / path.lstrip('/') if path.startswith('/') else ROOT / path
    if not p.exists():
        return {'path': path, 'exists': False}
    info = {'path': path, 'exists': True, 'bytes': p.stat().st_size, 'format': p.suffix.lstrip('.').lower()}
    if info['format'] in ('png', 'webp', 'jpg', 'jpeg'):
        with Image.open(p) as im:
            info['size'] = list(im.size)
            info['mode'] = im.mode
            alpha = None
            if 'A' in im.getbands():
                lo, _ = im.getchannel('A').getextrema()
                alpha = lo < 250
            info['alpha'] = alpha
    elif info['format'] == 'glb':
        info.update(glb_stats(p))
    return info


def glb_stats(p):
    data = p.read_bytes()
    _, _, _ = struct.unpack_from('<4sII', data, 0)
    length, kind = struct.unpack_from('<I4s', data, 12)
    doc = json.loads(data[20:20 + length])
    tris = 0
    prims = 0
    for mesh in doc.get('meshes', []):
        for prim in mesh['primitives']:
            prims += 1
            acc = doc['accessors'][prim['indices']] if 'indices' in prim else doc['accessors'][prim['attributes']['POSITION']]
            tris += acc['count'] // 3
    images = []
    for im in doc.get('images', []):
        images.append(im.get('mimeType', im.get('uri', '?')))
    return {'triangles': tris, 'primitives': prims, 'materials': len(doc.get('materials', [])), 'images': images}


def main():
    env = json.loads((PUB / 'assets/environment/manifest.json').read_text(encoding='utf-8'))
    p04 = json.loads((PUB / 'assets/phase04/textures/manifest.json').read_text(encoding='utf-8'))
    records = {}
    for f in sorted((ROOT / 'data-src/phase04/texture-assets').glob('*.json')):
        r = json.loads(f.read_text(encoding='utf-8'))
        records[r['assetId']] = r
    items = []

    for key, role in ENV_MATERIALS.items():
        m = env['materials'][key]
        files = {}
        for field in ('baseColor', 'runtimeBaseColor', 'original', 'normal', 'roughness'):
            if m.get(field):
                files[field] = probe(m[field])
        items.append({
            'id': f'env:{key}', 'group': 'environment material (Phase 03)', 'role': role, 'name': m.get('name'),
            'status': m.get('status'), 'source': m.get('source'), 'license': m.get('license'),
            'coverageMeters': [m.get('coverageMeters'), m.get('coverageMetersY', m.get('coverageMeters'))],
            'seamless': m.get('seamless', True), 'normalEnabled': m.get('normalEnabled'),
            'usedBy': ['legacy facades (materials.ts / buildingFacades.ts)'], 'files': files,
            'missingReferenced': [k for k, v in files.items() if not v['exists']],
        })

    for key, a in env['atlases'].items():
        files = {k: probe(a[k]) for k in ('original', 'path', 'runtimePath') if a.get(k)}
        items.append({
            'id': f'env:atlas:{key}', 'group': 'facade atlas (Phase 03A)', 'role': 'window glazing' if key == 'window-atlas' else 'doors / shutters / storefronts',
            'status': a.get('status'), 'source': a.get('source'), 'license': a.get('license'), 'layout': a.get('layout'),
            'padding': a.get('padding'), 'cells': {c: {'label': v['label'], 'mode': v['mode'], 'aspect': round(v['sourceAspect'], 3)} for c, v in a['cells'].items()},
            'usedBy': ['legacy facades'] + (['phase04b painted windows (paint.ts)'] if key == 'window-atlas' else []), 'files': files,
        })

    for key in ('wallWeathering', 'roadDetail'):
        if key != 'wallWeathering':
            continue
        a = env[key]
        items.append({
            'id': 'env:decal:wall-weathering', 'group': 'decal (Phase 03C)', 'role': 'wall weathering', 'status': a.get('status'),
            'source': a.get('source'), 'license': a.get('license'), 'layout': a.get('layout'), 'cells': list(a['cells']),
            'usedBy': ['legacy facades'], 'files': {k: probe(a[k]) for k in ('original', 'path', 'runtimePath')},
        })

    for key in BUILDING_MODELS:
        m = env['models'][key]
        items.append({
            'id': f'env:model:{key}', 'group': 'GLB prop (Blender procedural)', 'role': m.get('name'), 'status': m.get('status'),
            'source': m.get('source'), 'license': m.get('license'), 'dimensions': m.get('recommendedDimensionsMeters'),
            'usedBy': ['legacy facades / placements'], 'files': {'glb': probe(m['path'])},
        })

    used = {v: k for k, v in PAINT_KEYS.items()}
    for aid, r in records.items():
        entry = p04['textures'].get(aid)
        files = {'source': probe(r['source']['path'])}
        if entry:
            files['near'] = probe(entry['near'])
            files['far'] = probe(entry['far'])
        items.append({
            'id': aid, 'group': 'Phase 04 TextureAsset (painted-coast-v1)', 'role': r.get('label'), 'kind': r.get('kind'),
            'status': r.get('status'), 'provenanceId': r.get('provenanceId'), 'depicts': r.get('depicts'),
            'uvMetres': entry.get('uvMetres') if entry else None, 'alphaMode': entry.get('alphaMode') if entry else None,
            'usedBy': [f'phase04b paint key `{used[aid]}`'] if aid in used else [], 'files': files,
            'knownIssues': r.get('knownIssues'),
        })

    for f in sorted((PUB / 'assets/materials').glob('*')):
        items.append({'id': f'legacy:{f.name}', 'group': 'legacy material (Phase 01-02)', 'role': 'fallback', 'files': {'file': probe('/assets/materials/' + f.name)}})

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'inventory.json').write_text(json.dumps({'generatedBy': 'scripts/phase04c/g_inventory.py', 'items': items}, ensure_ascii=False, indent=1), encoding='utf-8')
    sheet(items)
    for it in items:
        f = next((v for v in it['files'].values() if v.get('exists')), {})
        print(f"{it['id']:44s} {str(it.get('status')):18s} {str(f.get('size') or f.get('triangles')):14s} {f.get('format','-'):5s} miss={it.get('missingReferenced') or ''}")


def sheet(items):
    """Contact sheet of the near/base image of each image asset, for the art-quality review."""
    tiles = []
    for it in items:
        for key in ('near', 'path', 'baseColor', 'source', 'original'):
            f = it['files'].get(key)
            if f and f.get('exists') and f.get('size'):
                tiles.append((it['id'], f['path']))
                break
    cell, cols = 300, 6
    rows = (len(tiles) + cols - 1) // cols
    canvas = Image.new('RGB', (cols * cell, rows * (cell + 22)), '#f4f1ea')
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    for i, (aid, path) in enumerate(tiles):
        p = PUB / path.lstrip('/') if path.startswith('/') else ROOT / path
        with Image.open(p) as im:
            im = im.convert('RGBA')
            im.thumbnail((cell - 8, cell - 8))
            bg = Image.new('RGBA', im.size, '#c9c9c9')
            bg.alpha_composite(im)
            x, y = (i % cols) * cell, (i // cols) * (cell + 22)
            canvas.paste(bg.convert('RGB'), (x + 4, y + 4))
            draw.text((x + 4, y + cell + 4), aid[:46], fill='#222', font=font)
    canvas.save(OUT / 'inventory-sheet.jpg', quality=82)


if __name__ == '__main__':
    main()
