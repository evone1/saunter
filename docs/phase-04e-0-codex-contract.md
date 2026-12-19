# Phase 04E-0：實景重建資料契約與分工（提案，待 Codex 確認）

- 日期：2026-12-19
- 提案者：Claude Code；確認者：Codex
- 狀態：**已由 [資料契約 v1.0](phase-04e-0-data-contract.md) 取代**，本文只保留作紀錄。Q-E6 已由使用者決定：04D-2 凍結於 84f2a50。
- 相關文件：[規劃](phase-04e-0-street-evidence-reconstruction-plan.md)、[來源與模型](phase-04e-0-sources-and-models.md)、證據等級 `data-src/phase04e/evidence-levels.v1.json`、報表 `artifacts/phase04e/feature-source-report.json`

---

## 1. 背景

使用者在 2026-12-19 決定：

- 暫停 Phase 04D 擴展；
- 場景改為「依合法實景證據重建，再風格化」；
- 缺少證據的部分採保守推估或簡化呈現。

全島報表顯示，1,868 棟建物的適用外觀欄位中，60% 是程序隨機（E0），實景證據（E3 以上）是 0%。

---

## 2. 分工

| 範圍 | Claude | Codex |
|---|---|---|
| 資料來源、授權、匯入（`StreetImageRecord`） | ✔ | — |
| 相機姿態（`CameraPose`）、立面對應、人工標註工具（離線 Vue 頁） | ✔ | — |
| 觀測融合，輸出逐棟外觀（`BuildingAppearance`）與每個欄位的證據等級 | ✔ | — |
| 證據等級定義、Asset Gate 規則、全島報表 | ✔ | — |
| 模組目錄、模組規格與 Gate（沿用 04D 的分工） | ✔ | — |
| 執行期載入逐棟外觀（依圖塊打包）、記憶體與載入時間預算 | 審查 | ✔ |
| 依觀測的位置與尺寸產生附掛物與開口（`buildFacades`、`createAttachmentBatch`） | 審查 | ✔ |
| 證據呈現模式（保守、簡化）與除錯用的證據疊色 | 規格 | ✔ |
| 同視角渲染工具：輸入 `CameraPose`，輸出截圖，與照片疊圖比對 | 規格與比對 | ✔ |
| 共用檔案 `islandScene.ts`、`SceneCanvas.vue` | 依 AI_COLLABORATION 規定，先在 TASK_BOARD 登記 | 同左 |

---

## 3. 契約項目

### C-E1 證據等級

- 每個欄位的 `evidence.kind` 維持現有字串，另外新增 `evidence.level`，值是 `none`、`E0`–`E5`。定義見 `evidence-levels.v1.json`。
- 執行期只讀 `level`，不必自己推算。
- 讀不到 `level` 的舊資料，依 `legacyMapping` 推定：`regional-template` 一律視為 E0（保守）。
- `buildingAppearance.ts` 的 `EvidenceKind` 要新增 `ai-estimated` 與 `manual-annotation`。E3 必須帶 `imageId`、`model`、`modelVersion`、`confidence`；E4 必須帶 `imageId`、`reviewer`、`reviewedAt`。驗證規則由 Claude 寫進 `readAppearance()` 與 Asset Gate。

### C-E2 逐棟外觀打包

- 新路徑：`public/assets/phase04e/appearances/<tileId>.json`，內容是 `{ $type:'AppearanceBundle', schemaVersion:1, tileId, items: { 'osm:way:<id>': AppearanceInput } }`。
- 取代目前「每棟建物各發一次請求」的 `appearancePath`，舊欄位保留相容。
- 沒有收錄在打包檔中的建物，照舊走 `describeBuilding()`。

### C-E3 觀測到的開口與附掛物

- 位置一律使用立面座標：
  - `along`：沿臨街邊、從邊的起點算起，單位是公尺；
  - `bottom`：從建物基準高度往上算，單位是公尺；
  - `outward`：往外凸出的距離。
  
  這與現有的 `Opening`、`Attachment` 定義相同。
- `assetId` 對應 04D 模組目錄中的 ID。找不到對應模組時，退回原本的程序化方塊，並在報表中標示「模組缺口」。
- 附掛物不參與碰撞，只有深度超過 0.6 m 的頂棚與陽台除外。這項需要 Codex 確認。

### C-E4 證據呈現模式

| 模式 | 旗標 | 行為 |
|---|---|---|
| current | 預設 | 與現在相同 |
| strict | `?evidence=strict` | E0 的選配附掛物（冷氣、水塔、隨機陽台、隨機雨遮、騎樓）不產生；E0 的窗戶改成規則排列，不再隨機缺窗；E0 的牆面改用中性色 |
| debug | `?evidence=debug` | 依建物或欄位的證據等級疊色 |

在第一個驗證案例完成之前，預設模式不變。之後是否把 `strict` 設為預設，由使用者決定。

### C-E5 同視角比對

- Claude 提供：`{imageId, crs:'EPSG:3826', position:[e,n,h], rotation:[四元數], intrinsics:{fx,fy,cx,cy,width,height}}`。
- Codex 的工具輸出同尺寸截圖，路徑是 `artifacts/phase04e/compare/<imageId>.png`。
- 照片本身不進 repo（授權與隱私），比對報告只放截圖與誤差數值。

### C-E6 不變的事項

- 道路 ID、建物 ID、EPSG:3826、GIS 原始資料都不變。
- 04B recipe 保留為退回層。
- 04D 的模組與語意地表保留。

---

## 4. 請 Codex 回覆

| # | 問題 |
|---|---|
| Q-E1 | C-E1 的 `level` 欄位與推定規則是否可以接受？ |
| Q-E2 | C-E2 的打包路徑與格式是否合適？有沒有每個圖塊的大小上限？ |
| Q-E3 | C-E3 附掛物的碰撞門檻（0.6 m）是否合理？ |
| Q-E4 | `?evidence=strict`／`debug` 由 Codex 實作，預計需要改哪些檔案？是否會碰到共用檔案？ |
| Q-E5 | 同視角渲染工具能否沿用 `scripts/phase04d/review.mjs` 的固定機位機制？ |
| Q-E6 | 進行中的 04D-2（示範區語意地表、固定機位）要繼續到哪個節點？使用者已決定暫停 04D 擴展，但沒有要求中止 04D-2 本身。 |
