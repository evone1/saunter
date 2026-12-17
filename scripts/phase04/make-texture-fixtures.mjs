// Phase 04C-A asset-gate fixtures for TextureAsset: tiny PNGs plus valid / invalid bundles.
// Usage: node scripts/phase04/make-texture-fixtures.mjs   (also run at the end of make-fixtures.mjs)
// Writes data-src/phase04/fixtures/textures/*.png and data-src/phase04/fixtures/{valid,invalid}/texture-*.json
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const DIR = 'data-src/phase04/fixtures'
const TEX = path.join(DIR, 'textures')
fs.mkdirSync(TEX, { recursive: true })
for (const d of ['valid', 'invalid']) {
  fs.mkdirSync(path.join(DIR, d), { recursive: true })
  for (const f of fs.readdirSync(path.join(DIR, d))) if (f.startsWith('texture-')) fs.rmSync(path.join(DIR, d, f))
}

// ---------------------------------------------------------------- tiny PNG writer
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
const crc32 = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4)
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, crc])
}
function png(w, h, alpha) {
  const ch = alpha ? 4 : 3, rows = []
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * ch)
    for (let x = 0; x < w; x++) { const o = 1 + x * ch; row[o] = 200; row[o + 1] = 120 + ((x + y) % 2) * 40; row[o + 2] = 90; if (alpha) row[o + 3] = x < w / 2 ? 255 : 0 }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
const files = {}
function file(name, w, h, alpha) {
  const p = `${TEX}/${name}`.replaceAll('\\', '/'), b = png(w, h, alpha)
  fs.writeFileSync(p, b)
  files[name] = { path: p, sha256: crypto.createHash('sha256').update(b).digest('hex'), size: [w, h], bytes: b.length }
  return files[name]
}
const src = file('source-rgb.png', 12, 12, false)
const srcA = file('source-rgba.png', 16, 8, true)
const out = file('output-rgb.png', 8, 8, false)
const outA = file('output-rgba.png', 8, 4, true)

