# Phase 04D-1／04D-2：StreetBlockRecipe 與 Schema 提案

**目的**：讓地表、建築、植栽與街道物件共同描述同一個街區，而不是各自獨立隨機生成。Recipe 只放**引用與主張**，不複製任何來源幾何：
- 建物與道路以 OSM ID 引用；
- 地表以檔案路徑加 sha256 引用；
- 數值參數放在區域規則檔。

換城市時，只需要換 RegionProfile 與區域規則檔，不必改程式。

**狀態：提案。** 介面契約要先和 Codex 確認（見 [Codex 介面契約](phase-04d-codex-contract.md)），才能進入執行期整合。`data-src/phase04/schemas/phase04.schema.json` 與 `scripts/phase04/validate.mjs` 這一輪都沒有修改。

| 檔案 | 用途 |
|---|---|
| `data-src/phase04d/schemas/street-block.schema.json` | 新的 `$defs`：`StreetBlockRecipe`、`StreetBlockSurfaceLayer`、`StreetBlockRegionRules`，以及子型別。`Evidence`／`Claim` 沿用 phase04 schema |
| `data-src/phase04d/pilot/baisha-pilot-01.street-block.json` | 示範區實例（候選） |
| `data-src/phase04d/region-rules/*.street-block.json` | 區域規則：小琉球，以及作為對照的西岸漁村 |
| `scripts/phase04d/street_block.py` | 由語意圖層、Phase 04B recipe、RegionProfile 產生實例 |
| `scripts/phase04d/validate-street-block.mjs` | Schema 檢查加 Gate B1–B8；`--self-test` 包含 12 個正負例 |

## 1. 結構

```
StreetBlockRecipe
├─ blockId, label, status (candidate|approved|retired)
├─ regionProfileId, styleProfileId          → data-src/phase04/region-profiles/, style-profiles/
├─ crs = EPSG:3826, boundsEPSG3826, contextMarginM, tileIds[]
├─ seed {algorithm: fnv1a32, input: blockId, value}
├─ sources[]  {id, kind, license, attribution, url, snapshot}
├─ surface    {layer, raster, features}: 各為 {path, sha256} → StreetBlockSurfaceLayer
├─ buildings[] {featureId, role, recipe{set,id}, frontEdge(Claim), frontageZones[], modules[], dataIssues[]}
├─ streets[]  {osmWayId, highway, name, widthM(Claim), edge{curb, shoulderM, drain}(Claim)}
├─ props[]    {slot, anchor, anchorKey, assetSlot, placement{mode, spacingM|density, clearanceM, avoid[]}, evidence}
├─ vegetation[] {id, kind, anchor{surfaceClass, featureIds[]}, speciesSlot, density, evidence}
├─ landmarks[] {featureId, forecourtClass, moduleSet, note}
├─ policy     {mappedIsImmutable, templatesReplaceable, noNewGeography, realityLabel}
└─ openQuestions[]
```

`StreetBlockSurfaceLayer` 的內容見 [語意圖層](phase-04d-pilot-semantics.md)：
- `classes`、`sources`：每個來源都對應到 phase04 的 `Evidence`；
- `rules`：key、class、source、基準信心值、參數；
- `features`；
- `lines`：路緣、排水溝、候選圍牆；
- `frontages`；
- `provenance`；
- `stats`。

`StreetBlockRegionRules` 建議成為 RegionProfile 的選用段落 `streetBlock`，內容有：
- `surfaceRules`：每條規則的參數與基準信心值；
- `frontage`、`edge`；
- `landmarkTypologies`；
- `surveyCodeMap`：調查代碼對應語意類別。

## 2. 設計原則

1. **不寫死小琉球**：
   - 物件槽 `assetSlot` 必須是 `RegionProfile.streetFurniture[].where` 的鍵；
   - 植栽種類 `speciesSlot` 必須是 `RegionProfile.vegetation` 的鍵；
   - Recipe 不直接寫模型檔名。
   - 驗證：同一支產生腳本改用 `taiwan-west-coast-fishing-village-v1` 的規則檔重跑，結果是：
     - 前庭 273 → 557 m²；
     - 建物周邊 426 → 668 m²；
     - 路肩 168 → 89 m²；
     - 機車停放帶 18 → 0 m²；
     - 程式碼不變。
2. **不依建物 ID 寫規則**：
   - Gate B5 檢查規則參數，不得出現 7 位以上數字或 `osm:way:` 這類 ID；
   - 6 位數的調查分類代碼屬於類別，不是 ID，允許出現。
3. **真實與推估分開**：
   - `policy.mappedIsImmutable = true`；
   - 區域樣板必須 `replaceable: true` 且信心值 ≤ 0.5（Gate B4）；
   - 整份資料不允許出現 `measured`、`photo-checked`；
   - 有 `official-survey` 或 `manual-annotation` 的資料時，必須有對應的 source。
4. **可重現**：
   - 種子為 `fnv1a32(blockId)`，和 Codex 混合模組方案的 FNV-1a 選款一致；
   - 物件放置不得使用 `Math.random`、載入順序或攝影機距離。
5. **可追溯**：
   - surface 三個檔案都帶 sha256，檔案變動後 Gate B2 會擋下；
   - 每個 source 的授權都必須在 `license-policy.json` 的允許清單內（Gate B7）。

## 3. 示範區實例摘要

`baisha-pilot-01.street-block.json`：

