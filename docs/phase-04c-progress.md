# Phase 04C 進度（Claude Code 負責範圍：04C-A／B／C 與 C1–C3）

用途：額度中斷時，下次可以從這裡、Git commit 和保存的驗收產物接續，不必重跑已完成的工作。
分支 `claude/phase04c` ＠ `C:\dev\saunter-worktrees\claude`。協調狀態以 `origin/develop` 的 TASK_BOARD／HANDOFF 為準。

## 狀態總覽

| 子階段 | 狀態 | Commit | 主要文件 |
|---|---|---|---|
| 04C-A 手繪素材處理 | 完成，已交付 develop | 5c3e9c4（內容）＋協調 commit | `phase-04c-asset-audit.md`、`phase-04c-asset-handoff.md` |
| 04C-B SceneChunk 串流契約 | 完成，Codex 已確認（f7680b8），04C-F 進行中 | 5c4a541、8313886（重試規則釐清） | `phase-04c-streaming-contract.md` |
| 04C-C 第二地區樣板 | 完成，已交付 develop | d3edf8b | `phase-04c-region-template.md` |
| 04C-C1 騎樓規則實驗 | 完成，實驗變體，正式預設不變 | 1b7a9ad | `phase-04c-c1-arcade.md` |
| 04C-C2 建築成本拆解 | 完成 | a427531 | `phase-04c-c2-cost.md` |
| 04C-C3 分區預算複查 | 完成；契約變更待 Codex 確認 | 6e3408b、ae64c9b | `phase-04c-c3-budget.md` |
| 04C-A 門板 fallback 與替換驗收規格 | 完成；門板仍為拒絕狀態，待 U-03 | 05cfe2e | `phase-04c-asset-handoff.md` |

## 04C-C1／C2／C3（完成）

**範圍**：只動 Claude 規則層與資料、離線腳本、文件。Codex 的 `kit.ts`、`building.ts`、`temple.ts`、`paint.ts`、streaming、`SceneCanvas.vue`、`islandScene.ts` 都沒有修改。

- **C1 騎樓**：`arcade.fit: 'frontage-depth'` 與 `frontageRuns`／`rowKey` 只在變體 `taiwan-subtropical-island-v1-arcade-v2` 中啟用。正式資料輸出與 11b4303 逐位元組相同（1919 棟）。
  - 騎樓 56 → 134 棟。面寬 < 6 m 的有 4 → 80 棟。
  - v2 對鄰棟的侵入 > 0.15 m：0 棟。
  - 碰撞未改，collision proxy 設計見報告 §4。
- **C2 成本**：手繪模式平均每棟 3,784 面，窗戶系統（窗框、鐵窗、窗洞側壁、窗台）佔 68.5%。
  - E1 去端面實測 −21%。
  - 與 Codex 執行期 52 個分區比對：draw call 全部相同，三角形 40/52 完全相同，最大差 4。
- **C3 預算**：原估算最差只有實測的 0.08 倍。
  - 有 14 個分區 draw call 超過 16。材質鍵合併後為 0。
  - 頂點資料最大 13.84 MiB，E1 加屬性壓縮後為 6.76 MiB。
  - 預算沒有提高；契約變更草案等 Codex 確認。

**接續**：
- 重現指令見各報告最後一節。
- `cost-analysis.mjs` 約需 10 分鐘，結果在 `artifacts/phase04c/04c-c2/`，不需重跑，除非生成器或樣式有變動。
- 下一步取決於 Codex：
  - 是否接受 C3 §5 的契約變更（接受後由 Claude 改匯出器、schema、閘門並重新匯出）；
  - 是否在建造器採用 C2 的 E1、材質合併、LOD1 卡片建議；
  - 是否接 `?phase04c-arcade=v2` 旗標。

## 04C-C 第二地區樣板（完成）

**已完成**
- `taiwan-west-coast-fishing-village-v1`（草稿，只在 data-src）。
- 合成漁村 GIS（69 棟，標記 synthetic）。
- `recipe.ts` 去除地區相依（資料來源參數化、catch-all fallback、廟宇改看 module），正式輸出逐位元組不變（1919 棟）。
- `synthetic` 證據類型與閘門。
- 離線執行器：重現執行期 pilot set 35/35。
- 兩張示意預覽。

**測試**
- `test-region` 27/27。
- `test-gate` 66/66。
- `test-chunks` 78/78。
- `validate` 32 筆、0 BLOCK。
- `test-overrides` 12/12。
- vue-tsc 14、build、scene:check 11。
- UI QA 與 03E-4C 回歸未重跑：執行期 recipe 輸出已證明逐位元組相同，渲染程式未改。

**已知事項**
- 騎樓規則對 4–5 m 寬的連棟透天永遠不成立（正式 2.9%、合成 0%），只記錄、不修改。
- 新街道家具與植栽標 `needs-asset`。

**接續方式**：`node scripts/phase04c/test-region.mjs && python scripts/phase04c/region_preview.py`

