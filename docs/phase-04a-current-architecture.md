# Phase 04A-1：現有架構盤點與整合點

盤點日期：2026-12-16。範圍：只讀程式與資料，未修改任何正式程式、資料或建置。
證據標記：**【實測】** 實際讀碼／執行確認；**【官方】** 官方文件確認；**【推估】** 技術推估；**【未驗證】** 尚未驗證。

## 1. 接手狀態（不覆蓋，只記錄）

| 項目 | 狀態 | 證據 |
| --- | --- | --- |
| Phase 03E-4C 海面 | `docs/phase-03e4c-progress.md` 最後一筆為 18 組實走效能 JSON 已保存，文件寫「正式截圖與 18 筆效能後續由 session 98383 接續」。未見最終結論段，視為「效能資料已存、總結未寫」。本次不碰。 | 【實測】 |
| UI 整合優化 | 已完成並記錄於 `docs/ui-refinement-progress.md`。 | 【實測】 |
| 殘留程序 | 一個 `vite`（PID 14096）及多組 headless Chrome（user-data-dir 為 `%TEMP%/saunter-*`，含 swiftshader 與 d3d11 兩類），非本次啟動，未處理。 | 【實測】 |
| 版本控制 | 專案無 Git。本次只新增檔案：`docs/phase-04a-*.md`（10 份新文件）、`artifacts/phase04a/feasibility/`、`experiments/phase04a/`；`docs/phase-04a-progress.md` 只在檔尾追加章節。 | 【實測】 |

## 2. 現有分層（與 Phase 04 新架構相關部分）

```mermaid
flowchart LR
  OSM["OSM 快照 2026-12-09\n(liuqiu-osm.json)"] --> GEN["scripts/generate-scene-catalog.mjs\nbuild-liuqiu-scene-data.mjs"]
  DEM["AWS Terrarium DEM"] --> GEN
  GEN --> CAT["liu-qiu.catalog.json\n11 個 1 km 圖幅 (EPSG:3826)"]
  GEN --> TILE["圖幅 JSON: land/roads/buildings/places/landcover/terrain"]
  ENV["environment/manifest.json\nmodels / buildingOverrides / regionPlacements"] --> IS
  APP["appearances/*.json\n逐棟逐立面 + evidence"] --> IS
  CAT --> IS["islandScene.ts 組裝"]
  TILE --> ST["structure.ts\n道路、足印、碰撞輪廓"] --> IS
  IS --> AR["architecture.ts / buildingFacades.ts\n程序立面或整棟 GLB"]
  IS --> LS["landscape / vegetation / ocean"]
  IS --> SC["SceneCanvas.vue\n碰撞 (足印多邊形+地形)、POI、道路進度"]
```

| 模組 | 檔案 | 現況 | 證據 |
| --- | --- | --- | --- |
| 座標 | `scripts/project-twd97.mjs`、圖幅 `sceneOrigin` | TWD97 TM2 (EPSG:3826)，圖幅內座標為相對原點的公尺；Three.js 中 `x=東`、`z=-北`、`y=高`。 | 【實測】 |
| 圖幅 | `liu-qiu.catalog.json` | 11 格、每格 1 km；城隍廟位於 `3826-E186000-N2472000`，局部座標 (632.2, 600.7)。 | 【實測】 |
| 建築資料 | 圖幅 `buildings[]` | `osmId`、`building`、`heightM`、`levels`、`roof`、`material`、`geometry`（多邊形）。城隍廟周邊 100 m 35 棟，**0 棟有高度或樓層**。 | 【實測】 `artifacts/phase04a/feasibility/temple-osm-context.json` |
| 外觀描述 | `buildingAppearance.ts`、`docs/building-appearance.schema.json` | 逐立面開口、配件、屋頂；每欄 `{value,evidence}`，證據類別 `gis / photo-checked / measured / data-inferred / regional-template / unknown`，照片與實測必填 `reference`。 | 【實測】 |
| 建築覆寫 | `environmentAssets.ts` `BuildingOverride` | `assetId`、`appearancePath`、`headingDegrees`、`offsetMeters[東,北,高]`、`scale`（等比）、`reference`、`license`。 | 【實測】 |
| 整棟替換 | `architecture.ts` L91–115 | 有 `reference` 且 `assetId` 已載入時：GLB 以底部中心對齊足印中心，套用偏移、方位、等比縮放；同時保留簡化殼體作遠景。**碰撞仍用 OSM 足印殼體**。 | 【實測】 |
| 擺設 | `ScenePlacement`、manifest `regionPlacements[tileId]` | `sourceId`、`assetId`、`provenance (gis/inferred/decoration)`、`position`（局部或 `coordinates:'projected'`）、`heading`（弧度）、`height`（省略則貼地）、`referenceId`；會做道路與建築淨空檢查。 | 【實測】 |
| 模型登錄 | `manifest.models`（26 筆） | `path`、`category`、`nominalHeightMeters`、`forward:+Z`、`pivot:bottom-center`、`collision`（目前皆 `none`）、`lod.visibleDistanceMeters`、`status/source/license/fallback`；`isApprovedAsset` 要求 `status=ready` 且有來源與授權。 | 【實測】 |
| 碰撞 | `SceneCanvas.vue` L506 起 | 行走碰撞＝地形高度＋道路地面＋**建築足印 2D 多邊形**（`structure.buildings[].collision`）；附件與街道物件不參與碰撞。 | 【實測】 |
| 分區 | `architecture.ts`、`assetAttachments.ts` | 細節按 80 m／64 m 分桶實例化並近景裁切；**沒有圖幅內串流**，一次載入整格，相鄰格只有低細節地形預覽。 | 【實測】 |
| 美術設定 | `artProfile.ts` `painted-coast-v1` | 光照、色調、牆面材質序列、植栽種類、可見距離、霧；可作為 StyleProfile 的執行期部分。 | 【實測】 |
| POI／進度 | `liuqiu-pois.json`（221 筆，OSM ID）、道路 segment ID | 以 OSM ID 及道路分段 ID 為鍵；與建築外觀無耦合。 | 【實測】 |

