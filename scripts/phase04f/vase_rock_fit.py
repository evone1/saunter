"""Phase 04F-2: refine bearing, neck position and distance of every traced photo inside its stated error.
Writes the refined values back into vase-rock.silhouettes.json (field "fitted"). Deterministic (fixed seed)."""
import json
import numpy as np
from scipy import ndimage as nd
import vase_rock_hull as R

V = R.DATA['views']; S = 4; G = np.arange(-8, 8.01, .25); Z = np.arange(0, 11.6, .25)
X = [a.ravel() for a in np.meshgrid(G, G, Z, indexing='ij')]
M = []
for v in V:
    w, h = v['image']; m = R.raster(v['rock'] + [[v['rock'][-1][0], h - 1], [v['rock'][0][0], h - 1]], w, h)
    M.append((m, nd.binary_dilation(m, iterations=9)))


def score(p):
    """Share of every outline that the common solid explains."""
    solid = np.ones(X[0].size, bool); uv = []
    for v, m, q in zip(V, M, p):
        w, h = v['image']; u, t = R.project({**{k: x for k, x in v.items() if k != 'fitted'}, 'bearingDeg': q[0], 'neckX': q[1], 'distanceM': q[2]}, *X)
        u = np.clip(u, 0, w - 1).astype(int); t = np.clip(t, 0, h - 1).astype(int); uv.append((u, t)); solid &= m[1][t, u]
    out = []
    for v, m, (u, t) in zip(V, M, uv):
        w, h = v['image']; c = np.zeros((h // S + 1, w // S + 1), bool); c[t[solid] // S, u[solid] // S] = True
        c = nd.binary_closing(c, iterations=3); want = m[0][::S, ::S]; c = c[:want.shape[0], :want.shape[1]]; foot = (v['footY'] - 15) // S
        c, want = c[:foot], want[:foot]; out.append((c & want).sum() / (c | want).sum())
    return np.mean(out) + .5 * np.min(out)


p0 = np.array([[v['bearingDeg'], v['neckX'], v['distanceM']] for v in V], float); lim = np.array([[14, .05 * (v['footY'] - v['topY']), .25 * v['distanceM']] for v in V])
rng = np.random.default_rng(4); p = p0.copy(); best = score(p); print('start', best)
for k in range(1500):
    i = rng.integers(len(V)); q = p.copy(); q[i] += rng.normal(0, [5, lim[i, 1] / 2, lim[i, 2] / 2]) * (.3 + .7 * (1 - k / 1500)); q[i] = np.clip(q[i], p0[i] - lim[i], p0[i] + lim[i])
    s = score(q)
    if s > best: best, p = s, q
print('end', best)
for v, q in zip(V, p): v['fitted'] = {'bearingDeg': round(q[0], 1), 'neckX': round(q[1], 1), 'distanceM': round(q[2], 1)}; print(v['id'], v['bearingDeg'], v['fitted'])
f = R.ROOT / 'data-src/phase04f/landmarks/vase-rock.silhouettes.json'
R.DATA['views'] = V
text = json.dumps(R.DATA, ensure_ascii=False)
text = text.replace('"views": [', '"views": [\n  ').replace('}}, {"id"', '}},\n  {"id"').replace(', "views"', ',\n "views"')
f.write_text(text + '\n', encoding='utf8', newline='\n')
