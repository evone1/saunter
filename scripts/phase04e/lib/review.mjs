// Phase 04E: does a row pass after a person has looked?
/** Per building: 3 usable images from 2 passes, one clear near-frontal, upper floors complete in one, identity never contradicted.
 *  Self-contained, because the review page embeds this function's source. */
export function judgeRow(pack, judgement) {
  const J = judgement?.images ?? {}
  const buildings = pack.buildings.map((_, k) => {
    const seen = pack.images.flatMap(i => { const d = J[i.id], e = i.expects.find(x => x.building === k), b = d?.buildings?.[k]; return e && b?.match ? [{ i, e, d, b }] : [] })
    if (!seen.length) return { ok: false, usable: 0, reasons: ['尚未判斷'] }
    const good = seen.filter(s => s.b.match === 'yes' && s.d.sharp === 'yes' && s.d.privacy === 'ok' && s.b.occlusion && s.b.occlusion !== 'heavy'), reasons = []
    if (seen.some(s => s.b.match === 'no')) reasons.push('有照片對不上建物')
    if (seen.some(s => s.b.match === 'split')) reasons.push('OSM 把多棟畫成一棟')
    if (good.length < 3) reasons.push(`可用照片 ${good.length} 張，需要 3 張`)
    if (new Set(good.map(s => s.i.pass)).size < 2) reasons.push('需要 2 段不同的拍攝')
    if (!good.some(s => s.e.angleDeg <= 45 && s.b.occlusion === 'none')) reasons.push('缺少無遮擋的近正面照片')
    if (!good.some(s => s.b.upper === 'full')) reasons.push('樓上外牆沒有完整入鏡')
    return { ok: !reasons.length, usable: good.length, reasons }
  })
  let run = [], best = []
  for (const [k, b] of buildings.entries()) { run = b.ok ? [...run, k] : []; if (run.length > best.length) best = run }
  return { ok: best.length === buildings.length && best.length > 2, run: best.length > 2 ? best : [], buildings }
}
