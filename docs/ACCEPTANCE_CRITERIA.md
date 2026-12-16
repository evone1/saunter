# Saunter 共用驗收標準

任何合併到 `develop` 的變更都要符合 §1；依變更類型再加做 §2 的項目。結果記在 `docs/HANDOFF.md`，數據與截圖存到 `artifacts/<phase>/`。

## 1. 每次必做

| 項目 | 指令 | 合格 |
|---|---|---|
| 型別 | `npx vue-tsc --noEmit -p scripts/phase04a/tsconfig.json` | 錯誤數 ≤ 14（既有基準），不得新增 |
| 建置 | `npm run build` | 成功（既有的 chunk 大小提示可忽略） |
| 場景目錄 | `npm run scene:check` | 11 scenes，無差異 |
| 資料閘門 | `node scripts/phase04/test-gate.mjs`、`node scripts/phase04/validate.mjs` | 36/36；data-src 無 BLOCK |
| 範圍 | `git diff --stat develop...HEAD` | 只修改自己擁有或已登記鎖定的模組 |

## 2. 依變更類型

| 類型 | 額外驗收 |
|---|---|
| UI／前端 | `node scripts/phase04a/qa-ui.mjs`：27/27；1440×900 與行動版截圖；不得回退到舊版 UI |
| 場景、渲染、Shader、材質 | 同機位前後截圖（`scripts/phase04b/capture.mjs` 或該 Phase 的 capture 腳本）；03E-4C 回歸 `regress-phase03e4c.mjs`（或 Codex 的 `check-phase03e4c.mjs`）全部通過 |
| 碰撞、角色、物理 | 碰撞探針前後一致（0 個無法解釋的差異）；BVH 射線對照誤差 0；走、跑、跳、建物與水域碰撞都正常 |
| 效能相關 | Radeon 880M／ANGLE D3D11、1440×900、Balanced：第三人稱 ≥ 60 FPS；記錄 FPS、1% low、avg／P95／P99、draw calls、三角形、geometries、textures、載入時間；與基準交替量測 ≥ 2 輪；量測時不得同時跑重度工作；未達標要如實記錄 |
| 新資產 | AssetProvenance；`validate.mjs` PASS（授權鏈、隱私、預算、GLB 幾何）；授權允許再散布，否則加入 `.gitignore` §D |
| GIS 與資料 | 不改道路 ID、建物 ID、POI（221 筆）；`scene:check` 通過；改動需事先在 TASK_BOARD 取得同意 |
| 程序生成 | 同一 seed 結果可重現；逐欄位證據標示；未驗收的生成器只能在 feature flag 後面 |
| 卸載 | 離開圖塊後 `renderer.info.memory.geometries` 回到基準附近，新物件群組已移除 |

## 3. 不可破壞的既有功能

首頁地球、地理拼圖、11 個圖塊、微縮俯瞰、第三人稱、VRM 旅人、碰撞、BVH、道路 ID 與探索進度、221 個 POI、旅行冊、個人設定、UI、載入流程、03E-3／03E-4A／4B／4C 的場景成果。

注意：clone 下來的版本沒有 `traveler.vrm`（授權限制），需要角色的驗收要在主目錄進行，或先執行 `scripts/dev/setup-worktree.ps1`。
