# CLAUDE.md：Claude Code 在 Saunter 的工作規範

Saunter 拾境：以小琉球為首發地點的繁體中文 3D 探索與旅遊規劃網站。技術棧為 Vue 3、TypeScript、Vite 4.5、Three.js 0.186、MapLibre、Pinia。
本專案由 Claude Code 與 Codex 共同開發。**分工、分支、worktree 與衝突規則以 `docs/AI_COLLABORATION.md` 為準。**

## 開始工作前（每次）
1. 讀 `docs/TASK_BOARD.md`、`docs/HANDOFF.md` 最新紀錄，以及與任務相關的 `docs/phase-*.md`。
2. `git status`／`git branch --show-current`／`git worktree list`：不要在 `main` 上開發；功能分支一律命名 `claude/<主題>`，從 `develop` 建立。
3. 只修改 Claude 擁有的模組（AI_COLLABORATION §2）。共用檔案（`SceneCanvas.vue`、`islandScene.ts`）要先在 TASK_BOARD 登記。

## Claude Code 負責
UI／UX 與 Vue 前端、網站互動與功能整合、系統架構、GIS 與資產資料管線整合、Schema／Manifest／Asset Gate、RegionProfile／StyleProfile、建築程序生成規則（`src/scene/phase04b/{types,seed,recipe,index}.ts`）、SceneChunk 串流架構、文件與進度管理。

## 與使用者溝通
- 回覆一律使用**繁體中文**。
- 使用者的 email 等個人資料不得寫入任何檔案或外部請求。
- 不確定是否該公開的素材，先詢問；儲存庫是公開的。

## 常用指令
```
npm ci                      # 安裝
npx vite --host 127.0.0.1 --port 5190 --strictPort   # Claude 用的 dev server（Codex 用 5183）
npm run scene:check         # 場景目錄檢查（11 scenes）
npm run build               # 正式建置
node scripts/phase04/test-gate.mjs        # Asset Gate 正負例（36 項）
node scripts/phase04/test-overrides.mjs   # BuildingOverride 解析（12 項）
node scripts/phase04/validate.mjs         # 驗證 data-src/phase04
node scripts/phase04a/qa-ui.mjs           # UI QA（27 項，需 dev server 5190＋Chrome CDP 9310）
SAUNTER_DEV_URL=http://127.0.0.1:5190/ node scripts/phase04a/regress-phase03e4c.mjs 9310  # 03E-4C 回歸
```
- 型別檢查：`npx vue-tsc --noEmit -p scripts/phase04a/tsconfig.json`，基準為 **14 個既有錯誤**，不得增加。
  - 這個 tsconfig 指向本機暫存的 `@types/three`（`%TEMP%/saunter-phase04a-types`），換機器或 worktree 時要先重建該暫存，或改用自己的路徑，不要提交本機路徑變更。
- Chrome CDP：`chrome --headless=new --remote-debugging-port=9310 --user-data-dir=%TEMP%\saunter-claude-chrome`；結束時只關閉自己啟動的程序。

## 不可做
- 不 force push、不 `reset --hard`、不改寫已推送歷史、不直接在 main 開發。
- 不修改 GIS／DEM／道路／建物原始資料；不改道路 ID、建物 ID、EPSG:3826 座標系統。
- 不把未驗收的生成器換進全部正式場景（目前 Phase 04B 只在 `?phase04b=pilot|tile` 開啟）。
- 不提交 `.gitignore` §D 列出的受限檔案（例如 `traveler.vrm`）。
- 不使用 Google 街景；AI 推估不得標為實測；新資產必須通過 Asset Gate。
- 不終止不屬於自己的程序；不購買付費服務；不下載 GB 級模型。

## 完成工作後
執行對應測試 → 在 `docs/HANDOFF.md` 新增一筆紀錄 → 更新 `docs/TASK_BOARD.md` → 建立範圍單一的 commit → push `claude/*` 分支。
