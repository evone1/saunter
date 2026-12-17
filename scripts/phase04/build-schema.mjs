// Builds data-src/phase04/schemas/phase04.schema.json from the Phase 04A proposal, extended for Phase 04B
// (RegionProfile, BuildingRecipe, runtime-aligned BuildingOverride and StyleProfile, RegionProfile).
// Usage: node scripts/phase04/build-schema.mjs
import fs from 'node:fs'

const base = JSON.parse(fs.readFileSync('artifacts/phase04a/feasibility/phase04-schemas.schema.json', 'utf8'))
const d = structuredClone(base.$defs)
const claim = value => ({ type: 'object', required: ['value', 'evidence'], properties: { value, evidence: { $ref: '#/$defs/EvidenceRef' }, confidence: { type: 'number', minimum: 0, maximum: 1 }, note: { type: 'string' } } })
const num = { type: 'number' }, int = { type: 'integer' }, str = { type: 'string' }, bool = { type: 'boolean' }
const pair = { type: 'array', items: num, minItems: 2, maxItems: 2 }
const weighted = item => ({ type: 'array', minItems: 1, items: { type: 'object', required: ['value', 'weight'], properties: { value: item, weight: { type: 'number', exclusiveMinimum: 0 } } } })
const hex = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }

// 04C-C: clearly labelled synthetic test data (never a real reconstruction; blocked from recipe datasets by the gate)
d.Evidence = { enum: [...base.$defs.Evidence.enum.filter(k => k !== 'unknown'), 'synthetic', 'unknown'] }
d.EvidenceRef = { type: 'object', required: ['kind'], properties: { kind: { $ref: '#/$defs/Evidence' }, reference: str } }
d.BuildingOverride = {
  type: 'object', additionalProperties: false, properties: {
    assetId: str, appearancePath: str, headingDegrees: num, offsetMeters: { type: 'array', items: num, minItems: 3, maxItems: 3 },
    scale: { type: 'number', exclusiveMinimum: 0 }, reference: str, license: str,
    groupIds: { type: 'array', items: { type: 'string', pattern: '^osm:(way|relation):[0-9]+$' }, uniqueItems: true },
    bearingDegrees: { type: 'number', minimum: 0, exclusiveMaximum: 360 },
    scale3: { type: 'array', items: { type: 'number', exclusiveMinimum: 0 }, minItems: 3, maxItems: 3 },
    collision: { enum: ['footprint', 'proxy', 'none'] }, collisionProxyPath: str,
    exclusionPolygon: { type: 'array', minItems: 3, items: pair },
    precision: { type: 'object', additionalProperties: false, properties: { positionM: { type: 'number', minimum: 0 }, bearingDeg: { type: 'number', minimum: 0 }, method: { enum: ['surveyed', 'photogrammetry', 'manual-alignment', 'ai-estimated'] } } },
    provenanceId: str,
  },
}
d.StyleProfile = {
  type: 'object', required: ['id', 'version', 'palette', 'textureSet', 'simplification', 'shading', 'lod'], properties: {
    $type: { const: 'StyleProfile' }, schemaVersion: { const: 1 }, id: str, version: { type: 'string', pattern: '^[0-9]+\\.[0-9]+\\.[0-9]+$' },
    runtimeArtProfile: str,
    palette: { type: 'object', required: ['maxSaturation', 'wallLightness'], properties: { maxSaturation: { type: 'number', minimum: 0, maximum: 1 }, wallLightness: pair, shadowTint: hex, warmLight: hex } },
    textureSet: { type: 'array', items: str, minItems: 1 },
    simplification: { type: 'object', required: ['minFeatureM', 'ornamentPolicy'], properties: { minFeatureM: num, ornamentPolicy: { enum: ['keep', 'simplify', 'card'] } } },
    shading: { type: 'object' }, lod: { type: 'object', required: ['nearDetailM', 'overviewUsesMassing'], properties: { nearDetailM: { type: 'number', minimum: 0 }, overviewUsesMassing: bool } },
    generator: base.$defs.StyleProfile.properties.generator, bake: base.$defs.StyleProfile.properties.bake, outline: { type: 'object' },
  },
}
const typology = {
  type: 'object', required: ['label', 'module', 'storeys', 'roof', 'wallFinish'], properties: {
    label: str, module: { enum: ['townhouse', 'shed', 'shelter', 'temple'] }, storeys: weighted(int), roof: weighted(str), wallFinish: weighted(str),
    arcade: { type: 'object' }, balcony: { type: 'object' }, groundFloor: weighted(str), temple: { type: 'object' },
  },
}
d.RegionProfile = {
  type: 'object', required: ['$type', 'schemaVersion', 'id', 'label', 'evidenceDefault', 'sources', 'storeyHeightM', 'groundStoreyHeightM', 'palettes', 'typologyRules', 'typologies'],
  properties: {
    $type: { const: 'RegionProfile' }, schemaVersion: { const: 1 }, id: { type: 'string', pattern: '^[a-z0-9-]+$' }, label: str, climate: str, biome: str,
    evidenceDefault: { enum: ['regional-template', 'data-inferred'] },
    sources: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'kind', 'license'], properties: { id: str, kind: str, license: str, note: str } } },
    storeyHeightM: pair, groundStoreyHeightM: pair,
    palettes: { type: 'object', additionalProperties: weighted(hex) },
    typologyRules: { type: 'array', minItems: 1, items: { type: 'object', required: ['typology', 'priority', 'when'], properties: { typology: str, priority: num, when: { type: 'object' } } } },
    typologies: { type: 'object', additionalProperties: typology },
    streetFurniture: { type: 'array' }, vegetation: { type: 'object' },
  },
}
// 04C-C1: experimental patch over a RegionProfile (kept out of the production profile; selected only by an explicit flag)
d.RegionProfileVariant = {
  type: 'object', required: ['$type', 'schemaVersion', 'id', 'baseProfileId', 'status', 'purpose', 'patches'],
  properties: {
    $type: { const: 'RegionProfileVariant' }, schemaVersion: { const: 1 }, id: { type: 'string', pattern: '^[a-z0-9-]+$' }, baseProfileId: str,
    status: { enum: ['experiment', 'accepted', 'rejected'] }, purpose: str, flag: str, evidence: { $ref: '#/$defs/EvidenceRef' },
    patches: { type: 'array', minItems: 1, items: { type: 'object', required: ['path', 'value'], properties: { path: { type: 'string', pattern: '^[A-Za-z0-9_.*-]+$' }, value: {}, note: str } } },
  },
}
d.BuildingRecipe = {
  type: 'object',
  required: ['schemaVersion', 'geographicFeatureId', 'tileId', 'regionProfileId', 'styleProfileId', 'seed', 'generator', 'footprint', 'typology', 'module', 'storeys', 'roof', 'palette'],
  properties: {
    $type: { const: 'BuildingRecipe' }, schemaVersion: { const: 1 }, geographicFeatureId: { type: 'string', pattern: '^(osm:(way|relation)|synthetic:way):[0-9]+$' },
    tileId: str, regionProfileId: str, styleProfileId: str, seed: int, generator: str, module: { enum: ['townhouse', 'shed', 'shelter', 'temple'] },
    footprint: claim({ enum: ['osm', 'synthetic'] }), typology: claim(str), storeys: claim({ type: 'integer', minimum: 1, maximum: 12 }),
    groundStoreyHeightM: claim(num), storeyHeightM: claim(num), roof: claim(str), frontEdge: claim({ type: ['integer', 'null'] }),
    arcade: claim({}), balconies: claim({}), groundFloor: claim(str), grilles: claim(bool), wallFinish: claim(str), palette: claim({ type: 'object' }),
    rooftop: claim({}), airConditioners: claim(int), awning: claim(bool), pipes: claim(bool), signFrame: claim(bool), temple: claim({ type: 'object' }),
  },
}
d.BuildingRecipeSet = {
  type: 'object', required: ['$type', 'schemaVersion', 'tileId', 'regionProfileId', 'styleProfileId', 'generator', 'provenanceId', 'recipes'],
  properties: { $type: { const: 'BuildingRecipeSet' }, schemaVersion: { const: 1 }, tileId: str, regionProfileId: str, styleProfileId: str, generator: str,
    provenanceId: str, center: pair, radiusM: num, recipes: { type: 'object', additionalProperties: { $ref: '#/$defs/BuildingRecipe' } } },
}
// Phase 04B gate fields on existing records
d.AssetProvenance.properties.inputs.items.properties.privacy = { enum: ['not-applicable', 'raw', 'blurred', 'cropped', 'rejected'] }
d.AssetProvenance.properties.inputs.items.properties.allowsAIProcessing = { enum: ['yes', 'no', 'unclear'] }
d.AssetProvenance.properties.tools.items.properties.outputTerms = { type: 'string', description: 'Terms attached to OUTPUTS (may differ from the code licence), e.g. weights licence.' }
d.AssetProvenance.properties.tools.items.properties.weightsLicense = str
d.ReconstructionAsset.properties.lodClass = { enum: ['landmark', 'building', 'prop'] }