## 3. 整合問題逐項回答

| 問題 | 答案 | 證據 |
| --- | --- | --- |
| 專用 GLB 能否取代某棟 OSM 建築？ | **可以，已實作。** 在 `buildingOverrides["osm:way:<id>"]` 設 `assetId`＋`reference`，並在 `models` 登錄 GLB。近景顯示 GLB、遠景回到簡化殼體。目前 manifest 尚無任何覆寫（`buildingOverrides` 為空）。 | 【實測】 |
| 能否依世界座標放置物件？ | **可以。** `placements` 支援 `coordinates:'projected'`（EPSG:3826 絕對座標）；也可用圖幅局部座標。WGS84 經緯度需在離線階段先投影。 | 【實測】 |
| 旋轉、縮放、高度？ | 方位：建築用度、擺設用弧度（兩者單位不一致，新 schema 須統一）。縮放：**只有等比** `scale`。高度：擺設可省略以貼地，建築覆寫以 `offsetMeters[2]` 相對足印底高。 | 【實測】 |
| 碰撞代理？ | **不足。** 建築碰撞永遠是 OSM 足印殼體；GLB 的 `collision` 欄位目前只是描述字串，執行期未讀取。若重建結果的外形（騎樓、廟埕、牌樓）與足印不同，需新增「碰撞代理 GLB 或多邊形」欄位。 | 【實測】 |
| 一個模型對應多棟建築或一個街廓？ | **未支援。** 覆寫是一對一（一個 OSM way）。整個街廓模型需要「群組覆寫」：一個資產對應多個 OSM ID，其餘 ID 的程序外觀與殼體要隱藏，但碰撞要保留或由代理取代。 | 【實測】＋【推估】 |
| 依圖幅載入與卸載？ | **只在整格層級。** 進入格子時整格組裝，切換時 `dispose()`；GLB 由 `models.load(ids)` 依需要載入。圖幅內沒有更細的串流，1 km 格加上少量逐棟 GLB 可承受；若改為大面積重建網格或 3DGS，就需要新增 SceneChunk 層（建議 100–250 m）。 | 【實測】＋【推估】 |
| 程序生成與重建資產如何避免重疊？ | 整棟替換時程序立面會被 `continue` 跳過（不重疊）；但植栽、街道配件、電線的淨空檢查只看 OSM 足印與道路，**不知道 GLB 的實際外形**。需要重建資產提供「排除多邊形」，並在植栽／擺設規劃前登錄。 | 【實測】＋【推估】 |
| 能否保留道路、POI 與進度？ | **可以。** 道路、POI、探索進度都以 OSM ID 及道路分段 ID 為鍵，與外觀層分開；只要新系統不改 GIS 層，就不受影響。若重建結果顯示道路邊界需修正，應另立 `StreetSegment` 視覺覆寫，不改原道路 ID。 | 【實測】 |

## 4. 可直接沿用的模組

- 投影、圖幅、Catalog 與 manifest 結構（`geography.ts`、`project-twd97.mjs`）。
- `BuildingOverride`＋`architecture.ts` 的整棟替換流程（近景 GLB／遠景殼體）。
- `buildingAppearance` 的逐欄證據模型（直接對應「AI 推估不得標為實測」的需求）。
- `ScenePlacement`（含 provenance、referenceId、投影座標）。
- `isApprovedAsset` 的上架閘門（status、source、license）。
- `artProfile.ts` 作為執行期風格設定；Blender 背景模式產製管線（`build-coastal-props.py`、`build-island-props.py`）與 `pack-scene-asset.mjs`。

## 5. 必須新增或擴充

1. `BuildingOverride` 擴充：`collisionProxy`、`exclusionPolygon`、`groupIds`（街廓群組）、非等比 `scale[3]`、統一的方位單位，以及指向 `AssetProvenance` 的 ID。
2. 執行期讀取模型的 `collision` 設定（`none | footprint | proxy-mesh | proxy-polygon`）。
3. 圖幅內 SceneChunk（只在大面積網格或 3DGS 時需要）。
4. 離線資料夾：`data-src/phase04/`（影像紀錄、相機姿態、觀測、物件）及其 JSON Schema，與執行期 `public/assets` 分離。
5. 上架閘門擴充：檢查 `AssetProvenance.licenseChain` 完整，並檢查證據等級為 `ai-estimated` 的欄位不會被標為 `measured`。
