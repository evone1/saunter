# 3D scene asset credits

The shrub and street lamp are from Poly Haven under CC0, in the 1K glTF variant with their geometry and textures.

- Shrub 02 — Rico Cilliers: https://polyhaven.com/a/shrub_02
- Street Lamp 01 — Josh Dean: https://polyhaven.com/a/street_lamp_01
- License: https://polyhaven.com/license

The island geometry, roads, building footprints, and terrain remain generated from the project GIS datasets. The postcard environment textures and summer sky panorama in `public/assets/materials/` were generated specifically for this project with OpenAI image generation and are bundled as static raster assets.

- Casual Walker v1 LOD0 — Tevy: https://tevy.dev/models/casual-walker (CC0, rigged model with idle/walk and additional clips). The GLB supplies the idle and walk animations retargeted to the traveler.
- License source: https://tevy.dev/models/casual-walker

Three.js Meshopt decoder and Basis Universal transcoder are bundled from the installed Three.js package under its MIT license; runtime files are in public/assets/basis/.

## Three-layer coastal scene

| Asset | Author and source | Runtime adaptation |
| --- | --- | --- |
| `island-tree/saunter-tree.glb` | [Island Tree 01 · Rob Tuytel and Rico Cilliers](https://polyhaven.com/a/island_tree_01) | Decimated, leaf alpha mask and adjusted colour |
| `../environment/models/island-tree-distance.glb` | [Island Tree 01 · Rob Tuytel and Rico Cilliers](https://polyhaven.com/a/island_tree_01) | Further meshoptimizer reduction for the distant canopy in the Phase 02 street slice; original CC0 texture attribution retained |
| `namaqualand_boulder_02/saunter-coast.glb` | [Namaqualand Boulder 02 · Greg Zaal and Rico Cilliers](https://polyhaven.com/a/namaqualand_boulder_02) | Decimated and packed with scaled textures |
| `shrub_sorrel_01/shrub_sorrel_01.gltf` | [Shrub Sorrel 01 · Rico Cilliers](https://polyhaven.com/a/shrub_sorrel_01) | Instanced with colour adjustment |
| `shrub_02/saunter-shrub.glb` | [Shrub 02 · Rico Cilliers](https://polyhaven.com/a/shrub_02) | Decimated coastal shrub |
| `street_lamp_01/saunter-lamp.glb` | [Street Lamp 01 · Josh Dean](https://polyhaven.com/a/street_lamp_01) | Decimated streetscape prop |

These models and their supplied textures are [Poly Haven CC0 assets](https://polyhaven.com/license). Decorative placements are inferred. The coastline and footprint dataset are credited separately to [OpenStreetMap contributors (ODbL)](https://www.openstreetmap.org/copyright), and elevation to [AWS Terrain Tiles / Mapzen and their listed upstream sources](https://registry.opendata.aws/terrain-tiles/). The [Dapeng Bay National Scenic Area Administration](https://www.dbnsa.gov.tw/Experience/Articles?a=329) supplied published geographic context. No imagery from that reference is bundled.

## Saunter Traveler

- File is `public/assets/characters/traveler/traveler.vrm`, exported using VRoid Studio 2.17.1. The original VRM 1.0 metadata credits **pixiv VRoid Project** and requires attribution.
- The export specifies `avatarPermission: onlyAuthor`, `commercialUsage: personalNonProfit`, `allowRedistribution: false`, and `modification: prohibited`. Its license URL is https://vrm.dev/licenses/1.0/.
- The supplied character is based on a VRoid Studio official sample. pixiv's VRoidPreset A-Z terms allow avatar use and redistribution of certain edited samples, subject to the sample terms. The exact base preset and item provenance are unverified. Clothing, accessories, and any separately sourced textures or items require their applicable permissions. See https://vroid.pixiv.help/hc/en-us/articles/4402394424089 and https://vroid.pixiv.help/hc/en-us/articles/4405813333657.
- Local integration and testing only. Public builds serve the original VRM as a downloadable browser asset. Confirm the base and item permissions and resolve the export's redistribution restriction with the rights holder before publishing a repository or site containing this VRM.

- Quaternius, Universal Animation Library Standard, `Jog_Fwd_Loop` (CC0 1.0). `quaternius-run.glb` contains the in-place clip and its source joint hierarchy from `UAL1_Standard.glb`. https://quaternius.com/packs/universalanimationlibrary.html

- Quaternius, Universal Animation Library Standard, `Jump_Start`, `Jump_Loop`, and `Jump_Land` (CC0 1.0). `quaternius-jump.glb` contains the clips and source joint hierarchy from the in-place export. https://quaternius.com/packs/universalanimationlibrary.html
