# Phase 04D-1／04D-2：Blender 模組規格、產製計畫與正式模組 v1

本文件與 Codex 的 `docs/phase-04d-hybrid-building-pipeline.md`（`codex/phase04d-0`，未合併）對齊。座標、Socket／Anchor、選款雜湊、資產池與回退這些規則都**沿用該文件**，這裡不另訂一套。本文件補上四件事：模組清單、公尺尺寸、材質角色、替換後的淨成本。

**04D-1 只做規格與 1 個量測探針。04D-2 依 Codex 896e633 的要求產製正式模組 v1，見 §5。** 兩輪都沒有生成新圖片，也沒有修改 manifest 或 Codex 的模組。

## 1. 量測探針（實測）

`experiments/phase04d-1/blender_module_probe.py`，使用 Blender 5.3.1 背景模式，只用 bpy 基本體建模，沒有建立任何貼圖。

```
blender --background --factory-startup --python experiments/phase04d-1/blender_module_probe.py -- --out artifacts/phase04d/04d-1/blender-probe
```

| 模組 | 三角形 | GLB bytes | Anchor／Socket（glTF 座標） | 材質角色 |
|---|---:|---:|---|---|
| `window-frame-v1`（1.5 × 1.4 m 開口，框 0.06 × 0.07 m） | 256 | 22,416 | `anchor:opening-bottom-centre` (0,0,0)；`socket:grille-optional` (0, 0.70, −0.09) | metal-frame、trim、glass |
| `eave-trim-v1-head`（0.30 m） | 80 | 7,248 | `anchor:start` (0,0,0)；`anchor:end` (0.30,0,0) | trim |
| `eave-trim-v1-mid`（1.00 m，可平鋪） | 68 | 6,344 | `anchor:start`／`anchor:end` (1.00,0,0) | trim |
| `eave-trim-v1-tail`（0.30 m） | 80 | 7,248 | 同 head | trim |
| `temple-bracket-v1`（簡化斗拱 1.2 × 0.86 × 0.54 m） | 352 | 28,964 | `anchor:column-top` (0,0,0)；`socket:beam-seat` (0, 0.54, 0) | temple-wood、temple-paint |

以 Asset Gate 的 GLB 讀取器（`scripts/phase04/validate.mjs` 的 `inspectGlb`）檢查，5 個檔都沒有錯誤。

已驗證的慣例：
- Blender 的 +Y（外側）經 `export_yup` 後成為 glTF **−Z**，例如窗框 grille socket 的 z = −0.09，與 Codex 文件的「−Z 朝外」一致；
- Blender 的 Z 向上成為 glTF +Y；
- Anchor 以 Empty 匯出為具名節點，可以直接讀取局部矩陣。

**發現一個產線問題：** 合併物件後，網格原點留在第一個部件的中心。例如窗框網格節點位在 (0, 1.37, −0.04)，不在 anchor 上。正式產線必須多一步「原點移到主 anchor」，並由 Gate 檢查網格節點的平移為 0。否則 Socket 矩陣乘上 Anchor 逆矩陣時，會多出一段位移。

## 2. 模組清單

**欄位說明：**
- 尺寸單位都是公尺。
- 材質角色都對應到 `phase04b/kit.ts` 既有的 `MatKey`：plaster、tile、brick、concrete、metal-wall、tile-roof、metal-roof、wood、metal、glass、dark、trim、awning、stone、ornament。這樣模組幾何可以**併入既有 Kit 批次，不新增 draw call**。
- 貼圖只用已通過 Gate 的素材（見 [資產規劃](phase-04d-asset-plan.md) §1.2）。

