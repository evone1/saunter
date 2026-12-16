# Saunter 任務看板

- 狀態：`待辦`／`可開始`／`進行中`／`審查中`／`完成`／`擱置`。
- 擁有者：Claude（Claude Code）、Codex、使用者。
- **協調狀態以 `origin/develop` 上的本檔為準**（`docs/AI_COLLABORATION.md` §8）。
- 「鎖定」欄列出正在修改的共用檔案；其他人等該任務合併後再動。
- 完成的項目移到 §3，保留歷史。

## 1. Phase 04C（使用者已於 2026-12-16 確認分工；本次只建立環境，尚未開工）

| ID | 任務 | 擁有者 | 狀態 | 相依 | 預計修改 | 鎖定 | 分支／Worktree |
|---|---|---|---|---|---|---|---|
| 04C-A | 手繪素材處理：`data-src/phase04/images/incoming/` 的 8 張 ChatGPT 圖。檢查尺寸、透明度、無縫性、色彩與美術一致性；建立 AssetProvenance；壓縮或轉換成執行期素材；通過 Asset Gate；向 Codex 交付素材位置、材質 ID、UV 尺度與接入規格 | Claude | 可開始 | — | `data-src/phase04/**`、`scripts/phase04/**`、`public/assets/phase04/**`（新素材）、`docs/phase-04c-*.md` | — | `claude/phase04c` ＠ `C:\dev\saunter-worktrees\claude` |
| 04C-B | SceneChunk 架構設計：分區載入資料格式；載入、卸載、預載、LOD、資源所有權與取消機制；保留 GIS、碰撞、POI 與探索進度；與 Codex 確定介面契約 | Claude | 可開始 | — | `docs/phase-04c-scenechunk-contract.md`、`data-src/phase04/schemas/`、`data-src/phase04/chunks/`、`scripts/phase04b/`（匯出） | — | `claude/phase04c` |
| 04C-C | RegionProfile 擴充：建立第二個地區樣板；驗證生成規則不依賴小琉球地名；保留逐欄位證據與推估標示；不修改正式渲染幾何 | Claude | 可開始 | — | `data-src/phase04/region-profiles/`、`src/scene/phase04b/{types,recipe}.ts`、測試腳本 | — | `claude/phase04c` |
| 04C-D | Phase 03E-4C 技術收尾：讀取現有程式、正式截圖與 18 筆效能紀錄，完成最終驗收報告（不重跑已確認有效的實驗）；盤點既有的海洋渲染問題 | Codex | 可開始 | — | `docs/phase-03e4c-progress.md`、`docs/phase-03e4c-ocean-rendering.md`、`artifacts/`（新摘要） | `docs/phase-03e4c-*` | `codex/phase04c` ＠ `C:\dev\saunter-worktrees\codex` |
| 04C-E | 手繪場景美術升級：接入 04C-A 交付的素材到材質與建築生成器；窗戶改用既有 window atlas；廟埕與街屋前的硬鋪面；強化日系手繪質感；保留 GIS、道路與碰撞 | Codex | 待辦（等 04C-A 合併） | 04C-A | `materials.ts`、`src/scene/phase04b/{kit,building,temple}.ts`、`facadeArt.ts`、`surfaces.ts`、`groundArt.ts` | 開工時登記 | `codex/phase04c` |
| 04C-F | SceneChunk 執行期實作：依 04C-B 契約實作分區載入、預載、延遲卸載、LOD、資源釋放；優化首次可探索時間；驗證整張圖塊的效能（平均 FPS ≥ 60，並檢查 P99、1% low、長幀、記憶體） | Codex | 待辦（等 04C-B 契約確認） | 04C-B | `islandScene.ts`（共用，需鎖定）、`architecture.ts`、`src/scene/phase04b/index.ts`（與 Claude 協調）、`scripts/phase04b/benchmark.mjs` | 開工時登記 | `codex/phase04c` |

**交付順序**
- 04C-A：合併到 develop，並在 HANDOFF 寫明素材交付規格後 → Codex 開始 04C-E。
- 04C-B：契約合併到 develop，並由 Codex 在 HANDOFF 回覆「確認」後 → Codex 開始 04C-F。

## 2. 使用者待辦

| ID | 任務 | 狀態 |
|---|---|---|
| U-02 | 確認 `traveler.vrm` 的使用授權（維持本機保留，不推送） | 進行中 |

## 3. 已完成

| ID | 任務 | 擁有者 | 完成日 | 紀錄 |
|---|---|---|---|---|
| P04B | Phase 04B 新一代地理重建與 AI 手繪世界生成產線 | Claude | 2026-12-16 | `docs/phase-04b-final-report.md` |
| GIT-01 | GitHub 版本控制與雙 AI 協作環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
| U-01 | 確認 04C 範圍與分工、公開 repo、不用 LFS、不搬移主目錄、接受舊 PNG 連結失效 | 使用者 | 2026-12-16 | 本檔 §1 |
| GIT-02 | 建立 Claude／Codex 兩個 worktree 並初始化開發環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
