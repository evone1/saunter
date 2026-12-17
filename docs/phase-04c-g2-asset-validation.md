# 04C-G2 素材驗收：鐵件 trim、有框窗戶 trim、廟門 v2

- 日期：2026-12-17。審查者：Claude Code（視覺＋數值驗收；**使用者驗收待確認**）。
- 腳本：`scripts/phase04c/g2_process.py`（`--validate` 只產生量測與審查圖）。
- 量測：`artifacts/phase04c/04c-g2/validation/metrics.json`。
- 審查圖：`artifacts/phase04c/04c-g2/validation/*.jpg|png`。
- 原圖保留在 `data-src/phase04/images/incoming/`，未覆蓋，sha256 寫在紀錄中。
- Asset Gate 標準沒有放寬。新增的檢查都比原本嚴格（見 §5）。

## 1. 結論

| 素材 | 判定 | 分類 | 發佈 |
|---|---|---|---|
| `p04-trim-ironwork-v1` 鐵件 | **通過（附註）** | 1：裁切、透明處理後可用；其中 2 種圖樣限 LOD1 使用（分類 2） | `public/assets/phase04/textures/p04-trim-ironwork-v1/` |
| `p04-trim-window-framed-v1` 有框窗戶 | **通過（附註）** | 1：裁切到不透明核心即可用；排除 1 格（分類 2）；缺 2 種窗型 | `public/assets/phase04/textures/p04-trim-window-framed-v1/` |
| `p04-card-temple-door-v2` 廟門 | **不通過** | 3：必須重新生成 | 不發佈；紀錄 `status: rejected`，附重新生成提示詞 |

三張原圖都內嵌 C2PA 資訊（`caBX` chunk）：

- `claim_generator` 為「OpenAI Media Service API」；
- 動作為 `c2pa.created`、`c2pa.converted`、`c2pa.watermarked.unbound`；
- 時間 2026-12-16 16:54 UTC。

這些資訊以位元組掃描讀出，**沒有驗證簽章**（本機沒有 C2PA SDK），所以 provenance 標記為 `dateStatus: c2pa-unverified`。

缺少的資料如實標示，沒有補寫：

- 實際輸入的提示詞（`promptStatus: requested-spec-only`，只記錄規格提示詞）；
- 是否上傳參考圖（`referenceImages: not-recorded`）。

## 2. `p04-trim-ironwork-v1`（P0-1）

### 2.1 符合規格的部分

- 6 種圖樣都有，依序為：直條鐵窗、橫條鐵窗、五瓣花窗花、直條欄杆、鑄鐵花欄、水泥花格。
- 正面正交、透明背景。
- 無文字或符號。
- 手繪筆觸與 painted-coast 一致。
- 水泥花格與鐵件可以清楚分辨。

### 2.2 偏差與處理

| 問題 | 量測 | 分類 | 處理 |
|---|---|---|---|
| 原圖 1:1 1254²（規格 2:1、長邊 ≥ 1536） | — | 1 | 每格約 300–400 px，對 LOD1 足夠；近景卡片會上採樣約 1.0–1.3 倍 |
| 每格是有外框和角飾的獨立面板，不是延伸到兩側的連續帶 | — | 1 | 在兩端立柱的中心裁切，相鄰模組共用一根立柱。橫條鐵窗在 V 方向也從最外兩根橫條中心裁切 |
| 接縫 | 接縫兩側覆蓋率不一致的列：0–0.98%（門檻 ≤ 3%） | — | 通過 |
| 主體 alpha 為 238–252（會微透） | 328,597 px | 1 | ≥ 224 設為 255 |
| 孔洞內的半透明霧，以及零散斑點 | 220,277 px 的 alpha 1–15；39 個斑點 | 1 | 刪除 |
| 軟邊 | 處理前 1.55–1.80 px，處理後 1.26–1.62 px（門檻 ≤ 2 px） | — | 通過 |
| 色彩為低彩度綠（平均 RGB 約 85/97/83），規格為藍灰／石墨 | — | 附註 | 在色票內，台灣鐵窗常見綠漆，不轉色。地區可用 `colorMultiplier` 調暗 |
| 直條鐵窗：條寬／間距 0.303（規格 0.176，**+72%**）；以 125 mm 間距設 UV 時條寬約 38 mm | — | **2** | **只准用於 LOD1**，烘入窗戶 trim。近景仍用幾何 |
| 直條欄杆：0.25（規格 0.157，**+59%**）；條寬約 35 mm | — | **2** | **只准用於 LOD1** 卡片 |
| 橫條鐵窗：0.27（規格 0.227，+18.8%） | — | 通過 | 在 ±20% 內 |
| 兩種欄杆畫了上扶手（規格要求不畫） | — | 1 | 合約另給 `uvNoTopRail`，幾何有扶手時改用 |

說明：條寬偏粗在遠景反而有利，LOD 評估中直條欄杆在 120 m 仍可維持覆蓋率。不過偏粗**不符合**規格的 ±20%，所以這兩種限用 LOD1。這是用途限制，**不是放寬標準**。

### 2.3 審查圖

- `ironwork-modules.jpg`：每個模組重複 3 次，可檢查接縫。
- `ironwork-backgrounds.jpg`：灰泥、紅磚、天空、深色四種背景，無白邊或黑邊。
- `ironwork-alpha-source.png`、`ironwork-alpha-processed.png`：處理前後的 alpha 分級。
- `ironwork-mip-coverage.jpg`：box mip 與覆蓋率保持 mip 在 alphaTest 0.5 下的比較。

## 3. `p04-trim-window-framed-v1`（P0-2）

### 3.1 窗型

