# Saunter 系統架構

> 以 2026-12-16 的程式為準。更細的盤點見 `docs/phase-04a-current-architecture.md`（含行號與證據），Phase 04B 產線見 `docs/phase-04b-pipeline-architecture.md`。模組擁有者見 `docs/AI_COLLABORATION.md` §2。

## 1. 分層與資料流

```mermaid
flowchart LR
  OSM["OSM 2026-12-09 (ODbL)\nsrc/data/geography/liuqiu-osm.json"] --> GEN["scripts/generate-scene-catalog.mjs\nbuild-liuqiu-scene-data.mjs / sample-liuqiu-dem.mjs"]
  DEM["AWS Terrain Tiles DEM"] --> GEN
  GEN --> CAT["public/assets/scenes/liu-qiu.catalog.json\n11 圖塊 (EPSG:3826, 1 km)"]
  GEN --> TILE["public/assets/scenes/liu-qiu/<tile>.json\nland / roads / buildings / places / landcover / terrain"]
  ENV["public/assets/environment/manifest.json\nmaterials / models / buildingOverrides / atlases"] --> IS
  P04["public/assets/phase04/\nRegionProfile / StyleProfile / recipe sets"] -. "?phase04b=" .-> IS
  CAT --> IS["src/scene/islandScene.ts\n圖塊組裝"]
  TILE --> ST["structure.ts\n道路、足跡、碰撞輪廓"] --> IS
  IS --> AR["architecture.ts + buildingFacades.ts\n程序立面 / 整棟 GLB / Phase 04B 模組"]
  IS --> LS["landscape / surfaces / vegetation / reef / ocean / port"]
  IS --> SC["components/SceneCanvas.vue\n渲染迴圈、相機、角色、碰撞(BVH)、POI"]
  SC --> APP["App.vue + components/*\nUI、旅行冊、設定"]
```

## 2. 執行期模組

| 層 | 主要檔案 | 責任 |
|---|---|---|
| App 殼層 | `src/main.ts`、`src/App.vue`、`src/components/*`、`src/styles*`、`src/stores/profile.ts`、`src/services/storage.ts` | 首頁地球、地理拼圖、圖塊資訊卡、POI、旅行冊、行程、個人設定、載入畫面（登機證式） |
| 場景畫布 | `src/components/SceneCanvas.vue` | 單一 WebGL renderer、模式切換（world／island／grid）、第三人稱控制、碰撞（地形＋道路＋建物足跡 2D 多邊形＋BVH）、相機避障、POI 標記、診斷面板（F3） |
| 地理 | `geography.ts`、`structure.ts`、`scripts/project-twd97.mjs` | 載入 catalog／圖塊，投影；`structure` 產生道路帶、建物 `ring/base/foundation/front/collision`、`roadDistance()` |
| 圖塊組裝 | `islandScene.ts` | 依序建立地形、地表、建築、植栽、海岸、海洋；分片延後細節（`runSliced`）；`update()`／`dispose()` |
| 建築 | `architecture.ts`、`buildingFacades.ts`、`buildingGeometry.ts`、`facadeArt.ts`、`facadeFinishes.ts`、`residentialDetail.ts`、`assetAttachments.ts`、`buildingAppearance.ts` | 區域推定立面、整棟 GLB 替換（`BuildingOverride`）、附件分桶實例化 |
| 覆寫解析 | `buildingOverrides.ts` | `groupIds`／`exclusionPolygon` 群組、衝突、方位與縮放（Phase 04B，未設定時與舊版相同） |
| Phase 04B | `src/scene/phase04b/*` | RegionProfile／StyleProfile 驅動的程序建築；只在 `?phase04b=pilot|tile` 啟用 |
| 環境 | `landscape.ts`、`surfaces.ts`、`groundArt.ts`、`livingSurfaces.ts`、`meadowVegetation.ts`、`canopyVegetation.ts`、`vegetationCards.ts`、`reefRelief.ts`、`reefShelf.ts`、`oceanDetail.ts`、`portQuay.ts`、`environment.ts` | 地形網格、地表混合、植栽、礁岸、港區、海面 Shader、天空 |
| 美術與材質 | `artProfile.ts`（`painted-coast-v1`）、`materials.ts`、`assetLibrary.ts`、`environmentAssets.ts` | 光照、色調、霧、材質載入、模型登錄與授權狀態（`isApprovedAsset`） |

## 3. 不變條件

- 座標：EPSG:3826 圖塊公尺；Three.js `x=東, y=高, z=−北`。
- ID：建物 `osm:way:<id>`、道路 segment ID、POI OSM ID 為進度與收藏的鍵，外觀層不得改動。
- 碰撞：角色只和 GIS 足跡多邊形、地形、道路地面碰撞；騎樓、簷、拜亭等外觀都是純視覺。
- 載入：一次載入一整格圖塊，切換時 `dispose()`；圖塊內串流尚未實作（設計見 `phase-04b-streaming-design.md`）。

## 4. 離線資料管線

| 路徑 | 內容 |
|---|---|
| `scripts/generate-*.mjs`、`build-liuqiu-scene-data.mjs`、`sample-liuqiu-dem.mjs` | GIS → 圖塊 JSON（`npm run data:liuqiu`、`scene:generate`、`scene:check`） |
| `scripts/build-*-props.py`、`pack-scene-asset.mjs`、`prepare-*.py` | Blender 背景模式建模、資產打包、材質前處理 |
| `data-src/phase04/` | Phase 04 離線資料：schema、policy、profiles、recipe sets、provenance、fixtures |
| `scripts/phase04/` | `validate.mjs`（Asset Gate）、`build-schema.mjs`、`make-fixtures.mjs`、`test-*.mjs` |
| `scripts/phase04b/` | 試作 recipe 匯出與發佈、擷圖、效能、除錯圖 |

## 5. 歷史筆記（Phase 01，保留原文）


### Scene lifecycle

`SceneCanvas.vue` 管理單一 WebGL renderer，依 `world`、`island`、`street` 建立對應 Three.js group。地球材質由 Natural Earth 1:110m TopoJSON 海岸與國界產生；島嶼與街景由 Three.js 幾何程序生成。場景切換時釋放舊場景 mesh geometry/material。

### User state

`src/services/storage.ts` 讀寫 `saunter.v1`，格式含 `schemaVersion`。收藏、筆記、足跡與行程由 Vue state 保存，再透過 deep watch 寫入 LocalStorage；不需要登入。

### Navigation and controls

- 世界：拖曳旋轉地球、滾輪或右側按鈕縮放，按鈕微調角度；搜尋使用離線目的地索引並聚焦到對應經緯度。
- 島嶼：拖曳旋轉、滾輪與按鈕縮放／旋轉，點選六片地景。
- 街景：WASD／方向鍵移動、E 開啟附近景點；靠近景點只彈出通知，需再次選取才開詳情。拖曳可環視，滾輪或按鈕調整鏡頭距離。
- Google Maps：Maps URLs 使用景點名稱作為搜尋詞及路線起訖點；示範店家會排除。

### Expansion points

`src/data/destinations.ts` 是精選離線地名索引，未收錄地名會提示目前索引未命中，不代表真實世界不存在。後續可導入更完整且授權合適的地名資料，並加入穩定道路 segment IDs、真實道路網碰撞及行程排序。
