# 跨 AI 交接紀錄

最新的放最上面。每筆格式：

```
## YYYY-MM-DD｜作者｜分支｜主題
- 修改：檔案清單
- 測試：指令與結果
- 未完成／下一步：
- 請對方注意：
```

---

## 2026-12-16｜Codex｜codex/phase04c｜04C-D 海洋驗收收尾

- 基準 d73e4ec。更新 [海洋最終報告](phase-03e4c-ocean-rendering.md)、phase-03e4c-progress.md、TASK_BOARD、HANDOFF 與 artifacts/phase04c-d/*.json。未修改執行期或共用模組。
- 18/18 歷史樣本有效，27 組相機一致。三民路 B 第三輪 65.8 FPS，原始樣本無版本戳記，不重跑。scene:check 11 圖幅、Gate 36/36、validate 4 筆零阻擋、POI 221 個唯一 ID、build 通過，vue-tsc 維持 14 個既有錯誤。
- 舊腳本 UI 選擇器失效，現行 04A 回歸 11 圖幅、13 轉場、VRM、資源通過，碰撞 0/1577 差異，接縫 42/42。既有 Chrome 保留。重跑請另存輸出。
- origin/develop 尚在 d73e4ec。下次先 fetch 並查 HANDOFF、TASK_BOARD。待 A 合併並交付素材再開始 E，待 B 契約合併且 Codex 回覆確認再開始 F。

## 2026-12-16｜Claude Code｜develop｜建立兩個 worktree 並初始化開發環境（GIT-02）

**Worktree**

| 環境 | 路徑 | 分支 | 基準 commit | Vite | CDP |
|---|---|---|---|---|---|
| Claude | `C:\dev\saunter-worktrees\claude` | `claude/phase04c` | 與 `develop` 相同（建立時為 9eea6ec，之後快轉到本筆 commit） | 5190 | 9310 |
| Codex | `C:\dev\saunter-worktrees\codex` | `codex/phase04c` | 同上 | 5183 | 9253 |

**初始化與驗證結果（兩邊相同）**
- `npm ci`：成功，93 個套件。
- `setup-worktree.ps1`：已複製 `traveler.vrm`（17 MB）與角色參考圖。`git status` 乾淨，這些檔案被 `.gitignore` 擋住，不會被提交。
- `public/` 有 202 個檔案、121 MB，檔案清單和主目錄完全相同。
- 開發伺服器：Claude `127.0.0.1:5190`、Codex `127.0.0.1:5183` 都回應 200，VRM 正常提供。
- 瀏覽器實測：
  - 白沙港埠圖塊可進入，`activeTraveler` 存在，沒有 JS 錯誤。
  - GPU 是 ANGLE Radeon 880M D3D11。
  - 可探索時間：5190 為 13.5 s（冷快取），5183 為 10.3 s。
- 基準檢查：
  - `npm run scene:check`：11 scenes。
  - `test-gate`：36/36。
  - `test-overrides`：12/12。
  - `vite build`：成功，只有既有的 chunk 大小警告。

**既有錯誤與警告（作為 04C 基準，不得增加）**
- vue-tsc（`-p scripts/phase04a/tsconfig.json`）共 14 個錯誤：
  - `App.vue` TS2352
  - `SceneCanvas.vue`：TS2345、TS2578、TS2724
  - `poiCatalog.ts` TS7016
  - `landscape.ts`：TS2339、TS7006
  - `livingSurfaces.ts` TS2345 ×5
  - `portQuay.ts`：TS7005、TS7034
- 執行期提示：Vue `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` feature flag 提示；build 的 chunk 大小警告。

**環境差異與注意事項**
- `scripts/phase04a/tsconfig.json` 指向本機 `%TEMP%\saunter-phase04a-types` 的 `@types/three`。目前存在，三個目錄共用；若 TEMP 被清除，需要重建（`npm i --prefix %TEMP%\saunter-phase04a-types @types/three`），不要提交本機路徑變更。
- **CDP port 9253 目前被一個非本次啟動的 headless Chrome 占用**（PID 2212，2026-12-16 11:25 啟動，user-data-dir 在 `%TEMP%`）。Codex 可以直接連它使用，或由使用者關閉後再自行啟動；本次沒有動它。
- Git 資料仍在主目錄的 OneDrive `.git` 內（worktree 的 `.git` 是指向 `…\Saunter\.git\worktrees\<名稱>` 的檔案），風險與對策見 `AI_COLLABORATION.md` §4。
- 本次修正：`scripts/dev/setup-worktree.ps1` 在 Windows PowerShell 5.1 的 `param()` 預設值中取不到 `$PSScriptRoot`，已改為在主體內解析。
- 本次啟動的 vite（5190、5183）與 Chrome（9310）都已關閉。

**下一步**
- Claude：04C-A、04C-B、04C-C 可以開始。
- Codex：04C-D 可以開始。04C-E 等 04C-A 合併；04C-F 等 04C-B 契約確認。

## 2026-12-16｜Claude Code｜main｜建立 GitHub 版本控制與雙 AI 協作環境（GIT-01）

- **修改**：
  - 新增 `CLAUDE.md`、`AGENTS.md`、`scripts/dev/setup-worktree.ps1`。
  - 新增 docs：`PROJECT_CONTEXT.md`、`ART_DIRECTION.md`、`TASK_BOARD.md`、`HANDOFF.md`、`ACCEPTANCE_CRITERIA.md`、`AI_COLLABORATION.md`。
  - `docs/architecture.md` 改名為 `docs/ARCHITECTURE.md`：內容更新為現行架構，舊文保留在 §5。
  - `.gitignore` 依實際目錄重寫；`README.md` 修正架構文件的連結。
  - 網站程式、場景、3D 幾何與 Shader 都**沒有**修改。
- **版控**：
  - 初始化 Git，`main` 和 `develop` 都推到 `github.com/evone1/saunter`（**公開**）。
  - 初始 commit 為 `chore: establish Saunter project baseline after Phase 04B`。
- **未納入版控（本機保留）**：
  - `traveler.vrm`：授權禁止再散布。
  - 參考圖、含路人與車牌的 depth-probe 照片。
  - `artifacts/**/*.png`（可重產），但 Phase 04B 驗收截圖除外。
  - 模型權重、`.venv`、`node_modules`、`dist`。
  - 理由見 `docs/AI_COLLABORATION.md` §6。
- **未完成／下一步**：等使用者確認 Phase 04C 分配（TASK_BOARD §2）和 VRM 授權處理方式（U-02）。
- **請 Codex 注意**：
  - 從 04C 起，`src/scene/phase04b/{kit,building,temple}.ts` 的幾何層歸 Codex。規則層 `{types,seed,recipe,index}.ts` 仍歸 Claude。
  - `scripts/phase04a/tsconfig.json` 指向本機暫存的 `@types/three` 路徑，換環境時需要自行重建。
  - 使用者已把 8 張 ChatGPT 生成圖放在 `data-src/phase04/images/incoming/`，尚未處理，也尚未建立 provenance。在 04C-A1 完成前不要接入執行期。

## 2026-12-16｜Claude Code｜（無 Git）｜Phase 04B 完成

詳見 `docs/phase-04b-final-report.md`、`docs/phase-04b-progress.md`。
