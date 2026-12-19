// Phase 04E: exported image annotation -> poses and observations (all pending review); observations -> building structure.
import { alignFacade, markToFacade } from './align.mjs'

export const LIMITS = { skewDeg: 4, refuseSkewDeg: 12, eyeM: [.5, 3.5], refuseEyeM: [-1.5, 8], positionM: 4, checkM: .25 }, DISAGREE = { position: .3, size: .3, heightM: .5 }
const round = (v, d = 3) => +v.toFixed(d)
/** Marks that fix the camera: the whole wall up to the roof, or its foot and any level line across its full width (a floor slab) when the top is out of the picture. */
const FRAME = ['facade-outline', 'wall-reference']
/** annotation: export of pages/annotate.html. image: its EvidenceImage. facades: [{ facadeId, a, b }]. prior: { center, intrinsics } from the platform, or of the crop named by annotation.spaceId.
 *  One pose per facade, because each is solved from its own wall. The heights of these poses are relative to the foot of that wall. */
export function fromAnnotation(annotation, { image, facades, prior }) {
  const { width, height } = annotation, spaceId = annotation.spaceId ?? 'original', base = image.spaces.find(s => s.id === spaceId), warnings = []; if (!base) throw Error(`${image.id} has no pixel space ${spaceId}`)
  if (Math.abs(width / height - base.width / base.height) > .005) throw Error(`image is ${width}x${height}, metadata says ${base.width}x${base.height}: wrong file, crop or rotation`)
  if (base.sha256 && base.sha256 !== annotation.sha256) throw Error('this is not the file that was imported')
  const P = prior.intrinsics, k = width / P.width, K = { ...P, fx: P.fx * k, fy: P.fy * k, cx: P.cx * k, cy: P.cy * k, width, height }
  const records = [{ ...image, spaces: image.spaces.map(s => s.id === spaceId ? { ...s, width, height, sha256: annotation.sha256 } : s) }]
  for (const facadeId of new Set(annotation.marks.map(m => m.facadeId))) {
    const f = facades.find(x => x.facadeId === facadeId); if (!f) throw Error(`${facadeId} is not part of this job`)
    const marks = annotation.marks.filter(m => m.facadeId === facadeId), outline = marks.filter(m => FRAME.includes(m.class))
    if (outline.length !== 1) throw Error(`${facadeId}: mark the wall corners, or the reference rectangle, exactly once`)
    const r = alignFacade({ a: f.a, b: f.b, corners: outline[0].pixels, intrinsics: K }), key = `${image.id.replace(/^img-/, '')}-${facadeId.split('#f-')[1]}${spaceId === 'original' ? '' : '-crop'}`
    // Photos are taken from the street, so the camera must stand a little above the foot of the wall. This catches sideways slips that keep the wall square.
    const eye = r.center[2]; if (eye < LIMITS.refuseEyeM[0] || eye > LIMITS.refuseEyeM[1]) throw Error(`${facadeId}: these corners put the camera ${eye.toFixed(1)} m above the foot of the wall; mark them again`)
    if (eye < LIMITS.eyeM[0] || eye > LIMITS.eyeM[1]) warnings.push(`${facadeId}: camera height ${eye.toFixed(1)} m is unusual; check the corners, or whether the street slopes`)
    if (r.skewDeg > LIMITS.refuseSkewDeg) throw Error(`${facadeId}: the four corners are ${r.skewDeg.toFixed(0)} deg off square; mark them again`)
    const pose = { $type: 'CameraPoseRecord', schemaVersion: 1, id: `pose-${key}`, imageId: image.id, spaceId, spaceSha256: annotation.sha256, crs: 'EPSG:3826', verticalDatum: 'unknown', projection: 'pinhole',
      center: r.center.map(v => round(v)), quaternion: r.quaternion, intrinsics: K, method: 'manual-align', quality: { positionSigmaM: null, scaleKnown: false, controlPoints: 4 } }
    // A neighbour annotated by mistake shows up as a sideways jump of about one house width.
    const dx = r.center[0] - prior.center[0], dy = r.center[1] - prior.center[1], along = dx * r.frame.dir[0] + dy * r.frame.dir[1], across = dx * r.frame.out[0] + dy * r.frame.out[1]
    if (Math.abs(along) > Math.min(LIMITS.positionM, r.frame.lengthM * .6) || Math.abs(across) > LIMITS.positionM) warnings.push(`${facadeId}: camera is ${along.toFixed(1)} m along and ${across.toFixed(1)} m across from the platform position; check that this is the right building`)
    if (r.skewDeg > LIMITS.skewDeg) warnings.push(`${facadeId}: wall axes are ${r.skewDeg.toFixed(1)} deg off square; check the corners`)
    const check = marks.filter(m => m.class === 'check-point').map(m => { const [u, v] = markToFacade(pose, r.frame, m.pixels)[0]; return Math.hypot(u - r.frame.lengthM / 2, v) })
    if (check.length) {
      pose.quality.heldOutPoints = check.length; pose.quality.heldOutRmsM = round(Math.sqrt(check.reduce((s, v) => s + v * v, 0) / check.length))
      if (pose.quality.heldOutRmsM > LIMITS.checkM) warnings.push(`${facadeId}: check point is off by ${pose.quality.heldOutRmsM} m`)
    }
    records.push(pose)
    for (const [i, m] of marks.filter(x => x.class !== 'check-point').entries()) records.push({
      $type: 'FacadeObservation', schemaVersion: 1, id: `obs-${key}-${i + 1}`, imageId: image.id, poseId: pose.id, facadeId, ...(m.componentId && { componentId: m.componentId }),
      class: ['occluded', 'absent'].includes(m.class) ? 'wall' : m.class, state: m.class === 'occluded' ? 'occluded' : m.class === 'absent' ? 'confirmed-absent' : 'present',
      pixelPolygon: m.pixels, facadePolygon: markToFacade(pose, r.frame, m.pixels), method: 'human-annotation', by: annotation.by, at: annotation.at, review: { status: 'pending' } })
  }
  return { records, warnings }
}