// ---------------------------------------------------------------- Phase 04C-A: 2D texture / card assets
const sha = { type: 'string', pattern: '^[0-9a-f]{64}$' }
const size2 = { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 2, maxItems: 2 }
const enumOf = (...v) => ({ enum: v })
// How an AI-generated asset was made. Missing records are stated as missing, never reconstructed.
d.AssetProvenance.properties.generation = {
  type: 'object', additionalProperties: false, required: ['service', 'promptStatus', 'dateStatus', 'referenceImages'],
  properties: {
    service: str,
    promptStatus: enumOf('verbatim-record', 'requested-spec-only', 'missing'),
    prompt: { type: 'string', description: 'Only when promptStatus is verbatim-record: the prompt exactly as recorded at generation time.' },
    requestedPrompt: { type: 'string', description: 'The prompt the project asked for (e.g. temple-pilot §4.1); not evidence of what was actually typed.' },
    requestedNegative: str,
    generatedAt: str, dateStatus: { enum: ['recorded', 'c2pa-unverified', 'missing'], description: 'c2pa-unverified (04C-G2): generatedAt was read from a C2PA manifest embedded in the source file; its signature was not verified.' },
    c2pa: { type: 'object', additionalProperties: false, required: ['manifestId', 'claimGenerator', 'signatureVerified'], description: 'Facts read from the C2PA manifest embedded in the source image (04C-G2).',
      properties: { manifestId: str, claimGenerator: str, actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action'], properties: { action: str, when: str } } }, signer: str, signatureVerified: bool, note: str } },
    firstSeen: { type: 'string', description: 'Earliest verifiable trace (e.g. commit), when the generation date is missing.' },
    referenceImages: enumOf('none', 'used', 'not-recorded'),
    note: str,
  },
}
d.TextureAsset = {
  type: 'object', additionalProperties: false,
  required: ['$type', 'schemaVersion', 'assetId', 'kind', 'status', 'provenanceId', 'styleProfileId', 'depicts', 'colorSpace', 'source', 'outputs', 'usage', 'review'],
  properties: {
    $type: { const: 'TextureAsset' }, schemaVersion: { const: 1 },
    assetId: { type: 'string', pattern: '^p04-(tex|card|trim|atlas)-[a-z0-9-]+-v[0-9]+$' },
    label: str,
    kind: { enum: ['tileable', 'strip', 'card', 'trim', 'atlas'], description: 'trim (04C-G2): sheet of cells cut from one source; atlas: cells from several TextureAssets (derivedFrom). Both clamp; cells are addressed by UV rect, one quad per module.' },
    status: enumOf('draft', 'ready', 'needs-regeneration', 'rejected'),
    provenanceId: str, styleProfileId: str,
    depicts: { enum: ['generic-regional-motif', 'documented-real-object'], description: 'AI-generated images may only be generic-regional-motif.' },
    colorSpace: enumOf('srgb', 'linear'),
    source: { type: 'object', additionalProperties: false, required: ['path', 'sha256', 'size', 'format'], properties: { path: str, sha256: sha, size: size2, format: str, alpha: bool },
      description: 'The untouched original image; for kind atlas (derivedFrom) the composition record (format json) listing the untouched originals of its inputs.' },
    processing: { type: 'array', items: { type: 'object', required: ['step'], properties: { step: str, params: { type: 'object' }, note: str } } },
    outputs: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['role', 'path', 'sha256', 'size', 'format', 'alpha', 'bytes'],
        properties: { role: enumOf('near', 'far'), path: str, sha256: sha, size: size2, format: enumOf('webp', 'png', 'jpg', 'ktx2'), alpha: bool, bytes: int } },
    },
    usage: {
      type: 'object', additionalProperties: false, required: ['wrapS', 'wrapT', 'alphaMode', 'colorMultiplier', 'surfaces'],
      properties: {
        wrapS: enumOf('repeat', 'clamp'), wrapT: enumOf('repeat', 'clamp'),
        uvMetres: { ...pair, description: 'World metres covered by one repeat (U, V) with world-metre UVs.' },
        worldSizeM: { ...pair, description: 'Suggested world size of a card (width, height) in metres.' },
        alphaMode: enumOf('opaque', 'alpha-test', 'alpha-blend'), alphaTest: { type: 'number', minimum: 0, maximum: 1 },
        colorMultiplier: hex, colorMultiplierRange: { type: 'array', items: hex },
        surfaces: { type: 'array', items: str, minItems: 1 },
        nearFar: { type: 'object' }, anisotropy: int, mipmaps: bool, notes: { type: 'array', items: str },
        texelDensity: {
          type: 'object', additionalProperties: false, required: ['reference', 'minPxPerM', 'maxAnisotropyPct', 'surfaces'],
          description: 'Phase 04C final: density acceptance of a card with a known mapping. The gate recomputes the threshold from the policy reference (license-policy textures.nearTexelDensity) and each surface density from rectPx of the near output.',
          properties: {
            reference: { type: 'object', additionalProperties: false, required: ['viewportHeightPx', 'fovDeg', 'minCameraDistanceM'],
              properties: { viewportHeightPx: int, fovDeg: num, minCameraDistanceM: num, source: str } },
            minPxPerM: num, maxAnisotropyPct: num,
            surfaces: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, required: ['id', 'worldSizeM', 'rectPx'],
              properties: { id: str, worldSizeM: pair, rectPx: { type: 'array', items: int, minItems: 4, maxItems: 4 }, pxPerM: pair } } },
          },
        },
      },
    },
    review: {
      type: 'object', additionalProperties: false, required: ['visual', 'reviewedBy', 'reviewedAt'],
      properties: {
        visual: enumOf('pass', 'pass-with-notes', 'fail'),
        seamless: enumOf('pass', 'fail', 'not-applicable'),
        alphaEdges: enumOf('pass', 'fail', 'not-applicable'),
        styleConsistency: enumOf('pass', 'pass-with-notes', 'fail'),
        minification: enumOf('pass', 'pass-with-notes', 'fail'),
        notes: { type: 'array', items: str }, reviewedBy: str, reviewedAt: str, metrics: { type: 'object' }, previews: { type: 'array', items: str },
      },
    },
    derivedFrom: { type: 'array', items: { type: 'string', pattern: '^p04-(tex|card|trim|atlas)-[a-z0-9-]+-v[0-9]+$' }, description: 'Other TextureAssets whose pixels are composited into this one (04C-G2).' },
    atlasLayout: {
      type: 'object', additionalProperties: false, required: ['slotPx', 'paddingPx', 'paddingMode', 'maxMipLevel', 'mipFilter'],
      description: 'Pixel layout of a trim / atlas near output (04C-G2). Slots are power-of-two squares aligned to their size, so box-filtered mips never mix slots down to maxMipLevel.',
      properties: {
        slotPx: int, paddingPx: int, paddingMode: { enum: ['wrap-u-clamp-v', 'wrap-u-per-cell-v', 'clamp', 'per-cell'], description: 'wrap-u-per-cell-v: U wraps, V as given by cells[].padV; per-cell (04C-G3): every cell declares padU and padV' }, maxMipLevel: int,
        slotRule: { enum: ['square', 'grid'], description: '04C-G3. square (default): slots are slotPx squares aligned to slotPx. grid: rectangular slots whose x, y, w, h are multiples of gridPx (>= 2^maxMipLevel); slotPx = smallest slot edge' },
        gridPx: int,
        mipFilter: enumOf('box', 'coverage-preserving'),
        notes: { type: 'array', items: str },
      },
    },
    cells: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'slot', 'content'],
        properties: {
          id: { type: 'string', pattern: '^[a-z0-9-]+$' }, label: str,
          slot: { type: 'array', items: int, minItems: 4, maxItems: 4, description: '[x, y, w, h] px in the near output' },
          content: { type: 'array', items: int, minItems: 4, maxItems: 4, description: '[x, y, w, h] px: the part a quad maps (UV rect); the rest of the slot is padding' },
          sourceBox: { type: 'array', items: int, minItems: 4, maxItems: 4, description: '[x0, y0, x1, y1] px in the source image' },
          derivedFrom: { type: 'array', items: str }, moduleM: pair, stretchV: bool, padV: enumOf('clamp', 'wrap', 'transparent'), padU: enumOf('clamp', 'wrap', 'transparent'), tags: { type: 'array', items: str },
          excluded: bool, mipAlphaScale: { type: 'array', items: num }, measured: { type: 'object' }, notes: { type: 'array', items: str },
        },
      },
    },
    restrictions: { type: 'array', items: str }, knownIssues: { type: 'array', items: str },
    regeneration: { type: 'object', additionalProperties: false, required: ['reasons', 'prompt'], properties: { reasons: { type: 'array', items: str, minItems: 1 }, prompt: str, negative: str, size: size2 } },
  },
}

