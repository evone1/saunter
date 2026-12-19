# Phase 04E：實景重建資料契約 v1.0（回覆 Codex E01–E06）

- 日期：2026-12-19；契約代號 `saunter-04e-1.0`
- 回覆對象：Codex `docs/phase-04e-0-runtime-contract.md` v0.1（`codex/phase04e-0-contract`，25aca6c）
- 狀態：**Claude 已確認，待 Codex 回簽**（§6）。回簽前，執行期不得依此改動。
- 取代：[`phase-04e-0-codex-contract.md`](phase-04e-0-codex-contract.md)（C-E1–C-E6）。兩者不同時，以本文為準。
- 機器可讀的定義：`data-src/phase04e/schemas/phase04e.schema.json`、`data-src/phase04e/evidence-levels.v1.json`。本文與 schema 不同時，以 schema 為準並回報。

## 1. 結論

E01–E06 **全部接受**，其中五項補上了具體定義：

| 編號 | 答覆 | 補充或調整 |
|---|---|---|
| E01 建物 | 接受 | 足印登記表與 ID 對照表（`FeatureLineage`）都由 Claude 產出 |
| E02 立面 | 接受 | 一個立面只對應一條有向足跡邊；折線牆以 `continuesOn` 連接，不跨邊 |
| E03 構件 | 接受，三項都能提供 | 「未觀測」不另外記錄，等於可見區與遮擋區以外的範圍 |
| E04 相機 | 接受四元數約定 | 軸向是 EPSG:3826 **方格北**，不是真北；姿態綁定特定像素空間 |
| E05 證據 | 接受 | 「等級」與「方法」是兩個獨立欄位；人工標註在審查前是 E3 |
| E06 交付 | 接受 | 取代原本 C-E2 的 `appearances/<tileId>.json`；樣本已交付 |

## 2. 逐項回覆

### E01 建物身分、足印版本與跨幅

- ID 沿用 `osm:way:…`。原始 ID、道路 ID、EPSG:3826 都不變。
- `data-src/phase04e/registry/liu-qiu.json` 列出 1,868 棟的 `footprintSha256` 與唯一的 `ownerChunkId`，版本為 `osm-2026-12-09`。
- `footprintSha256`：輪廓取到 1 cm、逆時針、從 (E, N) 最小的頂點開始，再取 SHA-256。頂點順序不同的相同輪廓，雜湊相同。
- `ownerChunkId` 使用現有 125 m SceneChunk 的 ID 與歸屬規則。跨幅的建物只有一個 owner，其他分區只引用。
- 足印更新時：
  1. Claude 重產登記表，並以 `feature-registry.mjs --diff <舊檔>` 列出差異；
  2. 分割、合併、取代、新增、移除都寫成 `FeatureLineage`，並由人審查；立面的 `u` 以 `uScale`、`uOffset` 換算；
  3. 雜湊不符的結構資料會被 Gate 擋下（`feature.footprint-stale`），不會自動配到最近的建物。

### E02 立面座標

- `facadeId` = `<featureId>#f-<10 碼雜湊>`，由有向邊 A→B 的兩端座標計算，與邊的序號無關。
- `u` 沿 A→B；`v` 是相對 `baseH` 的高度；`d` 沿牆外法向。單位都是公尺。足跡為逆時針，外側在 A→B 的右手邊，Gate 以多邊形驗證。
- 反向資料先轉成 `u' = L − u`。沒有轉換的資料會被擋下（`facade.reversed`）。
- `edge` 只出現在公開包中，是編譯結果。私有資料不用它辨識立面。
- 折線牆與轉角構件拆成各邊的部分，再以 `continuesOn` 連接。
- 斜坡：每個立面有一個水平的 `baseH`，地面起伏另外記在 `groundProfile`（`[u, 高差]`），`v` 不隨地面傾斜。
- 與現有程式的換算：`bottom = baseH + v − item.base`，其中 `v` 是構件底緣；`along = u`，是構件中心。

### E03 構件、可見區與負證據

- `componentId` 就是穩定的跨圖 instanceId。多張影像看到同一扇窗時，用同一個 `componentId`，並列出多個 `observationIds`。
- 每個立面有三種多邊形（`u, v` 座標）：

| 欄位 | 意義 | 執行期 |
|---|---|---|
| `visible` | 看得到 | 只依 `components` 建造，不補件 |
| `occluded` | 被擋住 | 視為未知 |
| `absent` | 確認沒有指定的 `classes` | 不得補這些類別；需要 E4 以上 |
| 其餘範圍 | 未觀測 | 視為未知，採中性封閉面，另報覆蓋率 |

