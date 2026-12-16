# Phase 04A-8：資料結構與離線管線

本文為設計提案（**技術推估**）。機器可讀版本：`artifacts/phase04a/feasibility/phase04-schemas.schema.json`（JSON Schema 2020-12）。
**本階段不接入正式程式。**

## 0. 共用約定

- 座標：`crs` 必填。離線資料使用 `EPSG:4326`（影像 GPS），或 `EPSG:3826`（與圖幅一致）。執行期一律換成 EPSG:3826 公尺。高程基準為 `local-sea-plane`，與現有場景一致。
- 方位：**一律以度表示，從正北順時針**（目前 `BuildingOverride` 用度、`placements` 用弧度，新資料統一用度，轉換時才換算）。
- 證據 `Evidence`：`gis | gis-traced | measured | photo-checked | ai-estimated | regional-template | data-inferred | manual | unknown`。`ai-estimated` **不得**被任何流程自動升級成 `measured` 或 `photo-checked`，只有人工核對（`reviewedBy`、`reviewedAt`）才能改為 `photo-checked`。
- 值與證據成對：`Claim<T> = { value: T, evidence: Evidence, confidence?: number(0–1), sourceIds?: string[], note?: string }`，沿用現有 `buildingAppearance` 的 `{value,evidence}` 樣式。

## 1. StreetImageRecord（L2）

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `id` | string | ✔ | 例 `img:user:2027-01-05:0042`、`img:commons:<pageid>`、`img:mapillary:<id>` |
| `source` | `user | commons | mapillary | kartaview | nlsc | other` | ✔ | |
| `sourceUrl` | string | ✔（user 除外） | 原始頁面 |
| `capturedAt` | ISO 8601 | ✔ | 拍攝時間（不明則為 `null`，並附 `capturedAtEvidence`） |
| `retrievedAt` | ISO 8601 | ✔ | 取得日期 |
| `author` | string | ✔ | 署名 |
| `license` | SPDX 或文字 | ✔ | 例 `CC-BY-SA-4.0`、`OGDL-Taiwan-1.0`、`user-owned` |
| `licenseUrl` | string | ✔ | |
| `allowsDerivatives` | boolean | ✔ | |
| `shareAlike` | boolean | ✔ | |
| `allowsAIProcessing` | `yes | no | unclear` | ✔ | 依條款判讀 |
| `width`、`height` | int | ✔ | |
| `gps` | `{lat, lon, alt?, accuracyM?}` | | |
| `headingDeg`、`pitchDeg` | number | | 方向資訊（來自 EXIF 或 API） |
| `camera` | `{make?, model?, focalLengthMm?, focal35mm?, sensorWidthMm?}` | | |
| `sequenceId`、`sequenceIndex` | string、int | | |
| `privacy` | `{status: raw | blurred | cropped | rejected, method?, checkedBy?}` | ✔ | 未模糊的影像不得進入 L5 |
| `storagePath` | string | | 只放在 `data-src/`（不進 `public/`） |
| `areaTags` | string[] | | 例 `temple-pilot` |

## 2. CameraPose（L2）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `imageId` | ✔ | 對應 StreetImageRecord |
| `crs` | ✔ | |
| `position` [x, y, z] | ✔ | |
| `rotation` | ✔ | 四元數 [x, y, z, w]，或 `headingDeg`、`pitchDeg`、`rollDeg` |
| `intrinsics` | | `{fx, fy, cx, cy, k1?, k2?, model}` |
| `method` | ✔ | `exif-gps | sfm-colmap | learned-mapanything | learned-vggt | manual` |
| `reprojectionErrorPx` | | |
| `georegistration` | ✔ | `{method: gps-prior | gcp | manual-align, residualM?}` |
| `evidence` | ✔ | SfM 加 GCP 為 `measured`；單純 GPS 為 `gis`（精度低）；學習式方法為 `ai-estimated` |

