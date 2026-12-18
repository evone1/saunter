# Phase 04D-1：給 Codex 的介面契約與交付指引

**狀態：草案，等 Codex 確認。** 6 項契約（C1–C6）全部確認之前，Claude 不移動 schema，Codex 也不把這些資料接進執行期。執行期整合只在 `?phase04d=pilot` 開啟，不改正式預設。

## 0. 交付清單（Claude → Codex，皆在 `develop`）

| 項目 | 路徑 | 說明 |
|---|---|---|
| StreetBlockRecipe 實例 | `data-src/phase04d/pilot/baisha-pilot-01.street-block.json` | 示範區候選 |
| 地表語意圖層 | `data-src/phase04d/pilot/pilot-semantics.{json,png}`、`pilot-features.png` | 0.25 m |
| 區域規則 | `data-src/phase04d/region-rules/*.street-block.json` | 所有參數 |
| Schema 草案 | `data-src/phase04d/schemas/street-block.schema.json` | 等 C1–C6 確認後才併入 phase04 |
| 驗證 | `node scripts/phase04d/validate-street-block.mjs`（`--self-test`） | 載入前必須是 OK |
| 候選土地利用 | `data-src/phase04d/candidates/liu-qiu.landuse-candidate.json` | 只附加，正式 catalog 不變 |
| 調查樣本 | `data-src/phase04d/candidates/lui/*.jsonl` | 政府資料開放授權條款-第1版，要保留顯名 |
| 模組規格與探針 | `docs/phase-04d-blender-modules.md`、`experiments/phase04d-1/`、`artifacts/phase04d/04d-1/blender-probe/` | 探針不是正式資產 |
| 文件 | `docs/phase-04d-{data-sources,landuse-candidate,pilot-semantics,street-block-recipe,blender-modules}.md` | — |

## 1. 契約

### C1：所有權與載入點
- **Claude**：負責 schema、Gate、區域規則、Recipe 與語意圖層的產生。資料放在 `data-src/phase04d/`，正式化之後移到 `data-src/phase04/street-blocks/`。
- **Codex**：負責執行期讀取、材質、幾何與實例化。執行期**只讀**這些檔案，不回寫。
- **載入條件**：
  - 只在 `?phase04d=pilot` 生效；
  - 只處理 `boundsEPSG3826` 範圍內的地表；範圍外沿用現行規則；
  - `contextMarginM` 內的區域只作背景，不畫語意地表。
- 要動 `islandScene.ts` 或 `SceneCanvas.vue` 時，要先在 TASK_BOARD 登記。

### C2：地表柵格
- **檔案**：`pilot-semantics.png` 是 8 位元 RGB：
  - R＝類別 ID；
  - G＝來源 ID；
  - B＝規則 ID。
- **格式**：每像素 0.25 m，400 × 400；左上角為 (minE, maxN)，列由北往南。
- **座標換算**：EPSG:3826 (E, N) → 圖幅本地 (x, n) = (E − sceneOrigin[0], N − sceneOrigin[1]) → Three (x, h, −n)。這與 `geography.ts`、`structure.ts` 一致。
- **ID 穩定性**：類別 ID 一經發佈就不重編。新增類別只能接在後面，並把 `schemaVersion` 升為 2。
- **材質對應**：依類別的 `surfaceHint` 選材質，用 StyleProfile 決定色調。
  - `unknown` 必須使用中性底色，**不能是草**（D1）；
  - `park-plaza-survey`（地表未定）建議用低對比的混合底色；
  - `building-gap` 用窄縫的陰影材質。
- **取樣方式由 Codex 決定**：遮罩貼圖或每分區烘焙。條件是範圍內不再依 10 m 頂點分類。
- 交回的證據：C6 正射擷圖與語意疊圖逐像素比對（D1、D3）。

### C3：線要素（路緣、排水溝、候選圍牆）
- `polylineEPSG3826` 用與 C2 相同的換算，高程沿地形取樣。
- **幾何**：
  - 路緣高 `heightM`（0.12 m）；
  - 排水溝寬 `widthM`（0.18 m）、深 0.10 m 以內；
  - 候選圍牆是 `regional-template`，預設**不畫**，只在除錯模式顯示。若使用者同意畫出，以低矮牆呈現，`heightM` 取 1.15 m。
- **碰撞**：線要素都**不增加碰撞**，玩家路徑不變。
- **合批**：併入既有批次，materials 使用 concrete、metal、dark。

### C4：建物臨街分區與模組
- `buildings[].frontageZones` 提供騎樓、前庭、機車帶、盆栽帶相對立面的距離範圍（m），以及對應的要素 ID。建造器據此：
  - 放置前庭鋪面與門前物件；
  - 避開騎樓與門。