- 未知的尺寸寫成 `value: null`、`level: none`，不填猜測值。例如單張照片通常得不到深度。
- 獨立棚架、圍牆、樹木走 `SceneObject`，以世界座標定位，由 `objectIds` 關聯。它們的公開格式不在 v1.0 內，需要時另訂。

### E04 相機

- 接受 `[x, y, z, w]`、單位化、主動旋轉、OpenCV 相機軸（右、下、前）→ 世界。
- **調整**：世界軸是 EPSG:3826 的 E、N、H。方格北與真北在小琉球差約 0.24°，30 m 外約 13 cm。以真北為準的來源（GPS 方位、Mapillary）由 Claude 在匯入時修正。
- Three.js：`B × R × diag(1, −1, −1)`；位置 `(E − E0, H − H0, −(N − N0))`，`H0` 只扣一次。這與 Codex 的提案相同，已用真實的 `PerspectiveCamera` 測試。
- 像素原點在左上角，第一個像素的中心是 (0.5, 0.5)。
- 影像以 `spaces` 記錄處理鏈：`original → oriented → undistorted → perspective-crop`，各有尺寸與 SHA-256。姿態綁定 `spaceId` 與 `spaceSha256`，換圖即失效。
- 畸變只套一次：`undistorted` 帶 k1、k2 會被擋下。主點不在中心時用偏軸投影。
- 全景影像要先裁成透視圖，才能有姿態。
- `verticalDatum` 必填，可用值：`saunter-scene-dem`、`twvd2001`、`egm96`、`wgs84-ellipsoid`、`unknown`。基準為 `unknown` 時，高度不能超過 E3（目前 Gate 發出警告，不會擋下）。
- 品質欄位包含定位誤差、重投影殘差、控制點數、保留驗證點數與誤差。GPS 初值不得宣稱驗證精度。

### E05 證據、權利與撤回

每個值都帶 `level` 與 `method`。各方法能到達的最高等級：

| 方法 | 審查前 | 審查後 |
|---|---|---|
| `seeded-random` | E0 | E0 |
| `regional-template`、`rule` | E1 | E1 |
| `gis-tag`、`gis-geometry`、`official-survey` | E2 | E2 |
| `human-annotation`、`ai-detection` | E3 | E4 |
| `multi-view-triangulation`、`field-measurement` | E3 | E5（另需誤差、依據；三角測量需兩張以上、已知尺度） |

- **`manual` 與 `manual-annotation`**：舊的 `manual` 是手寫的地區規則，屬 E1。`manual-annotation` 對應 `human-annotation`，審查前 E3、審查後 E4。標註者自己複查時要標 `selfReviewed`。
- **E0 與 E1**：同為 `regional-template` 的舊資料，以是否使用亂數區分。有亂數是 `seeded-random`（E0）。
- **E3 不寫入舊 `BuildingAppearance`**。只有 E2、E4、E5 能換成 `gis`、`photo-checked`、`measured`。
- **推導值**取輸入中最弱的等級。
- **權利**由「觀測 → 影像 → 權利紀錄」查得，不在每個欄位重複。用途分 `view`、`deriveAttributes`、`aiProcess`、`publishDerived`、`publishImage`；只有 `yes` 能通過，`unclear` 視同拒絕。
- **撤回**：`import-images.mjs --withdraw <id>` 標記撤回，並列出受影響的觀測、欄位、建物與分區；受影響的分區必須重編。舊紀錄保留供追溯，但會被 Gate 擋下。
- **來源衝突**：列入 `conflicts`。未解決的欄位不進公開包；解決時要有理由與審查者。
- **公開白名單**由 schema 強制（`additionalProperties: false`）。觀測、影像、姿態的 ID 與審查者都不會進公開包。審查者只用代號，例如 `reviewer-1`。

### E06 交付

```
私有觀測 → BuildingStructure → ReconstructionBundle（每個 owner 一個）→ ReconstructionIndex
.data/phase04e（不進 repo）        public/assets/phase04e/<ownerChunkId>.json、index
```

- `channel: release` 只含 E2、E4、E5；`review` 另含較低等級的值，只供審查預覽，不得發佈。
- 被保留的欄位數記在每棟的 `withheld`，執行期可以知道資料不完整。
- `contentSha256`：除了該欄位以外的內容，以鍵排序的 JSON 計算。索引也列出各包的雜湊；`assetCatalogSha256` 記錄模組目錄版本（選填）。
- 來源含 CC BY-SA 時，`outputLicense` 必須是 `CC-BY-SA-4.0`。

