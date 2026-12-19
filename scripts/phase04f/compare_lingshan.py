"""Phase 04F-2: solve the camera of each temple photo from picked points, then compare model and photo in the same view.

  python scripts/phase04f/compare_lingshan.py job     writes .data/phase04f/compare-ls/job.json and the fit report
  python scripts/phase04f/compare_lingshan.py sheet   photo | render side by side (private store only)

Residuals mix picking error, lens distortion and model error. Points are also what the model was measured from for c28, so c28 is not a check.
c26 is aligned on the dome only: the roof edges and the front hall in that photo do not fit the model, so their offset is unverified.
"""
import json, math, sys
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from scipy.optimize import least_squares
ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / '.data/phase04f/compare-ls'; OUT.mkdir(parents=True, exist_ok=True)
M = json.loads((ROOT / 'data-src/phase04f/landmarks/lingshan-temple.measures.json').read_text(encoding='utf8')); P = M['photo']; X, B = P['camera']['x'], P['lingxiaoBaseH']; CX, CY = M['gis']['lingxiao']['centre']
oct_ = lambda c, r, deg, z: (c[0] + r * math.cos(math.radians(deg)), c[1] + r * math.sin(math.radians(deg)), z)
L = lambda r, d, z: oct_((CX, CY), r, d, B + z); D = lambda r, d, z: oct_((-.6, -1.2), r, d, z)
VIEWS = {
    'c14': {'start': [-9, 31, 1.6, -2, 12, 7, 1.1], 'points': {'right rail foot': [(865, 1035), (-5.42, 22.95, .25)], 'left rail foot': [(80, 1005), (1.87, 22.95, .25)], 'right rail head': [(1040, 650), (-5.42, 17.5, 4.6)], 'left rail head': [(480, 690), (1.87, 17.5, 4.6)],
        'terrace corner right': [(1450, 625), (-9.6, 17.5, 4.5)], 'terrace corner left': [(235, 720), (6.3, 17.5, 4.5)], 'eave tip left': [(460, 415), (X + 7.65, 14.5, 10.2)], 'eave tip right': [(1470, 245), (X - 7.65, 14.5, 10.2)], 'ridge figures': [(950, 245), (X, 11.2, 13.2)],
        'left column foot': [(785, 655), (X + 2.6, 12.5, 5.4)], 'left column head': [(780, 480), (X + 2.6, 12.5, 8.9)], 'right column head': [(1085, 445), (X - 2.6, 12.5, 8.9)], 'top roof tip left': [(710, 280), (X + 3.8, 13, 12.5)], 'top roof tip right': [(1140, 190), (X - 3.8, 13, 12.5)]}},
    'c26': {'start': [-14, -7, 16, 2, 0, 14, 1.0], 'horizonY': 500, 'points': {'finial foot': [(1037, 447), (-.6, -1.2, 17.65)], 'cornice near corner': [(1032, 712), D(6.35, 202.5, 13.2)], 'cornice left corner': [(748, 650), D(6.35, 157.5, 13.2)], 'cornice right corner': [(1390, 680), D(6.35, 247.5, 13.2)],
        'cornice near corner top': [(1032, 680), D(6.35, 202.5, 13.65)]}},
    'c21': {'start': [12, -24, 25, -1, -46, 32, 1.1], 'points': {'eave 1 at 67.5': [(1045, 565), L(9.7, 67.5, 5.8)], 'eave 1 at 112.5': [(1207, 680), L(9.7, 112.5, 5.8)], 'eave 2 at 67.5': [(1000, 290), L(9.7, 67.5, 10)], 'eave 2 at 112.5': [(1165, 466), L(9.7, 112.5, 10)], 'eave 3 at 67.5': [(965, 48), L(9.7, 67.5, 14.25)], 'eave 3 at 112.5': [(1120, 268), L(9.7, 112.5, 14.25)],
        'eave 2 at 22.5': [(435, 235), L(9.7, 22.5, 10)], 'eave 1 at 22.5': [(440, 560), L(9.7, 22.5, 5.8)], 'far tower finial': [(1160, 524), (P['sideTowerX'][0], P['sideTowerF'], B + 11.6)]}},
}
W, H = 1500, 1125


