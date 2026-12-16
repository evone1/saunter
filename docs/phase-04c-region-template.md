# Phase 04C-C 第二地區樣板（RegionProfile 擴充）

日期 2026-12-16。作者 Claude Code。分支 `claude/phase04c`。

## 結論

第二個 RegionProfile：`taiwan-west-coast-fishing-village-v1`（台灣本島西南沿海漁村，區域樣板草稿）。
- 用同一個生成器、同一個 StyleProfile（`painted-coast-v1`）就能產生合理的 BuildingRecipe。
- 地區差異全部寫在 JSON，泛用程式碼沒有加入任何地區分支。

**這不是真實地區重建**：
- 沒有合法的第二地區 GIS 可用，所以驗證使用標記為 synthetic 的合成村落。
- 新樣板只放在 `data-src/`，**沒有**發佈到 `public/assets`，正式網站完全不受影響。

## 1. 交付內容

| 項目 | 檔案 |
|---|---|
| 第二地區樣板 | `data-src/phase04/region-profiles/taiwan-west-coast-fishing-village-v1.json`（`status: template-draft`、`publication: data-src-only`） |
| 合成 GIS | `scripts/phase04c/make-synthetic-village.mjs` → `data-src/phase04/fixtures/region-c/synthetic-fishing-village.json`（69 棟、9 POI、6 條道路，`synthetic: true`，不帶地理座標） |
| 離線執行器 | `scripts/phase04c/region-harness.mjs`：以 esbuild 打包**正式的** `recipe.ts`，依 `structure.ts`／`phase04b/index.ts` 的方式準備輸入 |
| 行為測試 | `scripts/phase04c/test-region.mjs`（27 項） |
| 閘門 | `validate.mjs` 新增 `gateRegionProfile` 與 `evidence.synthetic-in-dataset`；`make-region-fixtures.mjs` 產生 1 valid、6 invalid fixture |
| 預覽與數據 | `artifacts/phase04c/04c-c/{synthetic-massing.jpg, synthetic-typology-map.jpg, summary.json, synthetic-recipes.json}` |

## 2. 為了讓生成器不依賴特定地區所做的修改（Claude 擁有的規則層）

| 位置 | 原本 | 修改後 |
|---|---|---|
| `recipe.ts` 證據來源 | 寫死 `osm-2026-12-09`。合成或其他來源的資料也會被標成這份 OSM | `RecipeContext.source?`，預設 `OSM_SOURCE`。合成資料每個推得欄位都標 `synthetic` |
| `recipe.ts` 要素 ID | 寫死 `osm:way:` | 由 source 的 namespace 決定（`synthetic:way:`）；預設不變，所以 seed 也不變 |
| `recipe.ts` 無規則命中 | 寫死退回 `'bungalow'`；新地區若沒有這個類型就會崩潰 | 退回該地區的 catch-all 規則；類型未定義時拋出明確錯誤。閘門要求每個地區都有 catch-all |
| `recipe.ts` 廟宇色盤 | 判斷 `typologyId==='temple'`（依賴類型命名） | 判斷 `spec.module==='temple'` |
| `types.ts`、schema | 無 synthetic 證據類型 | `EvidenceKind` 加入 `synthetic`；`footprint` 可為 `synthetic`；`geographicFeatureId` 允許 `synthetic:way:<n>` |

**正式資料零變化**：
- 11 個圖幅、1,919 棟，用修改前的 `recipe.ts`（11b4303）與修改後的版本分別產生，結果逐位元組相同。
- `GENERATOR_ID` 不變，已發佈的 pilot recipe set 仍然有效。
- 離線執行器重現瀏覽器匯出的 pilot set：35/35 完全相同。

## 3. 地區差異都寫在樣板中

| 面向 | 台灣亞熱帶離島（既有） | 西南沿海漁村（新） |
|---|---|---|
| 類型 | 街屋、店住、民宿、獨棟、平房、大型量體、鐵皮棚、開放棚、廟宇 | 增加：**紅磚合院**（1 層、筒瓦雙坡、紅磚）、**漁具倉庫**（含 boathouse 標籤）、**漁港棚架**（魚市場、蚵棚、廟埕棚）、**公共建築** |
| 樓層與量體 | 街屋 2–4 層 | 透天厝 2–4 層，**頂樓鐵皮加蓋**權重提高（flat-addition 5:5） |
| 屋頂 | 平頂為主，少量瓦頂 | 平頂與加蓋各半；倉庫為金屬雙坡或單坡 |
| 立面 | 灰泥與磁磚各半，騎樓機率 0.55 | 磁磚為主（4:2），騎樓 0.3；鐵窗 0.7；車庫捲門權重高 |
| 色盤 | 暖白灰泥、亮色雨遮 | 灰白、淡米色系牆面；**藍色鐵皮屋頂**權重高；不鏽鋼水塔 |
| 植栽 | island-tree、coastal-shrub、sorrel、palm | casuarina-windbreak（防風林）、coastal-shrub、beach-morning-glory；不使用 palm |
| 街道家具 | 機車、路燈、盆栽 | 增加 fish-crate-stack、net-drying-rack、float-buoy-pile（標記 `needs-asset`，尚無資產） |
| 廟宇 | 閩南式區域樣板 | 同樣是區域樣板，台基與牆高略高；**不代表任何特定廟宇** |

