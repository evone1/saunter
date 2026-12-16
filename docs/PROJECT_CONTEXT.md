# Saunter 拾境：專案背景、目標與目前進度

> 本文件以 2026-12-16 的實際程式與各 Phase 文件為準。細節請看對應的 `docs/phase-*.md`。

## 1. 產品

- **一句話**：拾起一片風景，拼出自己的世界。這是繁體中文的 3D 探索與旅遊規劃網站，首發地點是小琉球。
- **體驗主線**：首頁 3D 地球選擇目的地 → 小琉球「地理拼圖」（11 片 1 km 圖塊）→ 進入圖塊後可微縮俯瞰或第三人稱散步。
  - 散步中有 VRM 旅人、碰撞和道路探索進度。
  - 221 個 POI 可查看、收藏，也可寫入旅行冊與行程。
- **長期目標**：以真實 GIS 為骨架，呈現「日系手繪動畫背景」質感的可漫遊地方。產線要能換到其他地區，不寫死小琉球。

## 2. 技術概況

- 前端：Vue 3、TypeScript、Vite 4.5、Pinia、Three.js 0.186（含 three-mesh-bvh）、MapLibre。
- 資料：
  - OSM 快照 2026-12-09（ODbL）。
  - AWS Terrain Tiles DEM。
  - 投影 TWD97 TM2（EPSG:3826）。
  - 圖塊座標為相對原點的公尺，Three.js 中 `x=東`、`y=高`、`z=−北`。
- 美術：執行期風格 `painted-coast-v1`（`artProfile.ts`）、授權材質與 GLB（`public/assets/environment/manifest.json`、`public/assets/models/ASSET-CREDITS.md`）。
- 本機狀態：LocalStorage `saunter.v1`，不需登入。
- 架構細節見 `docs/ARCHITECTURE.md`。

## 3. 開發歷程（已完成）

| 階段 | 內容 | 主要文件 |
|---|---|---|
| Phase 01–02 | 地球、微縮島、港邊街景原型 | README、`docs/ARCHITECTURE.md` §歷史 |
| Phase 03A–03D | GIS 圖塊、道路與建物、環境資產、場景整合 | `phase-03a~03d-integration.md`、`scene-pipeline.md`、`scene-pois.md` |
| Phase 03E-1 | 整體美術方向（方案 B 為正式設定） | `phase-03e1-art-direction.md` |
| Phase 03E-2 | 建築外觀與立面系統 | `phase-03e2-architecture.md`、`building-appearance.md` |
| Phase 03E-3 | 植栽 | `phase-03e3-vegetation.md` |
| Phase 03E-4A／4B | 礁岸幾何、港區幾何 | `phase-03e4a-reef-geometry.md`、`phase-03e4b-port-geometry.md` |
| Phase 03E-4C | 海面渲染（Codex）：程式與 18 組實走效能 JSON 已保存，**總結尚未撰寫** | `phase-03e4c-progress.md`、`phase-03e4c-ocean-rendering.md` |
| Phase 04A | UI／UX 新版、載入流程；可行性研究（街景、重建、AI、硬體） | `phase-04a-*.md` |
| UI 整合優化 | 個人設定、介面整合 | `ui-refinement-progress.md` |
| Phase 04B | 雙產線、Schema、Asset Gate、RegionProfile／StyleProfile、城隍廟街廓程序建築原型（`?phase04b=pilot`） | `phase-04b-final-report.md` |

開發者：Phase 01～03E-4C 主要由 Codex 完成；Phase 04A 起由 Claude Code 接手；自 2026-12-16 起改為雙 AI 協作，見 `docs/AI_COLLABORATION.md`。

## 4. 目前狀態（Phase 04B 完成，2026-12-16）

- **正式場景**：沿用 03E 系列的建築與環境；Phase 04B 生成器**沒有**換進正式場景。
- **原型**：`?phase04b=pilot` 在白沙港埠的城隍廟中心半徑 100 m 內（35 棟）啟用模組化程序建築。
  - Radeon 880M 上約 114–119 FPS（受刷新率上限限制）。
- **驗收**：UI QA 27/27、03E-4C 回歸與 04A 的結果位元組相同、Asset Gate 36/36、override 測試 12/12、build 與 scene:check 都通過。
- **已知差距**：
  - 「日系手繪」質感尚未達成，仍缺手繪貼圖；使用者已提供 8 張 ChatGPT 生成圖，放在 `data-src/phase04/images/incoming/`，**尚未處理**。
  - 整格規模需要 SceneChunk 串流。
  - Phase 03E-4C 總結待補。

## 5. 不可違反的原則

- 真實 GIS 為骨架：道路 ID、建物 ID、POI、EPSG:3826 不變；碰撞使用 GIS 足跡和地形。
- 授權與隱私：
  - 不使用 Google 街景，不以截圖規避授權。
  - 照片需合法授權並經隱私處理。
  - AI 推估不得標為實測，新資產必須通過 Asset Gate。
- 儲存庫是公開的：受限資產不入版控（`docs/AI_COLLABORATION.md` §6）。
- UI 不得回退到舊版本；已完成的工作不得任意重做或覆蓋。