| 格 | 窗型 | 比例（寬／高） | 設計高度 | 左右框差 | 判定 |
|---|---|---|---|---|---|
| alu-slider | 鋁框雙扇橫拉窗 | 1.126 | 1.2 m | 0% | 通過 |
| alu-slider-transom | 橫拉窗＋上氣窗 | 0.832 | 1.5 m | 5.6% | 通過 |
| wood-4pane | 木框四分格（褐色，規格為淡綠） | 0.871 | 1.2 m | 0% | 通過（附註） |
| louvre | 玻璃百葉（浴室） | 0.688 | 0.8 m | 10.0% | 通過 |
| alu-transom-large | 大片固定窗＋三格氣窗（規格外） | 0.677 | 1.8 m | 0% | 通過 |
| enclosed-balcony | 封閉陽台鋁窗＋下方鋁板 | 1.174 | 2.2 m | 8.3% | 通過 |
| alu-tall-narrow | 細長鋁窗 | 0.365 | 1.8 m | 0% | 通過 |
| awning-open | 推射窗（開啟，有透視） | 1.291 | — | 6.7% | **排除（分類 2）**：違反正交要求 |

- 左右框差的門檻是 ≤ 15%，玻璃偵測為近似值，全部通過。
- 設計高度是地區樣板值，**不是實測**。

### 3.2 缺項與其他問題

- **缺項**：規格中的「古銅色四分格窗」與「玻璃店面」沒有畫。店面改由 P1 店面圖集補足（待使用者決定是否生成）。
- **其他**：
  - 玻璃全部用同一種天空反射，大量重複時可以看出來；
  - 沒有畫窗簾與室內光；
  - 部分窗畫了窗台或頂蓋。外挑兩端在核心裁切時切掉，每格的修剪量記在 `trimmedFromComponentPx`。
  - 原圖有零散的半透明斑點與淡光暈，裁到不透明核心後全部排除。

### 3.3 處理結果

- 7 格原樣；
- 7 格疊加直條鐵窗（`-vbar`）；
- 2 格疊加橫條鐵窗（`-hbar`，只做兩種橫拉窗）。

鐵窗依兩張圖的世界尺度合成（窗高、鐵條間距），所以這張圖 `derivedFrom: p04-trim-ironwork-v1`。

審查圖：`windows-cells.jpg`、`windows-atlas.jpg`、`windows-alpha-source.png`。

## 4. `p04-card-temple-door-v2`（U-03）：不通過

| U-03 驗收項目 | 結果 |
|---|---|
| 門釘門板；無人物、神祇、武器、文字、對聯、牌匾、廟名 | **不符**：中央畫了戴冠、著甲、披帛的門神人物。無文字、無兵器 |
| 1024×2048、RGB、不透明 | **不符**：887×1774；RGBA，門板只佔中央（不透明範圍 x 143–742），四周透明，左緣外有紅色暈染 |
| 門釘 7×5 | 不符：上下各 3 顆 |

- 處理方式：`status: rejected`，`outputs: []`，**沒有發佈**到 `public/`。
- 原圖放在 `incoming/`，讓 sha256 可以核對；這與 v1 被退件時的做法相同。
- 廟門維持 `temple.ts` 的幾何素面門加門釘（見 `../artifacts/phase04c/04c-g2/bench/compare-temple.jpg`）。
- 重新生成提示詞在紀錄的 `regeneration` 欄位。與 v1 的提示詞相比，加強了以下要求：
  - 門板必須填滿整張圖、不可有透明背景；
  - 負面詞明列人物、門神、武將、冠、甲、披帛。
- 審查圖：`door-v2-review.jpg`。

## 5. Asset Gate 變更（只增加，不放寬）

### 5.1 Schema

- `assetId` 允許 `trim`、`atlas`；
- `kind` 新增 `trim`、`atlas`，兩者都必須用 clamp；
- 新增 `derivedFrom`、`atlasLayout`、`cells`；
- 新增 provenance `generation.c2pa` 與 `dateStatus: c2pa-unverified`。

### 5.2 新增閘門檢查

| 代碼 | 擋下的情況 |
|---|---|
| `atlas.layout-missing` | trim 或 atlas 沒有版面或格子 |
| `atlas.slot-unaligned` | 槽不是對齊自身尺寸的 2 的冪次正方形（mip 會混到別的格子） |
| `atlas.cell-bounds` | 槽超出輸出，或內容貼到槽邊、留白不足 |
| `atlas.cell-overlap` | 槽重疊 |
| `atlas.mip-bleed` | 留白小於 2^maxMipLevel，或最小級的槽小於 2 texel |
| `atlas.cell-duplicate` | 格子 ID 重複 |
| `texture.derived-unknown` | `derivedFrom` 指向不存在的素材 |
| `texture.derived-not-ready` | ready 的素材衍生自未通過的素材 |
| `provenance.date-claimed` | `c2pa-unverified` 卻沒有 `generatedAt` 與 manifest ID |
| `texture.seam-unverified` | 會在 U 方向重複的 trim 沒有接縫檢查（擴充原有檢查） |

另有兩個警告：`provenance.date-unverified` 與 `provenance.c2pa-verified-claim`。

### 5.3 測試

- 新增 12 個 fixture（3 個正例、9 個反例）。
- `test-gate` 71 → **83/83**。
- `validate` 39 筆、0 BLOCK。

### 5.4 runtime manifest 未修改

`public/assets/phase04/textures/manifest.json` **沒有修改**，原因：

- `paint.ts` 讀取這個 manifest；
- Codex 的 `scripts/phase04c/verify-e.mjs` 斷言 manifest 恰好有 7 筆。

把 trim 加入 manifest 列入 Codex 接續清單。目前合約 `data-src/phase04/textures/lod-trim-contract-v1.json` 是唯一的索引。
