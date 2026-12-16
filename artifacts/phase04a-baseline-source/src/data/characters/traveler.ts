/** Shared visual, movement, and camera settings for the traveler. */
export const travelerAsset = {
  modelUrl: '/assets/characters/traveler/traveler.vrm',
  animationSourceUrl: '/assets/models/casual-walker/lod0.glb',
  targetHeightMeters: 1.66,
  runSourceUrl: '/assets/models/quaternius-run.glb',
  jumpSourceUrl: '/assets/models/quaternius-jump.glb',
  jump: {
    gravity: 9.81,
    velocity: 4.2,
    preparationSeconds: .09,
    landingSeconds: .30,
    airSteering: 4,
    cameraResponse: 7,
    cameraLift: .32,
    blendSeconds: .09,
  },
  movement: {
    walkSpeed: 1.8,
    runSpeed: 4.5,
    doubleTapMs: 250,
    blendSeconds: .2,
    acceleration: 11,
  },
  camera: {
    distanceMeters: 6.5,
    minDistanceMeters: 4.4,
    maxDistanceMeters: 12,
    targetHeightMeters: 1.77,
    verticalOffsetMeters: 2.05,
  },
  collider: { radiusMeters: 0.32, heightMeters: 1.66 },
} as const