def project(q, pts):
    eye, tgt, f = q[:3], q[3:6], q[6] * W; d = tgt - eye; d = d / np.linalg.norm(d); r = np.cross(d, (0, 0, 1)); r /= np.linalg.norm(r); u = np.cross(r, d); v = np.asarray(pts, float) - eye; z = np.maximum(v @ d, .3); return np.c_[W / 2 + f * (v @ r) / z, H / 2 - f * (v @ u) / z]


c = P['camera']; CAMS = [{'name': 'c28', 'eye': [c['x'], c['f'], c['eyeM']], 'target': [c['x'], 0, c['eyeM']], 'hfovDeg': math.degrees(2 * math.atan(W / 2 / c['focalPx'])), 'shift': [c['shiftX'], (c['horizonY'] - H / 2) / W], 'size': [W, H]}]; REP = {}
for name, v in VIEWS.items():
    px = np.array([a for a, _ in v['points'].values()], float); pt = np.array([b for _, b in v['points'].values()], float); tl = np.linalg.norm(np.array(v['start'][3:6]) - v['start'][:3])

    def err(q):
        e = [((project(q, pt) - px) / 12).ravel(), [(np.linalg.norm(q[3:6] - q[:3]) - tl), (q[6] - .78) / .12]]
        if 'horizonY' in v: d = q[3:6] - q[:3]; e.append([(H / 2 + q[6] * W * d[2] / np.linalg.norm(d[:2]) - v['horizonY']) / 12])
        return np.concatenate(e)
    r = least_squares(err, v['start'][:6] + [.78], loss='soft_l1'); q = r.x; res = np.linalg.norm(project(q, pt) - px, axis=1); dist = np.linalg.norm(pt - q[:3], axis=1)
    REP[name] = {'eye': q[:3].round(2).tolist(), 'focalPx': round(float(q[6] * W)), 'medianErrorPx': round(float(np.median(res)), 1), 'maxErrorPx': round(float(res.max()), 1), 'medianErrorM': round(float(np.median(res / (q[6] * W) * dist)), 2), 'maxErrorM': round(float((res / (q[6] * W) * dist).max()), 2), 'pointsErrorM': {k: round(float(e), 2) for k, e in zip(v['points'], res / (q[6] * W) * dist)}}
    CAMS.append({'name': name, 'eye': q[:3].tolist(), 'target': q[3:6].tolist(), 'hfovDeg': math.degrees(2 * math.atan(.5 / q[6])), 'size': [W, H]})
if sys.argv[1] == 'job':
    ctx = ROOT / '.data/phase04f/context.json'; built = json.loads((ROOT / 'artifacts/phase04f/build-lingshan.json').read_text())['assets']
    (OUT / 'job.json').write_text(json.dumps({'glbs': [{'path': a['files']['lod0']['path'], 'position': a['originInFrame']} for a in built.values()], 'sea': 0, 'size': [W, H], 'out': '.data/phase04f/compare-ls', 'samples': 32, 'sunFrom': [.5, .55, .67], 'cameras': CAMS}))
    (ROOT / 'artifacts/phase04f/compare-lingshan.json').write_text(json.dumps({'measure': 'camera solved per photo from picked points; residual at the distance of each point', 'views': REP}, indent=1) + '\n', newline='\n'); print(json.dumps(REP, indent=0))
else:
    font = ImageFont.load_default(26); S = Image.new('RGB', (2020, 4 * 790), 'white'); d = ImageDraw.Draw(S)
    for i, n in enumerate(('c28', 'c14', 'c21', 'c26')):
        for j, (im, t) in enumerate(((ROOT / f'.data/phase04f/view/{n}.jpg', f'{n} photo'), (OUT / f'{n}.png', 'model, same view'))): S.paste(Image.open(im).convert('RGB').resize((1000, 750)), (j * 1020, i * 790 + 36)); d.text((j * 1020 + 6, i * 790 + 2), t, fill='black', font=font)
    S.save(OUT / 'lingshan-compare.jpg', quality=88)
