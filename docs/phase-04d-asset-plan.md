# Phase 04D-0：建築語意與資產規劃

日期 2026-12-18。這是規劃文件，未接執行期，也**不要求使用者立即生成新圖片**。

## 1. 現有生成器與素材盤點

### 1.1 生成器

| 層 | 檔案 | 擁有者 | 內容 |
|---|---|---|---|
| 規則 | `src/scene/phase04b/{types,seed,recipe,index}.ts`、`data-src/phase04/region-profiles/taiwan-subtropical-island-v1.json` | Claude | 9 種型態：street-house、shophouse、guesthouse、detached-house、bungalow、large-block、metal-shed、open-shelter、temple。每個 recipe 欄位都有證據標示 |
| 幾何 | `src/scene/phase04b/{kit,building,temple}.ts` | Codex | 4 種模組（townhouse、shed、shelter、temple）：層數、騎樓、陽台、鐵窗、鐵捲門、屋頂水塔與樓梯間、冷氣、遮陽 |
| 正式預設 | `architecture.ts`、`buildingFacades.ts`、`facadeArt.ts`、`residentialDetail.ts` 等 | Codex | 舊版立面；210 m 外或俯瞰時只顯示外殼 |
| 串流（候選） | `streaming/*`（`codex/phase04c`，未合併） | Codex | LOD0 40 m、LOD1 至 150 m、其外為量體盒 |
| 地表 | `surfaces.ts`、`materials.ts`、`groundArt.ts`、`phase04b/forecourt.ts` | Codex | 逐頂點分類；`livingSurfaces.ts` 加入口鋪面（有門才加）與市區路肩 0.58 m＋排水溝 0.18 m；連續前庭只在 04E 原型 |

### 1.2 已通過 Asset Gate 的貼圖（`data-src/phase04/texture-assets/`，ready）

| 類型 | 素材 |
|---|---|
| 可平鋪 | `p04-tex-plaster-warm-v1`、`p04-tex-mosaic-tile-v1`、`p04-tex-roof-concrete-v1`、`p04-tex-temple-brick-v1`、`p04-tex-temple-roof-tile-v1` |
| 卡片與條帶 | `p04-card-swallowtail-ridge-v1`、`p04-card-painted-beam-v1`、`p04-card-temple-door-v3` |
| Trim | `p04-trim-ironwork-v1`、`p04-trim-window-framed-v1`／`-v2`、`p04-trim-window-glazing-v1`、`p04-trim-window-bronze-v1`、`p04-trim-storefront-glass-v1` |
| 遮罩圖集 | `p04-atlas-lod-mask-v2`、`-v3` |
| 不可用 | `p04-card-door-god-panel-v1`（needs-regeneration）、`p04-card-temple-door-v2`（rejected） |

### 1.3 環境 manifest（`public/assets/environment/manifest.json`）

| 類型 | 項目 |
|---|---|
| 材質（全部 ready） | plaster、tile、metal、brick、wood、asphalt、concrete、grass、soil、sand、rock、bark、paved-setts、roof-red-tile、roof-corrugated-metal、awning-fabric、ground-gravel、grass-meadow-blend、port-quay-wall、reef-cliff |
| 模型 ready | palm、planter、planter-concrete、scooter、bicycle、utility-pole、street-sign、mailbox、bench、water-tank、air-conditioner、garden-wall、fishing-boat、port-fixture、shore-boulder（×3 型）、palm-distance、island-tree-distance、palm-slice |
| 模型 placeholder／missing | island-tree、coastal-shrub、sorrel、street-lamp（placeholder）；grass-clump、wildflower（missing） |
| 植栽圖集 | 12 組：闊葉、棕櫚、藤蔓、九重葛、蕨、草葉、路邊雜草、野花等 |

Codex 在 `codex/phase04d-0`（未合併）的 `phase-04d-hybrid-building-pipeline.md` 已提出混合模組方案：
- Three.js 保留足跡、牆洞、樓層、屋面、碰撞與遠景量體；
- Blender 只做可重用的截面、轉角、端部與特殊構件，以 Socket／Anchor 對接。

本文件 §3 的第 2 類（GLB 模組）沿用該方案的接點規則，不另訂一套；首件建議（拜亭柱頭、一般住宅窗框）待使用者確認示範區後排序。

## 2. 問題拆解