/** Apply exported reviews. Every id must exist; an observation that was not reviewed stays pending. */
export function applyReviews(observations, { by, at, selfReviewed, reviews }) {
  const unknownIds = Object.keys(reviews).filter(id => !observations.some(o => o.id === id)); if (unknownIds.length) throw Error(`reviews for unknown observations: ${unknownIds.join(', ')}`)
  return observations.map(o => {
    const status = reviews[o.id]; if (!status) return o
    if (!['accepted', 'rejected'].includes(status)) throw Error(`${o.id}: status ${status}`)
    if (by === o.by && !selfReviewed) throw Error(`${o.id}: reviewer and annotator are the same, so selfReviewed must be set`)
    return { ...o, review: { status, by, at, ...(selfReviewed && { selfReviewed: true }) } }
  })
}

const mean = a => a.reduce((s, v) => s + v, 0) / a.length
const sigma = a => a.length < 2 ? undefined : round(Math.sqrt(a.reduce((s, v) => s + (v - mean(a)) ** 2, 0) / (a.length - 1)))
const unknown = () => ({ value: null, evidence: { level: 'none', method: 'none' } })
const box = o => { const u = o.facadePolygon.map(p => p[0]), v = o.facadePolygon.map(p => p[1]); return [Math.min(...u), Math.min(...v), Math.max(...u), Math.max(...v)] }
/** One structure from the observations of its facades. Rejected observations are ignored. A value is E4 only when every observation behind it is accepted.
 *  Images that disagree open a conflict, which keeps the field out of the public bundle. */
export function fuseStructure({ feature, facades, observations, images }) {
  const mine = observations.filter(o => facades.some(f => f.facadeId === o.facadeId) && o.review.status !== 'rejected'), conflicts = []
  const dates = [...new Set(mine.map(o => images.find(i => i.id === o.imageId)?.capturedAt).filter(Boolean))].sort()
  const evidence = (obs, values) => {
    const ok = obs.every(o => o.review.status === 'accepted'), last = obs.map(o => o.review).sort((a, b) => (a.at ?? '') < (b.at ?? '') ? 1 : -1)[0], s = values && sigma(values)
    return { level: ok ? 'E4' : 'E3', method: 'human-annotation', observationIds: obs.map(o => o.id), ...(s !== undefined && { uncertainty: s }), ...(ok && { review: last }) }
  }
  const claim = (obs, values, field, tolerance) => {
    if (Math.max(...values) - Math.min(...values) > tolerance) conflicts.push({ field, observationIds: obs.map(o => o.id), status: 'open' })
    return { value: round(mean(values)), evidence: evidence(obs, values) }
  }
  const outlines = mine.filter(o => o.class === 'facade-outline')
  const build = f => {
    const here = mine.filter(o => o.facadeId === f.facadeId), region = (list, extra = {}) => list.map(o => ({ polygon: o.facadePolygon, ...extra, evidence: evidence([o]) }))
    const components = [...new Set(here.map(o => o.componentId).filter(Boolean))].sort().map(id => {
      const obs = here.filter(o => o.componentId === id), b = obs.map(box), p = `component:${id}`
      if (new Set(obs.map(o => o.class)).size > 1) conflicts.push({ field: p, observationIds: obs.map(o => o.id), status: 'open' })
      return { componentId: id, class: obs[0].class, exists: { value: true, evidence: evidence(obs) }, u: claim(obs, b.map(q => (q[0] + q[2]) / 2), `${p}.u`, DISAGREE.position), v: claim(obs, b.map(q => q[1]), `${p}.v`, DISAGREE.position),
        w: claim(obs, b.map(q => q[2] - q[0]), `${p}.w`, DISAGREE.size), h: claim(obs, b.map(q => q[3] - q[1]), `${p}.h`, DISAGREE.size), depth: unknown() }
    })
    return { facadeId: f.facadeId, a: f.a, b: f.b, baseH: unknown(), visible: region(here.filter(o => FRAME.includes(o.class))), occluded: region(here.filter(o => o.state === 'occluded')),
      absent: region(here.filter(o => o.state === 'confirmed-absent' && o.review.status === 'accepted'), { classes: ['window', 'door'] }), components }
  }
  return { $type: 'BuildingStructure', schemaVersion: 1, id: feature.id, footprintSha256: feature.footprintSha256, ownerChunkId: feature.ownerChunkId, observedFrom: dates[0] ?? null, observedTo: dates.at(-1) ?? null,
    heightM: outlines.length ? claim(outlines, outlines.map(o => box(o)[3]), 'building:heightM', DISAGREE.heightM) : unknown(), facades: facades.map(build), conflicts }
}
