"""Phase 04C-A step 3: write AssetProvenance + TextureAsset records and the runtime texture manifest.

  python scripts/phase04c/texture_records.py

Reads artifacts/phase04c/04c-a/process/process-report.json (texture_process.py) and the visual review
below. Writes:
  data-src/phase04/provenance/prov-p04c-<asset-id>.json
  data-src/phase04/texture-assets/<asset-id>.json
  public/assets/phase04/textures/manifest.json       (status == ready only)
Then run: node scripts/phase04/validate.mjs   (Asset Gate)

Facts that were not supplied (the prompt actually typed, the generation date, whether reference
images were uploaded) are recorded as missing. requestedPrompt is the specification the project
asked for in docs/phase-04b-temple-pilot.md §4.1, not a record of what was typed.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from texture_common import ART, ROOT, write_json  # noqa: E402

DATE = '2026-12-16'
REVIEWER = 'Claude Code (Phase 04C-A visual + metric audit; user acceptance pending)'
STYLE = 'painted-coast-v1'

# docs/phase-04b-temple-pilot.md §4.1, verbatim
REQUESTED = {
    'p04-tex-temple-brick-v1': ("Seamless tileable texture of Taiwanese Minnan temple red brick wall, flat frontal orthographic view, warm orange-red bricks with thin light mortar, soft hand-painted watercolor and gouache look like a Japanese animated film background, gentle color variation, no shadows from objects, no perspective", '透視、物件、文字、浮水印、強烈陰影'),
    'p04-tex-temple-roof-tile-v1': ("Seamless tileable texture of traditional Minnan temple barrel roof tiles seen straight from above, orange-red glazed tube tiles in parallel rows, hand-painted anime background style, soft painterly shading, even lighting", '天空、屋脊、透視、文字'),
    'p04-tex-plaster-warm-v1': ("Seamless tileable texture of weathered warm off-white plaster wall of a Taiwanese island town house, subtle rain streaks and soft stains near the bottom, hand-painted gouache, Japanese anime background art, flat frontal, even light", '窗、門、文字、塗鴉'),
    'p04-tex-mosaic-tile-v1': ("Seamless tileable texture of small rectangular ceramic facade tiles (Taiwanese 'erding-gua' tiles), pale beige and light grey, hand-painted anime background style, flat frontal orthographic", '透視、文字'),
    'p04-card-swallowtail-ridge-v1': ("Side elevation of an ornate Minnan temple swallowtail roof ridge with colorful cut-porcelain (jiannian) dragons and flowers, isolated on transparent background, orthographic side view, hand-painted Japanese anime background art style, soft colors", '天空、屋身、文字、真實廟宇的名稱或匾額'),
    'p04-card-door-god-panel-v1': ("Front view of a single red wooden Taiwanese temple door panel with golden round door studs and a generic painted guardian figure, orthographic, hand-painted anime background style, no text, no calligraphy", '文字、書法、特定神祇的標誌性辨識'),
    'p04-card-painted-beam-v1': ("Seamless horizontal strip of Taiwanese temple painted wooden beam decoration, blue-green and gold patterns with small floral motifs, orthographic, hand-painted anime background style, no text", '文字、透視'),
    'p04-tex-roof-concrete-v1': ("Seamless tileable texture of a sun-faded grey-green concrete rooftop with faint water stains, top-down, hand-painted gouache anime background style", '物件、陰影'),
}

COMMON_RESTRICTIONS = [
    'AI 生成的通用地區語彙圖像，不是任何真實廟宇或建物（包括玉勅鳳邑琉球城隍廟）的照片或紀錄外觀。',
    '使用此貼圖的外觀欄位只能標 regional-template 或 ai-estimated，不得升級為 photo-checked／measured。',
    '輸出使用權：依 OpenAI 使用條款由使用者取得並提供給 Saunter 使用；未另行登記其他授權，不可單獨轉售或宣稱第三方授權。',
]

# ------------------------------------------------------------------ visual review + Codex usage spec
SPEC = {
    'p04-tex-temple-brick-v1': {
        'label': '廟牆紅磚（閩南）', 'kind': 'tileable',
        'usage': {'wrapS': 'repeat', 'wrapT': 'repeat', 'uvMetres': [1.5, 1.5], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'colorMultiplierRange': ['#ffffff', '#fbf3ee', '#f6eee8'],
                  'surfaces': ['temple.wall', 'temple.gable', 'temple.courtyard-wall', 'shophouse.brick-wall (optional)'],
                  'notes': ['每張 18 皮磚；1.5 m 一個重複等於每皮約 8.3 cm（實際紅磚約 7 cm，略放大以利遠景辨識）。可調範圍 1.2–1.8 m。',
                            '貼圖已帶紅色：不要再乘 RegionProfile 的 templeWall 色票（#e3957a 會變成暗紅褐，04B 的教訓）。色差交給每棟頂點色 jitter。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes', 'minification': 'pass',
                   'notes': ['正投影、無透視、無物件陰影、無文字；水彩筆觸明顯。', '原圖 3×3 平鋪已連續（X 數值 3.4× 是因為邊界剛好落在灰縫，實際目視無接縫）。',
                             '原圖飽和度偏高（HSV 0.73，現有磚材 0.31），已在線性空間以每像素亮度為中心降彩度 k=0.80。']},
        'known': ['同一磚塊的色斑在大面積牆上會重複，距離 < 3 m 可察覺；建議以頂點色 jitter 或 0.5 m 隨機偏移 UV 打散。'],
    },
    'p04-tex-temple-roof-tile-v1': {
        'label': '廟宇筒瓦屋面', 'kind': 'tileable',
        'usage': {'wrapS': 'repeat', 'wrapT': 'repeat', 'uvMetres': [1.9, 1.84], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'colorMultiplierRange': ['#ffffff', '#fdf1ea'],
                  'surfaces': ['temple.roof', 'temple-canopy.roof (拜亭)', 'shophouse.gabled-tile (optional, scale 0.8)'],
                  'notes': ['處理後一張 = 7 條筒瓦 × 7 列；1.9 m 等於瓦距約 27 cm。',
                            'U 沿屋簷方向，V 沿坡面（瓦列由屋脊往簷口）。圖片上緣 = 屋脊側；實際接入後若瓦片疊壓方向看起來相反，翻轉 V 即可。',
                            '曲面屋頂以世界公尺展開 UV（沿坡長累計），避免曲率處拉伸。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes', 'minification': 'pass',
                   'notes': ['原圖寬度不是瓦距整數倍：接縫處兩條筒瓦直接相鄰（3×3 可見雙寬瓦列），垂直方向也有錯位。',
                             '已做整數週期裁切（X 1162 px = 7 瓦距、Y 1125 px = 7 列）並以 32 px smoothstep 交疊；接縫角目視連續，無十字接縫、筆觸未模糊。',
                             '原圖近乎螢光橘（HSV 0.81），已降彩度 k=0.78。']},
        'known': ['釉面高光是畫在貼圖裡的固定光影（每條筒瓦中央的亮帶）；在背光面會顯得略亮，屬可接受的手繪風格。'],
    },
    'p04-tex-plaster-warm-v1': {
        'label': '街屋暖白灰泥牆', 'kind': 'tileable',
        'usage': {'wrapS': 'repeat', 'wrapT': 'repeat', 'uvMetres': [3.0, 3.0], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'colorMultiplierRange': ['#ffffff', '#fff8f0', '#f4f1ea', '#fdf3e6', '#eef1ee'],
                  'surfaces': ['shophouse.wall', 'house.wall', 'temple.side-wall (plaster finish)', 'parapet'],
                  'notes': ['與現有 plaster 相同 3 m 覆蓋；可調 2.5–4 m。', '可乘淺色色票做牆色變化，但色票明度需 ≥ 0.9（StyleProfile wallLightness 0.84–0.95），避免變灰。',
                            '牆腳風化交給 StyleProfile.shading.weatherBand（頂點色），貼圖本身已移除底部汙漬帶。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass', 'minification': 'pass',
                   'notes': ['原圖底部約 20% 有綠褐汙漬帶（提示詞要求 stains near the bottom），垂直平鋪時每 3 m 出現一道橫紋與一條亮線。',
                             '處理：只保留上方 1000 列，再以整數週期裁切 933×933 並交疊，放大至 1024（×1.10，在筆觸尺度不可察覺）。']},
        'known': ['雨痕方向固定向下，貼在水平面（簷底、天花）時會顯得奇怪；水平面請用 roof-concrete 或純色。'],
    },
    'p04-tex-mosaic-tile-v1': {
        'label': '街屋二丁掛磁磚', 'kind': 'tileable',
        'usage': {'wrapS': 'repeat', 'wrapT': 'repeat', 'uvMetres': [1.8, 1.6], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'colorMultiplierRange': ['#ffffff', '#f7f3ec', '#eef0f1'],
                  'surfaces': ['shophouse.wall (tile finish)', 'house.wall (tile finish)'],
                  'notes': ['一張 = 8 欄 × 24 列；[1.8, 1.6] m 使單片約 22.5 × 6.7 cm，接近二丁掛 227 × 60 mm 加灰縫。',
                            'U、V 使用不同公尺值是刻意的（原圖單片比例 3.0，實物約 3.4）。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes', 'minification': 'pass-with-notes',
                   'notes': ['灰縫偵測：8 欄、24 列（偶數），左右上下邊界都落在灰縫、米色／灰色交替連續，實際無縫；只做縮放。',
                             '米色／淺灰棋盤式交替在台灣街屋較少見（多為單色或隨機混色），屬可接受的風格化。']},
        'known': ['規則棋盤在 20–40 m 距離縮小時可能有輕微摩爾紋；保持 mipmap + anisotropy 4，遠景可改用 far 版或純色。'],
    },
    'p04-tex-roof-concrete-v1': {
        'label': '平頂混凝土屋面／女兒牆', 'kind': 'tileable',
        'usage': {'wrapS': 'repeat', 'wrapT': 'repeat', 'uvMetres': [4.0, 4.0], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'colorMultiplierRange': ['#ffffff', '#f2f4ef', '#f7f2ea'],
                  'surfaces': ['roof.flat-parapet', 'roof.flat-addition', 'parapet.top', 'water-tank.base'],
                  'notes': ['與現有 concrete 相同 4 m 覆蓋；可調 3–6 m。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass', 'minification': 'pass',
                   'notes': ['3×3 平鋪連續，無明顯接縫；只做縮放。', '色調（灰綠、HSV 0.09）與現有 concrete 接近。']},
        'known': ['有幾處明顯的深色水痕斑塊，大面積屋頂上會看得出 4 m 週期；可用 UV 旋轉 90° 交錯或頂點色打散。'],
    },
    'p04-card-painted-beam-v1': {
        'label': '廟宇彩繪樑帶', 'kind': 'strip',
        'usage': {'wrapS': 'repeat', 'wrapT': 'clamp', 'uvMetres': [0.97, 0.45], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'surfaces': ['temple.eave-beam (檐下樑枋正面)', 'temple-canopy.beam (拜亭樑)', 'temple.door-lintel'],
                  'notes': ['一個重複 = 2 個圓框牡丹＋卷草，長寬比 2.15:1。V 0→1 對應樑的可見面高度 h，U 每 2.15·h 公尺重複一次（h = 0.45 m 時為 0.97 m）。',
                            '原規格為 2048×256（8:1）細帶，實際交付 3:1 的寬帶；細樑（h < 0.25 m）建議只取中段：V 範圍 0.22–0.78（圓框帶）。']},
        'review': {'visual': 'pass', 'seamless': 'pass', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes', 'minification': 'pass',
                   'notes': ['原圖寬 2172 px 不是紋樣週期（約 777 px）的整數倍，水平重複時圓框被切半。',
                             '處理：整數週期裁切 1555 px（2 週期）並交疊，保持原解析度（不放大）。上下邊為乾淨的深藍邊帶，適合 clamp。',
                             '色彩飽和（HSV 0.52）屬彩繪本色，未降彩度；遠景若太搶眼可乘 #f2f2f2。']},
        'known': ['規格比例不符（3:1 而非 8:1），已以 V 範圍裁取方式補救。'],
    },
    'p04-card-swallowtail-ridge-v1': {
        'label': '燕尾脊剪黏裝飾卡（遠景替代幾何）', 'kind': 'card',
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'worldSizeM': [8.2, 2.55], 'alphaMode': 'alpha-test', 'alphaTest': 0.5, 'colorMultiplier': '#ffffff',
                  'surfaces': ['temple.main-ridge (card above ridge line)', 'temple-canopy.ridge (scaled)'],
                  'notes': ['卡片寬 ≈ 正脊長 × 1.15（燕尾外挑），高 = 寬 × 0.31；底部 16 px 留白，屋脊帶底緣對齊脊線頂。',
                            '直立、雙面（DoubleSide），沿正脊方向放置；alphaTest 0.5 不需排序，可寫入深度。開 MSAA 時可用 alphaToCoverage 改善鋸齒。',
                            '近景（< 40 m）若已有 temple.ts 的幾何燕尾脊，卡片可只在中遠景顯示；far 版用於 > 120 m。']},
        'review': {'visual': 'pass', 'seamless': 'not-applicable', 'alphaEdges': 'pass', 'styleConsistency': 'pass', 'minification': 'pass',
                   'notes': ['剪黏雙龍、火珠、牡丹構圖完整，無文字、無廟名。',
                             'Alpha 問題已修：主體 alpha 原為 250–253（混合時微透）→ ≥240 設為 255；脊下方約 7.4 萬個 alpha 1–15 的雜訊像素 → 0；透明區 RGB 原為黑色 → 以邊緣色外擴，mipmap 不再出現黑邊。',
                             '在棋盤、天空、紅牆、深色背景上都無白邊／黑邊；縮到 128 px 仍可辨識為屋脊裝飾。']},
        'known': ['雙龍朝中央火珠是常見的廟脊語彙，不代表本廟實際脊飾。', '單一卡片從正側面看會變成一條線；建議十字雙卡或只用於正面／背面視角。'],
    },
    'p04-card-door-god-panel-v1': {
        'label': '廟門門板（含門神）', 'kind': 'card', 'status': 'needs-regeneration',
        'usage': {'wrapS': 'clamp', 'wrapT': 'clamp', 'worldSizeM': [1.2, 2.4], 'alphaMode': 'opaque', 'colorMultiplier': '#ffffff',
                  'surfaces': ['temple.front-door']},
        'review': {'visual': 'fail', 'seamless': 'not-applicable', 'alphaEdges': 'not-applicable', 'styleConsistency': 'pass-with-notes', 'minification': 'not-reviewed',
                   'notes': ['畫面品質高、無文字，但門神是長鬚＋偃月刀的武將，這是伽藍／關聖帝君的標誌性圖像，違反美術方向「不得出現特定神祇的辨識標誌」與 §4.1 的負面要求。',
                             '尺寸 887×1774（規格 1024×2048），比例正確；整張含外框柱，可直接作門板。']},
        'known': ['不發佈到 public/。Codex 接入 04C-E 時，廟門先用素面紅門＋門釘（幾何或 window/door atlas）代替。'],
        'regeneration': {
            'reasons': ['人物具特定神祇辨識標誌（長鬚、偃月刀＝伽藍／關聖帝君），違反 ART_DIRECTION §1 與 temple-pilot §4.1 負面要求。',
                        '解析度 887×1774 低於規格 1024×2048。'],
            'prompt': ("Front orthographic view of a single tall red lacquered wooden Taiwanese temple door leaf, portrait 1:2, filling the whole frame. "
                       "A regular grid of round golden door studs (7 rows by 5 columns), a pair of round bronze door-knocker rings at mid height, "
                       "a thin carved gold border, and small painted auspicious cloud and peony scroll panels at the top and bottom only. "
                       "No human or deity figure. Flat even lighting, no cast shadows, no perspective, muted warm vermilion red, "
                       "soft hand-painted gouache in the style of a Japanese animated film background."),
            'negative': 'people, deity, guardian figure, face, weapon, halberd, guandao, sword, text, calligraphy, couplets, plaque, temple name, perspective, cast shadow, photorealistic, background outside the door',
            'size': [1024, 2048],
        },
    },
}


def main() -> None:
    report = json.loads((ART / 'process/process-report.json').read_text(encoding='utf-8'))
    audit = json.loads((ART / 'audit/audit-incoming.json').read_text(encoding='utf-8'))
    manifest = {'schemaVersion': 1, 'id': 'phase04c-textures', 'styleProfileId': STYLE, 'generatedBy': 'scripts/phase04c/texture_records.py',
                'note': 'Only status=ready TextureAsset records. Records with full provenance: data-src/phase04/texture-assets/. Handoff: docs/phase-04c-asset-handoff.md',
                'textures': {}}
    for asset_id, spec in SPEC.items():
        rec = report[asset_id]
        src = audit[asset_id]
        status = spec.get('status', 'ready')
        prov_id = f'prov-p04c-{asset_id}'
        prompt, negative = REQUESTED[asset_id]
        prov = {
            '$type': 'AssetProvenance', 'id': prov_id, 'assetKind': 'produced-work',
            'inputs': [{'kind': 'manual', 'id': f'text-prompt-spec:docs/phase-04b-temple-pilot.md#4.1/{asset_id}', 'license': 'project-owned'}],
            'licenseChain': ['project-owned'], 'outputLicense': 'project-owned',
            'attribution': 'AI-generated image (ChatGPT image generation, OpenAI), supplied by the Saunter project owner. Not a photograph of any real place.',
            'tools': [{'name': 'ChatGPT image generation (OpenAI)', 'version': 'not recorded', 'license': 'proprietary-service', 'kind': 'generative',
                       'outputTerms': 'OpenAI Terms of Use: as between the user and OpenAI the user owns the output, subject to the usage policies; the terms version accepted at generation time was not recorded'},
                      {'name': 'saunter-phase04c-texture-process', 'version': 'scripts/phase04c/texture_process.py', 'license': 'project-owned', 'kind': 'deterministic'}],
            'aiUsed': True, 'aiFields': ['texture'],
            'generation': {
                'service': 'ChatGPT (OpenAI) image generation', 'promptStatus': 'requested-spec-only',
                'requestedPrompt': prompt, 'requestedNegative': negative,
                'dateStatus': 'missing', 'firstSeen': 'commit 2f543d9, 2026-12-16 14:52 +0800 (chore: establish Saunter project baseline after Phase 04B)',
                'referenceImages': 'not-recorded',
                'note': 'The user supplied the eight images. The prompt actually typed, the generation date and whether any reference image was uploaded were not provided to the repository; temple-pilot §4.1 asked for text-only input. Ask the user to confirm and upgrade promptStatus / dateStatus when records exist.',
            },
            'createdAt': DATE, 'createdBy': 'scripts/phase04c/texture_records.py',
            'reviewedBy': REVIEWER, 'reviewedAt': DATE,
        }
        steps = []
        for s in rec.get('steps', []):
            params = {**s.get('params', {}), **{k: v for k, v in s.items() if k not in ('step', 'params', 'note')}}  # fold measured values into params
            steps.append({'step': s['step'], 'params': params, **({'note': s['note']} if s.get('note') else {})})
        tex = {
            '$type': 'TextureAsset', 'schemaVersion': 1, 'assetId': asset_id, 'label': spec['label'], 'kind': spec['kind'], 'status': status,
            'provenanceId': prov_id, 'styleProfileId': STYLE, 'depicts': 'generic-regional-motif', 'colorSpace': 'srgb',
            'source': {'path': src['file'], 'sha256': src['sha256'], 'size': src['size'], 'format': 'png', 'alpha': src['mode'] == 'RGBA'},
            'processing': steps,
            'outputs': rec['outputs'],
            'usage': {**spec['usage'], 'mipmaps': True, 'anisotropy': 4,
                      'nearFar': {'near': 'base-color.webp：預設，或相機距離 < StyleProfile.lod.nearDetailM（190 m）',
                                  'far': 'base-color-far.webp：半解析度；低畫質設定、遠景 LOD 或 > 190 m 的合併量體'}},
            'review': {**spec['review'], 'reviewedBy': REVIEWER, 'reviewedAt': DATE,
                       'metrics': {'before': {'seam': src['seam'], 'tone': src['tone'], 'alpha': src['alpha']},
                                   'after': ({'seam': rec['after']['seam'], 'tone': rec['after']['tone'], 'alpha': rec['after']['alpha']} if 'after' in rec else None)},
                       'previews': [p for p in (f'artifacts/phase04c/04c-a/process/tile3x3-{asset_id}.jpg', f'artifacts/phase04c/04c-a/process/compare-{asset_id}.jpg',
                                                f'artifacts/phase04c/04c-a/process/cards-{asset_id}.jpg', f'artifacts/phase04c/04c-a/audit/tile3x3-{asset_id}.jpg')
                                    if (ROOT / p).exists()]},
            'restrictions': COMMON_RESTRICTIONS,
            'knownIssues': spec['known'],
        }
        if tex['review']['metrics']['after'] is None:
            tex['review']['metrics'].pop('after')
        if tex['review'].get('minification') == 'not-reviewed':
            tex['review'].pop('minification')
        if 'regeneration' in spec:
            tex['regeneration'] = spec['regeneration']
        write_json(ROOT / f'data-src/phase04/provenance/{prov_id}.json', prov)
        write_json(ROOT / f'data-src/phase04/texture-assets/{asset_id}.json', tex)
        if status == 'ready':
            near = next(o for o in rec['outputs'] if o['role'] == 'near')
            far = next(o for o in rec['outputs'] if o['role'] == 'far')
            u = tex['usage']
            manifest['textures'][asset_id] = {
                'label': spec['label'], 'kind': spec['kind'], 'colorSpace': 'srgb',
                'near': '/' + near['path'].removeprefix('public/'), 'nearSize': near['size'],
                'far': '/' + far['path'].removeprefix('public/'), 'farSize': far['size'],
                'wrapS': u['wrapS'], 'wrapT': u['wrapT'], 'alphaMode': u['alphaMode'], **({'alphaTest': u['alphaTest']} if 'alphaTest' in u else {}),
                **({'uvMetres': u['uvMetres']} if 'uvMetres' in u else {}), **({'worldSizeM': u['worldSizeM']} if 'worldSizeM' in u else {}),
                'colorMultiplier': u['colorMultiplier'], 'surfaces': u['surfaces'], 'provenanceId': prov_id, 'sha256': near['sha256'],
            }
        print(f'{asset_id:32s} {status}')
    write_json(ROOT / 'public/assets/phase04/textures/manifest.json', manifest)


if __name__ == '__main__':
    main()
