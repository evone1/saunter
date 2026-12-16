# Phase 04B 產線架構：雙產線（地理重建 × 美術生成）

狀態標示：**已實作**＝本階段有程式與測試；**介面已定**＝有 schema／資料夾／驗證，尚無生產資料；**設計**＝只有文件。

## 1. 主策略

真實 GIS ＋ 三維地理資料 ＋ AI 輔助語意程序建模 ＋ 模組化美術資產 ＋ 選用的合法影像校正。

- 幾何「骨架」一律來自可授權資料：OSM ODbL 的足跡、道路和 POI，以及既有 DEM。
- 外觀先用「區域樣板」推定，每個欄位都帶證據等級。有合法影像或人工審查時才升級證據等級，絕不自動升級。
- AI 只在離線工具鏈裡出現，執行期不呼叫任何 AI 服務。

## 2. 兩條產線

```
              ┌──────────────── A. 地理重建產線（真實位置、尺寸、拓樸） ────────────────┐
OSM / DEM ──► 足跡・道路・POI ──► Structure（既有）──► BuildingRecipe 推定 ──► 證據標示
   (ODbL)         (03E 既有)          碰撞足跡不變          (recipe.ts, 純函式)      gis / data-inferred /
                                                                                     regional-template
合法影像（選用）──► StreetImageRecord ──► 隱私處理 ──► CameraPose ──► SemanticObservation ──► 人工審查 ──► 升級為 photo-checked
 (CC0/CC-BY/CC-BY-SA/自攝)   (介面已定)        (gate 擋 raw)      (介面已定)       (介面已定)

              ┌──────────────── B. 美術生成產線（地區風格，與地點解耦） ────────────────┐
RegionProfile（文化／建築語彙） ─┐
StyleProfile（繪畫風格／著色） ──┼──► 模組化程序建模 kit.ts / building.ts / temple.ts ──► 每材質合批 Mesh
BuildingRecipe（每棟的值） ──────┘        （可決定性 seed）                              （執行期 dev flag）
                                     └──► 離線 AI 介面（貼圖／裝飾卡）──► Asset Gate ──► ReconstructionAsset (GLB)
                                          （設計＋規格，未下載模型）     （已實作，36 項測試）
```

兩條產線在 **BuildingRecipe** 交會。A 提供「這棟在哪、多大、朝哪、是什麼」，B 提供「它應該長什麼樣」。每個值各自標明來源。

## 3. 模組與檔案

| 層 | 檔案 | 狀態 |
|---|---|---|
| 型別 | `src/scene/phase04b/types.ts` | 已實作 |
| 決定性亂數 | `src/scene/phase04b/seed.ts`（FNV-1a ＋ mulberry32，以 `osm:way:ID` 為 key） | 已實作 |
| 推定（純函式，Node 可測） | `src/scene/phase04b/recipe.ts` | 已實作 |
| 幾何 kit（合批、手繪感頂點色、世界公尺 UV） | `src/scene/phase04b/kit.ts` | 已實作 |
| 街屋／棚架模組 | `src/scene/phase04b/building.ts` | 已實作 |
| 閩南廟宇樣板 | `src/scene/phase04b/temple.ts` | 已實作 |
| 執行期接線（feature flag） | `src/scene/phase04b/index.ts`、`islandScene.ts`、`architecture.ts` 的 `phase04b` 參數 | 已實作 |
| BuildingOverride 群組／碰撞解析 | `src/scene/buildingOverrides.ts` | 已實作，12 項測試 |
| Schema | `data-src/phase04/schemas/phase04.schema.json`（由 `scripts/phase04/build-schema.mjs` 產生） | 已實作 |
| 驗證與上架閘門 | `scripts/phase04/validate.mjs`、`data-src/phase04/policy/license-policy.json` | 已實作 |
| 閘門測試 | `scripts/phase04/make-fixtures.mjs`、`scripts/phase04/test-gate.mjs` | 已實作，36/36 |
| 試作資料匯出與發佈 | `scripts/phase04b/export-recipes.mjs`（驗證失敗就不發佈） | 已實作 |
| 擷圖、除錯圖、效能 | `scripts/phase04b/capture.mjs`、`debug-maps.py`、`benchmark.mjs`、`sheet.py` | 已實作 |
| 離線 AI 介面 | 見 `phase-04b-temple-pilot.md` §6 | 設計 |
| SceneChunk 串流 | 見 `phase-04b-streaming-design.md` | 設計 |

## 4. 執行期開關（不影響正式版）

- `?phase04b=pilot`：只取代城隍廟中心半徑 100 m 內的建築，用 `phase04b-radius=` 調整。
- `?phase04b=tile`：取代整個圖塊的建築。只供測試，尚未驗收。
- `&phase04b-fresh=1`：忽略已發佈的 recipe，重新推定。
- 參數由 `dev` URLSearchParams 讀取，正式建置時為空，所以 flag 無作用。依規定**不把未驗收的生成器換進全部正式場景**。

## 5. 不變條件

- 角色碰撞仍使用 GIS 足跡多邊形，collider 先於 Phase 04B 分支建立。騎樓、屋簷、拜亭都只是視覺。
- 道路 ID、建物 ID（`osm:way:<id>`）、EPSG:3826 圖塊座標、221 個 POI 都不變動。
- 未開 flag 時 `architecture.ts` 的行為和備份版本相同。新增參數為可選，override 解析在空 manifest 下沒有任何效果（有測試）。