| 類 | assetId | Socket（由建造器產生） | Anchor | 尺寸／可變長度 | 材質角色 → MatKey | 重用素材 | 優先序 |
|---|---|---|---|---|---|---|---|
| 屋簷與收邊 | `eave-trim-v1` head／mid／tail | 屋頂輪廓邊 | `start`／`end` | 截面 0.28 × 0.18；mid 1.0 m 平鋪，head／tail 0.3 m 固定 | trim → `trim` | `p04-tex-plaster-warm-v1` | P2 |
| | `parapet-cap-v1` head／mid／tail／corner | 女兒牆頂 | `start`／`end`／`corner` | 截面 0.24 × 0.08；mid 1.0 m | trim → `trim` | 同上 | P2 |
| | `roof-edge-corner-v1` | 屋頂轉角 | `corner` | 0.3 × 0.3 | trim → `trim` | — | P3 |
| 陽台與騎樓 | `balcony-rail-v1` head／mid／tail | 樓板外緣 | `start`／`end` | 高 1.05；mid 1.0 m | metal → `metal`；遠景用遮罩卡 | `p04-trim-ironwork-v1`、`p04-atlas-lod-mask-v3` | P3 |
| | `balcony-bracket-v1` | 樓板下緣、間距規則 | `wall-top` | 0.3 × 0.4 | concrete → `concrete` | — | P3 |
| | `arcade-column-v1` | 騎樓柱位（recipe `arcade.depthM`） | `base`／`top`（柱高程序化，只有柱頭、柱腳用模組） | 柱頭、柱腳各 0.5 × 0.5 × 0.25 | plaster → `plaster`；tile → `tile` | `p04-tex-mosaic-tile-v1` | P3 |
| 窗框及店面 | `window-frame-v1` | 開口底部中心（Hole l／r／b／t） | `opening-bottom-centre` | 固定尺寸 3 種：0.9×1.2、1.5×1.4、1.8×1.4。**不做非等比拉伸** | metal → `metal`、trim → `trim`、glass → `glass` | `p04-trim-window-framed-v2`、`p04-trim-window-bronze-v1` | **P1** |
| | `storefront-v1` | 一樓商業開間 | `opening-bottom-centre` | 開間 2.4–4.0 m，以 head／mid／tail 組成 | metal → `metal`、glass → `glass`、dark → `dark` | `p04-trim-storefront-glass-v1` | P2 |
| | `shutter-box-v1` | 鐵捲門上緣 | `opening-top-centre` | 箱高 0.35、深 0.3；mid 平鋪 | metal → `metal` | — | P3 |
| 廟宇 | `temple-column-v1` base／capital | 拜亭柱位（temple.ts 的 `colVs`） | `base`／`top` | 柱徑 0.32–0.40；柱身程序化 | stone → `stone`、wood → `wood` | `p04-tex-temple-brick-v1` | **P1** |
| | `temple-bracket-v1` | 柱頂、簷下開間中點 | `column-top` | 1.2 × 0.86 × 0.54 | wood → `wood`、ornament → `ornament` | `p04-card-painted-beam-v1` | **P1** |
| | `temple-beam-end-v1` | 梁端（成對） | `beam-end` | 0.4 × 0.3 × 0.6 | wood → `wood`、ornament → `ornament` | `p04-card-painted-beam-v1` | P2 |
| | `temple-ridge-end-v1` | 燕尾脊端（成對） | `ridge-end` | 長 1.26（recipe `swallowtailM`） | tile-roof → `tile-roof`、ornament → `ornament` | `p04-card-swallowtail-ridge-v1`、`p04-tex-temple-roof-tile-v1` | P2 |
| | `temple-eave-tile-v1` mid | 簷口線 | `start`／`end` | 筒瓦簷口 1.0 m 平鋪 | tile-roof → `tile-roof` | `p04-tex-temple-roof-tile-v1` | P3 |
| 街道家具 | `street-lamp-v1` | 語意圖層路緣線，間距 28 m（RegionProfile） | `ground` | 高 4.5–6.0 | metal → `metal` | 取代 manifest 的 placeholder | P2 |
| | `drain-grate-v1` | 排水溝線，間距 6–10 m | `ground` | 0.6 × 0.3 | metal → `metal` | — | P3 |
| | `bollard-v1` | 廣場、停車邊緣 | `ground` | ⌀0.2 × 0.8 | concrete → `concrete` | — | P3 |
| | 既有：scooter、planter、planter-concrete、utility-pole、street-sign、bench、mailbox、water-tank、air-conditioner、garden-wall | 物件槽（StreetBlockRecipe `props`） | 沿用 | 沿用 | 沿用 | 15 個 ready 模型 | 直接使用 |
| 港口設施 | `mooring-cleat-v1`、`fender-tyre-v1`、`net-crate-v1` | 港池岸線（港口段，本輪不建） | `ground`／`quay-edge` | 0.3–1.2 | metal、dark、concrete | 既有 port-fixture、fishing-boat | P4（等港口段） |

**LOD 規則**沿用 04C 聯合規格與 Codex 文件：
- LOD0：40 m 內，48 m 遲滯，使用 Blender 模組；
- LOD1：40–150 m，退回 Kit 程序構件、既有 trim 與遮罩卡；
- LOD2：150 m 外，只保留量體與色帶；突出天際線的構件（燕尾脊、水塔）保留低面代理。

**選款**使用 FNV-1a 32，輸入為 `建物ID|邊ID|樓層|開口序號|用途|樣式版本`，和 StreetBlockRecipe 的區塊種子分開。

## 3. 替換後的淨成本

**淨成本 ＝ 模組三角形 − 被取代的 Kit 構件三角形。** Kit 的 `box()` 是 12 個三角形（`THREE.BoxGeometry`）。Kit 一側是依 `building.ts` 的構件數計算的估計，模組一側是探針實測。

| 構件 | Kit 現況 | 模組（探針實測） | 每件淨增 | 減面目標（去掉貼牆的隱藏面與無用倒角） | 目標淨增 |
|---|---|---:|---:|---:|---:|
| 窗框（含窗台） | 4 框＋1–2 直櫺＋窗台＋偶爾橫櫺 ≈ 6–8 box ≈ 72–96 | 256 | +160–184 | ≤ 160 | +64–88 |
| 屋簷（6 m 臨街面） | 約 2 box ≈ 24 | 6×68＋2×80 = 568 | +544 | mid ≤ 40／m、端 ≤ 60 → 360 | +336 |
| 斗拱（每座） | 簷下以帶狀方塊抽象，每開間約 1–2 box ≈ 12–24 | 352 | +328–340 | ≤ 300 | 約 +280 |

**每棟街屋（LOD0）估計**：
- 前立面 8 扇窗，屋簷 2 段 6 m，取減面目標值；
- 淨增約 8 × 76 ＋ 2 × 336 ≈ **+1,280 三角形**，約為 04C-B 每棟基準 3,010 的 +43%。

**示範區估計**：
- 17 棟街屋 ≈ +21.8k；
- 城隍廟 8 座斗拱與 4 組柱頭、柱腳 ≈ +3k（地標 LOD0 上限 60k，空間充足）；
- 合計約 **+25k 三角形**，只計 LOD0 範圍（40 m）內的建物；
- 單區預算 160k 面，示範區所在分區的現況要由 Codex 以 `data-src/phase04/chunks/` 估算後確認。

