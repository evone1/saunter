// Phase 04E: private structures -> public per-owner bundle (E06). Only whitelisted fields are copied; observation ids,
// image ids, poses and reviewers never leave the private side. Anything unreviewed, disputed or unknown is withheld and counted.
import { matchEdge } from './geometry.mjs'
import { contentHash, rank } from './gate.mjs'

const CONTRACT = 'saunter-04e-1.0'
export function buildBundle({ ownerChunkId, structures, records, registry, channel = 'release', footprintRevision }) {
  const find = (t, id) => records.find(r => r.$type === t && r.id === id), used = new Map()
  const buildings = structures.filter(s => s.ownerChunkId === ownerChunkId).sort((a, b) => a.id < b.id ? -1 : 1).map(s => {
    let withheld = 0
    const disputed = new Set(s.conflicts.filter(c => c.status === 'open').map(c => c.field))
    const usable = c => c && c.value !== null && c.evidence.level !== 'none' && (channel === 'review' || ['E2', 'E4', 'E5'].includes(c.evidence.level))
    const credit = e => { for (const id of e.observationIds ?? []) { const i = find('EvidenceImage', find('FacadeObservation', id)?.imageId), r = i && find('RightsRecord', i.rightsId)
      if (!r || r.status !== 'active' || i.status === 'withdrawn' || r.purposes.publishDerived !== 'yes') return false } return true }
    const note = e => { for (const id of e.observationIds ?? []) { const i = find('EvidenceImage', find('FacadeObservation', id).imageId), r = find('RightsRecord', i.rightsId); used.set(r.id, r) } }
    const claim = (c, field) => { if (!c) return undefined; if (!usable(c) || disputed.has(field) || !credit(c.evidence)) { withheld++; return undefined }
      note(c.evidence); return { value: c.value, level: c.evidence.level, ...(c.evidence.uncertainty !== undefined && { sigma: c.evidence.uncertainty }) } }
    const regions = (list, withClasses) => list.filter(r => { const ok = usable({ value: true, evidence: r.evidence }) && credit(r.evidence); if (ok) note(r.evidence); else withheld++; return ok })
      .map(r => ({ polygon: r.polygon, ...(withClasses && { classes: r.classes }) }))
    const pick = (o, names, prefix) => Object.fromEntries(names.map(n => [n, claim(o[n], `${prefix}${n}`)]).filter(([, v]) => v))
    const facades = s.facades.map(f => {
      const prefix = `facade:${f.facadeId}`, baseH = claim(f.baseH, `${prefix}.baseH`); if (!baseH) return null
      const components = f.components.flatMap(c => {
        const p = `component:${c.componentId}`, core = ['exists', 'u', 'v', 'w', 'h']
        if (c.exists.value !== true || disputed.has(p) || core.some(k => !usable(c[k]) || disputed.has(`${p}.${k}`) || !credit(c[k].evidence))) { withheld++; return [] }
        core.forEach(k => note(c[k].evidence))
        const { d, ...extra } = pick(c, ['d', 'depth', 'yawDeg', 'style', 'colour'], `${p}.`)
        return [{ id: c.componentId, ...(c.parentId && { parentId: c.parentId }), class: c.class, u: c.u.value, v: c.v.value, w: c.w.value, h: c.h.value, ...(d && { outward: d }), ...extra,
          ...(c.continuesOn && { continuesOn: c.continuesOn }), level: core.map(k => c[k].evidence.level).reduce((a, b) => rank(a) < rank(b) ? a : b) }]
      })
      const keep = new Set(components.map(c => c.id)); for (const c of components) if (c.parentId && !keep.has(c.parentId)) delete c.parentId
      return { facadeId: f.facadeId, edge: matchEdge(registry.get(s.id).ring, f.a, f.b).edge, lengthM: +Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]).toFixed(3), baseH,
        visible: regions(f.visible), occluded: regions(f.occluded), absent: regions(f.absent, true), ...pick(f, ['wallMaterial', 'wallColour'], `${prefix}.`), components }
    }).filter(f => f || (withheld++, false))
    return { id: s.id, footprintSha256: s.footprintSha256, ...pick(s, ['heightM', 'storeyHeightsM', 'roofForm', 'roofColour'], 'building:'), facades, withheld }
  })
  const attributions = [...used.values()].sort((a, b) => a.id < b.id ? -1 : 1).map(r => ({ text: r.attribution ?? r.source, license: r.license, licenseUrl: r.licenseUrl }))
  const bundle = { $type: 'ReconstructionBundle', schemaVersion: 1, contract: CONTRACT, channel, ownerChunkId, footprintRevision, buildings, attributions,
    outputLicense: attributions.some(a => a.license.startsWith('CC-BY-SA')) ? 'CC-BY-SA-4.0' : 'project-owned' }
  return { ...bundle, contentSha256: contentHash(bundle) }
}
export const buildIndex = (regionId, footprintRevision, bundles) => ({ $type: 'ReconstructionIndex', schemaVersion: 1, contract: CONTRACT, regionId, footprintRevision,
  chunks: bundles.map(b => ({ ownerChunkId: b.ownerChunkId, path: `${b.ownerChunkId}.json`, contentSha256: b.contentSha256, buildingIds: b.buildings.map(x => x.id) })) })
