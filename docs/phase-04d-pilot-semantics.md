# Phase 04D-1／04D-2：示範街區語意圖層

範圍是 U-07 選定的 100 × 100 m，EPSG:3826 [186591.0, 2472502.8, 186691.0, 2472602.8]，位於圖幅 3826-E186000-N2472000。

這份圖層是**候選資料**：
- 沒有接執行期；
- 沒有修改任何 GIS 幾何；
- 每一筆資料都記錄來源、規則、信心值與可否替換。

產生方式：`python scripts/phase04d/pilot_semantics.py`。所有參數都讀自 `data-src/phase04d/region-rules/taiwan-subtropical-island-v1.street-block.json`，腳本內沒有寫死任何數值或建物 ID。

| 檔案 | 內容 |
|---|---|
| `data-src/phase04d/pilot/pilot-semantics.json` | 圖層描述，`$type: StreetBlockSurfaceLayer`：類別、來源、規則、154 個面要素、53 條線、每棟建物的臨街分區、統計 |
| `data-src/phase04d/pilot/pilot-semantics.png` | 400 × 400 無損 RGB，每像素 0.25 m：R 為類別 ID，G 為來源 ID，B 為規則 ID |
| `data-src/phase04d/pilot/pilot-features.png` | 16 位元灰階，每像素存要素編號 |
| `artifacts/phase04d/04d-1/pilot-semantics.jpg` | 語意圖（含路緣、排水溝、候選圍牆） |
| `artifacts/phase04d/04d-1/pilot-evidence.jpg` | 證據來源分布圖 |
| `artifacts/phase04d/04d-1/pilot-lui.jpg` | 國土利用調查 4 m 取樣圖，疊加 OSM 建物外框 |

## 1. 結果

| 類別 | key | 語意 | 面積 m² | 來源 | 平均信心 |
|---|---|---|---:|---|---:|
| 建物足跡 | `building` | S02 | 3,318.9 | OSM 繪製 | 0.99 |
| 覆頂地面（開放棚架下） | `covered-ground` | S06 | 84.6 | OSM 繪製（足跡）＋recipe 型態 | 0.80 |
| 車道 | `carriageway` | S03 | 1,233.9 | OSM 中心線＋推估寬度 | 0.85 |
| 人行通道／步道 | `footway` | S04 | 119.5 | OSM 中心線＋推估寬度 | 0.85 |
| 路肩 | `shoulder` | S03 | 168.2 | 規則 | 0.65 |
| 排水溝 | `drain` | S24 | 49.4 | 規則（以線表示，285 m） | 0.40 |
| 停車空間 | `parking` | S05 | 429.2 | OSM 繪製 | 1.00 |
| 廟埕 | `temple-plaza` | S06 | 7.0 | 規則 | 0.75 |
| 建築前庭 | `forecourt` | S20 | 272.8 | 規則 | 0.56 |
| 建物周邊硬鋪面 | `apron` | S21 | 425.9 | 規則 | 0.49 |
| 建築間隙 | `building-gap` | S25 | 213.3 | 規則 | 0.72 |
| 機車停放帶 | `scooter-parking` | S26 | 18.1 | **區域樣板** | 0.45 |
| 植栽群落 | `vegetation-osm` | S10 | 502.2 | OSM 繪製 | 1.00 |
| 植被（林地、旱田） | `vegetation-survey` | S10 | 166.2 | 國土利用調查 | 0.55 |
| 花圃、盆栽帶 | `planter` | S27 | 11.8 | **區域樣板** | 0.40 |
| 空置地 | `vacant` | S28 | 194.2 | 國土利用調查 | 0.55 |
| 興建中 | `construction` | S29 | 233.0 | 國土利用調查 | 0.50 |
| 公園綠地廣場（地表未定） | `park-plaza-survey` | S10／S06 | 308.3 | 國土利用調查 | 0.45 |
| 道路用地內未繪部分 | `hard-survey` | S07 | 573.1 | 國土利用調查 | 0.50 |
| **未知地表** | `unknown` | S30 | **1,670.0** | 無 | — |

線要素：
- 路緣 26 段，285.3 m，規則推估，高 0.12 m；
- 排水溝 26 段，285.3 m，規則推估，寬 0.18 m；
- 候選圍牆 1 段，4.8 m，區域樣板，高 1.15 m。

證據來源占陸地比例：
- OSM 繪製 43.35%；
- OSM 中心線 13.53%；
- 國土利用調查 14.75%；
- 幾何規則 11.37%；
- 區域樣板 0.30%；
- 人工判讀 0%；
- **無資料 16.7%**。