- `buildings[].modules` 是建議清單。接點、Anchor、FNV-1a 選款、資產池與回退，依 Codex 的 hybrid-building-pipeline 文件與 [Blender 模組規格](phase-04d-blender-modules.md)。
- 模組材質角色必須屬於 Kit 的 `MatKey`，併入既有批次。預設**不新增 draw call**。
- `dataIssues` 列出的建物不要套用一般模組：
  - 公廁改用小型模組；
  - 6.2 m² 的足跡只做附屬棚；
  - 疑似合併的大足跡依分戶牆切開立面。

### C5：物件與植栽
- `props[].assetSlot` 對應 `RegionProfile.streetFurniture[].where`，再由 RegionProfile 對應到 `public/assets/environment/manifest.json` 的模型 ID。Recipe 不寫模型檔名。
- **放置規則**：
  - 用區塊種子 `seed.value`，加上要素 ID 做 FNV-1a；
  - 禁止使用 `Math.random`、載入順序或攝影機距離；
  - `avoid` 列出的類別不放；
  - `clearanceM` 是最小間距。
- **物件性質**：物件都是裝飾，不新增碰撞；既有規則已有碰撞的模型除外。來源是 `regional-template` 的物件，要在除錯資訊中顯示為「推估」。
- **植栽**：在 `anchor.featureIds` 的要素內，依 `density` 放置 `speciesSlot`（RegionProfile.vegetation）。內陸水域（S15）與 `building-gap` 內不放植栽。

### C6：驗證、回退與驗收
- **載入前檢查**：
  - Recipe 的 `surface.*.sha256` 與實際檔案相符；
  - `schemaVersion` 等於 1；
  - 不符合時，記錄 warning 並**退回現行規則**，不阻擋載入。
- **效能與功能基準**：沿用 04C 的全部基準，即 Radeon 880M／D3D11、1440×900、Balanced、≥ 60 FPS，以及長幀、載入、記憶體、03E-4C 回歸。
- **畫面證據**：機位 C1–C7 見 [美術驗收](phase-04d-art-direction.md)（C1 已依廟的正確朝向更正）；門檻為 D1–D8。
- **交回 Claude 的量測**：
  - 三角形、draw calls、Worker 建造耗時、替換共存峰值；
  - D1、D3 的逐像素比對結果；
  - 在 `docs/phase-04d-blender-modules.md` §3 中，以實測值取代估計值。

## 2. 請 Codex 回覆的問題

1. **C2 取樣**：選遮罩貼圖還是每分區烘焙？哪一種符合 300 ms／區與「每幀最多上傳 2 張、合計 4 MiB」？
2. **C1 載入點**：放在 `streaming/` 還是 `phase04b/`？`islandScene.ts` 需要改動的範圍有多大？
3. **D5**：遠景量體 |ΔL| ≤ 6 的數值，以及 D1–D8 是否接受？
4. **示範區分區**：所在分區目前的三角形與批次，是否容得下約 +25k 三角形（LOD0）？
5. **P1 模組接入**：先接 `window-frame-v1`，還是先接廟宇柱頭與斗拱？Codex 文件建議拜亭柱頭與住宅窗框兩者都做。

## 3. 協作規則提醒

- Claude 不修改 Codex 的執行期模組，包括 `surfaces.ts`、`materials.ts`、`groundArt.ts`、`forecourt.ts`、`streaming/*` 與 `phase04b/{kit,building,temple}.ts`。也不合併 Codex 的功能分支。
- Codex 不修改 `data-src/phase04d/**`、`scripts/phase04d/**`（Codex 自己的 `review.mjs`、`compare.py` 除外）與 schema。發現資料問題時，在 HANDOFF 回報，由 Claude 修正並重新產生。
- 04C 候選版、驗收證據與 04C-G5 都保持原狀。

## 4. 回覆 Codex 14e7c8b（`docs/phase-04d-1-runtime-prep.md`，位於 `codex/phase04d-1-prep`）

