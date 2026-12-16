// Phase 04C-C: writes a clearly labelled SYNTHETIC coastal fishing-village GIS fixture for architecture tests.
// It is not a real place, not georeferenced, and must never be shown as a reconstruction.
//   data-src/phase04/fixtures/region-c/synthetic-fishing-village.json
// Usage: node scripts/phase04c/make-synthetic-village.mjs   (deterministic; re-running gives identical bytes)
import fs from 'node:fs'

const OUT = 'data-src/phase04/fixtures/region-c/synthetic-fishing-village.json'
const buildings = [], places = [], roads = []
let nextId = 1, nextNode = 9001
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const add = (building, ring, extra = {}) => { const id = nextId++; buildings.push({ id, building, ring, ...extra }); return id }
const poi = (tags, center) => places.push({ osmId: nextNode++, tags, center })
const centre = r => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]

// Roads (local metres, x = east, y = north; the sea is south of the quay)
roads.push({ id: 'quay', highway: 'service', line: [[0, 10], [300, 10]] })
roads.push({ id: 'main-street', highway: 'unclassified', line: [[0, 80], [300, 80]] })
roads.push({ id: 'back-lane', highway: 'residential', line: [[0, 132], [300, 132]] })
roads.push({ id: 'cross-street', highway: 'residential', line: [[150, 10], [150, 210]] })
roads.push({ id: 'north-lane', highway: 'track', line: [[0, 196], [300, 196]] })
roads.push({ id: 'west-lane', highway: 'track', line: [[8, 10], [8, 210]] })

// Quay: fishery sheds and warehouses
for (const [x0, w, tag] of [[14, 16, 'warehouse'], [34, 12, 'shed'], [50, 18, 'warehouse'], [72, 10, 'shed'], [86, 14, 'boathouse'], [196, 20, 'warehouse'], [222, 12, 'shed'], [240, 16, 'industrial']])
  add(tag, rect(x0, 14, x0 + w, 32))
// Fish market (open shed with its own market tags) and an oyster shed (bare roof)
const market = rect(156, 14, 190, 38); const marketId = add('roof', market); places.push({ osmId: marketId, tags: { amenity: 'marketplace', building: 'roof' }, center: centre(market) })
add('roof', rect(262, 14, 290, 30))

// Main street, south side: a party-wall row of 4.5 m townhouses
for (let i = 0; i < 24; i++) { const x0 = 16 + i * 4.5; add('yes', rect(x0, 58, x0 + 4.5, 76)) }
// Main street, north side: a shorter row with shops, a restaurant and a guesthouse
const north = []
for (let i = 0; i < 16; i++) { const x0 = 18 + i * 5; north.push(add('yes', rect(x0, 84, x0 + 5, 100), { levels: i === 9 ? 5 : undefined })) }
for (const [i, tags] of [[1, { shop: 'seafood' }], [2, { shop: 'seafood' }], [4, { amenity: 'restaurant' }], [6, { shop: 'convenience' }], [11, { tourism: 'guest_house' }]]) {
  const b = buildings.find(x => x.id === north[i]); poi(tags, centre(b.ring))
}
// Temple with its own tags, and a forecourt pavilion that holds the temple's name node
const temple = rect(200, 96, 222, 124); const templeId = add('temple', temple)
places.push({ osmId: templeId, tags: { amenity: 'place_of_worship', religion: 'taoist', building: 'temple' }, center: centre(temple) })
const fc = rect(203, 84, 219, 94); const fcId = add('roof', fc)
places.push({ osmId: fcId, tags: { amenity: 'shelter', shelter_type: 'pavilion' }, center: centre(fc) })
poi({ amenity: 'place_of_worship', religion: 'taoist' }, [211, 89])

// Inland: brick courtyard houses (U and L shapes) along the back lane
const U = (x, y) => [[x, y], [x + 24, y], [x + 24, y + 20], [x + 17, y + 20], [x + 17, y + 7], [x + 7, y + 7], [x + 7, y + 20], [x, y + 20]]
const L = (x, y) => [[x, y], [x + 22, y], [x + 22, y + 8], [x + 8, y + 8], [x + 8, y + 18], [x, y + 18]]
add('house', U(20, 140)); add('house', U(60, 142)); add('farm', L(100, 140)); add('house', L(170, 142))
// Detached houses, small huts, a civic block and some untagged buildings
for (const [x, y] of [[20, 176], [44, 178], [70, 176], [178, 176], [204, 178], [252, 140]]) add('house', rect(x, y, x + 10, y + 12))
for (const [x, y] of [[96, 176], [110, 178], [228, 182]]) add('yes', rect(x, y, x + 5, y + 6))
add('hut', rect(128, 180, 132, 184))
add('school', rect(232, 156, 290, 172))
add('yes', rect(160, 104, 175, 118)); add('yes', rect(124, 104, 140, 116))

const doc = {
  $comment: 'SYNTHETIC architecture-test data. Not a real place, not georeferenced, not derived from any map, photo or street view. Do not publish as scenery.',
  id: 'synthetic-fishing-village-v1', synthetic: true, crs: 'LOCAL-SYNTHETIC (metres, x=east, y=north; no real-world anchor)',
  generator: 'scripts/phase04c/make-synthetic-village.mjs@1', license: 'project-owned',
  roads, buildings, places,
}
fs.mkdirSync('data-src/phase04/fixtures/region-c', { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1) + '\n')
console.log(`wrote ${OUT}: ${buildings.length} buildings, ${places.length} places, ${roads.length} roads`)