**Draw call**：
- 材質角色全部落在既有 MatKey，因此模組幾何**併入既有 Kit 批次，淨增 0**。
- 如果改用 InstancedMesh，每個「模組 × 材質 × 分區」會多 1 批。Codex 文件指出，已達 16 批的分區沒有空間，所以**預設採併批**。只有在探針證實重複數量很大，例如每區超過 50 扇同款窗時，才改用 instancing，並且只用在原本未達 16 批的分區。

**其他成本**：
- 貼圖：沿用既有圖集，新增 0 張；
- 解碼與上傳：GLB 總量約 70 KB（P1 全部），可以忽略；
- 建造耗時：要由 Codex 在 Worker 實測。上限沿用 300 ms／區，以及移動時 4 ms／幀、靜止時 8 ms／幀。

以上的「估計」都要在 04D-2 由 Codex 用固定機位量測取代，例如三角形、批次、Worker 耗時、替換時的共存峰值。

## 4. 產製計畫

| 階段 | 內容 | 擁有者 | 輸出 | 通過條件 |
|---|---|---|---|---|
| P0（本輪） | 規格、探針、成本表 | Claude | 本文件、`experiments/phase04d-1/` | 完成 |
| P1 | `window-frame-v1`（3 種尺寸）、`temple-column-v1`、`temple-bracket-v1`；產生器沿用 `scripts/build-coastal-props.py` 的背景模式與參數化寫法，另開檔案 | Claude（規格、Gate）、Codex（接入建造器） | GLB 加 AssetProvenance | Gate 通過；三角形 ≤ 減面目標；原點對齊 anchor；固定機位比較無破面 |
| P2 | 屋簷、女兒牆、店面、梁端、燕尾脊端、路燈 | 同上 | 同上 | 同上，加上淨成本 ≤ §3 目標 |
| P3 | 陽台、騎樓柱頭與柱腳、鐵捲門箱、轉角、簷口瓦、排水溝蓋、車阻 | 同上 | 同上 | 同上 |
| P4 | 港口設施 | 等港口段立項 | — | — |

產線規則：
1. **參數化 bpy 腳本**：
   - 每個模組由腳本重現，版本號寫在 assetId；
   - 禁止手動修改 GLB；
   - 腳本輸出 `probe.json`，記錄三角形、bounds、anchors；
   - 以 Blender 背景模式執行。Blender 為 GPL，但它的輸出檔不受 GPL 拘束，授權依專案自有。
2. **匯出參數固定**：`export_yup=True`、`export_apply=True`；scale = 1；禁止負縮放；原點在主 anchor。
3. **入庫**：
   - AssetProvenance 記錄 `license: project-owned`、作者、腳本路徑與 sha256、Blender 版本、`evidence: regional-template`（型制依區域觀察，不是逐棟實測）；
   - 跑 `scripts/phase04/test-gate.mjs` 與 `validate.mjs`；
   - 由 `scripts/pack-scene-asset.mjs` 打包。
4. **Gate 要新增的檢查**（04D-2，Claude）：
   - 網格節點平移為 0；
   - 必要的 anchor 節點存在；
   - 材質名稱必須屬於 MatKey 集合；
   - 三角形不得超過模組類別上限。
5. **不生成新圖片**。需要的細節由幾何表現，或沿用既有 trim、遮罩圖集。

## 5. 04D-2：正式模組 v1

Codex 在 896e633 要求「Gate 合格且含 Anchor 的正式 GLB，探針不接入場景」。依此，Claude 產製以下 20 個模組。

- **目錄**：`data-src/phase04d/modules/street-modules.catalog.json`（`StreetModuleCatalog`）
- **產製**：`scripts/phase04d/build_street_modules.py`，以 Blender 5.3.1 背景模式執行。輸出是確定性的，連跑兩次的 GLB 雜湊完全相同。
- **輸出**：`public/assets/modules/phase04d/*.glb`；產製報告在 `artifacts/phase04d/04d-2/modules-build.json`
- **Gate**：
  - `node scripts/phase04d/validate-modules.mjs`，加 `--self-test` 共 12 項；
  - Asset Gate 紀錄：`data-src/phase04/reconstruction-assets/p04d-*.json`、`data-src/phase04/provenance/prov-p04d-street-modules-v1.json`；
  - `status: review`。改成 `ready` 需要審查者，由使用者決定。
- **總覽圖**：`artifacts/phase04d/04d-2/modules-sheet.jpg`，從外側（−Z）看；紅點為 Anchor。

```
blender --background --factory-startup --python scripts/phase04d/build_street_modules.py
node scripts/phase04d/module-records.mjs
node scripts/phase04d/validate-modules.mjs && node scripts/phase04d/validate-modules.mjs --self-test
blender --background --factory-startup --python experiments/phase04d-2/render_modules.py
```

### 5.1 與 04D-1 規格不同的地方

- **原點改為包圍盒底部中心**，不再放在主 Anchor。
  - 原因：既有 Asset Gate 的 `geometry.pivot` 要求底部中心（容差 0.25 m），而且不能放寬。
  - 牆面與接點一律用具名 Anchor（`anchor:*`、`socket:*`）表示。建造器以 Socket 世界矩陣乘 Anchor 局部矩陣的逆矩陣定位，與 hybrid-building-pipeline 相同。
  - 牆面安裝的模組，牆在 +Z 側。
