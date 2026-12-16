# Phase 03E-4C 進度

- 已讀取海水需求及既有海面程式，備份基準程式、Manifest、設定、相機及效能腳本。
- 已保存 27 組 A 版固定視角。新版 B/C、世界對齊岸線 8 m 取樣、礁棚 0.32 m 水線局部資料貼圖及海床／焦散已接入。首次 WebGL 編譯發現 GLSL 保留字 patch，改名後重拍；錯誤原始紀錄獨立保存。
- 候選固定相機 GPU 短測已取得。約 68% 海面估計覆蓋下，選用 B Balanced 作正式候選。A、C 及品質切換仍保留。正式相機、功能圖、實走、18 筆效能與回歸由 scripts/run-phase03e4c-validation.ps1 串行處理。
- Shader 與材質稽核已寫入。B Balanced 固定相機 118.88 FPS、海面 GPU query 平均 0.300 ms；A 119.87 FPS、0.231 ms。估計海面覆蓋 68.06%，查詢無 disjoint。最終 TypeScript、場景、POI 與建置通過。正式截圖與 18 筆效能後續由 session 98383 接續。
- 最終 27 組 A/B 逐組相機姿態、FOV、時刻、角色位置相同且未低於 DEM，B 無 Shader 編譯錯誤。實走腳本每 120 幀以 24 條未遮蔽觀測射線記錄海面覆蓋上限。
- 已執行正式相機、功能開關、品質及動畫截圖，開始專用 GPU 60 秒效能。每輪逐幀 JSON 即時保存。
- 已保存 artifacts/saunter-phase03e4c-port-off-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-port-on-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-off-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-on-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-off-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-on-run1-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-port-off-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-port-on-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-off-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-on-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-off-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-on-run2-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-port-off-run3-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-port-on-run3-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-off-run3-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-reef-on-run3-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-off-run3-walk-benchmark.json。
- 已保存 artifacts/saunter-phase03e4c-street-on-run3-walk-benchmark.json。

## 2026-12-16｜04C-D 收尾

- 基準 d73e4ec。更新 [海洋最終報告](phase-03e4c-ocean-rendering.md)、phase-03e4c-progress.md、TASK_BOARD、HANDOFF 與 artifacts/phase04c-d/*.json。未修改執行期或共用模組。
- 18/18 歷史樣本有效，27 組相機一致。三民路 B 第三輪 65.8 FPS，原始樣本無版本戳記，不重跑。scene:check 11 圖幅、Gate 36/36、validate 4 筆零阻擋、POI 221 個唯一 ID、build 通過，vue-tsc 維持 14 個既有錯誤。
- 舊腳本 UI 選擇器失效，現行 04A 回歸 11 圖幅、13 轉場、VRM、資源通過，碰撞 0/1577 差異，接縫 42/42。既有 Chrome 保留。重跑請另存輸出。
- origin/develop 尚在 d73e4ec。下次先 fetch 並查 HANDOFF、TASK_BOARD。待 A 合併並交付素材再開始 E，待 B 契約合併且 Codex 回覆確認再開始 F。
