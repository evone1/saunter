// Phase 04B fixed camera poses (shared by capture.mjs and benchmark.mjs).
// Poses: camera/target in tile-local [east, north, heightAboveGround]
export const POSES = {
  'temple-front': { cam: [641, 619, 1.7], tgt: [631, 596, 3.4], fov: 55 },
  'temple-front-high': { cam: [648, 629, 7.5], tgt: [631, 596, 2.8], fov: 50 },
  'temple-side': { cam: [660, 588, 2.2], tgt: [632, 596, 3.6], fov: 52 },
  'temple-block': { cam: [690, 665, 34], tgt: [625, 595, 0], fov: 45 },
  'street-third': { cam: [672, 593, 2.6], tgt: [606, 636, 2.2], fov: 55 },
  'facade-close': { cam: [614, 636, 1.7], tgt: [600, 624, 4.0], fov: 55 },
  'roofline': { cam: [662, 642, 13], tgt: [600, 600, 5], fov: 48 },
  'street-edge': { cam: [590, 556, 1.7], tgt: [612, 572, 2.0], fov: 55 },
  'row-variants': { cam: [632, 664, 7], tgt: [598, 624, 4.5], fov: 55 },
  'overview': { cam: [782, 400, 140], tgt: [632, 600, 0], fov: 40 },
}
