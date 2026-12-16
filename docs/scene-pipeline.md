# 拾境 3D 地理場景管線

舊流程在 `SceneCanvas.vue` 內同時解讀 GIS、生成網格、加材質、放置物件及處理遊戲狀態。道路以獨立線段鋪設，外觀主要由通用牆面、地表與海水效果構成。新的載入入口由 Manifest 選出圖幅，將可替換的場景外觀與地理資料及碰撞分開。

```mermaid
flowchart TD
  Source["OSM / Nominatim ＋ AWS / Mapzen DEM"] --> Export["Node 匯整：投影、圖幅、來源及場景清單"]
  Export --> L1["01 地理資料：geography.ts"]
  L1 --> L2["02 可探索結構：structure.ts"]
  L2 --> L3["03 美術：architecture / landscape / materials / environment"]
  L2 --> Play["SceneCanvas：碰撞、地形採樣、道路進度"]
  L3 --> Play
```

| 檔案 | 責任 |
| --- | --- |
| `scripts/build-liuqiu-scene-data.mjs` | 由既有 GIS 快照與高程樣本建立投影後的圖幅。 |
| `scripts/generate-scene-catalog.mjs` | 編出清單、圖幅 JSON、海岸線、土地利用、相鄰圖幅、標記來源及跨格建築輪廓。 |
| `src/scene/geography.ts` | 載入並快取圖幅與相鄰資料，使用 TWD97 公尺座標及固定的交界採樣順序。 |
| `src/scene/structure.ts` | 依地形採樣格切分精確陸地多邊形，生成道路、接縫與路口，整理建築外形與碰撞輪廓，保留道路探索 ID。 |
| `src/scene/architecture.ts` | 根據足印、街道朝向、樓層、屋頂與來源標籤，產生可獨立替換的立面及建築細節。 |
| `src/scene/landscape.ts`、`assetLibrary.ts` | 讀取模型登錄，依土地利用、海岸距離和可通行淨空配置實例，依距離及視圖裁切。 |
| `src/scene/materials.ts`、`environment.ts` | 地表混色、牆面手繪紋理、夏季天空、霧及水岸著色。 |
| `src/scene/islandScene.ts` | 組裝場景，將各層提供的網格與碰撞資料交給 SceneCanvas，並管理更新及釋放。 |

## 來源與可驗證範圍