// ---------------------------------------------------------------- Phase 04C-B: SceneChunk streaming contract
// Replaces the unused 04A SceneChunk proposal (no data or code used it). docs/phase-04c-streaming-contract.md §3.
const bbox = { type: 'array', items: num, minItems: 4, maxItems: 4 }
const posNum = { type: 'number', exclusiveMinimum: 0 }
d.SceneChunk = {
  type: 'object', additionalProperties: false,
  required: ['chunkId', 'level', 'groupId', 'cell', 'cellLocal', 'visualBoundsLocal', 'buildings', 'counts', 'estimate'],
  properties: {
    chunkId: { type: 'string', pattern: '^3826-c[0-9]+-E[0-9]+-N[0-9]+$' },
    level: enumOf('detail'),
    groupId: { type: 'string', pattern: '^3826-c[0-9]+-E[0-9]+-N[0-9]+$' },
    cell: { ...bbox, description: 'Absolute EPSG:3826 [minE, minN, maxE, maxN]; half-open.' },
    cellLocal: { ...bbox, description: 'Same cell in tile-local metres (x = east, y = north).' },
    visualBoundsLocal: { ...bbox, description: 'Union of owned footprints + 2 m visual overhang; may exceed the cell. Use for culling and distance.' },
    buildings: { type: 'array', uniqueItems: true, items: { type: 'string', pattern: '^osm:(way|relation):[0-9]+$' } },
    counts: { type: 'object', required: ['buildings'], properties: { buildings: int } },
    estimate: { type: 'object', additionalProperties: false, required: ['triangles', 'buildMs', 'drawCalls'], properties: { triangles: int, buildMs: num, drawCalls: int } },
    overBudget: bool,
    assets: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'path', 'lod'],
      properties: { kind: enumOf('recipe-set', 'glb', 'texture', 'card-atlas'), path: str, lod: enumOf(0, 1, 2), bytes: int } } },
  },
}
d.SceneChunkIndex = {
  type: 'object', additionalProperties: false,
  required: ['$type', 'schemaVersion', 'tileId', 'crs', 'tileOrigin', 'tileSizeM', 'grid', 'ownership', 'source', 'generator', 'radii', 'budgets', 'chunks'],
  properties: {
    $type: { const: 'SceneChunkIndex' }, schemaVersion: { const: 1 }, tileId: str, crs: { const: 'EPSG:3826' },
    tileOrigin: pair, tileSizeM: pair,
    grid: { type: 'object', additionalProperties: false, required: ['detailSizeM', 'groupSizeM', 'anchor'], properties: { detailSizeM: posNum, groupSizeM: posNum, anchor: pair } },
    ownership: str,
    source: { type: 'object', additionalProperties: false, required: ['path', 'buildingsSha256', 'buildings'], properties: { path: str, buildingsSha256: sha, buildings: int, duplicateIds: { type: 'array', items: str }, wholeBuildingsPath: str, fragmentsOwnedByWholeRing: int } },
    generator: str, cost: { type: 'object' },
    radii: { type: 'object', additionalProperties: false, required: ['nearLoadM', 'nearUnloadM', 'minDwellS'],
      properties: { nearLoadM: posNum, nearUnloadM: posNum, midLoadM: posNum, midUnloadM: posNum, lookaheadS: { type: 'number', minimum: 0 }, minDwellS: { type: 'number', minimum: 0 } } },
    budgets: { type: 'object', required: ['chunk', 'frame', 'scene'], properties: { chunk: { type: 'object' }, frame: { type: 'object' }, scene: { type: 'object' } } },
    chunks: { type: 'array', items: { $ref: '#/$defs/SceneChunk' } },
  },
}

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'https://saunter.local/schemas/phase04.schema.json',
  title: 'Saunter Phase 04 data schemas (04B, 04C)', description: 'Extends the Phase 04A proposal. Each record type is a $defs entry; files name their type with $type or are validated by folder.',
  $defs: d,
}
fs.mkdirSync('data-src/phase04/schemas', { recursive: true })
fs.writeFileSync('data-src/phase04/schemas/phase04.schema.json', JSON.stringify(schema, null, 2) + '\n')
console.log('wrote data-src/phase04/schemas/phase04.schema.json with', Object.keys(d).length, 'definitions')