- **建物 18 棟**：
  - 1 棟 landmark（城隍廟，`temple-v1` 模組組）；
  - 17 棟 frontage；
  - 4 棟有 `dataIssues`（公廁用途不符、6.2 m² 足跡、2 棟疑似合併的大足跡）。
  - 每棟都引用 Phase 04B recipe，並列出臨街分區：
    - 騎樓深度取自 recipe（regional-template）；
    - 前庭、機車停放帶、盆栽帶取自語意圖層，附信心值與要素 ID。
- **道路 12 條**：
  - 寬度標為 `data-inferred`，因為 OSM 沒有 `width` 或 `lanes`；
  - 車道帶有路緣、路肩 0.58 m、排水溝 0.18 m 的主張。
- **物件槽 3 個**，都來自 RegionProfile：
  - `frontage-parking`：機車，密度 0.35，錨在機車停放帶；
  - `road-edge`：路燈，間距 28 m，錨在路緣線；
  - `doorway`：盆栽，密度 0.25，錨在盆栽帶。
- **植栽組 4 個**：
  - OSM 植被 → tree（gis）；
  - 調查林地 → shrub（gis）；
  - 盆栽帶 → groundcover（regional-template）；
  - 空置地 → groundcover（gis）。
- `contextMarginM: 20`：建議的背景範圍，用來呈現廟前空間（U-09）。

驗證結果：`node scripts/phase04d/validate-street-block.mjs` 為 OK；`--self-test` 為 12/12。負例涵蓋：
- 未知建物、未知道路；
- 實測證據；
- 樣板信心過高；
- OSM 要素被標為可替換；
- 規則含 ID；
- 未知物件槽；
- 不允許的授權；
- 範圍超出圖幅；
- 錯誤 CRS；
- 檔案雜湊不符。

## 4. 生成順序（給執行期）

1. **地表**：用語意圖層的遮罩混合材質。未知地表使用 StyleProfile 的中性底色，不得畫成草。
2. **路緣、排水溝**：用線要素做成程序幾何，不增加碰撞。
3. **建物**：依 Phase 04B recipe 生成。臨街分區決定騎樓、前庭鋪面與門前物件可以放的範圍。
4. **植栽**：依植栽組，在錨定的地表要素內放置，避開門與道路。
5. **街道物件**：依物件槽放置，使用區塊種子；`avoid` 列出的位置不放。
6. **地標**：使用模組組（見 [Blender 模組規格](phase-04d-blender-modules.md)），碰撞仍是 OSM 足跡。

每一步失敗或缺少資產時，都退回現行的程序化結果，不阻擋載入。

## 5. 併入正式 schema 的條件

1. Codex 確認契約 C1–C6。
2. `$defs` 原樣移入 `phase04.schema.json`，只新增、不修改既有定義。`validate.mjs` 的 `FOLDER_TYPES` 新增 `street-blocks: StreetBlockRecipe`。
3. 把 B1–B8 移入 `validate.mjs`，並新增 fixtures（valid／invalid），`test-gate.mjs` 加入對應案例。
4. 狀態由 `candidate` 改為 `approved`，需要使用者確認示範區的畫面驗收（04D 美術驗收 D1–D8）。

## 6. 04D-2 增補

**Context Recipe**：`data-src/phase04d/context/baisha-pilot-01.context.street-block.json`
- `areaRole: context`；`extends` 以 sha256 引用 Core Recipe；`areaSet`、`moduleCatalog` 也以 sha256 引用。
- 只列 Core Recipe 沒有的建物與街道：建物 12 棟、街道 9 條，不重複（Gate B9.disjoint）。
- 足跡內**沒有 Phase 04B recipe** 的 8 棟另列在 `unrecipedBuildings`，附資料問題說明，不給模組，也不假裝有 recipe。
- 廟前頂棚 `1211555070` 依 recipe 的 `roof: temple-canopy` 歸為 `landmark-annex`，套用柱珠、柱頭與斗拱。這條規則依屋頂類型判斷，不依 ID。
- 模組欄位使用目錄的正式 ID。Core Recipe 保留 04D-1 的通用名稱，由目錄 `aliases` 對應。
- 物件槽新增 `module-pool:frontage-life`（前庭生活物件）與 `module-pool:temple-forecourt`（頂棚下）。

**地區規則檔的 `modulePools`**：
- 每個模組池列出模組與權重。`allowTags` 決定帶文化標籤（例如 `custom:folk-religion-han`）的模組能否使用。
- 兩個地區檔的模組池不同，證明地方特色是資料。

**Schema 增補**（`data-src/phase04d/schemas/street-block.schema.json`，只新增，不改既有欄位）：
- `StreetBlockAreaSet`、`StreetBlockArea`
- `SurfaceSemanticsTile`、`EncodedFileRef`
- `AuxiliaryLandCover`
- `StreetModuleCatalog`、`StreetModule`
- `StreetBlockRecipe`：新增 `areaRole`、`extends`、`areaSet`、`moduleCatalog`、`unrecipedBuildings`；`blockId` 允許 `/core`、`/context` 字尾
- `StreetBlockRegionRules.modulePools`；`BlockBuildingRef.role` 增加 `landmark-annex`

**Gate**（`validate-street-block.mjs`）：
- 新增 B9 範圍、B10 SurfaceSemanticsTile、B11 輔助土地覆蓋、B12 模組目錄 schema；
- B6 接受 `module-pool:` 物件槽；
- 自測共 33 項：原 12 項、04D-2 的 10 項，加上 11 個 fixture。
