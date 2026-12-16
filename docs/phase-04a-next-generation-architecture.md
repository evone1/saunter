# Phase 04A-7：新一代「真實地理＋風格化重建」架構

證據標記：本文為設計提案，除了標明【實測】的現有模組外，其餘皆屬**技術推估**。

## 1. 六層架構

```mermaid
flowchart TB
  L1["L1 地理真實層（不變）\nOSM 足印、道路、POI、DEM、NLSC 正射描圖\n→ 位置、碰撞、進度的唯一真實來源"]
  L2["L2 觀測層（離線）\nStreetImageRecord、CameraPose\n合法影像＋授權鏈"]
  L3["L3 語意理解層（離線）\nSemanticObservation\nAI 偵測、分割、深度＋人工核對"]
  L4["L4 場景物件層（離線→JSON）\nSceneObject、BuildingOverride、StreetSegment\n融合 GIS 與觀測，逐欄證據"]
  L5["L5 資產層（離線→GLB/WebP）\nReconstructionAsset、AssetProvenance\n程序、照片校正、攝影測量、AI 推估"]
  L6["L6 執行期呈現層（網站）\nSceneChunk 載入、StyleProfile/artProfile\nThree.js、VRM、碰撞、POI"]
  L1 --> L4
  L2 --> L3 --> L4 --> L5 --> L6
  L1 --> L6
```

| 層 | 責任 | 對應現有模組 | 新增內容 |
| --- | --- | --- | --- |
| L1 地理真實 | 位置、足印、道路、POI、地形、碰撞 | `geography.ts`、`structure.ts`、Catalog【實測】 | 選用：以內政部 20 m DTM 校正 DEM；NLSC 描圖修正足印（需人工，標 `gis-traced`） |
| L2 觀測 | 影像與相機紀錄、授權鏈、隱私處理 | 無 | `data-src/phase04/images/*.json`、模糊處理後的影像倉 |
| L3 語意理解 | 物件偵測、分割、深度、屬性推估 | 無 | 離線 Python 工具鏈（ONNX 優先） |
| L4 場景物件 | 每棟、每個物件的融合結果與證據 | `buildingAppearance` JSON、`BuildingOverride`、`placements`【實測】 | `SceneObject`、群組覆寫、碰撞代理、排除多邊形 |
| L5 資產 | GLB、貼圖、LOD、來源 | `manifest.models`、Blender 腳本、`pack-scene-asset.mjs`【實測】 | `ReconstructionAsset`、`AssetProvenance`、上架閘門 |
| L6 執行期 | 載入、渲染、碰撞、互動 | `islandScene.ts`、`architecture.ts`、`SceneCanvas.vue`、`artProfile.ts`【實測】 | 讀取碰撞代理、排除多邊形；（選用）SceneChunk 串流 |

**不變的原則**：L1 永遠勝過 L3。AI 推估的位置若與 GIS 衝突，以 GIS 為準，AI 只能修正外觀。

## 2. 精度等級

| 等級 | 定義 | 資料需求 | 幾何來源 | 外觀來源 | 標示 | 適用範圍 |
| --- | --- | --- | --- | --- | --- | --- |
| **A：地標重建** | 外形、比例、主要開口與裝飾位置接近真實，誤差目標約 0.3 m 內 | 多視角照片 40–150 張（使用者拍攝）＋GIS | 攝影測量網格 → 人工減面、風格化 | 照片投影烘焙＋StyleProfile | `measured`（攝影測量）；風格化部分標 `stylized-from` | 城隍廟等 1–5 棟地標 |
| **B：照片校正街屋** | 樓層、開口數量、屋頂型式、色彩、主要配件依照片核對；尺寸由足印錨定 | 每個立面 1–3 張正面照片（使用者拍攝或 CC 圖） | 現有程序生成器＋覆寫參數 | 現有手繪材質＋照片取色 | `photo-checked`（人工）或 `ai-estimated`（AI 判讀未經人工核對） | 主要街道兩側（例如三民路、中正路） |
| **C：區域推估** | 用 OSM 標籤與區域樣板推估 | 只需 GIS | 現有程序生成器 | 區域樣板 | `regional-template`／`data-inferred` | 全島其餘建築（目前的預設） |

每一棟的每個欄位可以有不同等級：例如城隍廟足印為 GIS、屋頂型式為 A、龍柱數量為 B、背面為 C。

## 3. 執行期影響

- **無需改動正式場景即可試做**：精度 B 只需要 appearance JSON 加上 `buildingOverrides.appearancePath`，執行期已經支援【實測】。
- **精度 A 需要小幅擴充**：碰撞代理、排除多邊形、群組覆寫（見 `phase-04a-data-schema.md`）。
- **SceneChunk 只有在資產量大時才需要**：目前整格載入。單一地標 GLB（2–8 MB）不需要串流【推估】。
