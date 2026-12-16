# Phase 04B 城隍廟街廓試作

- 圖塊 `3826-E186000-N2472000`（白沙港埠），中心為城隍廟 `osm:way:727901180`（玉勅鳳邑琉球城隍廟），半徑 100 m。
- 開啟方式：dev server 加上 `?phase04b=pilot`。

## 1. 範圍與資料

- 35 棟建物全部有 BuildingRecipe：`data-src/phase04/building-appearances/3826-E186000-N2472000.json`。
  - 發佈副本：`public/assets/phase04/pilot/…`。
  - 出處紀錄：`prov-phase04b-pilot-…`，ODbL＋project-owned，沒有使用 AI，沒有使用影像。
- 廟宇足跡為 14.26 × 7.19 m，長軸朝 NNE（約 25°）。
  - 正面選在 NNE 短邊，朝向拜亭 `osm:way:1211555070` 與道路 232294160。
  - 這是由 GIS 推定（data-inferred），未經照片確認。
- 拜亭：OSM `amenity=shelter`；城隍廟名稱點落在其足跡內，所以生成紅柱紅瓦的廟埕拜亭（data-inferred）。
- 廟宇外觀全部標記 `regional-template`，note 寫明「Regional Minnan temple vocabulary; not the documented appearance of this temple」。
  - 本次 seed 抽到：脊剎、燈籠、匾框；脊龍、香爐、石獅本次未出現。

## 2. 過程中修正的問題

| 問題 | 原因 | 修正 |
|---|---|---|
| 出現兩座廟，第二座擋在真正的廟前面 | 廟名 POI 點畫在拜亭足跡內，拜亭繼承了 `place_of_worship` | 建物自身 tag 優先（recipe.ts），拜亭改為 open-shelter＋temple-canopy |
| 廟牆、屋頂呈暗紅褐色 | 偏紅的貼圖乘上紅色色票 | RegionProfile 調亮 templeRoof／templeWall |
| 拜亭簷下全黑 | 平面簷底加上金屬暗色 | 開放式棚架改用淺色斜天花 |
| 拜亭山牆是深藍三角形 | 沿用金屬牆色 | 廟埕拜亭改為紅色灰泥山牆 |

## 3. 截圖（`artifacts/phase04b/`）

| 檔案 | 內容 |
|---|---|
| `sheet-baseline-vs-pilot.jpg` | 9 個相同機位的改造前後對照（上排 baseline、下排 pilot） |
| `captures/baseline/*.png`、`captures/pilot/*.png` | 1440×900 原圖，附 `meta.json`（draw call、三角形、貼圖、載入時間） |
| `captures/pilot-v1`、`pilot-v2`、`pilot-v3` | 修正過程，保留作對照 |
| `debug-typology.png` | 類型著色、樓層、廟宇正面邊（紅線） |
| `debug-evidence.png` | 欄位證據比例著色 |
| `debug-collision.png` | 碰撞足跡（不變）與純視覺外擴 |
| `pilot-plan.png` | 2D 平面：足跡、道路、POI |

機位：temple-front、temple-front-high、temple-side、temple-block、street-third（第三人稱街道）、facade-close（立面近看）、roofline、street-edge、overview。

## 4. 還需要的美術資產

目前的試作只用既有授權材質和幾何，尚未加入任何新圖片。要達到「日系手繪」質感，建議下一階段補下列資產。所有資產都必須通過 Asset Gate，並建立 AssetProvenance：outputLicense 為 project-owned，`aiUsed: true`，aiFields 為 `["texture"]`，工具的 outputTerms 依 OpenAI 使用條款記錄。

**輸入一律只用文字描述，不上傳任何照片，也不使用街景。**

### 4.1 請以 ChatGPT（圖片生成）製作的資產規格

