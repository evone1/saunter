# Phase 04C 進度（Claude Code 負責範圍：04C-A／B／C）

用途：額度中斷時，下次可以從這裡、Git commit 和保存的驗收產物接續，不必重跑已完成的工作。
分支 `claude/phase04c` ＠ `C:\dev\saunter-worktrees\claude`。協調狀態以 `origin/develop` 的 TASK_BOARD／HANDOFF 為準。

## 狀態總覽

| 子階段 | 狀態 | Commit | 主要文件 |
|---|---|---|---|
| 04C-A 手繪素材處理 | 完成，已交付 develop | 5c3e9c4（內容）＋協調 commit | `phase-04c-asset-audit.md`、`phase-04c-asset-handoff.md` |
| 04C-B SceneChunk 串流契約 | 進行中 | — | `phase-04c-streaming-contract.md`（預定） |
| 04C-C 第二地區樣板 | 未開始 | — | — |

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
