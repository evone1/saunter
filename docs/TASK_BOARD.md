# Saunter 任務看板

狀態：`待辦`／`進行中`／`審查中`／`完成`／`擱置`。擁有者：Claude（Claude Code）、Codex、使用者。
「鎖定」欄列出正在修改的共用檔案；其他人等該任務合併後再動這些檔案。更新時保留歷史，完成的項目移到 §3。

## 1. 進行中／待辦

| ID | 任務 | 擁有者 | 狀態 | 相依 | 鎖定 | 分支 |
|---|---|---|---|---|---|---|
| U-01 | 確認 Phase 04C 範圍與分工（本看板 §2 為建議） | 使用者 | 待辦 | — | — | — |
| U-02 | `traveler.vrm` 授權：向權利人確認，或改成私有 repo 才納入版控 | 使用者 | 待辦 | — | — | — |
| C-01 | Phase 03E-4C 總結補寫（18 組實走效能 JSON 已存在） | Codex | 待辦 | — | `docs/phase-03e4c-progress.md` | — |

## 2. Phase 04C 建議分配（待使用者確認，尚未開始）

| ID | 任務 | 擁有者 | 相依 | 可能修改的模組 |
|---|---|---|---|---|
| 04C-A1 | 處理 `data-src/phase04/images/incoming/` 的 8 張 ChatGPT 圖：無縫檢查、壓縮、AssetProvenance、過閘門 | Claude | U-01 | `data-src/phase04/**`、`scripts/phase04/**` |
| 04C-A2 | 新貼圖接入材質系統（sRGB、世界公尺 UV、色票重調），Phase 04B kit 改用手繪貼圖 | Codex | 04C-A1 | `materials.ts`、`phase04b/kit.ts`、`building.ts`、`temple.ts` |
| 04C-A3 | 窗戶改用 04A window atlas；燕尾脊、彩繪樑卡片用於遠景 | Codex | 04C-A1 | `phase04b/building.ts`、`temple.ts`、`facadeArt.ts` |
| 04C-B1 | SceneChunk 資料與介面：250 m 分塊匯出、chunk schema、預算驗證 | Claude | U-01 | `data-src/phase04/chunks/`、`scripts/phase04b/`、`phase04b/index.ts` |
| 04C-B2 | Chunk 串流執行期：分片建立、遲滯卸載、LOD 帶、記憶體回收；整格 ≥ 60 FPS | Codex | 04C-B1 | `islandScene.ts`（鎖定）、`architecture.ts` |
| 04C-C1 | 廟埕與街屋前的硬鋪面（StreetSegment 視覺層，不改道路 ID） | Codex | — | `surfaces.ts`、`groundArt.ts` |
| 04C-C2 | RegionProfile 擴充：streetFurniture／vegetation 規則、第二地區樣板驗證去地名化 | Claude | — | `data-src/phase04/region-profiles/`、`phase04b/recipe.ts` |
| 04C-D1 | GPU timer query 精確效能量測，以及整格規模的效能預估 | Codex | 04C-B2 | `scripts/phase04b/benchmark.mjs` |
| 04C-E1 | （選用）使用者自攝的城隍廟照片入庫：隱私處理、StreetImageRecord、欄位升級 photo-checked | Claude | 使用者提供照片並同意 | `data-src/phase04/images/` |

## 3. 已完成

| ID | 任務 | 擁有者 | 完成日 | 紀錄 |
|---|---|---|---|---|
| P04B | Phase 04B 新一代地理重建與 AI 手繪世界生成產線 | Claude | 2026-12-16 | `docs/phase-04b-final-report.md` |
| GIT-01 | GitHub 版本控制與雙 AI 協作環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