| ID | 用途 | 尺寸／格式 | 可平鋪 | 提示詞（英文較穩定） | 負面要求 |
|---|---|---|---|---|---|
| `p04-tex-temple-brick-v1` | 廟牆紅磚 | 1024×1024 PNG | 是，四邊無縫 | "Seamless tileable texture of Taiwanese Minnan temple red brick wall, flat frontal orthographic view, warm orange-red bricks with thin light mortar, soft hand-painted watercolor and gouache look like a Japanese animated film background, gentle color variation, no shadows from objects, no perspective" | 透視、物件、文字、浮水印、強烈陰影 |
| `p04-tex-temple-roof-tile-v1` | 廟宇筒瓦屋面 | 1024×1024 PNG | 是，沿瓦行方向無縫 | "Seamless tileable texture of traditional Minnan temple barrel roof tiles seen straight from above, orange-red glazed tube tiles in parallel rows, hand-painted anime background style, soft painterly shading, even lighting" | 天空、屋脊、透視、文字 |
| `p04-tex-plaster-warm-v1` | 街屋灰泥牆 | 1024×1024 PNG | 是 | "Seamless tileable texture of weathered warm off-white plaster wall of a Taiwanese island town house, subtle rain streaks and soft stains near the bottom, hand-painted gouache, Japanese anime background art, flat frontal, even light" | 窗、門、文字、塗鴉 |
| `p04-tex-mosaic-tile-v1` | 街屋二丁掛磁磚 | 1024×1024 PNG | 是 | "Seamless tileable texture of small rectangular ceramic facade tiles (Taiwanese 'erding-gua' tiles), pale beige and light grey, hand-painted anime background style, flat frontal orthographic" | 透視、文字 |
| `p04-card-swallowtail-ridge-v1` | 燕尾脊裝飾卡（遠景替代幾何） | 2048×512 PNG，透明背景 | 否 | "Side elevation of an ornate Minnan temple swallowtail roof ridge with colorful cut-porcelain (jiannian) dragons and flowers, isolated on transparent background, orthographic side view, hand-painted Japanese anime background art style, soft colors" | 天空、屋身、文字、真實廟宇的名稱或匾額 |
| `p04-card-door-god-panel-v1` | 廟門門板（不含特定廟名） | 1024×2048 PNG | 否 | "Front view of a single red wooden Taiwanese temple door panel with golden round door studs and a generic painted guardian figure, orthographic, hand-painted anime background style, no text, no calligraphy" | 文字、書法、特定神祇的標誌性辨識 |
| `p04-card-painted-beam-v1` | 彩繪樑帶 | 2048×256 PNG | 是，水平無縫 | "Seamless horizontal strip of Taiwanese temple painted wooden beam decoration, blue-green and gold patterns with small floral motifs, orthographic, hand-painted anime background style, no text" | 文字、透視 |
| `p04-tex-roof-concrete-v1` | 平頂屋面、女兒牆 | 1024×1024 PNG | 是 | "Seamless tileable texture of a sun-faded grey-green concrete rooftop with faint water stains, top-down, hand-painted gouache anime background style" | 物件、陰影 |

產出後請放入 `data-src/phase04/images/incoming/`（新資料夾），並附上當時的完整提示詞與日期。

由我做以下處理：
- 轉成 sRGB／KTX2 或壓縮 PNG。
- 檢查四邊無縫。
- 建立 provenance。
- 跑 validate。

全部通過後才接入 `materials.ts`。

### 4.2 需要 GLB 模型的資產（之後可由 Blender 程序化建模，或用 GPU 生成後交由人工修整）

| ID | 類別 | 預算 | 說明 |
|---|---|---|---|
| `p04-glb-incense-burner-v1` | prop | LOD0 ≤ 5k、≤ 1 MiB | 三足香爐。目前以車削幾何代替 |
| `p04-glb-stone-lion-v1` | prop | LOD0 ≤ 5k | 石獅一對（左右鏡像） |
| `p04-glb-ridge-dragon-v1` | prop | LOD0 ≤ 5k | 脊龍；遠景使用 4.1 的卡片 |
| `p04-glb-scooter-v1` | prop | LOD0 ≤ 3k | 街道機車，屬 streetFurniture |
| `p04-glb-water-tank-v1` | prop | LOD0 ≤ 1.2k | 不鏽鋼水塔，可取代目前的圓柱 |

所有 GLB 必須是公尺單位、+Y 向上、−Z 朝前、pivot 在底部中心、貼圖內嵌，閘門會逐項檢查。

## 5. 若要升級為「照片確認」需要什麼

需要城隍廟立面的**合法照片**：使用者自己拍攝並同意使用，或 Commons 上的 CC-BY／CC-BY-SA 照片，且必須先通過隱私處理。依 `StreetImageRecord` 入庫後，可將屋頂層數、柱數、門數、牆色等欄位升級為 `photo-checked`，並附 reference。不使用 Google 街景，也不使用截圖。

## 6. 離線 AI 介面（設計）

- 位置：`experiments/phase04b/`（未來）。依規定，本階段沒有下載任何模型，也沒有更改驅動。
- 介面：
  - 輸入：`StreetImageRecord[]`，隱私狀態必須是 blurred。
  - 輸出：`SemanticObservation[]`（標 ai-estimated、`reviewed:false`）或貼圖草稿，並附 AssetProvenance，其中 tools 必須寫 `outputTerms`／`weightsLicense`。
- 候選工具沿用 04A 的評估，例如 Depth Anything V2 Small（Apache-2.0）和 SAM 2（Apache-2.0）。這些都要另行確認權重授權後才能使用，閘門會擋掉缺少輸出條款的工具。
