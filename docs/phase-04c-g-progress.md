# Phase 04C-G 進度（Claude Code）

用途：額度中斷時，下次可以從這裡接續。分支 `claude/phase04c` ＠ `C:\dev\saunter-worktrees\claude`。協調狀態以 `origin/develop` 的 TASK_BOARD／HANDOFF 為準。

## 狀態

| 子項 | 狀態 | Commit | 文件與產物 |
|---|---|---|---|
| 登記 TASK_BOARD | 完成 | d0d90f4 | — |
| G1 素材盤點與構件庫設計 | 完成 | 6a63bcd | [asset-library](phase-04c-g-asset-library.md)；`scripts/phase04c/g_inventory.py`；`artifacts/phase04c/04c-g/inventory.*` |
| G2 原型與成本驗證 | 完成 | 2a18be8 | [cost-validation](phase-04c-g-cost-validation.md)；`experiments/phase04c-g/`；`artifacts/phase04c/04c-g/bench/` |
| G3 LOD 規格與 Codex 介面建議 | 完成 | 6ba99cb | [component-lod](phase-04c-g-component-lod.md) |
| G4 素材需求與生成規格 | 完成 | 10f8dda | [texture-generation](phase-04c-g-texture-generation.md) |
| G5 TASK_BOARD、HANDOFF、本檔 | 完成 | （本次協調 commit） | — |

## 重點結果

- **不需要新素材就能做的**：
  - 材質合併 M1：超過 16 個 draw call 的分區 14 → 0。
  - V2 去端面＋背面：像素差 0.00%，最重分區 −38% 三角形與頂點。
- **LOD1（V5）**：全島每棟 3,784 → 1,045 面，最重分區頂點 13.84 → 3.21 MiB。需要 P0-1 與 P0-2 兩張圖。
- **卡片的限制**：
  - 片段數不會減少（9 m 時多 2.5%）。
  - 30 m 外 alpha-test 直條會斷裂（120 m 覆蓋率只剩 1%）。
  - 新增卡片批次會讓 65 個分區超標，必須共用卡片圖集（M2）。
- 實際 GPU 時間沒有量測（本階段不做 FPS 測試）。

## 接續

- 預覽頁與截圖流程見 cost-validation §5。原始截圖不提交，重跑即可重現。
- 等使用者生成 P0-1、P0-2 後，依 04C-A 的流程：
  1. 處理並登錄 TextureAsset 與 AssetProvenance；
  2. 執行 `validate.mjs`；
  3. 把實驗頁的合成圖換成正式圖，重跑 `bench-capture.mjs` 比較。
- 契約與建造器的變更都要等 Codex 確認（LOD 規格 §6）。

## 沒有修改

- Codex 的分支、worktree（有未提交變更，未觸碰）、`src/scene/streaming/**`、`SceneCanvas.vue`、`islandScene.ts`；
- `kit.ts`、`building.ts`、`temple.ts`、`paint.ts`；
- `public/**`、GIS、碰撞、POI、分區 ID 與所有權、SceneChunk 契約、schema。