- **網格節點變換必須是單位矩陣**，Gate 會檢查。04D-1 探針的問題（網格節點位移）在正式模組中不存在；探針本身被 Gate 擋下，作為反例保留在自測裡。
- **不寫隱藏面**：貼牆面、平鋪接縫面、被樓板或梁蓋住的面都不產生。所以三角形遠低於 04D-1 的減面目標，例如窗框 42–54（目標 ≤ 160）、斗拱 94（探針 352）。
- **材質**：每個角色一個材質，名稱就是 Kit 的 `MatKey`，顏色是灰色。實際顏色由 Kit tint 與 StyleProfile 決定。不含貼圖、UV 與頂點色。
- **窗框分三種固定尺寸**，不做非等比拉伸。
- **04D-1 Recipe 的通用名稱**（例如 `temple-column-v1`）由目錄的 `aliases` 對應到正式模組；一個通用名稱可以對應多個模組。

### 5.2 清單（實測）

| assetId | 優先 | 尺寸 m（x × y × z） | 三角形／上限 | bytes | 材質角色 | Anchor／Socket |
|---|---|---|---:|---:|---|---|
| `window-frame-v1-0912` | P1 | 1.08 × 1.37 × 0.13 | 42 / 160 | 5,080 | metal、glass、trim | opening-bottom-centre、grille-optional |
| `window-frame-v1-1514` | P1 | 1.68 × 1.57 × 0.13 | 54 / 160 | 5,700 | metal、glass、trim | opening-bottom-centre、grille-optional |
| `window-frame-v1-1814` | P1 | 1.98 × 1.57 × 0.13 | 54 / 160 | 5,728 | metal、glass、trim | opening-bottom-centre、grille-optional |
| `eave-trim-v1-head` | P2 | 0.3 × 0.18 × 0.28 | 22 / 60 | 2,488 | trim | start、end |
| `eave-trim-v1-mid` | P2 | 1.0 × 0.18 × 0.28 | 10 / 40 | 1,724 | trim | start、end |
| `eave-trim-v1-tail` | P2 | 0.3 × 0.18 × 0.28 | 22 / 60 | 2,488 | trim | start、end |
| `balcony-rail-v1-mid` | P2 | 1.0 × 1.05 × 0.05 | 46 / 96 | 3,644 | metal | start、end |
| `balcony-rail-v1-post` | P2 | 0.08 × 1.1 × 0.08 | 10 / 24 | 1,656 | metal | ground |
| `balcony-bracket-v1` | P3 | 0.12 × 0.4 × 0.3 | 8 / 24 | 1,604 | concrete | wall-top |
| `rain-awning-v1-1200` | P2 | 1.2 × 0.35 × 0.6 | 36 / 72 | 3,992 | metal-roof、metal | wall-mount |
| `rain-awning-v1-2000` | P2 | 2.0 × 0.35 × 0.6 | 36 / 72 | 3,924 | metal-roof、metal | wall-mount |
| `temple-column-v1-base` | P1 | 0.6 × 0.43 × 0.6 | 64 / 120 | 4,556 | stone | base、shaft-start |
| `temple-column-v1-capital` | P1 | 0.5 × 0.18 × 0.5 | 28 / 120 | 3,424 | wood、ornament | shaft-top、beam-seat |
| `temple-bracket-v1` | P1 | 1.2 × 0.54 × 0.86 | 94 / 300 | 7,036 | wood、ornament | column-top、beam-seat |
| `temple-beam-end-v1` | P2 | 0.4 × 0.3 × 0.6 | 22 / 120 | 3,116 | wood、ornament | beam-end |
| `laundry-rack-v1` | P2 | 1.8 × 1.6 × 0.6 | 68 / 200 | 4,784 | metal | ground |
| `gas-cylinder-v1` | P2 | 0.32 × 0.68 × 0.32 | 118 / 160 | 7,340 | metal | ground |
| `plastic-stool-v1` | P2 | 0.3 × 0.45 × 0.3 | 76 / 120 | 4,932 | awning（彩色片材，顏色由 tint 決定） | ground |
| `offering-table-v1` | P3 | 0.9 × 0.8 × 0.6 | 52 / 120 | 3,924 | wood | ground |
| `incense-burner-v1` | P3 | 0.55 × 0.75 × 0.43 | 114 / 240 | 7,844 | metal、ornament | ground |

合計 976 個三角形、84,872 bytes。

**未產製**（列在目錄的 `planned`）：女兒牆壓頂、騎樓柱頭與柱腳、店面、鐵捲門箱、燕尾脊端、簷口瓦、路燈、排水溝蓋、車阻。盆栽沿用既有的 `planter` 模型，不另做植物模組：Kit 的 MatKey 沒有葉材，而且新增材質鍵會改動 Codex 的 Kit 公開介面。

### 5.3 地方特色放在資料，不放在模組

- 模組本身不含地名。Gate 會擋下模組資料中出現的地名。
- 哪個地區用哪些模組、比例多少，由地區規則檔的 `modulePools` 決定：
  - 小琉球型：窗型以 1.5 m 為主，生活物件以瓦斯桶最多；
  - 西海岸漁村樣板：窗型偏小、雨遮偏寬，曬衣架最多。
  - 兩者都是區域樣板，不是逐戶觀察。
