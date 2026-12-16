# Phase 04B 資料架構

機器可讀定義：`data-src/phase04/schemas/phase04.schema.json`（JSON Schema 2020-12 子集，共 16 個 `$defs`）。它以 Phase 04A 提案 `artifacts/phase04a/feasibility/phase04-schemas.schema.json` 為基礎，由 `node scripts/phase04/build-schema.mjs` 擴充產生，不要手改。

## 1. 資料夾

| 資料夾 | 型別 | 目前內容 |
|---|---|---|
| `images/` | StreetImageRecord | 空（README）。只收合法、已記錄授權的影像；Google Street View 一律不收 |
| `camera-poses/` | CameraPose | 空 |
| `observations/` | SemanticObservation | 空 |
| `scene-objects/` | SceneObject | 空 |
| `building-appearances/` | BuildingRecipeSet | `3826-E186000-N2472000.json`：試作區 35 棟 |
| `street-segments/` | StreetSegment | 空 |
| `reconstruction-assets/` | ReconstructionAsset | 空（尚無正式 GLB） |
| `provenance/` | AssetProvenance | `prov-phase04b-pilot-3826-E186000-N2472000.json` |
| `region-profiles/` | RegionProfile | `taiwan-subtropical-island-v1.json` |
| `style-profiles/` | StyleProfile | `painted-coast-v1.json` |
| `chunks/` | SceneChunk | 空（設計見 streaming-design） |
| `schemas/` | — | `phase04.schema.json` |
| `policy/` | — | `license-policy.json`（閘門規則） |
| `fixtures/` | Bundle | 閘門測試用：4 個合格、31 個不合格、11 個 GLB |

`validate.mjs` 依 `$type` 判斷型別，沒有 `$type` 時依資料夾判斷。`public/assets/phase04/` 是發佈副本，執行期只讀這裡。

## 2. 證據等級（每個欄位都要標示）

`gis`、`gis-traced`、`measured`、`photo-checked`、`ai-estimated`、`regional-template`、`data-inferred`、`manual`、`unknown`

- 欄位一律包成 `Claim`：`{value, evidence:{kind, reference?}, confidence?, note?}`。
- `measured` 和 `photo-checked` 必須附 `evidence.reference`。
- 有前一版資料時，`ai-estimated → measured/photo-checked/gis`、`regional-template → measured/photo-checked`、`data-inferred → measured` 都必須附新的 reference，否則閘門擋下（`evidence.auto-promoted`）。
- 列在 AssetProvenance `aiFields` 的欄位只能標 `ai-estimated`（`evidence.ai-promoted`）。

試作區 35 棟的統計：`gis` 35 欄（足跡）、`data-inferred` 55 欄、`regional-template` 541 欄。`ai-estimated` 和 `measured` 都是 0 欄。

## 3. 型別摘要

| 型別 | 用途 | Phase 04B 變更 |
|---|---|---|
| StreetImageRecord | 單張影像的來源、授權、隱私、GPS | 沿用 04A |
| CameraPose | 影像位姿（EPSG:3826 ＋ 方法） | 沿用 |
| SemanticObservation | 影像上的語意觀察（窗、招牌…），含模型和審查狀態 | 沿用 |
| SceneObject | 街道物件（路燈、機車…）位置 | 沿用 |
| ReconstructionAsset | GLB 資產：LOD、邊界、pivot、forward、三角形、位元組 | 新增 `lodClass`（landmark/building/prop），決定預算 |
| BuildingOverride | 個別建物用資產取代 | **重寫成與執行期一致**，見 §4 |
| StreetSegment | 視覺街段 | 沿用 |
| AssetProvenance | 授權鏈、工具、AI 欄位、審查 | inputs 新增 `privacy`、`allowsAIProcessing`；tools 新增 `outputTerms`、`weightsLicense`（工具授權和輸出條款分開） |
| StyleProfile | 繪畫風格 | 與 `painted-coast-v1` 實際欄位一致（shading、lod…） |
| **RegionProfile** | 地區文化／建築語彙 | 新增 |
| **BuildingRecipe** | 單棟的生成描述，所有欄位為 Claim | 新增 |
| **BuildingRecipeSet** | 一個圖塊（或試作範圍）的 recipe 集合，附 provenanceId | 新增 |
| SceneChunk | 串流單位 | 沿用，見 streaming-design |

## 4. BuildingOverride 擴充（`src/scene/environmentAssets.ts`）

舊欄位 `assetId`、`appearancePath`、`headingDegrees`、`offsetMeters`、`scale`、`reference`、`license` 的意義完全不變。新增欄位全部可選：

| 欄位 | 意義 | 執行期 |
|---|---|---|
| `groupIds` | 此資產同時代表的其他足跡 `osm:way:<id>` | 成員視覺隱藏、碰撞保留，不會重複顯示 |
| `exclusionPolygon` | 圖塊座標多邊形，中心點在內的足跡視為成員 | 同上 |
| `bearingDegrees` | **以正北為 0、順時針**的方位角 | 優先於舊的 `headingDegrees` |
| `scale3` | `[東, 上, 北]` 非等比縮放 | 優先於 `scale` |
| `collision` | `footprint`（預設，GIS 碰撞不變）／`proxy`（需 `collisionProxyPath`）／`none` | 本階段**只記錄、只解析，不改角色碰撞** |
| `collisionProxyPath` | 碰撞代理檔 | 同上 |
| `precision` | `{positionM, bearingDeg, method}` 對位精度和方法 | 記錄 |
| `provenanceId` | 指向 AssetProvenance | 記錄、閘門檢查 |

- 解析邏輯：`resolveBuildingOverrides()`，純函式。
  - 只有同時具備 `reference`、`assetId` 和已載入模型的 override 才生效，與既有規則相同。
  - 兩個群組搶同一棟時列為衝突，該棟保持顯示。
  - 擁有者不會被其他群組隱藏。
  - 未知 ID 只產生警告。
  - 結果與 key 順序無關。
- 舊 `headingDegrees` 維持原本的 Three.js 逆時針 yaw，不讓既有場景旋轉；新資料請用 `bearingDegrees`。
- 測試：`node scripts/phase04/test-overrides.mjs`，12/12 通過。另以 Node 的 esbuild 打包純模組測試，不需要瀏覽器。
- 座標維持 EPSG:3826 圖塊公尺。Three.js 映射 `x=東, y=高, z=−北`。
