# Phase 04D-2：與 Codex 的介面契約同步

**狀態：C1–C6 已由 Codex 確認（`develop` 896e633）。Claude 已交付 Context、C7、C8 的資料與 Gate（§4），格式等 Codex 回覆。** 本文件是 04D-2 開工前的同步點。下表任一項標示「待 Codex」，Codex 就不把對應資料接進執行期；Claude 也不把 schema 移入 `data-src/phase04/`。Claude 本輪只產生自己擁有的候選資料、schema 與 Gate，不修改執行期、正式 catalog 或 `main`。

依據：
- [04D-1 契約 C1–C6](phase-04d-codex-contract.md)，含 §4 對 Codex 14e7c8b 的逐點回覆；
- Codex [`docs/phase-04d-1-runtime-prep.md`](https://github.com/evone1/saunter/blob/codex/phase04d-1-prep/docs/phase-04d-1-runtime-prep.md)（`codex/phase04d-1-prep` f61e833，未合併）；
- 使用者 04D-2 決策：U-09 Core＋Context、正式 catalog 暫不替換、WorldCover 只作輔助證據、U-06 不作為開工條件。

## 1. 同步狀態

| 項目 | 內容 | Claude | Codex |
|---|---|---|---|
| D1–D8 | 美術驗收門檻，含 D5 遠景 \|ΔL\| ≤ 6 | 已接受 Codex 的補充（同建物 ID 可見交集、另報輪廓缺失） | **已確認**（14e7c8b） |
| 示範區範圍 U-07 | [186591.0, 2472502.8, 186691.0, 2472602.8] | 不變，即 Core Area | **已確認** |
| 柵格慣例 | 北朝上、格心取值、半開區間、0.25 m、無 padding、class 0／1／20 的區別、位元編碼、tie-break | 已回覆（04D-1 契約 §4） | **已確認**：單張 400² RGBA 遮罩（640,000 bytes）、最近鄰取樣 |
| C1 所有權與載入點 | Claude 擁有資料、Gate、產線與模組規格；Codex 只讀，在 streaming 載入，接入 `islandScene.ts`（Codex 已鎖定），不改 Kit 公開介面 | 同意 | **已確認** |
| C1 補充：Context | Core／Context 讀取規則（§2.1） | 已提出 | 待 Codex。896e633 仍寫「核心外 20 m 僅背景」，這是 U-09 決定之前的規則 |
| C2 地表柵格 | 編碼不變 | — | **已確認** |
| C2 補充 | Context 圖層與 `SurfaceSemanticsTile` 外層描述（§2.2） | 已提出 | 待 Codex |
| C3 線要素 | 不變 | — | **已確認** |
| C4 臨街分區與模組 | 接入順序先窗框、再柱頭 | 同意 | **已確認** |
| C4 補充 | 模組 ID 改由模組目錄定義（§2.4） | 已提出 | 待 Codex |
| C5 物件與植栽 | 不變 | — | **已確認** |
| C5 補充 | 生活物件的模組池放進地區規則檔（§2.4） | 已提出 | 待 Codex |
| C6 驗證與回退 | 驗證腳本與 12 項自測，Codex 端已執行並通過 | — | **已確認** |
| C6 補充 | Context 與輔助圖層的回退規則（§2.2、§2.3） | 已提出 | 待 Codex |
| C7（新）輔助土地覆蓋 | ESA WorldCover，只作 10 m 等級的提示（§2.3） | 已提出 | 待 Codex |
| C8（新）模組目錄與模組 Gate | 模組規格、Anchor、材質鍵、三角形上限（§2.4） | 已提出 | 待 Codex 確認格式。**分工已定**：Codex 要求 Claude 提供 Gate 合格且含 Anchor 的正式 GLB，探針不接入場景 |
| 固定機位 | C1–C7 依 df36d79 校正，位置與視線不因 Context 改變 | 已交付 `data-src/phase04d/pilot/cameras.json` | **已確認**：C1 可站立；C2 可拍到 685724528，但畫面中央仍以磁磚牆柱為主，Codex 決定保留此機位 |
| 分區預算 | 示範區所在兩區現況 29,264 面／15 批、63,548 面／16 批 | +25k 面有理論空間；右區沒有新增批次的空間，所以模組必須併入既有批次 | **已確認** |

## 2. 本輪新增或調整的契約

### 2.1 Core Area 與 Context Area（C1 補充，U-09）

- 定義檔：`data-src/phase04d/pilot/areas.json`（`StreetBlockAreaSet`）。
  - **Core**：[186591.0, 2472502.8, 186691.0, 2472602.8]。這是比較基準：04D-1 的語意圖、Recipe 和機位都以它為準，檔案與 sha256 不變。
  - **Context**：[186571.0, 2472482.8, 186711.0, 2472642.8]，相對 Core 向西、南、東各外擴 20 m，向北外擴 40 m。範圍涵蓋：
    - 完整的城隍廟 `727901180` 與廟前頂棚 `1211555070`；
    - 北側道路 `232294160`、`1211216859`、`232294168`，以及石階 `232294158`、`232294159`；
    - 街屋 `727901173`–`727901179`。
- **讀取規則**：
  - Core 內一律讀 Core 圖層；
  - Core 外、Context 內才讀 Context 圖層；
  - Context 外沿用現行規則。
  - 兩個圖層的格線對齊，Context 的西界、北界與 Core 相差整數個 0.25 m 像素，重疊處可以逐像素比對。
- **驗收數字**：D1–D8 的面積與比例仍只在 Core 內計算。Context 只提供 C1 北側與廟前的連續地面，不改 C1–C7 的位置與視線。

### 2.2 `SurfaceSemanticsTile`（C2 與 C6 補充）

- `StreetBlockSurfaceLayer`（04D-1 的圖層 JSON）不變。
- 新增外層描述 `SurfaceSemanticsTile`，每個 Area 一份，放在 `data-src/phase04d/tiles/`。內容包括：
  - `areaRole`（core｜context）、`boundsEPSG3826`、`resolutionM`、`rows`、`cols`；
  - 以 sha256 引用圖層 JSON、類別 PNG、要素 PNG；
  - `auxiliary[]`：輔助圖層的引用與用途限制（§2.3）；
  - `overlap`：與其他 Area 重疊處的逐像素一致率；
  - `evidenceSummary`：各來源在陸地上的比例，以及未知比例。
- 這份描述就是 Codex 14e7c8b 所稱的 SurfaceSemanticsTile。它是街區層級，不是全島圖幅。全島圖幅仍等示範區驗收後再做（04D-1 計畫）。
- **回退**：
  - 任一引用的 sha256 不符、`schemaVersion` 不是 1，或兩個 Area 的格線不對齊時，執行期記錄 warning，**只停用該 Area**，退回現行規則。
  - Core 失效時，Context 也一起停用，以免只剩外圈。

### 2.3 C7：輔助土地覆蓋（ESA WorldCover）

- 資料：`data-src/phase04d/worldcover/`（`AuxiliaryLandCover`）
  - 來源 ESA WorldCover 10m 2021 v200，圖幅 N21E120，DOI 10.5281/zenodo.7254221；
  - 授權 CC BY 4.0；
  - 附 4326 原格裁切，以及 EPSG:3826 10 m 重取樣（格心最近鄰）。
- **用途限制**：
  - 只能用來決定 class 20 `unknown` 的**中性底色傾向**，例如樹冠下的落葉土色、建成區內的壓實土色；
  - 不得改變類別、來源或證據等級；
  - 不得畫出 10 m 方格邊界，要用至少 10 m 的柔邊過渡；
  - 不得決定 10 m 以下的細節。
- **顯名**：使用此圖層的畫面或發佈版，製作群名單（Claude 負責）要加上 `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`。
- **可信度**：與國土利用調查樣本比對，一致率 80.7%（519 點）。林地 96%、純住宅 92%；農業使用 0%，因為小塊農地全被判為樹木；裸露地 23%。所以農地與海岸裸地不能依 WorldCover 推估（[報告](phase-04d-worldcover.md)）。

### 2.4 C8：模組目錄與模組 Gate（C4、C5 補充）

- **模組目錄**：`data-src/phase04d/modules/street-modules.catalog.json`（`StreetModuleCatalog`）
  - 每個模組記錄：assetId、類別、Anchor、Socket、公尺尺寸、可變長度規則、材質角色、LOD、三角形上限、優先序與適用條件。
  - 材質角色必須屬於 Kit 的 `MatKey`。
  - 適用條件用通用標籤，例如 `roof:pitched`、`typology:shophouse`，不寫地名。
- **地區模組池**：`data-src/phase04d/region-rules/*.street-block.json` 增加 `modulePools`，由地區決定使用哪些模組與權重。小琉球特有的組合只出現在地區檔。
- **模組 Gate**：`scripts/phase04d/validate-modules.mjs`，檢查：
  - GLB 可讀；
  - 網格節點平移為 0，也就是原點在主 Anchor；
  - 必要的 `anchor:*` 節點存在；
  - 材質名稱屬於 `MatKey`；
  - 不含圖片或貼圖；
  - 三角形不超過上限；
  - 包圍盒與宣告尺寸相符。
- **產製分工**（依 Codex 896e633 的要求）：
  - 04D 街區模組的正式 GLB 由 **Claude** 產製，必須 Gate 合格並含 Anchor。04D-1 的探針不接入場景。
  - 產製腳本：`scripts/phase04d/build_street_modules.py`（bpy 背景模式）。輸出到 `public/assets/modules/phase04d/`，這是新目錄，不在 Codex 擁有的 `public/assets/models/**` 之內。
  - Asset Gate 紀錄：`data-src/phase04/reconstruction-assets/p04d-*.json` 與 `data-src/phase04/provenance/prov-p04d-street-modules-v1.json`，由 `validate.mjs` 檢查；模組專屬規則由 `validate-modules.mjs` 檢查。
  - `AI_COLLABORATION.md` §2 的「Blender、資產打包屬 Codex」**其他部分不變**。這只是 04D 模組的例外，已記入該文件。

## 3. 請 Codex 回覆

04D-1 契約 §2 的 5 個問題，Codex 已在 896e633 回覆：單張 RGBA 遮罩、streaming 載入、D5 ≤ 6、分區預算如上表、先窗框再柱頭。以下 5 題仍待回覆（Q8 已由 896e633 回答，保留供對照）：

6. **Context 載入**：U-09 之後，Context 不只是背景，而是另一張 560 × 640 的圖層，RGBA 為 1,433,600 bytes，在每幀 4 MiB 上限內。Codex 要分開取樣兩張，還是在執行期合成一張？若合成，請沿用 §2.1 的優先順序。
7. **C7 使用**：是否需要 WorldCover 提示？若不需要，C7 保留為資料，不接執行期。
8. ~~**C8 分工**~~：已回覆，由 Claude 產製正式 GLB。
9. **模組池**：`modulePools` 的權重與 FNV-1a 選款，是否和 hybrid-building-pipeline 的選款雜湊相容？
10. **固定機位**：用 `cameras.json` 擷取 C1、C2 後，C1 的頂棚與廟身是否可見？C2 的騎樓與陽台是否在畫面內？

**回覆方式**：
- 回覆寫在 Codex 自己的 Phase 文件，並在 HANDOFF 留言，逐項標示「確認」「修改（附理由）」或「不採用」。
- Claude 依回覆修改資料或 schema，重新產生後再交付。
- 雙方都確認之前，執行期只能在 `?phase04d=pilot` 試接，不改正式預設。

## 4. Claude 已交付（04D-2，皆在 `develop`）

| 項目 | 路徑 | 驗證 |
|---|---|---|
| 範圍定義 | `data-src/phase04d/pilot/areas.json` | B9 |
| Context 語意圖層 | `data-src/phase04d/context/context-semantics.{json,png}`、`context-features.png` | B2、B3、B4 |
| Context Recipe | `data-src/phase04d/context/baisha-pilot-01.context.street-block.json` | B1–B9 |
| SurfaceSemanticsTile | `data-src/phase04d/tiles/{core,context}.surface-tile.json`、`*-hint.png` | B10、`surface_tiles.py --check` |
| 輔助土地覆蓋 | `data-src/phase04d/worldcover/` | B11、`worldcover.py --check` |
| Loader 測試資料 | `data-src/phase04d/fixtures/<case>/{tile.json,expect.json,…}`，11 種 | `validate-street-block.mjs --self-test` |
| 模組目錄 | `data-src/phase04d/modules/street-modules.catalog.json` | B12、`validate-modules.mjs` |
| 正式模組 GLB | `public/assets/modules/phase04d/*.glb`，20 個 | `validate-modules.mjs`（含 12 項自測）、`validate.mjs`（Asset Gate） |
| 地區模組池 | `data-src/phase04d/region-rules/*.street-block.json` 的 `modulePools` | `validate-modules.mjs` |

**給 Codex 的接入提示**：
- 每個 fixture 的 `expect.json` 寫明 loader 應該 `load` 還是 `fallback`，以及 fallback 的原因，並附取樣點與預期類別，可以直接當 loader 的單元測試。
- RGBA 遮罩的 A 通道可以直接放 `*-hint.png` 的值。0 代表沒有提示。
- 依 Codex 的接入順序，先接窗框（`window-frame-v1-*`），再接柱頭。柱頭在 U-12 之後改為 `temple-column-v1-base`、`temple-column-v2-capital`、`temple-bracket-v2`（見 §5）。


## 5. U-12 修正輪：v2 模組（通知 Codex，接點與尺寸有變更）

使用者第一次審查 U-12 後，要求修正部分模組的幾何。Claude 依「不得靜默替換」的要求，以**新 assetId** 交付 v2，v1 原檔保留為證據。

細節見 [模組文件 §6](phase-04d-blender-modules.md)，包含前後差異、參考資料、組裝預覽與成本重估。所有模組仍是 `status: review`，等使用者第二次審查。

| v1（保留，標 `supersededBy`） | v2（地區池與 Context Recipe 已改用） | 對 Codex 的影響 |
|---|---|---|
| `rain-awning-v1-1200`／`-2000` | `rain-awning-v2-1200`／`-2000` | Anchor 不變；高 0.35 → 0.38 m；托架底板在 Anchor 下 0.35 m、x = ±(寬/2 − 0.1)；**雨遮寬 ≥ 開口寬 + 0.3 m，或 Anchor 高於開口上緣 ≥ 0.36 m** |
| `temple-column-v1-capital` | `temple-column-v2-capital` | **`socket:beam-seat` 0.18 → 0.24 m**；寬 0.50 → 0.48 m |
| `temple-bracket-v1` | `temple-bracket-v2` | 尺寸、Anchor 不變；補回可見面（+36 面） |
| `temple-beam-end-v1` | `temple-beam-end-v2` | 尺寸、Anchor 不變 |
| `offering-table-v1` | `offering-table-v2` | 尺寸、Anchor 不變；材質角色加 ornament、awning |
| `incense-burner-v1` | `incense-burner-v2` | 0.55 × 0.75 × 0.43 → 0.59 × 0.74 × 0.47 m；材質角色加 stone |
| `gas-cylinder-v1` | `gas-cylinder-v2` | 0.32 × 0.68 → 0.33 × 0.70 m |
| `plastic-stool-v1` | `plastic-stool-v2` | 佔地 0.30 → 0.34 m |

- **沒有新增 MatKey**。v2 用到的角色都已出現在 v1 模組組中。
- **目錄格式的增補**：
  - `StreetModule` 新增選填的 `supersedes` 與 `supersededBy`；
  - 解析規則：Core Recipe 凍結在 04D-1 名稱，其中被取代的名稱（目前只有 `temple-bracket-v1`）沿 `supersededBy` 往後解析；
  - 其他地方（地區池、別名、Context Recipe）不得引用被取代的模組，由 Gate 檢查。
- **成本（估計）**：示範區淨增由 +0.3k–5.2k 重估為約 +16.0k–27.4k 面（含窗框扣除項；2026-12-18 更正，原寫 27.5k）。這只是量級比較，不代表符合單區 160k 預算，必須實測。新增 draw call 為 0 的前提是：右區既有 16 批已包含 ornament、awning、stone、metal-roof。
- **請 Codex 回覆**（寫在 Codex 文件並在 HANDOFF 留言）：
  - Q11：右區 16 批是否涵蓋上述 MatKey？固定機位實測的模組淨增是多少？
  - Q12：柱頭加高 0.06 m，執行期要讓整柱加高，還是縮短柱身？
  - Q13：生活物件上限 40 件與每件約 250–460 面，是否接受？若不接受，Claude 可以把瓦斯桶和香爐降為 10 邊，或由 Codex 降低件數。效能契約不由 Claude 單方面修改。

## 6. U-12 第二次審查後（2026-12-18）

- 使用中 20 個模組**通過幾何審查**，但**未**改為 `ready`。理由是 `ready` 代表執行期可載入的完整核准，需要整合、效能與材質驗證。紀錄見 [U-12 第二次審查與街區診斷](phase-04d-2-u12-review-and-site-gap.md) §A。
- 給 Codex 的執行期注意事項見該文件 §A.2。
- 新增問題 Q14–Q17，見該文件 §H.3：
  - 截圖的執行期路徑；
  - 城隍廟頂棚在預設場景的繪製方式；
  - 局部地形修整；
  - 語意圖地表的採用。