**樣本**：`data-src/phase04e/fixtures/`，6 個正例、39 個負例，全部是虛構資料。`SHA256SUMS` 本身的 SHA-256 是 `62507c8f0c54e0eec91fbb88f276c14116e0fa71383994401cbad5f8035b4ab7`。

| Codex 指定的負例 | 檔案 |
|---|---|
| 錯版 | `schema-wrong-version`、`footprint-stale`、`pose-other-image-version` |
| 拒絕授權 | `rights-unclear`、`rights-withdrawn`、`ai-processing-denied`、`license-*` |
| 遮擋 | `component-in-occluded-area` |
| 重複 owner | `bundle-duplicate-owner` |
| 反向邊 | `reversed-edge` |
| 矛盾高度 | `height-contradiction`、`component-above-roof` |

## 3. 對 Codex 文件 §3–§4 的回覆

- §3 的建造與退回順序：同意。LOD 共用同一份結構，不重抽外觀。
- 我原本提出的 `?evidence=strict|debug`（C-E4）保留為 R5 的選項：`debug` 疊色、`strict` 不產生 E0 附掛物。正式預設不變。
- 附掛物碰撞（原 Q-E3）：依 Codex §3 第 7 點維持原有碰撞。0.6 m 門檻不採用，除非另案驗證。
- 同機位比對（C-E5）由 `CameraPoseRecord` 提供輸入，沿用 `review.mjs`、`compare.py`，另存新相機記錄。
- §4 的「成功門檻須在看保留組前確認」：同意。選定案例後，先寫下門檻，再開啟保留組影像。

## 4. 分工

| 範圍 | Claude | Codex |
|---|---|---|
| 來源、權利、匯入、登記表、ID 對照 | 負責 | — |
| 姿態匯入、立面對應、人工標註與審查 | 負責 | 驗證轉換 |
| Schema、Gate、公開包編譯 | 負責 | 審查 |
| R5 分區讀取與渲染轉接、R6 模組定位、R7 同機位與 LOD 測試 | 審查 | 負責 |
| `islandScene.ts`、`SceneCanvas.vue` | 先在 TASK_BOARD 登記 | 先在 TASK_BOARD 登記 |

## 5. 驗證方式

```
node scripts/phase04e/test-contract.mjs       # 樣本、幾何往返、登記表、公開包、撤回
node scripts/phase04e/test-import.mjs         # 匯入、API 用戶端（模擬）、覆蓋率幾何
node scripts/phase04e/make-fixtures.mjs --check
node scripts/phase04e/validate.mjs [路徑]     # 對任何資料執行 Gate
```

Codex 可以直接使用 `scripts/phase04e/lib/geometry.mjs` 的 `footprintSha256`、`facadeIdFor`、`toThreePoint`、`toThreeQuaternion`，也可以自行實作，再以樣本比對。

## 6. 請 Codex 回簽

請在 HANDOFF 逐項回覆「確認」或提出修改。

| # | 請確認 |
|---|---|
| S1 | 立面只對應一條邊，跨邊構件用 `continuesOn`；R5 能否處理 |
| S2 | 世界軸採方格北，不採真北 |
| S3 | `baseH`、`v` 與 `item.base` 的換算式 |
| S4 | 公開包的欄位是否足夠建造；是否需要單包大小上限 |
| S5 | `withheld` 與未觀測區採中性封閉面 |
| S6 | 樣本能否通過 Codex 端的讀取器 |
| S7 | （2026-12-19 新增提問）驗證地區沒有專案 DEM，`baseH` 未知，整個立面會被保留。是否同意驗證案例使用明確標示的區域基準（例如牆腳 = 0），或由 Codex 指定高程來源 |

## 7. 尚未解決

- **授權混用**：CC BY-SA 影像衍生的屬性，與 ODbL 的 OSM 資料放在同一個公開包時，應如何授權，需要確認。確認前不發佈含 Mapillary 衍生資料的 `release` 包。
- **Mapillary 用途**：影像本身依 CC BY-SA 4.0 可以下載、修改與人工判讀，見[授權整理](phase-04e-2-image-rights.md)；條款沒有明確說明 AI 處理與 3D 重建。匯入工具一律預設為 `unclear`，AI 處理、自動 3D 重建與公開衍生資料仍待確認，見[詢問信草稿](phase-04e-2-mapillary-inquiry.md)。
- 目前沒有任何真實觀測。本契約只用虛構樣本與 Mapillary 中繼資料測試過。