- 道路、建築足印、興趣點和土地利用取自 OpenStreetMap，海岸使用既有 Nominatim 快照。地形使用 AWS Terrain Tiles / Mapzen Terrarium。道路辨識碼與現有圖幅 ID 延續原資料。[OSM 著作權及 ODbL](https://www.openstreetmap.org/copyright) · [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
- 落日海岬的區域語境參考大鵬灣國家風景區管理處的公開介紹。需求附件中的畫作作為光色、植被及海岸美術參考。逐棟確認過的街景照片仍待取得。[大鵬灣國家風景區管理處](https://www.dbnsa.gov.tw/Experience/Articles?a=329)
- 建築高度依序使用 OSM 明確高度、樓層估算、區域預設。屋頂、門窗、立面與設施依標籤或地區規則生成。植栽、岩石和路燈是風格推估的放置；近岸深淺使用海岸距離近似，缺少實測潮間帶與水深。相鄰區塊目前提供低細節地形預覽。

## Manifest 與本機重現

完整範例見 `public/assets/scenes/liu-qiu.catalog.json`。落日海岬節錄如下。

```json
{
  "schemaVersion": 1,
  "sceneId": "liu-qiu:3826-E183000-N2469000",
  "regionId": "liu-qiu",
  "tileId": "3826-E183000-N2469000",
  "coordinateReferenceSystem": "EPSG:3826",
  "sceneOrigin": [183000, 2469000],
  "geographyProvider": "projected-cell-json",
  "geographyAsset": "/assets/scenes/liu-qiu/3826-E183000-N2469000.json",
  "structureProfile": "gis-metre-v1",
  "artStyleProfile": "painted-coast-v1",
  "collisionProfile": "terrain-and-osm-footprints",
  "poiSource": "cell.places",
  "sourceProvenance": {
    "map": "osm-2026-12-09",
    "elevation": "aws-mapzen-terrarium",
    "references": ["west-coast-context"],
    "appearance": "regional-inference"
  }
}
```

在根目錄執行 `npm install`、`npm run scene:generate`、`npm run scene:check`、`npm run dev`。生成指令使用已保存的輸入快照，不需 API 金鑰、付費服務或 Blender。場景整理使用 Node.js、Three.js 和 Meshoptimizer。樹木葉片的原始底圖用 Pillow 製作透明遮罩，再以 alpha mask 匯出。地表與天空使用專案既有的靜態手繪 JPG。

## 新地區與外部模型

1. 取得可使用的海岸／陸地、道路、建築、興趣點、土地利用與高程資料。保存擷取日期、服務與各項授權。建議將逐棟可追溯的照片另建參考記錄，保留來源、授權及建築 ID。
2. 僅在資料準備階段投影成該地區的公尺座標。為每個圖幅建立固定 ID、投影原點及相鄰關係。轉為 `GridSceneCell` 格式，圖幅內座標以該圖幅原點為基準。區域 Catalog 的 `coastline`、`landUse` 與 `wholeBuildings` 使用區域投影絕對座標。
3. 以小琉球生成器為適配範例，產出 `public/assets/scenes/<region-id>.catalog.json` 及逐圖幅 JSON。加入來源、圖幅地理範圍、投影、DEM 基準、地形風格、資產索引及出生點。現有生成命令對應小琉球，其他資料格式需要各自的匯整適配器。現有運行期支援 `projected-cell-json`；其他 Provider 或風格需在各層註冊對應實作。
4. 將地圖導覽接到 `loadIslandScene(tileId, models, regionId)`。目前網站選單包含小琉球的十一格。新地區的導覽、景點頁與收藏顯示需要新增相應的資料與入口。
5. 以相同資料重跑生成並檢查輸出，對照座標及海岸；在瀏覽器檢查相鄰格、碰撞、出生點、道路進度、視角及低階裝置效能。

模型發佈目錄是 `public/assets/models/<asset>`，支援 GLB 或 glTF 搭配其原有相對路徑貼圖。以公尺和 Y 向上輸出，將模型登錄在 `src/scene/assetLibrary.ts` 並加入 Manifest 的 `assets`。需要固定放置時，使用 Manifest 的 `placements`，保存來源 ID、局部 `[東, 北, 高]` 座標、弧度方向、高度與選用的參考 ID。既有擺設屬視覺資產，正式可碰撞的新結構應另外提供對應的幾何資料與代理。

`node scripts/pack-scene-asset.mjs <input.gltf> <output.glb> <triangle-budget>` 可重新打包靜態 glTF，完整參數以腳本為準。貼圖位於 `public/assets/materials` 及各模型資料夾。若需要特定街區的逐棟重建，可在取得足夠且授權可用的照片後，用 Blender 製作立面與 LOD，再用相同登錄流程接入。[場景與角色素材記錄](../public/assets/models/ASSET-CREDITS.md)

## 驗證與效能紀錄

使用 Windows、AMD Ryzen AI 9 365、Headless Chrome 158、ANGLE SwiftShader 軟體渲染及 1440 × 900 視窗。由進入落日海岬到場景及旅人可用約 6.38 秒。FPS 取連續 13 個 requestAnimationFrame 時間戳。Draw calls 及三角面為固定驗證視角下的 Three.js 統計。

| 模式 | FPS | Draw calls | 三角面 |
| --- | ---: | ---: | ---: |
| 微縮俯瞰 | 3.65 | 57 | 117,835 |
| 第三人稱 | 1.41 | 145 | 406,327 |

五種場景模型含內嵌或配套貼圖合計 4,642,977 bytes。扣除貼圖的模型容器及網格為 1,295,553 bytes，內嵌與外部模型貼圖加五張場景 JPG 合計 5,239,986 bytes。十一圖幅和清單合計 3,228,698 bytes，瀏覽器按需讀取選取圖幅與相鄰圖幅。以上統計未計入原旅人及其動畫。近景植栽、陰影與水面著色是可能的渲染成本來源，實體 GPU 與行動裝置效能仍待實測。

瀏覽器載入十一圖幅均成功，落日海岬在待機、步行、跑步時可起跳並重新接地，測試接近建築與海岸時均成功阻擋。道路進度、景點收藏和旅行冊通過瀏覽器檢查，落日海岬與東側圖幅抽查 61 個接合點，高程差為 0 公尺。正式建置與 `npm run scene:check` 通過。開發 Console 有 Vue feature flag 提示，建置有大分包提示。