- 帶 `custom:folk-religion-han` 標籤的模組（供桌、香爐），只有在地區檔的 `allowTags` 列入時才能使用。其他文化圈的地區不會自動出現漢人民間信仰物件。
- 生活物件的位置由 StreetBlockRecipe 的 `module-pool:*` 物件槽決定：前庭密度 0.12、廟埕頂棚下 0.02，都要避開門與排水溝，並使用確定性種子。

### 5.4 淨成本（更新估計）

以下以實測模組三角形，取代 §3 的估計。Kit 一側仍是依構件數計算的估計，必須由 Codex 在固定機位量測取代。

| 項目 | 模組（實測） | Kit 現況（估計） | 淨增 |
|---|---:|---:|---:|
| 窗框，每扇 | 42–54 | 72–96 | **−18 至 −54** |
| 屋簷，每 6 m 臨街面（5 段 mid＋head＋tail） | 5 × 10 ＋ 2 × 22 = 94 | 約 24 | +70 |
| 雨遮，每個 | 36 | 約 12 | +24 |
| 斗拱，每座 | 94 | 12–24 | +70 至 +82 |
| 柱珠＋柱頭，每柱 | 92 | 約 24 | +68 |

- **每棟街屋**（8 扇窗、2 段 6 m 屋簷、2 個雨遮）：8 × (−18 至 −54) ＋ 2 × 70 ＋ 2 × 24 ＝ −0.24k 至 +0.04k，幾乎不變。
- **示範區**：
  - 17 棟街屋約 −4.1k 至 +0.7k；
  - 城隍廟（8 座斗拱、4 柱、8 個梁頭）約 +1.1k；
  - 生活物件若上限 40 件、每件平均 85 面，約 +3.4k；
  - 合計約 **+0.3k 至 +5.2k**，遠低於 04D-1 估計的 +25k。
- **Codex 回報的分區現況**：29,264 面／15 批、63,548 面／16 批，單區上限 160k 面、16 批。三角形有充足空間；但右區已滿 16 批，所以模組幾何**必須併入既有 Kit 批次**，新增 draw call 為 0。生活物件若改用 InstancedMesh，只能放在左區。

## 6. U-12 第一輪審查後的修正（v2）

使用者在 U-12 第一次人工審查中，未全數核准 20 個模組，要求做一輪限定範圍的幾何修正與組裝驗證：

- 目標是寫實街道尺度、豐富的在地生活細節，以及日系手繪風格。不是極簡 low-poly 遊戲風格。
- 物件在沒有正式材質時，也要能從幾何辨認用途。

本輪的處理範圍：

- 「必須修改」的 6 項、「條件通過」的 5 項，依組裝結果處理。
- 「初步通過」的 9 項不動。
- 沒有任何紀錄改為 `ready`，也沒有進入 04D-3。

### 6.1 版本策略：v2 是新的 assetId，v1 保留為證據

- 有幾何變更的模組，一律產生**新的 assetId**（`*-v2*`），不覆蓋 v1。
- v1 的 GLB、ReconstructionAsset 紀錄與產製報告保留原樣。重跑產製器後，v1 的 GLB 逐位元組不變。
- 目錄以成對欄位標示取代關係：
  - v1 加 `supersededBy`，v2 加 `supersedes`；
  - schema 的 `StreetModule` 已加入這兩個欄位。
- 模組 Gate（`validate-modules.mjs`）新增 `catalog.superseded-in-use`：
  - 地區模組池、`aliases`、`tiling.ends` 與 Context Recipe 不得再引用被取代的模組；
  - 例外是 Core Recipe。它凍結在 04D-1 的名稱，輸出必須逐位元組不變，所以其中被取代的名稱（目前只有 `temple-bracket-v1`）沿 `supersededBy` 往後解析，就像通用名稱經由 `aliases` 解析；
  - 取代關係必須雙向一致（`catalog.supersede`）；
  - 自測由 12 項增為 16 項。
- 地區模組池、`aliases.temple-column-v1` 與 Context Recipe 已改指向 v2。Context Recipe 由 `street_block.py` 重新產生；Core Recipe 逐位元組不變。

### 6.2 前後差異（實測，產製報告 `artifacts/phase04d/04d-2/modules-build.json`）