04D-0 時示範區的未知是 24.8%（2,478 m²）。這次降到 16.7%，減少的部分主要來自國土利用調查，不是來自推估規則。剩下 1,670 m² 未知中，調查的分類如下：
- 純住宅 625 m²、混合住宅 426 m²、商業 367 m²，也就是建築用地，很可能是 OSM 漏畫的建物或院落；
- 沒有回傳 217 m²、倉儲 20 m²、環保設施 15 m²。

這些區域**維持未知**。調查只說明它們屬於建築用地，不能據此生成建物。

## 2. 要求項目對照

| 要求 | 本圖層的類別或線 | 證據 |
|---|---|---|
| 廟埕與廣場 | `covered-ground`（廟前頂棚下）、`temple-plaza`；另有 `park-plaza-survey` | OSM；規則；調查 |
| 建築前庭 | `forecourt` | 規則（調查同意時信心 +0.15） |
| 硬鋪面 | `apron`、`hard-survey`、`parking` | 規則；調查；OSM |
| 道路與路肩 | `carriageway`、`shoulder` | OSM 中心線；規則 |
| 人行通道 | `footway` | OSM 中心線 |
| 排水溝及路緣 | `drain`（面）、線 `drain`、`curb` | 規則（參數與 `livingSurfaces.ts` 相同） |
| 停車與機車停放 | `parking`、`scooter-parking` | OSM；區域樣板 |
| 植栽群落與花圃 | `vegetation-osm`、`vegetation-survey`、`planter` | OSM；調查；區域樣板 |
| 建築間隙 | `building-gap` | 規則 |
| 候選圍牆 | 線 `candidate-wall` | 區域樣板 |
| 未知地表 | `unknown` | 無 |

## 3. 規則與優先順序

先命中者勝，順序如下：

1. 水域：圖幅陸地外。
2. 建物足跡。recipe 型態為 `open-shelter` 的足跡，例如廟前頂棚，地面另標為 `covered-ground`；碰撞不變。
3. 車道、步道：OSM 中心線，加上 `structure.ts` 的寬度規則。
4. OSM 面：停車、植被，**面積較小者勝**。
5. 路肩、排水溝：寬度 ≥ 3.1 m 的車道外側，且 13 m 內有建物。
6. 地標前庭：`typology` 屬於 `landmarkTypologies` 的建物，從正面邊往外延伸，到第一條車道為止，最多 30 m，左右各加 2 m。
7. 建築前庭：在最近建物的正面半平面內，離建物 ≤ 8 m、離道路 ≤ 8 m，且兩者距離和 ≤ 12 m。
8. 建築間隙：離兩棟不同建物都 ≤ 2.5 m。
9. 建物周邊硬鋪面：離建物 ≤ 1.5 m。
10. 區域樣板，只在前庭內替換：
    - 機車停放帶：一樓為商業，或 4 m 內有店家 POI；靠路 2.2 m 寬。
    - 盆栽帶：一樓為住宅，且前庭深度 ≥ 4 m；貼牆 0.8 m 寬。
11. 國土利用調查：
    - 林地、農業、空置地、興建中這幾類，可以**覆蓋**第 7–10 項的推估。共 593 m²：林地 166 m²、空置地 194 m²、興建中 233 m²；其中原本是推估的 125 m²（建物周邊 104 m²、建築間隙 20 m²），其餘 469 m² 原本是未知。
    - 公園綠地廣場、道路用地只填補未知。
12. 未知。

- **推估不覆蓋 OSM。調查也不覆蓋 OSM。**
- 調查可以覆蓋推估，理由是調查是觀測，推估只是幾何猜測。
- 信心值的計算：
  - 從規則的基準值開始；
  - 要素內有 ≥ 60% 的調查樣本支持該類別時，加 0.15；支持者少於 20% 時，減 0.15；
  - 區域樣板的信心上限是 0.5。

## 4. 本輪發現的資料問題

1. **04D-0 文件寫錯廟的朝向**：原本寫「廟門朝 209°（南南西）」，實際是 **25°（北北東）**。
   - Phase 04B 生成器的 `frontEdge` 是逆時針環上的索引（`structure.ts` 會先把環轉成逆時針），04D-0 的腳本沒有先轉向，因此取到相反的那條短邊。
   - 國土利用調查的「宗教」與「公園綠地廣場」用地也在廟的東北側，和 25° 一致。
   - **廟前的廟埕其實已經在 OSM 裡**：廟門前 1–10 m 被 `osm:way:1211555070` 覆蓋，標籤 `amenity=shelter`，recipe 推為 open-shelter、`temple-canopy`，也就是頂棚。
     - 它的地面在本圖層標為 `covered-ground`，示範區內 85 m²，其餘在北緣外；
     - 它仍是碰撞足跡，所以 C1 改站在頂棚北側之外，見 `data-src/phase04d/pilot/cameras.json`。
   - 頂棚外，依規則推得的廟埕很小：區內 7 m²，加上北側背景約 44 m²。廟東側調查為「公園綠地廣場」的 308 m²（含 OSM 停車場周邊）保留為獨立類別，沒有改標成廟埕。
   - U-07 的範圍由使用者決定，本輪不變更。若要包含整個廟前空間，可以把 StreetBlockRecipe 的 `contextMarginM` 設為 20 m（只作背景），或改用 04D-0 的「以廟為中心」範圍。這列為 **U-09**，交使用者決定。