## 04C-B SceneChunk 串流契約（完成，Codex 已確認）

**已完成**
- 實測載入階段（`probe-load-stages.mjs`）：
  - 正式版約 10 s 可探索，建築只占 0.5 s。
  - `?phase04b=tile` 為 13.4 s、3.46M 三角形、heap 1.2 GB。
  - 結論：高細節建築必須串流，碰撞與量體必須整格建立。
- 分區大小評估（`chunk-density.mjs`）：選 125 m detail 加 250 m group。
- `SceneChunkIndex` schema、11 個圖幅索引（1921 棟，以完整外框質心唯一歸屬）。
- 閘門 `gateChunkIndex`：從 GIS 重算所有權。
- 參考排程 `chunk-policy.mjs` 與 78 項測試。
- 契約文件包含 TS 介面、狀態機、預算、12 項驗收標準和 Codex 指引。

**測試**
- `test-chunks` 78/78。
- `test-gate` 59/59。
- `validate` 31 筆、0 BLOCK。
- vue-tsc 14（合併 04C-E 後）。
- 重跑 `export-chunks` 無差異。

**已知事項**
- 成本模型（每棟 3010 三角形、6.5 ms）是在 04C-E 之前量測的。04C-E 加入 paint 與 forecourt 之後，Codex 在 04C-F 應重新量測並告知，由 Claude 更新 `COST` 後重新匯出。
- 索引尚未 `--publish` 到 `public/`，等契約確認後再發佈。

**接續方式**：若 Codex 要求修改欄位，改 `export-chunks.mjs` 與 `build-schema.mjs`，再重跑匯出、`make-fixtures`、`test-chunks` 和 `test-gate`。

## 04C-A 手繪素材處理（完成）

**已完成**
- 實際檢視 8 張原圖，並做量化稽核：尺寸、色彩、alpha、接縫、低頻跳階、飽和度。
- 7 張處理後發佈：
  - 筒瓦、灰泥、樑帶：接縫修正。
  - 燕尾脊：alpha 修正。
  - 磚、筒瓦：降彩度。
- 門神門板不通過（特定神祇辨識標誌），列入待重新生成，並附新提示詞。
- 新增 schema `TextureAsset`、`AssetProvenance.generation`，以及閘門 `gateTexture`。
- 每張素材有一份 provenance 和一份 texture-asset 紀錄；缺少的提示詞、日期、參考圖資訊如實標示為 missing。
- 交付規格寫在 `docs/phase-04c-asset-handoff.md`；執行期清單是 `public/assets/phase04/textures/manifest.json`。

**修改檔案**
- 新增：
  - `scripts/phase04c/{texture_common,texture_audit,texture_process,texture_records}.py`
  - `scripts/phase04/make-texture-fixtures.mjs`
  - `data-src/phase04/texture-assets/*.json`（8）、`data-src/phase04/provenance/prov-p04c-*.json`（8）
  - `data-src/phase04/fixtures/textures/*.png`（4）、`fixtures/{valid,invalid}/texture-*.json`（15）
  - `public/assets/phase04/textures/**`（7 × 2 WebP 加 manifest）
  - `artifacts/phase04c/04c-a/**`（JPG 預覽與 JSON 報告）
  - `docs/phase-04c-asset-audit.md`、`docs/phase-04c-asset-handoff.md`、本檔
- 修改：
  - `scripts/phase04/build-schema.mjs`（加入 TextureAsset 與 generation）
  - `data-src/phase04/schemas/phase04.schema.json`（重新產生）
  - `scripts/phase04/validate.mjs`（`inspectImage`、`gateTexture`、`texture-assets` 資料夾類型）
  - `scripts/phase04/make-fixtures.mjs`（尾端呼叫貼圖 fixture 產生器）
  - `data-src/phase04/policy/license-policy.json`（新增 `textures` 預算）
  - `data-src/phase04/images/README.md`
- **沒有修改**：`src/**`、`SceneCanvas.vue`、`islandScene.ts`、`materials.ts`、GIS／POI／道路／碰撞資料、原始圖片。

**測試**
- `validate.mjs`：20 筆紀錄、0 BLOCK（7 張貼圖各有 3 個「未記錄」提醒）。
- `test-gate`：51/51。
- `test-overrides`：12/12。
- 其餘每次必做的檢查見 HANDOFF 該筆。

**已知問題與後續相依**
- 門神門板需要使用者重新生成。新圖放入 incoming 後，重跑三個 Python 腳本與 validate。
- 需要使用者確認：生成時是否只用文字、有無提示詞或日期紀錄（見 audit §7）。
- Codex 04C-E 依 handoff 接入；實際渲染外觀（例如筒瓦 V 方向、色彩乘數）需由 Codex 截圖確認。

**接續方式**：處理是確定性的，重跑同一組腳本會得到位元組相同的輸出。不需要重新稽核，除非原圖有變動（閘門會因 sha256 不符而擋下）。