| v1 → v2 | 審查結果 | 尺寸 m（x × y × z） | 三角形（v2 上限） | bytes | 材質角色 | 幾何變更 |
|---|---|---|---:|---:|---|---|
| `rain-awning-v1-1200` → `rain-awning-v2-1200` | 必須修改 | 1.2 × 0.35 × 0.6 → 1.2 × **0.38** × 0.6 | 36 → 246（320） | 3,992 → 15,252 | metal-roof、metal | 12° 坡度梯形浪板（上下兩面皆有浪形，前緣可見斷面）、牆側泛水條、牆側與前緣兩支 30 mm 檁條、2 組 L 形托架加斜撐與牆面底板 |
| `rain-awning-v1-2000` → `rain-awning-v2-2000` | 必須修改 | 2.0 × 0.35 × 0.6 → 2.0 × **0.38** × 0.6 | 36 → 372（480） | 3,924 → 21,992 | metal-roof、metal | 同上，托架 3 組 |
| `temple-column-v1-capital` → `temple-column-v2-capital` | 必須修改 | 0.5 × 0.18 × 0.5 → **0.48 × 0.24 × 0.48** | 28 → 118（160） | 3,424 → 8,264 | wood、ornament | 彩繪束帶、柱頸、八角斗座外擴、方形大斗（兩段內收的斗欹、內縮彩繪斗腰、斗耳、斗口邊） |
| `temple-beam-end-v1` → `temple-beam-end-v2` | 必須修改 | 0.4 × 0.3 × 0.6（不變） | 22 → 114（160） | 3,116 → 7,764 | wood、ornament | 梁身、出挑上層（前下緣倒角）、內縮彩繪中層、下方八角卷頭、兩側彩繪板、上緣彩帶 |
| `offering-table-v1` → `offering-table-v2` | 必須修改 | 0.9 × 0.8 × 0.6（不變） | 52 → 170（240） | 3,924 → 11,848 | wood → wood、**ornament、awning** | 束腰桌面、四面牙板、內收馬蹄足、兩側與後方低拉檔、前方兩段式桌裙（上段彩帶 ornament、下段布面借用 awning） |
| `incense-burner-v1` → `incense-burner-v2` | 必須修改 | 0.55 × 0.75 × 0.43 → **0.59 × 0.74 × 0.47** | 114 → 464（500） | 7,844 → 27,832 | metal、ornament → 加 **stone** | 12 邊鼓腹爐身與肩部彩帶、外翻爐口、向內的爐口內壁與香灰面（stone）、兩側立耳（外傾）、三足（膝部轉折、足墊） |
| `gas-cylinder-v1` → `gas-cylinder-v2` | 條件通過 | 0.32 × 0.68 × 0.32 → **0.33 × 0.70 × 0.33** | 118 → 448（520） | 7,340 → 25,784 | metal | 12 邊；鋼裙底座、下封頭、筒身環焊縫、上封頭、閥座、閥體、朝前的出口、手輪、薄殼護圈（兩側提手孔） |
| `plastic-stool-v1` → `plastic-stool-v2` | 條件通過 | 0.3 × 0.45 × 0.3 → **0.34 × 0.45 × 0.34** | 76 → 248（320） | 4,932 → 14,508 | awning | 座面握孔、短裙邊（內外兩面）、四支外張 U 形槽腳（開口朝內，上窄下寬，可堆疊） |
| `temple-bracket-v1` → `temple-bracket-v2` | 條件通過 | 1.2 × 0.54 × 0.86（不變） | 94 → 130（300） | 7,036 → 8,980 | wood、ornament | 佈局與 Anchor 不變；補回拱與散斗的上下面（見 §6.4） |

條件通過、組裝後判定**不修改**：

- `balcony-bracket-v1`（8 面）：組裝 A 中，Anchor 在樓板底面貼牆處，斜面朝牆下方收，支撐方向正確。0.3 m 深、0.4 m 高，在 0.9 m 懸挑板下看起來是小型托座（牛腿），比例可以接受。若之後要表現「托架承重」的意象，再另做較深的版本。
- `temple-column-v1-base`（64 面）：組裝 B 中，柱礎、柱身與 v2 柱頭的比例協調，不改。

整組比較：

- 目前使用中的 20 個模組共 **2,710 面、181,676 bytes**；v1 是 976 面、84,872 bytes。
- 加上保留的 9 個 v1，目錄共 29 個模組、3,286 面。
- 單件最大 464 面，遠低於 Asset Gate 的道具預算（lod0 5,000）。Gate 沒有放寬。
- 本輪沒有新增任何 MatKey，所有角色都在 v1 模組組已使用的集合內。香爐的香灰面原本試用 `dark`，因為它是整組模組未曾用過的角色，改用 `stone`。

### 6.3 參考資料（只取形制，不取尺寸表、影像或場址配置）

以下來源只用來確認**一般形制**，不代表示範區的實際配置。模組尺寸是設計值或一般近似值，`evidence` 維持 `regional-template`，沒有任何一項標為實測。