## 3. SemanticObservation（L3）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `id` | ✔ | |
| `imageId` | ✔ | 來源影像 |
| `model` | ✔ | `{name, version, weightsLicense}` |
| `label` | ✔ | 開放詞彙文字，以及對應的 `canonicalClass`（如 `temple-roof`、`dragon-column`、`lantern`、`scooter`、`window`、`door`） |
| `instanceId` | | 跨影像同一物件的 ID |
| `bbox` [x, y, w, h] | | 像素 |
| `maskPath` | | RLE 或 PNG |
| `depth` | | `{kind: relative | metric, medianM?, scaleAnchoredBy?}` |
| `estimatedSizeM` [w, h, d] | | 一律為 `Claim`，證據為 `ai-estimated` |
| `estimatedHeadingDeg` | | Claim |
| `worldPosition` | | Claim（`crs` 必填） |
| `confidence` | ✔ | 0–1 |
| `viewType` | ✔ | `single-view | multi-view` |
| `evidenceType` | ✔ | `single-view-ai | multi-view-ai | manual` |
| `reviewed` | ✔ | `{status: pending | accepted | rejected, by?, at?}` |

## 4. SceneObject（L4）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `id` | ✔ | 例 `obj:temple:incense-burner-1` |
| `kind` | ✔ | `building | building-part | street-furniture | vegetation | signage | vehicle | decoration` |
| `gisRef` | | `osm:way:727901180` 等 |
| `tileId` | ✔ | |
| `position` | ✔ | Claim<[E, N, H?]>（EPSG:3826） |
| `headingDeg` | ✔ | Claim |
| `sizeM` | ✔ | Claim<[w, h, d]> |
| `attributes` | | 例 `{roofType, storeys, colorPalette, openings}`，每項都是 Claim |
| `observationIds` | | 支持此物件的 L3 觀測 |
| `assetId` | | 指向 ReconstructionAsset，或沿用現有 model |
| `collision` | ✔ | `none | footprint | proxy-polygon | proxy-mesh` |
| `exclusionPolygon` | | 讓植栽與擺設避開 |
| `precision` | ✔ | `A | B | C` |
| `provenanceId` | ✔ | |

## 5. ReconstructionAsset（L5）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `assetId` | ✔ | 與 `manifest.models` 鍵一致 |
| `method` | ✔ | `procedural | photo-calibrated | photogrammetry | gaussian-splat | ai-image-to-3d | manual-model` |
| `files` | ✔ | `{glb, lod?: [{path, maxDistanceM, triangles}], textures?}` |
| `boundsM` | ✔ | [w, h, d] |
| `pivot`、`forward` | ✔ | 沿用 `bottom-center`、`+Z` |
| `triangles`、`bytes` | ✔ | 效能預算檢查 |
| `collisionProxy` | | `{kind: polygon | mesh, path}` |
| `aiEstimatedRegions` | | 例 `["back-facade", "roof-ridge-ornaments"]` |
| `styleProfileId` | ✔ | |
| `provenanceId` | ✔ | |
| `status` | ✔ | `draft | review | ready | rejected`（沿用 `isApprovedAsset`） |

## 6. BuildingOverride（擴充現有型別，L4→L6）

現有欄位全部保留：`assetId`、`appearancePath`、`headingDegrees`、`offsetMeters`、`scale`、`reference`、`license`。新增（皆為選用，舊資料不受影響）：

| 新欄位 | 說明 |
| --- | --- |
| `groupIds: string[]` | 此資產一併取代的其他 OSM way（街廓或廟群）；它們的程序外觀與殼體隱藏，碰撞由 `collision` 決定 |
| `scale3?: [x, y, z]` | 非等比縮放 |
| `collision?: 'footprint' | 'proxy-polygon' | 'proxy-mesh'` | 預設 `footprint`（與現況相同） |
| `collisionProxyPath?` | |
| `exclusionPolygon?: [E, N][]` | |
| `precision?: 'A' | 'B' | 'C'` | |
| `provenanceId?` | |

## 7. StreetSegment（L4）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `segmentId` | ✔ | **沿用現有道路分段 ID**（不新造），以保留進度 |
| `osmWayId` | ✔ | |
| `widthM` | | Claim（OSM 多為 `null`，可由正射影像描圖得到，證據為 `gis-traced`） |
| `surface` | | Claim（例 `paving_stones`） |
| `curb`、`gutter`、`arcade` | | Claim |
| `frontageObjects` | | SceneObject ID 清單 |
| `visualOnly` | ✔ | 永遠為 `true`：不改變行走與碰撞道路 |