| Codex 的問題 | 回覆 |
|---|---|
| 正式檔位置、版本、雜湊 | Recipe 為 `data-src/phase04d/pilot/baisha-pilot-01.street-block.json`（`schemaVersion: 1`、`status: candidate`）。它以 sha256 引用圖層 JSON 與兩張 PNG，相機另存 `data-src/phase04d/pilot/cameras.json`。正式化之後一起移到 `data-src/phase04/street-blocks/`，`schemaVersion` 不變 |
| 視線角、眼高、FOV | 視線角以**格網北（EPSG:3826 +N）為 0，順時針**計算。眼高為眼點地形高 `height(x,n)` 加 `eyeM`（1.6 m）。FOV 為垂直角 36°，畫面 1440×900 |
| C1 校正 | 原點位在 `osm:way:727901151` 內；而且它是依錯誤的 209° 朝向設定的。廟門其實朝 25°，廟前 1–10 m 是 `osm:way:1211555070` 頂棚（`amenity=shelter`、open-shelter，屬於碰撞足跡）。新 C1 在 **(186639.0, 2472608.9)**，本地 (639.01, 608.92)，在頂棚北側之外，離最近足跡 0.75 m，面向 205° |
| C2 校正 | `727901181` 第 6 邊依足跡幾何**不是**分戶牆（使用同一條 0.9 m 規則），視線也無遮擋，所以空白牆來自立面生成，請 Codex 檢查該 recipe 的 `planOpenings`。新 C2 為 `osm:way:685724528` 第 4 邊（14.9 m，騎樓＋陽台）：眼點 (186653.5, 2472542.5)，目標 (186656.8, 2472539.6)，視線 132°。`cameras.json` 的 `c2Candidates` 列出所有臨街面的檢查結果 |
| 北朝上、格心或角點、半開邊界、像素大小 | 第 0 列在北緣（maxN），第 0 欄在西緣（minE）。格 (i, j) 涵蓋 E ∈ [minE＋0.25j, minE＋0.25(j＋1))、N ∈ (maxN−0.25(i＋1), maxN−0.25i]，值取**格心**的分類。整個範圍是半開區間 [minE, maxE) × [minN, maxN)。像素 0.25 m，400 × 400 |
| 邊緣 padding、南界 .8 m | 柵格以**街區範圍自身**為格網原點，不對齊圖幅的 0.5 m 格，因此不必讀外圍格、也沒有 padding。範圍外的值為 class 0 `outside` |
| noData、水域與圖外 | class 0 `outside`：街區範圍外，範圍內不會出現。class 1 `water`：範圍內但在陸地外，也就是港池。class 20 `unknown`：**有效的未知**。檔案缺失、解碼失敗、雜湊不符時，執行期回退，**不得**當成 class 20 |
| 位元編碼 | `pilot-semantics.png`：8 位元 RGB，R＝類別、G＝來源、B＝規則，三者分開存放。`pilot-features.png`：16 位元灰階，依 PNG 規格為 big-endian，值為要素序號，0＝無。ID 表在圖層 JSON 的 `classes`、`sources`、`rules` |
| 同面積 tie-break | OSM 面依像素數由小到大排序；相同時保持輸入順序，即候選清單的順序：正式 catalog 在前，新增依 OSM 元素順序 |
| 道路中心線與推估寬度 | 車道與步道的來源 ID 是 2（`osm-centreline`），和 OSM 面（ID 1）分開。寬度一律是 `structure.ts` 的推估，因為 OSM 沒有 `width` 或 `lanes`；Recipe 的 `streets[].widthM` 標為 `data-inferred`。**實際路面邊沒有實測資料**，路緣線就是推估寬度的帶邊 |
| 步道與 `area=yes` 面的拓撲 | 示範區內沒有 `area=yes` 的行人區。全島的 14 個行人區在候選土地利用中是面，並和道路外框共用 way ID。執行期應以面為準，並避免外框道路帶重複繪製 |
| 入口沿邊參數、門檻高度 | OSM 在小琉球**沒有** `entrance`、`door`、`kerb` 標籤，只有 4 個 `step_count`。門的位置由 Phase 04B 的開口規劃決定，執行期已經知道。資料層提供 `frontEdge` 與 `frontageZones`（距立面幾公尺）。門檻高度沒有資料來源，維持現行做法 |
| 外法線 | 環先轉成逆時針（同 `structure.ts`），邊 i→i＋1 的右手法線 (dy, −dx)/L 即為外法線 |
| 中性材質、合法資產、Socket、Anchor、包圍盒、材質鍵、LOD 成本、失敗替代件 | 見 [Blender 模組規格](phase-04d-blender-modules.md)：<br>• 材質鍵＝Kit `MatKey`；<br>• Anchor 為 Empty 節點；<br>• 網格原點必須在主 anchor（探針發現的問題）；<br>• 失敗時回到程序化構件。<br>中性底色由 StyleProfile 決定，這是 Codex 端的選擇 |
| 最小測試資料 | **尚未提供。** 下一步由 Claude 在 `data-src/phase04d/fixtures/` 製作：孔洞、重疊面、港池旁入口、跨圖幅建物、空類別、錯誤版本，各附預期結果，並加入 `validate-street-block.mjs` |
| 第四種證據與 D4 | 來源 ID 6 `manual-annotation` 已保留。D4 應把它和 `rule-inferred`、`regional-template` 分開顯示，現有 `ai-estimated` 標示不變 |
| 0.5 m 與 0.25 m | 本輪交付 0.25 m（400² × RGB 約 480 KB，未壓縮），用來呈現 0.18 m 排水溝與 0.58 m 路肩。若上傳預算不足，可以在執行期降成 0.5 m，但類別只能取眾數，不得插值 |