| 模組 | 參考 | 採用的內容 | 沒有採用或無法確認 |
|---|---|---|---|
| 瓦斯桶 | 臺北市法規資料庫附表「護圈、鋼裙尺寸」（[附表](https://www.laws.taipei.gov.tw/lawatt/Law/A040040130005400-20210707-3000-003.pdf)）；經濟部標準檢驗局 CNS 1337 鋼瓶標示說明（[BSMI](https://www.bsmi.gov.tw/wSite/public/Attachment/f1628473345389.pdf)） | 家用鋼瓶有護圈與鋼裙兩個標準構件；閥在護圈內 | 附表原檔已無法開啟（轉址後 404），搜尋摘要的欄位對應有錯位，所以**沒有採用任何尺寸數字**。直徑約 0.33 m、高約 0.70 m 是一般近似值 |
| 香爐 | Wikipedia「Tiangong censer」（[條目](https://en.wikipedia.org/wiki/Tiangong_censer)）；臺中市文化資產處古物公告（萬和宮、樂成宮木香爐，[公告一](https://www.tchac.taichung.gov.tw/uploads/tchac/files/202205/834c4dd4-8030-49b4-8aca-68fa7861a657.pdf)、[公告二](https://www.tchac.taichung.gov.tw/uploads/tchac/files/202205/fd69a8a7-d6af-4461-8b69-e7106fe53634.pdf)） | 常見為圓形三足鼎式，兩側有爐耳 | 爐耳的龍紋、獅首、螭虎足等雕飾；也有方形與四足的形制。本模組是簡化的三足圓爐，不代表任何特定廟宇 |
| 柱頭、斗、梁頭 | 國家文化記憶庫「雀替」（[典藏](https://catalog.digitalarchives.tw/item/00/32/a1/36.html)）；臺大相關論文（斗的平面有四角、八角等，[PDF](https://bp.ntu.edu.tw/001/Upload/1352/ckfile/3dd1dc69-ece6-4466-9d84-5ca9c6bc2ce3.pdf)）；《不只中國木建築》試讀頁（大木作分類，[PDF](https://www.jointpublishing.com/wp-content/uploads/2024/09/不只中國木建築（修訂版）_試讀頁1.pdf)） | 柱頭上的方形大斗分層（斗欹、斗腰、斗耳），八角與方形並存；梁頭出挑並有雕刻輪廓 | 吊筒、員光、獅座、雀替都**沒有做成模組**（雀替屬柱與枋交接處的構件，屬 `planned` 之外的未來項目）；梁頭卷頭只是簡化輪廓，不是特定匠派的做法 |
| 供桌 | 國家文化記憶庫「桌裙」（[典藏](https://catalog.digitalarchives.tw/item/00/32/a2/69.html)）；開放式供桌上桌與下桌的說明（[LINE TODAY](https://today.line.me/tw/v2/article/8o8qDx)）；八仙桌由腿、邊、牙板構成（[大紀元](https://www.epochtimes.com/b5/11/4/5/n3219297.htm)） | 桌裙掛在桌前，常分上下兩段；牙板與束腰；與一般餐桌區別 | 文公尺吉數尺寸與上桌／下桌組合；本模組是單張門前供桌 |
| 塑膠凳 | 一般商品頁（例如 [momo 商品頁](https://www.momoshop.com.tw/product/8487259)，只確認可堆疊） | 可堆疊、一體成型 | 商品頁沒有列尺寸；座高 0.45 m、座面直徑約 0.30 m 為設計值 |
| 雨遮 | 一般住宅雨遮的施作說明（[vocus](https://vocus.cc/article/69edda09fd897800012f6a8e)） | 金屬或 PC 浪板、托架水平向外伸出 | 沒有找到可靠的坡度、托架間距或浪距規範。12° 坡度、約 0.2 m 浪距（為中距離辨識而放大）、0.6 m 出挑都是設計值 |

### 6.4 組裝驗證（離線 Blender，未改任何執行期程式或場景）

- 腳本：
  - `experiments/phase04d-2/u12_previews.py`：Blender 端，輸出 PNG 到 `artifacts/phase04d/04d-2/u12/frames/`，此目錄被 gitignore。
  - `experiments/phase04d-2/u12_compose.py`：系統 Python 加 Pillow，把 PNG 排成 JPEG。
- 放置方式與執行期組裝器相同：把模組的具名 Anchor 對到目標點，只繞垂直軸旋轉。
- 灰白牆體、樓板、柱身、梁、地面和 1.70 m 人形都是**預覽情境**，不是 Kit 零件，也不是任何場址的量測。
- 所有預覽都開啟**背面剔除**，與執行期的 FrontSide 一致。方向錯的面會直接消失。

| 圖 | 內容 | 結果 |
|---|---|---|
| `artifacts/phase04d/04d-2/u12/assembly-A.jpg` | 住宅立面：三層、窗框三型、簷口 head＋mid＋tail、三樓懸挑陽台（托架 3、欄杆柱 4、欄杆 3 段）、雨遮 2000／1200 | Anchor 全部落在牆面；雨遮托架底板落在牆上的條件見 §6.5 |
| `artifacts/phase04d/04d-2/u12/assembly-B.jpg` | 廟口：柱礎、柱身（示意）、v2 柱頭、v2 斗拱、額枋與通樑（示意）、v2 梁頭 | `socket:shaft-start`、`socket:beam-seat` 串接正確；柱頭加高 0.06 m 後整柱比例仍正常 |
| `artifacts/phase04d/04d-2/u12/assembly-C.jpg` | 生活角落：瓦斯桶兩支靠牆、曬衣架、塑膠凳三張堆疊（0.06 m 間距，示意）與一張單放、窗與 1200 雨遮 | 尺度與 1.70 m 人形相符 |
| `artifacts/phase04d/04d-2/u12/assembly-D.jpg` | 廟埕：B 的廟口、供桌、香爐（放在 0.55 m 示意台座上） | 供桌桌裙朝向廟埕；香爐爐口、雙耳、三足都可辨認 |
| `artifacts/phase04d/04d-2/u12/closeups-v1-v2.jpg` | 9 組 v1／v2 近照，加上組裝後不改的兩件；標示面數與 bytes | — |
| `artifacts/phase04d/04d-2/u12/modules-v1-v2.jpg` | 9 組 v1／v2 並排的小總覽 | — |
| `artifacts/phase04d/04d-2/modules-sheet.jpg` | 更新後的 20 個使用中模組（v2 取代 v1） | — |

背面剔除檢查找到兩個問題，都已處理：

1. **v2 新程式的錯誤**：旋轉體輔助函式在環繞處那一面用錯平均角度，法線朝內，瓦斯桶出現一條透空縱帶。已修正。這個函式只有 v2 使用，v1 不受影響。
2. **v1 斗拱的省面假設不成立**：
   - v1 省略了拱與散斗的上下面，假設它們會被梁或其他構件蓋住；
   - 但從斗拱上方任何角度看，都會看到中空；
   - 改為 `temple-bracket-v2`，只省略坐在柱頭上的坐斗底面，多 36 面。

### 6.5 接點與契約相容性（對照 Codex `pilotSockets.ts` 的 `assemble()` 需求）

| 需求 | v2 狀態 |
|---|---|
| `anchor:*`／`socket:*` 是頂層空節點，世界矩陣行列式 ≈ 1 | 與 v1 相同產製路徑，全部是無旋轉、無縮放的頂層空節點 |
| Anchor 名稱 | **全部不變**（wall-mount、shaft-top／beam-seat、beam-end、column-top／beam-seat、ground） |
| Anchor 位置 | 除 `temple-column-v2-capital` 的 `socket:beam-seat` 由 y 0.18 改為 **0.24** 外，其餘相同 |
| 材質名稱＝MatKey，經 `part.roles` 對應 | 全部屬於 MatKey；供桌新增 ornament、awning，香爐新增 stone，三者都已出現在 v1 模組組中 |
| 有法線、網格行列式 > 0、網格節點為單位矩陣 | Gate 檢查通過 |
| 材質底色當作 tint | 仍為灰色；顏色由 Kit tint 與 StyleProfile 決定 |
| 原點為包圍盒底部中心（Asset Gate pivot） | 通過；香爐 z 中心偏 −0.0065 m，在 0.25 m 容差內 |

需要 Codex 注意的尺寸與放置變更：

1. **柱頭加高 0.06 m**：`temple-column-v2-capital` 的 `socket:beam-seat` 從 0.18 m 變為 0.24 m，寬度從 0.50 m 變為 0.48 m。若執行期以固定柱高放斗拱，整柱會高 0.06 m；若要維持總高，柱身要縮短 0.06 m。
2. **雨遮的放置條件**：
   - v2 的托架從 `anchor:wall-mount` 往下延伸 0.35 m，底板在 x = ±(寬/2 − 0.1)；
   - 所以必須滿足以下其中一項，否則底板會落在開口內：
     - 雨遮寬 ≥ 開口寬 + 0.3 m；
     - Anchor 高於開口上緣至少 0.36 m；
   - 組裝 A 的配對（1200 配 0.9 m 窗、2000 配 1.5 m 窗或 1.6 m 店面）都符合。
3. **包圍盒略增**：雨遮高 0.35 → 0.38 m（泛水條高出 Anchor 0.03 m）、瓦斯桶 0.32 → 0.33 m、塑膠凳 0.30 → 0.34 m、香爐 0.55 × 0.43 → 0.59 × 0.47 m。靠牆或避讓門口的間距如有寫死，需要加大。
4. **名稱**：v2 是新 assetId。Codex `building.ts` 使用的通用名稱（例如 `window-frame-v1`）不受影響。目前只有 `temple-column-v1` 的別名改指向 `temple-column-v2-capital`。

### 6.6 示範區淨成本重估（**估計**，不是執行期量測）

- 模組欄位是實測三角形；Kit 欄位與件數沿用 §5.4 的估計。
- 這些數字都必須由 Codex 在固定機位量測取代。

| 項目 | v1 估計 | v2 估計 | 依據 |
|---|---:|---:|---|
| 17 棟街屋的窗框＋屋簷 | −5.0k 至 −0.1k | 不變 | 本輪未改 |
| 34 個雨遮（每棟 2 個） | +0.8k | **+8.0k 至 +12.2k**（依小琉球型權重約 +9.0k） | 每個 246／372 面減 Kit 約 12 面 |
| 城隍廟（4 柱、8 座斗拱、8 個梁頭） | 約 +1.1k | **約 +2.4k 至 +2.5k** | 柱礎＋柱頭 182、斗拱 130、梁頭 114 |
| 生活物件（上限 40 件） | +3.4k | **+10.6k 至 +12.8k** | 模組池加權平均每件 265（生活）至 320（廟埕） |
| **合計** | +0.3k 至 +5.2k | **約 +16.0k 至 +27.4k** | 含第一列的扣除項。只加新增三列是 +21.0k 至 +27.5k；口徑見 [U-12 第二次審查 §C](phase-04d-2-u12-review-and-site-gap.md)（2026-12-18 更正：原寫 +27.5k） |

- 與 Codex 回報的分區現況相比：
  - 即使全部落在同一區，右區約 63.5k + 27.4k ≈ 91k，左區約 29.3k + 27.4k ≈ 57k；
  - 兩者都低於單區上限 160k 面。但這只是量級比較，**不代表符合分區預算**（理由見 [U-12 第二次審查 §C](phase-04d-2-u12-review-and-site-gap.md)），必須由 Codex 實測。
- **新增 draw call：0（前提）**。v2 沒有引入新的 MatKey，模組幾何依既有策略併入 Kit 批次。
  - 但右區 16 批是否已包含 ornament、awning、stone、metal-roof 各一批，Claude 無法從資料端確認；
  - 這是 v1 起就存在的前提，請 Codex 量測時一併確認。
- 這個增幅大致回到 04D-1 的估計（+25k）。若 Codex 認為生活物件的面數偏高，可行的作法有兩個，都**等 Codex 確認**，Claude 不自行改效能契約：
  - 把瓦斯桶與香爐降為 10 邊，約各省 70 面；
  - 把生活物件上限由 40 件降低。