2. `osm:way:727901160` 的足跡內有公廁 POI，但 Phase 04B 推估成 detached-house。
3. `osm:way:1211216869` 只有 6.2 m²，不適合套建築模組。
4. `osm:way:727901151`（507 m²）與 `osm:way:727901152`（560 m²）可能是 OSM 把多棟合併成一個足跡。立面模組必須依分戶牆切分，不能當成一整面。

這些問題都寫進 StreetBlockRecipe 的 `dataIssues`，不修改原始資料。

## 5. 限制

- 0.25 m 柵格是資料能支持的上限。執行期目前以 10 m 頂點上色，要使用這份圖層，必須用遮罩貼圖（契約見 [Codex 介面契約](phase-04d-codex-contract.md)）。
- 路肩、排水溝、路緣沿用 `livingSurfaces.ts` 的參數，目的是和執行期一致，不代表實測。
- 調查的 4 m 取樣有約 ±2 m 的邊界誤差，所以調查類別的邊緣呈階梯狀。這是資料本身的性質，不應在畫面上平滑成「真實邊界」。
- 沒有人工判讀，原因見 [資料來源稽核](phase-04d-data-sources.md) §4。

## 6. 04D-2：Context Area（U-09）

使用者決定保留 100 × 100 m 為 Core，另設 Context Area。

- **定義檔**：`data-src/phase04d/pilot/areas.json`
- **範圍**：[186571.0, 2472482.8, 186711.0, 2472642.8]，140 × 160 m。涵蓋完整的城隍廟、廟前頂棚、北側道路與石階，以及街屋 727901173–179。
- **產生**：`SAUNTER_BLOCK_AREA=context python scripts/phase04d/pilot_semantics.py`，使用同一套規則與地區檔。
  - 輸出 `data-src/phase04d/context/context-semantics.{json,png}`、`context-features.png`
  - 審查圖 `artifacts/phase04d/04d-2/context-{semantics,evidence,lui}.jpg`
- **Core 不變**：
  - Core 的 JSON、PNG、JPG 與 04D-1 逐位元組相同，連跑 3 次都一樣。
  - 04D-1 的 `lineLengthM` 鍵順序原本依 Python set 走訪，每次可能不同；現在固定為已提交的順序。

| 指標 | Core | Context |
|---|---:|---:|
| 範圍 | 100 × 100 m | 140 × 160 m |
| 陸地 | 10,000 m² | 20,906 m² |
| 未知陸地 | 16.7% | 25.05% |
| 來源比例（陸地）：OSM 面／中心線／調查／規則／樣板 | 43.35／13.53／14.75／11.37／0.3 | 34.10／14.87／16.55／9.26／0.16 |
| 頂棚下覆頂地面 | 84.6 m²（只含 Core 內） | 213.9 m²（整個頂棚） |
| 調查樣本 | 625 | 1,400 |

- **重疊比對**（`data-src/phase04d/tiles/*.surface-tile.json` 的 `overlap`）：Core 範圍內 160,000 像素，類別 99.74% 相同，共 415 像素不同。不同的像素多在 Core 邊界附近，中位距離 2.5 m。原因是 Context 看得到 Core 外的鄰接建物、道路與調查樣本。執行期在 Core 內一律讀 Core 圖層。
- **Context 的 unknown 比較高**：外圈多是沒有 OSM 面的住宅後院與港邊空地。調查顯示其中以純住宅（2,001 m²）與商業（1,079 m²）最多。WorldCover 提示有 92.9% 是建成區，所以中性底色應選聚落地面，不是草。
- **`SurfaceSemanticsTile`**：每個範圍一份外層描述（`data-src/phase04d/tiles/`），以 sha256 引用三個檔案。另附一張 WorldCover 提示柵格，只在 unknown 像素有值。
- **最小測試資料**：`data-src/phase04d/fixtures/`，共 11 種，由 `validate-street-block.mjs --self-test` 檢查（見 [契約同步](phase-04d-2-contract-sync.md)）。
