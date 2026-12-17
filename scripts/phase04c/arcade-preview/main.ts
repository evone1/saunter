// Phase 04C-C1 dev-only preview: renders the REAL 04B/04C-E builders for one harbour street, with v1 or v2 arcade recipes.
// Not part of the site build; reads artifacts/phase04c/04c-c1/preview-scene.json (scripts/phase04c/arcade-eval.mjs).
// URL: /scripts/phase04c/arcade-preview/index.html?v=v1|v2&shot=aerial|street
import * as THREE from 'three'
import { Kit, type MatKey } from '../../../src/scene/phase04b/kit'
import { buildTownhouse, buildShelter } from '../../../src/scene/phase04b/building'
import { buildTemple } from '../../../src/scene/phase04b/temple'
import { loadPaint } from '../../../src/scene/phase04b/paint'
import type { BuildingRecipe, StyleProfile } from '../../../src/scene/phase04b/types'
type Pt = [number, number]
type Scene = { center: Pt; roads: Pt[][]; buildings: { id: string; ring: Pt[]; party: boolean[]; v1: BuildingRecipe; v2: BuildingRecipe }[] }

const q = new URLSearchParams(location.search), version = (q.get('v') ?? 'v2') as 'v1' | 'v2', shot = q.get('shot') ?? 'street'
const data = await (await fetch('/artifacts/phase04c/04c-c1/preview-scene.json')).json() as Scene
const style = await (await fetch('/assets/phase04/style-profiles/painted-coast-v1.json')).json() as StyleProfile
await loadPaint(style)   // 04C-E painted textures (falls back to plain 04B colours if unavailable)

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(); scene.background = new THREE.Color('#cfe0ea')
scene.add(new THREE.HemisphereLight('#f4f1ea', '#8c8577', 1.6))
const sun = new THREE.DirectionalLight('#fff2df', 2.4); sun.position.set(60, 90, 40); sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 300 })
const [cx, cn] = data.center
sun.position.set(cx + 50, 90, -cn + 40); sun.target.position.set(cx, 0, -cn); scene.add(sun, sun.target)

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 1 }))
ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.01, -cn); ground.receiveShadow = true; scene.add(ground)
const roadMat = new THREE.MeshStandardMaterial({ color: '#8e8c86', roughness: 1 })
for (const line of data.roads) for (let i = 1; i < line.length; i++) {
  const [a, b] = [line[i - 1], line[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len + 5, 5.5), roadMat)
  m.rotation.set(-Math.PI / 2, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); m.position.set((a[0] + b[0]) / 2, 0.005, -(a[1] + b[1]) / 2); m.receiveShadow = true; scene.add(m)
}
const plain = new Map<MatKey, THREE.Material>()
const mat = (k: MatKey) => { if (!plain.has(k)) plain.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...(k === 'glass' ? { color: '#9fbccb', metalness: .2, roughness: .3 } : k === 'dark' ? { color: '#2a2a2a' } : {}) })); return plain.get(k)! }
const keys: MatKey[] = ['plaster', 'tile', 'brick', 'concrete', 'metal-wall', 'tile-roof', 'metal-roof', 'wood', 'metal', 'glass', 'dark', 'trim', 'awning', 'stone', 'ornament']
const materials = new Map(keys.map(k => [k, mat(k)]))
const kit = new Kit(style), low = new Kit(style)
for (const b of data.buildings) {
  const recipe = b[version], input = { ring: b.ring, base: 0, foundation: -0.18, recipe, party: b.party }
  if (recipe.module === 'temple' && recipe.temple) buildTemple(kit, low, input)
  else if (recipe.module === 'shelter') buildShelter(kit, low, input)
  else buildTownhouse(kit, low, input)
}
const group = kit.build(materials, 'preview'); group.traverse(o => { o.castShadow = true; o.receiveShadow = true }); scene.add(group)

// camera: the arcade added by v2 nearest the centre, seen from across its street (same camera for v1 and v2)
const target = data.buildings.filter(b => b.v2.arcade.value && !b.v1.arcade.value && b.v2.frontEdge.value !== null)
  .map(b => { const n = b.ring.length, c = b.ring.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]); return { b, d: Math.hypot(c[0] - cx, c[1] - cn) } })
  .sort((p, r) => p.d - r.d)[0].b
const f = target.v2.frontEdge.value!, a = target.ring[f], c = target.ring[(f + 1) % target.ring.length]
const len = Math.hypot(c[0] - a[0], c[1] - a[1]), dir = [(c[0] - a[0]) / len, (c[1] - a[1]) / len], out = [dir[1], -dir[0]]
const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
const camera = new THREE.PerspectiveCamera(shot === 'street' ? 62 : 40, innerWidth / innerHeight, .1, 2000)
if (shot === 'street') { camera.position.set(mid[0] + out[0] * 8.5 + dir[0] * 7, 1.7, -(mid[1] + out[1] * 8.5 + dir[1] * 7)); camera.lookAt(mid[0] - dir[0] * 3, 2.4, -(mid[1] - dir[1] * 3)) }
else { camera.position.set(mid[0] + out[0] * 42 + dir[0] * 25, 30, -(mid[1] + out[1] * 42 + dir[1] * 25)); camera.lookAt(mid[0], 4, -mid[1]) }
renderer.render(scene, camera)
Object.assign(window, { __ready: true, __info: { version, shot, target: target.id, arcades: data.buildings.filter(b => b[version].arcade.value).length, buildings: data.buildings.length } })