- 所有規則都是 `regional-template`，依一般性區域建築知識整理。
- 未實地調查、未使用照片或街景，信心程度屬於草稿。實際用於某個真實地點前，需要以合法資料（地方 GIS、授權照片）逐項校正。

## 4. 驗證結果（`test-region.mjs` 27/27）

### 4.1 同一份合成 GIS，不同 RegionProfile

69 棟中有 20 棟換了類型；兩個樣板的種子與 StyleProfile 都相同。

| 類型 | 離島樣板 | 漁村樣板 |
|---|---|---|
| street-house（連棟） | 35 | 35 |
| detached-house | 13 | 8 |
| metal-shed／fishery-shed | 11 | 12 |
| brick-courtyard | — | 4 |
| open-shelter／harbor-shelter | 3 | 3 |
| shophouse／guesthouse／temple | 4／1／1 | 4／1／1 |
| large-block／civic-block | 1 | 1 |
| 平均樓層 | 2.39 | 2.25 |
| 頂樓加蓋比例 | 0.246 | 0.333 |

逐項規則檢查全部通過：

| 輸入 | 結果 |
|---|---|
| 碼頭倉庫、棚屋、boathouse | 漁具倉庫 |
| 魚市場、蚵棚、廟埕棚 | 漁港棚架；含廟宇節點的棚架改用廟宇棚頂 |
| 廟宇 | 廟宇模組、比例與廟宇色盤 |
| 共用牆的連棟 | 街屋 |
| 含 shop／restaurant POI | 店住 |
| 含 guest_house POI | 民宿 |
| U、L 形住宅 | 紅磚合院（1 層、瓦頂、紅磚） |
| 120 m² 獨立住宅 | 獨棟 |
| 學校 | 公共建築 |
| 小於 34 m² | 鐵皮工寮 |
| `levels` 標籤 | 優先採用，證據仍標 synthetic |

在離島樣板下，boathouse 不在它的棚屋標籤清單中，所以被判成獨棟住宅。這正說明類型判斷依賴各地區自己的規則，而不是泛用程式碼。

### 4.2 不同 GIS 輸入

- 漁村樣板套用到 11 個正式圖幅的 1,919 棟時，沒有錯誤，每棟都得到已定義的類型（純穩健性測試，**不代表小琉球適用此樣板**）。
- OSM 建物多數只有 `building=yes`，所以紅磚合院在真實資料中不會被選中；差異主要出現在加蓋比例（0.182 → 0.319）、倉庫與棚架的命名，以及色盤。
- 合成 GIS 的標籤較豐富，所以差異較明顯。也就是說，類型判斷的品質受 GIS 標籤完整度限制。

### 4.3 證據標示

- 合成資料產生的 recipe：ID 都是 `synthetic:way:`，所有推得欄位標 `synthetic`，**沒有任何欄位**出現 `gis`、`data-inferred` 或 `osm-2026-12-09`。
- 閘門會阻擋含 synthetic 證據的 recipe set 進入資料集（`evidence.synthetic-in-dataset`）。

### 4.4 StyleProfile 共用

- 漁村牆面色（wall、tileWall 共 10 色）都在 `painted-coast-v1` 的 `wallLightness` [0.84, 0.95] 與 `maxSaturation` 0.42 之內。
- 每個顏色都只來自該 recipe 所屬地區的色盤。

## 5. 預覽

- `artifacts/phase04c/04c-c/synthetic-massing.jpg`：同一個合成村落，左為離島樣板、右為漁村樣板，用示意量體呈現樓層、屋頂、加蓋、水塔與色盤。
- `artifacts/phase04c/04c-c/synthetic-typology-map.jpg`：平面圖，以顏色標示類型、數字標示樓層。
- 兩張圖都是依 recipe 畫的示意圖，**不是**執行期渲染畫面，圖上也標明「合成測試資料、非真實地點」。

## 6. 已知限制與後續

1. **騎樓規則幾乎不會觸發**：`recipe.ts` 要求足跡短邊大於騎樓深度加 4 m，寬 4–5 m 的連棟透天因此永遠不會有騎樓（正式資料只有 2.9%，合成資料 0%）。改動會使正式 recipe 改變，所以本階段只記錄，不修改，留待 04D 或使用者決定。
2. 新增的街道家具與植栽（`needs-asset`）沒有資產，執行期也還不會讀取這兩個欄位。
3. 樣板是草稿，屬於區域常識整理，沒有逐欄位的外部證據。用於真實地點前需要合法資料校正，並把相應欄位升級為有 reference 的證據。
4. 如果要在瀏覽器檢視第二地區，需要發佈 profile 並提供開發專用的 query 參數（`loadPhase04bProfiles` 已支援 `regionId`）。這會動到共用的載入流程，**本階段不做**。

## 7. 重產與測試

```
node scripts/phase04c/make-synthetic-village.mjs    # 合成村落（make-fixtures.mjs 也會呼叫）
node scripts/phase04/make-fixtures.mjs              # 全部 fixture（既有 fixture 位元組不變）
node scripts/phase04c/test-region.mjs               # 27 項；同時寫 artifacts/phase04c/04c-c/*.json
python scripts/phase04c/region_preview.py           # 兩張預覽圖
node scripts/phase04/test-gate.mjs                  # 66 項
```