// ---------------------------------------------------------------- record builders
const provenance = (extra = {}) => ({
  $type: 'AssetProvenance', id: 'prov-fixture-tex', assetKind: 'produced-work',
  inputs: [{ kind: 'manual', id: 'text-prompt-spec', license: 'project-owned' }], licenseChain: ['project-owned'], outputLicense: 'project-owned',
  attribution: 'AI-generated fixture', aiUsed: true, aiFields: ['texture'],
  tools: [{ name: 'ChatGPT image generation (OpenAI)', version: 'not recorded', license: 'proprietary-service', kind: 'generative', outputTerms: 'user owns output under the service terms' }],
  generation: { service: 'ChatGPT', promptStatus: 'requested-spec-only', requestedPrompt: 'tileable brick', dateStatus: 'missing', referenceImages: 'none' },
  createdAt: '2026-12-16', createdBy: 'make-texture-fixtures', reviewedBy: 'fixture reviewer', reviewedAt: '2026-12-16', ...extra,
})
const output = (f, extra = {}) => ({ role: 'near', path: f.path, sha256: f.sha256, size: f.size, format: 'png', alpha: f === outA, bytes: f.bytes, ...extra })
const texture = (extra = {}) => ({
  $type: 'TextureAsset', schemaVersion: 1, assetId: 'p04-tex-fixture-v1', kind: 'tileable', status: 'ready', provenanceId: 'prov-fixture-tex',
  styleProfileId: 'painted-coast-v1', depicts: 'generic-regional-motif', colorSpace: 'srgb',
  source: { path: src.path, sha256: src.sha256, size: src.size, format: 'png', alpha: false },
  outputs: [output(out)],
  usage: { wrapS: 'repeat', wrapT: 'repeat', uvMetres: [2, 2], alphaMode: 'opaque', colorMultiplier: '#ffffff', surfaces: ['wall'] },
  review: { visual: 'pass', seamless: 'pass', alphaEdges: 'not-applicable', reviewedBy: 'fixture reviewer', reviewedAt: '2026-12-16' },
  ...extra,
})
const card = (extra = {}) => texture({
  assetId: 'p04-card-fixture-v1', kind: 'card', source: { path: srcA.path, sha256: srcA.sha256, size: srcA.size, format: 'png', alpha: true },
  outputs: [output(outA)], usage: { wrapS: 'clamp', wrapT: 'clamp', worldSizeM: [4, 2], alphaMode: 'alpha-test', alphaTest: 0.5, colorMultiplier: '#ffffff', surfaces: ['ridge'] },
  review: { visual: 'pass', seamless: 'not-applicable', alphaEdges: 'pass', reviewedBy: 'fixture reviewer', reviewedAt: '2026-12-16' }, ...extra,
})
const regen = { reasons: ['specific deity iconography'], prompt: 'plain studded door' }
// 04C-G2 trim / atlas: 8x4 output, two 4 px slots with 1 px padding (maxMipLevel 0)
const cellsOk = [{ id: 'a', slot: [0, 0, 4, 4], content: [1, 1, 2, 2] }, { id: 'b', slot: [4, 0, 4, 4], content: [5, 1, 2, 2] }]
const layout = { slotPx: 4, paddingPx: 1, paddingMode: 'clamp', maxMipLevel: 0, mipFilter: 'coverage-preserving' }
const trim = (extra = {}) => card({ assetId: 'p04-trim-fixture-v1', kind: 'trim', atlasLayout: layout, cells: cellsOk, ...extra })
const atlas = (extra = {}) => card({ assetId: 'p04-atlas-fixture-v1', kind: 'atlas', derivedFrom: ['p04-trim-fixture-v1'], atlasLayout: layout, cells: cellsOk, ...extra })
// 04C-G3 grid rule: one 8x4 rectangular slot on a 2 px grid (maxMipLevel 0 -> 2^0 = 1 <= 2)
const gridLayout = { slotPx: 4, paddingPx: 1, paddingMode: 'per-cell', slotRule: 'grid', gridPx: 2, maxMipLevel: 0, mipFilter: 'coverage-preserving' }
const gridCells = [{ id: 'band', slot: [0, 0, 8, 4], content: [1, 1, 6, 2], padU: 'transparent', padV: 'transparent' }]
const gridAtlas = (extra = {}) => atlas({ atlasLayout: gridLayout, cells: gridCells, ...extra })
// 04C final: texel density of a card with a known mapping (8x4 near output over 0.02 x 0.01 m = 400 px/m)
const density = (extra = {}, surface = {}) => ({ reference: { viewportHeightPx: 900, fovDeg: 36, minCameraDistanceM: 4.4 }, minPxPerM: 314.8, maxAnisotropyPct: 1, surfaces: [{ id: 'door', worldSizeM: [0.02, 0.01], rectPx: [0, 0, 8, 4], ...surface }], ...extra })
const densityCard = (d) => card({ usage: { ...card().usage, texelDensity: d } })
const c2pa = { manifestId: 'urn:c2pa:fixture', claimGenerator: 'fixture generator', actions: [{ action: 'c2pa.created', when: '2026-12-16T00:00:00Z' }], signatureVerified: false }

