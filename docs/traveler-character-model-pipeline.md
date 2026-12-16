# Saunter traveler model handoff

## Current status

Saunter loads the supplied VRoid Studio VRM 1.0 model from
`public/assets/characters/traveler/traveler.vrm`. Casual Walker supplies the
idle and walk clips retargeted in `src/data/characters/vrmTraveler.ts`.
See the [asset credits](../public/assets/models/ASSET-CREDITS.md) for the
model's attribution and publication status.

## Historical GLB workflow

1. Open the supplied sheet and prepare separate clean full-body front, side,
   and back views of the same character. Use the same scale, neutral lighting,
   and plain background. The current sheet is at
   `public/assets/characters/traveler/references/character.png`.
2. In Meshy Image to 3D, select a multi-view model generation flow, upload the
   front as the main image and the side/back as additional views, and choose
   Smart Topology for a real-time character. Use a rig-ready A-pose or T-pose;
   keep the character's outfit, hair, backpack, and camera from the reference.
3. Generate the model, inspect it from front/back/left/right, then run the
   humanoid auto-rig and produce idle and walk clips. Export a GLB with the
   skinned mesh, skeleton, materials, and both clips. Meshy documents multi-view
   as a paid-plan feature (with limited free trials); the generation panel
   displays the credit cost. Private licensing also requires a paid plan; the
   free plan uses CC BY 4.0. Manual web-app use does not need a project API key;
   API automation would require account credentials/API access.
4. Put the approved file at
   `public/assets/characters/traveler/traveler.glb`. Before integration,
   verify that it contains a skinned humanoid mesh and clips named with `idle`
   and `walk` (case-insensitive). Keep the optimized GLB reasonably sized for
   browser delivery.
5. Change `modelUrl` in `src/data/characters/traveler.ts` to the new path,
   update the status label and asset credit, then verify the model at 1.66 m in
   the Liouqiu 3D scene from multiple camera angles.

Meshy references:

- [Image to 3D and multi-view setup](https://docs.meshy.ai/en/webapp/image-to-3d)
- [Multi-view guidance](https://help.meshy.ai/en/articles/9996860-how-to-use-meshy-image-to-3d)
- [Auto-rigging and animation](https://help.meshy.ai/en/articles/16231707-how-to-create-3d-animation-with-auto-rigging)
