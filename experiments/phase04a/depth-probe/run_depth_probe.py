"""Phase 04A feasibility probe: relative monocular depth on this laptop.

Research prototype only (not part of the app or production build).
Model: Depth Anything V2 Small, ONNX export by onnx-community (Apache-2.0).
Image: Wikimedia Commons "小琉球福泉宮.jpg" (CC BY-SA 4.0), 1024 px thumbnail.
Output is RELATIVE (affine-invariant inverse) depth: an AI estimate, never survey data.

Run from experiments/phase04a:  .venv/Scripts/python -I depth-probe/run_depth_probe.py
"""
import json, pathlib, sys, time
import numpy as np
import onnxruntime as ort
from PIL import Image

root = pathlib.Path(__file__).resolve().parent
model = root / 'models' / 'depth-anything-v2-small.onnx'
image = root / 'input' / 'fuquan-temple-1024.jpg'
out_dir = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'output'
out_dir.mkdir(parents=True, exist_ok=True)

src = Image.open(image).convert('RGB')
W, H = 518, int(round(518 * src.height / src.width / 14)) * 14  # multiples of 14 (ViT patch)
x = np.asarray(src.resize((W, H), Image.BICUBIC), dtype=np.float32) / 255.0
x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
x = x.transpose(2, 0, 1)[None].astype(np.float32)

report = {'model': model.name, 'modelBytes': model.stat().st_size, 'input': image.name,
          'inputSize': [src.width, src.height], 'tensor': [W, H], 'onnxruntime': ort.__version__, 'runs': {}}
depth = None
for provider in ['DmlExecutionProvider', 'CPUExecutionProvider']:
    try:
        t0 = time.perf_counter()
        sess = ort.InferenceSession(str(model), providers=[provider])
        load = time.perf_counter() - t0
        name = sess.get_inputs()[0].name
        sess.run(None, {name: x})  # warm-up
        times = []
        for _ in range(5):
            t = time.perf_counter(); y = sess.run(None, {name: x})[0]; times.append(time.perf_counter() - t)
        report['runs'][provider] = {'activeProviders': sess.get_providers(), 'sessionLoadS': round(load, 2),
                                    'medianInferenceS': round(float(np.median(times)), 3), 'allS': [round(v, 3) for v in times]}
        depth = y if depth is None else depth
    except Exception as error:  # record failures, do not hide them
        report['runs'][provider] = {'error': str(error)[:400]}

if depth is not None:
    d = np.squeeze(depth).astype(np.float32)
    report['outputShape'] = list(d.shape)
    report['outputRange'] = [float(d.min()), float(d.max())]
    v = ((d - d.min()) / (d.max() - d.min() + 1e-6) * 255).astype(np.uint8)
    vis = Image.fromarray(v).resize(src.size, Image.BILINEAR).convert('L')
    sheet = Image.new('RGB', (src.width * 2, src.height), 'white')
    sheet.paste(src, (0, 0)); sheet.paste(Image.merge('RGB', (vis, vis, vis)), (src.width, 0))
    sheet.save(out_dir / 'depth-probe-sheet.jpg', quality=88)
(out_dir / 'depth-probe-report.json').write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding='utf-8')
print(json.dumps(report, indent=1, ensure_ascii=False))