const cases = {
  valid: {
    'texture-ai-generic-ready': ['AI-generated tileable texture, reviewed, hashes match', [provenance(), texture()]],
    'texture-card-alpha-ready': ['Transparent card with alpha-test and reviewed edges', [provenance(), card()]],
    'texture-trim-ready': ['Trim sheet with aligned, padded, non-overlapping cells', [provenance(), trim()]],
    'texture-atlas-derived-ready': ['Atlas composited from a ready trim (derivedFrom)', [provenance(), trim(), atlas()]],
    'texture-atlas-grid-ready': ['Atlas with a rectangular slot on the mip-safe grid, per-cell padding declared', [provenance(), trim(), gridAtlas()]],
    'texture-c2pa-date': ['Generation time read from an embedded C2PA manifest, marked unverified', [provenance({ generation: { ...provenance().generation, dateStatus: 'c2pa-unverified', generatedAt: '2026-12-16T00:00:00Z', c2pa } }), texture()]],
    'texture-card-density-ready': ['Card accepted by texel density: 400 px/m >= policy 314.8, no stretch', [provenance(), densityCard(density())]],
    'texture-needs-regeneration-unpublished': ['Rejected image kept out of public/ with reasons and a new prompt', [provenance(), texture({ status: 'needs-regeneration', outputs: [], review: { visual: 'fail', reviewedBy: 'r', reviewedAt: '2026-12-16' }, regeneration: regen })]],
  },
  invalid: {
    'texture-source-modified': ['Original changed after the record was made', ['file.hash-mismatch'], [provenance(), texture({ source: { ...texture().source, sha256: '0'.repeat(64) } })]],
    'texture-ai-as-real': ['AI picture declared as the documented look of a real temple', ['evidence.ai-as-real'], [provenance(), texture({ depicts: 'documented-real-object' })]],
    'texture-unapproved-published': ['Image that failed review copied into public/', ['texture.unapproved-published'], [provenance(), texture({ status: 'needs-regeneration', outputs: [output(out, { path: 'public/assets/phase04/textures/fixture-not-approved.png' })], regeneration: regen })]],
    'texture-ready-without-review': ['Shipping without a reviewer', ['review.missing'], [provenance({ reviewedBy: undefined }), texture()]],
    'texture-seam-unverified': ['Tileable texture shipped without a seam check', ['texture.seam-unverified'], [provenance(), texture({ review: { visual: 'pass', seamless: 'fail', reviewedBy: 'r', reviewedAt: '2026-12-16' } })]],
    'texture-alpha-mismatch': ['alpha-test card whose file has no alpha channel', ['texture.alpha-mismatch'], [provenance(), card({ outputs: [output(out, { alpha: false })] })]],
    'texture-size-mismatch': ['Record size differs from the file', ['record.size-mismatch'], [provenance(), texture({ outputs: [output(out, { size: [1024, 1024] })] })]],
    'texture-wrap-mismatch': ['Card set to repeat (bleeding edges)', ['texture.wrap-mismatch'], [provenance(), card({ usage: { ...card().usage, wrapS: 'repeat' } })]],
    'texture-reference-images-undeclared': ['Reference photo uploaded to the generator but not declared as an input', ['provenance.reference-images-undeclared'], [provenance({ generation: { ...provenance().generation, referenceImages: 'used' } }), texture()]],
    'texture-prompt-fabricated': ['A prompt presented as the original although only the spec exists', ['provenance.prompt-claimed'], [provenance({ generation: { ...provenance().generation, prompt: 'reconstructed prompt' } }), texture()]],
    'texture-ai-fields-missing': ['AI-generated texture without aiFields texture', ['evidence.ai-fields-missing'], [provenance({ aiFields: ['geometry'] }), texture()]],
    'texture-atlas-cell-overlap': ['Two atlas cells share texels', ['atlas.cell-overlap'], [provenance(), trim({ cells: [cellsOk[0], { ...cellsOk[1], id: 'b', slot: [0, 0, 4, 4], content: [1, 1, 2, 2] }] })]],
    'texture-atlas-mip-bleed': ['Padding too small for the declared mip levels', ['atlas.mip-bleed'], [provenance(), trim({ atlasLayout: { ...layout, maxMipLevel: 1 } })]],
    'texture-atlas-unaligned': ['Slot not aligned to its power-of-two size (mips would mix cells)', ['atlas.slot-unaligned'], [provenance(), trim({ cells: [cellsOk[0], { id: 'b', slot: [3, 0, 4, 4], content: [4, 1, 2, 2] }] })]],
    'texture-atlas-padding': ['Content touching the slot edge', ['atlas.cell-bounds'], [provenance(), trim({ cells: [cellsOk[0], { id: 'b', slot: [4, 0, 4, 4], content: [4, 0, 4, 4] }] })]],
    'texture-atlas-layout-missing': ['Trim without cells', ['atlas.layout-missing'], [provenance(), trim({ cells: undefined })]],
    'texture-atlas-derived-unknown': ['Atlas derived from a texture that is not in the bundle', ['texture.derived-unknown'], [provenance(), atlas()]],
    'texture-atlas-derived-not-ready': ['Ready atlas derived from a rejected trim', ['texture.derived-not-ready'], [provenance(), trim({ status: 'rejected', outputs: [], regeneration: regen, review: { visual: 'fail', reviewedBy: 'r', reviewedAt: '2026-12-16' } }), atlas()]],
    'texture-trim-wrap-seam-unverified': ['Trim whose modules repeat in U shipped without a seam check', ['texture.seam-unverified'], [provenance(), trim({ atlasLayout: { ...layout, paddingMode: 'wrap-u-clamp-v' } })]],
    'texture-atlas-grid-unaligned': ['Rectangular slot off the grid (mips would mix it with its neighbour)', ['atlas.slot-unaligned'], [provenance(), trim(), gridAtlas({ cells: [{ ...gridCells[0], slot: [1, 0, 6, 4], content: [2, 1, 4, 2] }] })]],
    'texture-atlas-grid-too-fine': ['Grid finer than 2^maxMipLevel', ['atlas.slot-unaligned'], [provenance(), trim(), gridAtlas({ atlasLayout: { ...gridLayout, gridPx: 1, maxMipLevel: 1, paddingPx: 2 }, cells: [{ ...gridCells[0], content: [2, 2, 4, 0] }] })]],
    'texture-atlas-per-cell-undeclared': ['per-cell padding without padU / padV on a cell', ['atlas.padding-undeclared'], [provenance(), trim(), gridAtlas({ cells: [{ id: 'band', slot: [0, 0, 8, 4], content: [1, 1, 6, 2] }] })]],
    'texture-atlas-per-cell-seam-unverified': ['A cell repeating in U shipped without a seam check', ['texture.seam-unverified'], [provenance(), trim(), gridAtlas({ cells: [{ ...gridCells[0], padU: 'wrap' }] })]],
    'texture-c2pa-date-unsourced': ['c2pa-unverified date without the manifest it came from', ['provenance.date-claimed'], [provenance({ generation: { ...provenance().generation, dateStatus: 'c2pa-unverified', generatedAt: '2026-12-16T00:00:00Z' } }), texture()]],
    'texture-density-low': ['Card mapped larger than the policy density allows', ['texture.density-low'], [provenance(), densityCard(density({}, { worldSizeM: [0.04, 0.02] }))]],
    'texture-density-stretched': ['Card stretched 5% in V to fit its opening', ['texture.density-stretched'], [provenance(), densityCard(density({}, { worldSizeM: [0.02, 0.0105] }))]],
    'texture-density-threshold-lowered': ['Record lowers the density threshold to pass', ['texture.density-threshold-lowered'], [provenance(), densityCard(density({ minPxPerM: 150, reference: { viewportHeightPx: 900, fovDeg: 36, minCameraDistanceM: 9 } }, { worldSizeM: [0.04, 0.02] }))]],
    'texture-regeneration-missing': ['Rejected without reasons or a new prompt', ['texture.regeneration-missing'], [provenance(), texture({ status: 'needs-regeneration', outputs: [], review: { visual: 'fail', reviewedBy: 'r', reviewedAt: '2026-12-16' } })]],
  },
}
const clean = o => JSON.parse(JSON.stringify(o))
for (const [name, [note, records]] of Object.entries(cases.valid))
  fs.writeFileSync(path.join(DIR, 'valid', `${name}.json`), JSON.stringify(clean({ $type: 'Bundle', note, expect: 'pass', records }), null, 2) + '\n')
for (const [name, [note, expectCodes, records]] of Object.entries(cases.invalid))
  fs.writeFileSync(path.join(DIR, 'invalid', `${name}.json`), JSON.stringify(clean({ $type: 'Bundle', note, expect: 'block', expectCodes, records }), null, 2) + '\n')
console.log(`texture fixtures: ${Object.keys(cases.valid).length} valid, ${Object.keys(cases.invalid).length} invalid, ${Object.keys(files).length} PNGs`)