| 面向 | 現況（證據） | 主要缺口 | 04D 對策 | 擁有者 |
|---|---|---|---|---|
| 地理資料 | 97% 建物只有 `building=yes`，高度與樓層幾乎全缺，沒有住宅區或農地面（GIS 稽核 §2） | 資料本身 | 不改資料；以語意層記錄 mapped／inferred／unknown；新資料來源由使用者決定 | Claude |
| 建築量體 | 量體由足跡擠出，層數推估；串流量體盒無屋頂與色帶 | 遠景量體、層數證據 | 量體盒加屋頂色、立面色帶、女兒牆線（仍為 1 批次） | Codex（幾何）、Claude（規則） |
| 屋頂結構 | 區域樣板已有 8 種屋頂值（flat-parapet、flat-addition 加蓋、gabled-tile、hipped-tile、shed-metal、gabled-metal、temple-swallowtail、temple-canopy）；屋頂設備只有水塔與樓梯間；全區沒有 `roof:*` 標籤 | 屋頂設備多樣性；遠景與俯瞰看得到的屋頂色 | 規則：依型態加上太陽能熱水器、曬衣架、鐵皮雨遮的權重；量體盒帶屋頂色 | Claude（規則）、Codex（kit） |
| 外牆立面 | 塗料與馬賽克磚可平鋪，窗戶 trim 與圖集 v2 已通過 | 立面分層（一樓、標準層、頂層）與髒污 | 先用既有 trim 與圖集，加入 `wallWeathering`；不新增圖 | Codex |
| 窗戶與陽台 | 窗戶圖集 v2、鐵件遮罩 v3 已通過但未接正式版 | 整合 | 依 04C 交接整合，04D 不重做 | Codex |
| 商業與住宅用途 | 一樓用途由 POI 推得（shophouse）；示範區 #12 公廁被推估成 2 層住宅 | 用途規則 | `amenity=toilets/shelter` 等公共設施改為小型模組；有 POI 的開間才放招牌 | Claude |
| 街道生活物件 | 機車、盆栽、電線桿、招牌已有模型，但只在少數位置裝飾性放置 | 依語意放置 | 依地表語意（S20 前庭、S05 停車）放置機車與盆栽，全部標 decoration | Claude（規則）、Codex（實例化） |
| 地標特殊建築 | 城隍廟有專用模組與 3 張 ready 卡片 | 廟埕、香爐、金爐 | 先用程序幾何；高品質模型另立任務 | Codex |

## 3. 模組化資產規格

| 類 | 何時用 | 規格 | 優先重用 |
|---|---|---|---|
| 1. 程序化幾何 | 可由參數描述、大量重複：量體、騎樓柱、陽台板、女兒牆、台階、路緣、排水溝、鐵皮雨遮 | `kit.ts` 模組，以 seed 重現；每棟 ≤ 3,010 三角形（04C-B 成本基準）；每分區 ≤ 16 批 | 現有 kit |
| 2. Blender GLB／glTF 模組 | 形狀複雜但規格一致的物件：機車、冷氣、水塔、盆栽、香爐、金爐、繫船柱 | 公尺、Y 向上；LOD0 ≤ 2,000 三角形、LOD1 ≤ 400；共用圖集材質；`pack-scene-asset.mjs` 打包；AssetProvenance＋Gate | 現有 15 個 ready 模型 |
| 3. 手繪材質 | 可平鋪的地表與立面：前庭水泥、夯土、停車格線、排水溝蓋 | 1024²、可平鋪、與 painted-coast-v1 調色一致；近景密度 ≥ 314.8 px/m（04C 門檻） | `concrete`、`soil`、`ground-gravel`、`paved-setts`、`plaster`、`mosaic-tile` |
| 4. 中遠景 LOD 卡片 | 40–150 m 的立面與 150 m 外的量體色帶 | 由 LOD0 烘焙或沿用 trim；遵守 04C 聯合規格 v1 B1–B7 | 窗戶圖集 v2、遮罩 v3 |
| 5. 獨立高品質地標模型 | 只用於有地標意義且有可用參考的建物，例如城隍廟 | 個別立項；需要授權可用的參考照片；碰撞仍用 OSM 足跡；不得依靠 Google 街景 | 城隍廟 3 張卡片 |

## 4. 素材需求（本輪不要求生成）

- **04D-1 先完全不新增圖片。** 地表語意改用既有的 concrete、soil、gravel、setts、grass-meadow-blend 等材質，加上調色。
- 若 04D-1 證明既有材質不足，再於 04D-2 提出最多 3 張的生成需求，每張都要附：
  - 用途（對應語意類別）；
  - 尺寸與密度；
  - 與既有材質的差異；
  - Gate 規格。

  可能的候選如下（**未提出，僅記錄**）：
  - 前庭水泥夾雜油漬與磁磚斑塊；
  - 夯土與雜草混合；
  - 停車格線。
- 港口物件（繫船柱、漁網、浮球、塑膠籃）在第二示範區立項時再評估，本輪不提。

## 5. 示範區的資產對照

| 示範區元素 | 數量（OSM／推估） | 資產類 | 現有素材 |
|---|---|---|---|
| 連棟街屋 | 14 棟（足跡相接） | 1＋3＋4 | kit townhouse、plaster、mosaic、窗戶 v2、遮罩 v3 |
| 店面 | 7 個商業 POI | 1＋4 | storefront-glass（sf-bay／sf-door）、awning-fabric |
| 廟宇 | 1 | 1＋3＋5 | temple kit、燕尾脊、彩樑、門 v3 |
| 前庭 | 1,165 m²（推估） | 3 | concrete、setts |
| 停車場 | 1 個 OSM 面 | 3 | asphalt＋格線（待評估） |
| 植被 | 509 m²（OSM） | 既有植栽 | broadleaf、palm、bougainvillea |
| 生活物件 | 依語意放置 | 2 | scooter、planter、utility-pole、street-sign、air-conditioner、water-tank |