## 8. SceneChunk（L6，選用）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `chunkId` | ✔ | 例 `3826-E186000-N2472000/c-600-500`（圖幅內 100 m 或 250 m 格） |
| `tileId` | ✔ | |
| `boundsLocal` | ✔ | [minE, minN, maxE, maxN] |
| `assets` | ✔ | assetId 清單 |
| `loadRadiusM`、`unloadRadiusM` | ✔ | 遲滯，避免來回載入 |
| `budget` | ✔ | `{triangles, bytes, drawCalls}` |

## 9. AssetProvenance

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `id` | ✔ | |
| `inputs` | ✔ | `[{kind: image | gis | model-output | manual, id, license}]` |
| `licenseChain` | ✔ | 輸出授權由輸入推導（例如任一輸入為 CC BY-SA → 輸出必須為 CC BY-SA） |
| `outputLicense` | ✔ | |
| `attribution` | ✔ | 顯示在網站署名頁的文字 |
| `tools` | ✔ | `[{name, version, license}]`；非商用授權工具會被上架閘門擋下 |
| `aiUsed` | ✔ | boolean |
| `aiFields` | | 哪些屬性或區域是 AI 推估 |
| `createdAt`、`createdBy` | ✔ | |
| `reviewedBy`、`reviewedAt` | | |

## 10. StyleProfile（離線）

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `id` | ✔ | 與 `artProfile.ts` 的 `id` 系列對應（例 `painted-coast-v1`） |
| `palette` | ✔ | 各材質色票範圍（HSL），取色後會被限制在範圍內 |
| `textureSet` | ✔ | 允許使用的手繪材質 ID |
| `simplification` | ✔ | `{minFeatureM, ornamentPolicy: keep | simplify | card}` |
| `generator` | | `{model, license, controlnet?, seed, promptTemplate, negativePrompt}`（只用於地標） |
| `bake` | | `{ao, curvature, outline}` |
| `version` | ✔ | |

## 11. 完整離線管線

```mermaid
flowchart TD
  A0["0 範圍設定\n選定 tile 與半徑、精度等級目標"] --> A1
  A1["1 取得影像\n使用者拍攝／CC／（Mapillary 驗證後）\n→ StreetImageRecord"] --> A2
  A2["2 隱私處理\n人臉、車牌模糊；拒收室內私人空間"] --> A3
  A3["3 相機姿態\nEXIF GPS → COLMAP SfM → 以足印角點／GCP 對位\n→ CameraPose"] --> A4
  A4["4 語意理解\nGrounding DINO → SAM 2 → DAv2 Small\n→ SemanticObservation（pending）"] --> A5
  A5["5 人工審核\n接受／拒絕觀測，改成 photo-checked"] --> A6
  A6["6 GIS 融合\n位置、方位依足印與道路；尺寸由足印錨定\n→ SceneObject、BuildingOverride、StreetSegment"] --> A7
  A7{"7 精度分流"}
  A7 -- C/B --> A8["8a 產生 appearance JSON\n（程序外觀參數）"]
  A7 -- A --> A9["8b 稠密重建 → Blender 減面、拓樸整理、風格化、烘焙 → GLB＋碰撞代理"]
  A8 --> A10
  A9 --> A10["9 上架閘門\nSchema 驗證、授權鏈、效能預算、AI 欄位標示"]
  A10 --> A11["10 寫入 manifest／overrides\n→ npm run scene:check → build"]
```

上架閘門規則（新增腳本，Phase 04B 實作）：

1. 每個 `ready` 資產都必須有 `provenanceId`，且 `licenseChain` 中**沒有** NC、未知授權或 `allowsAIProcessing: no` 的輸入。
2. `privacy.status` 不是 `blurred` 或 `cropped` 的影像，不得出現在任何資產輸入中。
3. 標記為 `ai-estimated` 的欄位必須維持原樣，並在署名頁標示「AI 推估」。
4. 三角面、檔案大小與 draw call 在預算內（地標建議單棟 LOD0 ≤ 60k 三角面、≤ 8 MB）【推估】。
