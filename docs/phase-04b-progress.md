# Phase 04B 進度：新一代地理重建與 AI 手繪世界生成產線

接手者：Claude Code（2026-12-16 起）。**中斷後先讀本檔，再對照實際檔案接續，不要從頭重做。**

## 0. 接手盤點（2026-12-16）
- 工作區沒有 Git。修改前備份：`artifacts/phase04b-baseline-source/`，內含完整 `src/`、`scripts/`、environment manifest、`package.json`、`vite.config.ts`、`index.html`。
- Phase 03E-4C：18 組實走效能 JSON 已保存，總結尚未寫；本階段不處理，也不重跑。
- Phase 04A（UI 與可行性研究）、UI 整合優化：已完成；以目前工作區的程式為準。
- 非本階段啟動的程序（不處理）：vite PID 14096、多組 headless Chrome（`%TEMP%/saunter-*`）。

## 子階段狀態（2026-12-16 全部完成，等待使用者確認下一階段）
- [x] 04B-1 資料來源補充與方向修正：Mapillary 記錄為「目視覆蓋極低、API 未完整驗證」；NLSC 3D 不採用（憑證、計價、宣傳用途條款）。
- [x] 04B-2 資料架構與資產驗證：schema 16 型別；`validate.mjs` 與 policy；閘門測試 36/36；BuildingOverride 擴充（groupIds、bearingDegrees、scale3、collision、exclusionPolygon、precision、provenanceId）與解析測試 12/12。
- [x] 04B-3 區域與美術生成規則：RegionProfile `taiwan-subtropical-island-v1`、StyleProfile `painted-coast-v1` v1.1.0；修正 tag 歸屬（建物自身 tag 優先）。
- [x] 04B-4 城隍廟街廓美術原型：`?phase04b=pilot`，35 棟；recipe 已匯出、驗證並發佈；9＋1 個機位的前後對照與 3 張除錯圖。
- [x] 04B-5 驗收：效能（Radeon 880M，約 114–119 FPS，受刷新率上限限制）、回歸全部通過（QA 27/27、03E-4C 與 04A 結果位元組相同、221 個 POI、build、scene:check）。

## 過程紀錄
1. 廟宇朝向疑似錯誤，查明是**拜亭也被判成廟宇**：廟名 POI 點落在拜亭足跡內。改為建物自身 tag 優先，拜亭改用 temple-canopy。
2. 廟牆與屋頂過暗（紅色貼圖×紅色色票）→ 調亮色票；拜亭簷下全黑 → 改用淺色斜天花；山牆改為紅色灰泥。
3. 第一次發佈被閘門擋下（CLI 誤掃 fixtures）→ 修正掃描範圍後才發佈，也證明「驗證失敗就不發佈」確實有效。
4. 效能量測發現 heap +85 MB：Kit 保留了 number[] 緩衝 → build 後清除，降為 +25 MB（GC 後）。
5. 擷圖腳本在只拍部分機位時會覆蓋 meta.json → 改為合併。

## 中斷後如何接續
- 開發伺服器：`npx vite --port 5190 --host 127.0.0.1`；CDP Chrome 使用 port 9310（`--user-data-dir=%TEMP%/saunter-phase04b-chrome`）。
- 驗證：`node scripts/phase04/test-gate.mjs`、`node scripts/phase04/test-overrides.mjs`、`node scripts/phase04/validate.mjs`
- 擷圖：`node scripts/phase04b/capture.mjs <label> "phase04b=pilot" [poses]`；對照圖：`python scripts/phase04b/sheet.py baseline pilot`
- 重新產生 recipe：`node scripts/phase04b/export-recipes.mjs 100`（會覆蓋 data-src 的試作 recipe set；若有人工修改，先備份）
- 效能：`node scripts/phase04b/benchmark.mjs 2`
- 總結見 `docs/phase-04b-final-report.md`。
