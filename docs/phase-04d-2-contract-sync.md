# Phase 04D-2：與 Codex 的介面契約同步

**狀態：Claude 端已提出，等 Codex 回覆。** 本文件是 04D-2 開工前的同步點。下表任一項標示「待 Codex」，Codex 就不把對應資料接進執行期；Claude 也不把 schema 移入 `data-src/phase04/`。Claude 本輪只產生自己擁有的候選資料、schema 與 Gate，不修改執行期、正式 catalog 或 `main`。

依據：
- [04D-1 契約 C1–C6](phase-04d-codex-contract.md)，含 §4 對 Codex 14e7c8b 的逐點回覆；
- Codex [`docs/phase-04d-1-runtime-prep.md`](https://github.com/evone1/saunter/blob/codex/phase04d-1-prep/docs/phase-04d-1-runtime-prep.md)（`codex/phase04d-1-prep` f61e833，未合併）；
- 使用者 04D-2 決策：U-09 Core＋Context、正式 catalog 暫不替換、WorldCover 只作輔助證據、U-06 不作為開工條件。

## 1. 同步狀態

| 項目 | 內容 | Claude | Codex |
|---|---|---|---|
| D1–D8 | 美術驗收門檻，含 D5 遠景 \|ΔL\| ≤ 6 | 已接受 Codex 的補充（同建物 ID 可見交集、另報輪廓缺失） | **已確認**（14e7c8b） |
| 示範區範圍 U-07 | [186591.0, 2472502.8, 186691.0, 2472602.8] | 不變，即 Core Area | **已確認** |
| 柵格慣例 | 北朝上、格心取值、半開區間、0.25 m、無 padding、class 0／1／20 的區別、位元編碼、tie-break | 已回覆（04D-1 契約 §4） | 待 Codex |
| C1 所有權與載入點 | 增加 Core／Context 讀取規則（§2.1） | 已提出 | 待 Codex |
| C2 地表柵格 | 不變。新增 Context 圖層與 `SurfaceSemanticsTile` 外層描述（§2.2） | 已提出 | 待 Codex |
| C3 線要素 | 不變 | — | 待 Codex |
| C4 臨街分區與模組 | 模組 ID 改由模組目錄定義（§2.4） | 已提出 | 待 Codex |
| C5 物件與植栽 | 不變。生活物件的模組池放進地區規則檔（§2.4） | 已提出 | 待 Codex |
| C6 驗證與回退 | 增加 Context 與輔助圖層的回退規則（§2.2、§2.3） | 已提出 | 待 Codex |
| C7（新）輔助土地覆蓋 | ESA WorldCover，只作 10 m 等級的提示（§2.3） | 已提出 | 待 Codex |
| C8（新）模組目錄與模組 Gate | 模組規格、Anchor、材質鍵、三角形上限；正式 GLB 的產製分工（§2.4） | 已提出 | 待 Codex |
| 固定機位 | C1–C7 依 df36d79 校正，位置與視線不因 Context 改變 | 已交付 `data-src/phase04d/pilot/cameras.json` | 待 Codex 在執行期擷圖確認 C1、C2 |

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
- **產製分工**（依 `AI_COLLABORATION.md` §2：Blender 程序化建模與 `public/assets/models/**` 屬 Codex）：
  - Claude 提供目錄、Gate，以及 `experiments/phase04d-2/` 的**參考原型**。原型用 bpy 基本體建模，用來驗證規格、尺寸和成本，不是正式資產。
  - Codex 決定正式 GLB 是否以原型為底，並在自己的產製腳本中輸出到 `public/assets/models/`，再經 Gate 與 AssetProvenance 入庫。
  - 若 Codex 希望 Claude 直接產製正式 GLB，請在回覆中說明，並同步修改 `AI_COLLABORATION.md` 的分工條款（需要雙方同意）。

## 3. 請 Codex 回覆

04D-1 契約 §2 的 5 個問題仍待回覆：C2 取樣方式、C1 載入點、D5、分區預算、P1 接入順序。另外新增 5 題：

6. **Context 載入**：Core 與 Context 是兩張資料紋理分開取樣，還是由 Codex 在執行期合成一張？若合成，請沿用 §2.1 的優先順序。
7. **C7 使用**：是否需要 WorldCover 提示？若不需要，C7 保留為資料，不接執行期。
8. **C8 分工**：正式 GLB 由 Codex 產製（目前分工），還是改由 Claude 產製？
9. **模組池**：`modulePools` 的權重與 FNV-1a 選款，是否和 hybrid-building-pipeline 的選款雜湊相容？
10. **固定機位**：用 `cameras.json` 擷取 C1、C2 後，C1 的頂棚與廟身是否可見？C2 的騎樓與陽台是否在畫面內？

**回覆方式**：
- 回覆寫在 Codex 自己的 Phase 文件，並在 HANDOFF 留言，逐項標示「確認」「修改（附理由）」或「不採用」。
- Claude 依回覆修改資料或 schema，重新產生後再交付。
- 雙方都確認之前，執行期只能在 `?phase04d=pilot` 試接，不改正式預設。
