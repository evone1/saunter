// Phase 04E: image metadata -> EvidenceImage, RightsRecord and (when the source gives one) CameraPoseRecord.
// Every purpose starts as "unclear", so the gate refuses observations until a person decides the rights.
import { wgs84ToTwd97 } from './geometry.mjs'
import { quaternionOf } from './mapillary.mjs'

const UNDECIDED = { view: 'unclear', deriveAttributes: 'unclear', aiProcess: 'unclear', publishDerived: 'unclear', publishImage: 'no' }
export const mapillaryRights = at => ({ $type: 'RightsRecord', schemaVersion: 1, id: 'rights-mapillary', source: 'mapillary', license: 'CC-BY-SA-4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', termsUrl: 'https://www.mapillary.com/terms', attribution: 'Mapillary contributors, CC BY-SA 4.0', purposes: { ...UNDECIDED }, status: 'active', decidedBy: 'importer', decidedAt: at, note: 'Default from import, not a decision. Terms 3.2 (content is CC BY-SA) and 5.1 (no derivatives of the Services) still need a decision.' })

/** Graph API items -> { records, notes }. Nothing is downloaded, so image hashes stay null. The contributor name is never requested or stored. */
export function fromMapillary(items, retrievedAt) {
  const records = [mapillaryRights(retrievedAt)], notes = []
  for (const i of items) {
    const at = (i.computed_geometry ?? i.geometry)?.coordinates, id = `img-mapillary-${i.id}`
    if (!at || !i.width || !i.height) { notes.push(`${id}: skipped, no position or size`); continue }
    records.push({ $type: 'EvidenceImage', schemaVersion: 1, id, rightsId: 'rights-mapillary', status: 'active', source: 'mapillary', sourceUrl: `https://www.mapillary.com/app/?pKey=${i.id}`,
      capturedAt: i.captured_at ? new Date(i.captured_at).toISOString() : null, retrievedAt, author: 'Mapillary contributor', license: 'CC-BY-SA-4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', allowsDerivatives: true, shareAlike: true, allowsAIProcessing: 'unclear',
      width: i.width, height: i.height, gps: { lon: at[0], lat: at[1] }, ...((i.computed_compass_angle ?? i.compass_angle) === undefined ? {} : { headingDeg: i.computed_compass_angle ?? i.compass_angle }), ...(i.sequence ? { sequenceId: i.sequence } : {}),
      privacy: { status: 'blurred', method: 'Mapillary automatic blurring; check again when the image is first opened' }, spaces: [{ id: 'original', kind: 'original', width: i.width, height: i.height, sha256: null }] })
    const [f, k1 = 0, k2 = 0] = i.camera_parameters ?? []
    if (i.camera_type !== 'perspective') { notes.push(`${id}: ${i.camera_type ?? 'unknown'} camera, needs a perspective crop before a pose`); continue }
    if (!i.computed_geometry || !i.computed_rotation || !(f > 0)) { notes.push(`${id}: no computed pose`); continue }
    if (typeof i.computed_altitude !== 'number') { notes.push(`${id}: no altitude, pose needs manual alignment`); continue }
    const F = f * Math.max(i.width, i.height)
    records.push({ $type: 'CameraPoseRecord', schemaVersion: 1, id: `pose-mapillary-${i.id}`, imageId: id, spaceId: 'original', spaceSha256: null, crs: 'EPSG:3826', verticalDatum: 'unknown', projection: 'pinhole',
      center: [...wgs84ToTwd97(...at), i.computed_altitude], quaternion: quaternionOf(i), intrinsics: { fx: F, fy: F, cx: i.width / 2, cy: i.height / 2, k1, k2, width: i.width, height: i.height }, method: 'platform-sfm', quality: { positionSigmaM: null, scaleKnown: false } })
  }
  return { records, notes }
}

const NEED = ['id', 'rightsId', 'source', 'capturedAt', 'author', 'license', 'licenseUrl', 'shareAlike', 'allowsDerivatives', 'privacy']
/** Local files described by a manifest { rights: [...], images: [{ file, ...fields }] }. `probe(file)` -> { width, height, sha256, rotated }. Files are read, not copied; a local path is never stored. */
export async function fromManifest(manifest, retrievedAt, probe) {
  const rights = manifest.rights ?? [], records = rights.map(r => ({ $type: 'RightsRecord', schemaVersion: 1, status: 'active', ...r, purposes: { ...UNDECIDED, ...r.purposes } })), notes = []
  for (const { file, ...m } of manifest.images ?? []) {
    const missing = NEED.filter(k => m[k] === undefined); if (missing.length) throw Error(`${m.id ?? file}: missing ${missing.join(', ')}`)
    const right = records.find(r => r.id === m.rightsId); if (!right) throw Error(`${m.id}: rights ${m.rightsId} not in the manifest`)
    const p = await probe(file)
    if (p.rotated) notes.push(`${m.id}: EXIF rotation present; make an "oriented" pixel space before annotating`)
    if (p.hasGps) notes.push(`${m.id}: the file holds EXIF GPS; keep it private`)
    records.push({ $type: 'EvidenceImage', schemaVersion: 1, status: 'active', ...m, retrievedAt: m.retrievedAt ?? retrievedAt, allowsAIProcessing: right.purposes.aiProcess, width: p.width, height: p.height, spaces: [{ id: 'original', kind: 'original', width: p.width, height: p.height, sha256: p.sha256 }] })
  }
  return { records, notes }
}
/** Merge an import into stored records. A rights decision or withdrawal already stored is never replaced by an import. */
export function mergeRecords(stored, incoming) {
  const key = r => `${r.$type}|${r.id}`, out = new Map(stored.map(r => [key(r), r])); let added = 0, kept = 0
  for (const r of incoming) {
    const old = out.get(key(r))
    if (!old) { out.set(key(r), r); added++; continue }
    kept++
    const was = old.spaces?.[0]?.sha256, now = r.spaces?.[0]?.sha256
    if (was && now && was !== now) throw Error(`${r.id}: the file changed since it was imported; use a new id`)
  }
  return { records: [...out.values()], added, kept }
}
/** Marks a source or images as withdrawn. Records stay for the audit trail; the gate then blocks everything that rests on them. */
export function withdraw(records, { rightsIds = [], imageIds = [] }, at) {
  const unknown = [...rightsIds.filter(id => !records.some(r => r.$type === 'RightsRecord' && r.id === id)), ...imageIds.filter(id => !records.some(r => r.$type === 'EvidenceImage' && r.id === id))]
  if (unknown.length) throw Error(`not found: ${unknown.join(', ')}`)
  return records.map(r => r.$type === 'RightsRecord' && rightsIds.includes(r.id) ? { ...r, status: 'withdrawn', withdrawnAt: at } : r.$type === 'EvidenceImage' && imageIds.includes(r.id) ? { ...r, status: 'withdrawn' } : r)
}
