# Saunter 任務看板

- 狀態：`待辦`／`可開始`／`進行中`／`審查中`／`完成`／`擱置`。
- 擁有者：Claude（Claude Code）、Codex、使用者。
- **協調狀態以 `origin/develop` 上的本檔為準**（`docs/AI_COLLABORATION.md` §8）。
- 「鎖定」欄列出正在修改的共用檔案；其他人等該任務合併後再動。
- 完成的項目移到 §3，保留歷史。

## Phase 04D-0｜準備完成，待決策

- Codex（codex/phase04d-0，codex-04d-0）完成 6256dc7 渲染診斷、所有權探針、固定相機工具與混合模組方案。無共用鎖，未改正式執行期。候選版未通過全部驗收。等待使用者決定合併策略、示範街區及美術方向。

## 1. Phase 04C

| ID | 任務 | 擁有者 | 狀態 | 相依 | 預計修改 | 鎖定 | 分支／Worktree |
|---|---|---|---|---|---|---|---|
| 04C-B | SceneChunk 架構設計：分區載入資料格式；載入、卸載、預載、LOD、資源所有權與取消機制；保留 GIS、碰撞、POI 與探索進度；與 Codex 確定介面契約 | Claude | 完成（Codex 已確認） | — | `docs/phase-04c-streaming-contract.md`、`data-src/phase04/schemas/`、`data-src/phase04/chunks/`、`scripts/phase04c/`（匯出、閘門、參考策略） | — | `claude/phase04c` |
| 04C-C | RegionProfile 擴充：建立第二個地區樣板；驗證生成規則不依賴小琉球地名；保留逐欄位證據與推估標示；不修改正式渲染幾何 | Claude | 完成（[報告](phase-04c-region-template.md)；樣板只在 data-src，未上線） | — | `data-src/phase04/region-profiles/`、`src/scene/phase04b/{types,recipe}.ts`、測試腳本 | — | `claude/phase04c` |
| 04C-C1 | 騎樓規則實驗：分析 4–5 m 街屋沒有騎樓的原因；以面寬與實際深度判斷、同排連續段一致；不改足跡、道路、碰撞 | Claude | 完成（[報告](phase-04c-c1-arcade.md)；只在 data-src 變體 `arcade-v2`，正式預設不變） | — | `src/scene/phase04b/{types,recipe}.ts`、`data-src/phase04/region-variants/`、schema／validate、`scripts/phase04c/arcade-*` | — | `claude/phase04c` |
| 04C-C2 | 建築生成成本拆解：以真實建造器逐元件量測三角形與材質批次；各類型、最重分區；LOD 與共用、合併、實例化建議 | Claude | 完成（[報告](phase-04c-c2-cost.md)；建造器修改只提建議） | — | `scripts/phase04c/{kit-harness,cost-analysis}.mjs`、`artifacts/phase04c/04c-c2/` | — | `claude/phase04c` |
| 04C-C3 | SceneChunk 預算複查：實測與估算對照、125／250 m、最重分區、各地區樣板；契約變更草案 | Claude | 完成（[報告](phase-04c-c3-budget.md)）；契約變更**待 Codex 確認**，data-src 未改 | 04C-C2 | `scripts/phase04c/budget-review.mjs`、`artifacts/phase04c/04c-c3/` | — | `claude/phase04c` |
| 04C-G | 建築構件美術資產庫與 LOD 素材產線準備：盤點現有素材；構件庫與 LOD0／1／2 規格；需要使用者生成的素材清單與提示詞；`experiments/phase04c-g/` 獨立原型與成本驗證；給 Codex 的整合建議。**不接正式執行期，不進 04D** | Claude | 完成（[進度](phase-04c-g-progress.md)；實驗與規格，未接執行期；契約與建造器建議待 Codex 確認；P0 素材待 U-04） | 04C-C2、C3 | `docs/phase-04c-g-*.md`、`experiments/phase04c-g/`、`scripts/phase04c/g-*`、`artifacts/phase04c/04c-g/` | —（不碰 SceneCanvas.vue、islandScene.ts、phase04b 建造器、streaming） | `claude/phase04c` |
| 04C-G2 | P0 素材驗收與處理、共用 LOD 圖集（A/B/C 比較）、遠景鐵件評估、真實素材畫面比較、給 Codex 的交付契約。**不接正式執行期，不進 04D** | Claude | 完成（[最終報告](phase-04c-g2-final-report.md)；鐵件與窗戶 trim 通過並發佈，門板 v2 不通過；runtime manifest 與建造器接入待 Codex） | 04C-G、U-04 | `scripts/phase04c/g2_process.py`、schema／validate／fixtures（只增加）、`data-src/phase04/{texture-assets,provenance,textures}/`、`public/assets/phase04/textures/p04-trim-*`、`experiments/phase04c-g2/`、`artifacts/phase04c/04c-g2/` | —（不碰 SceneCanvas.vue、islandScene.ts、建造器、paint.ts、manifest.json） | `claude/phase04c` |
| 04C-G3 | 第二版遮罩圖集（鐵件、欄杆、窗花、水泥花格、燕尾脊、彩繪樑）與交付契約 v2；以 F4 實測校正分區成本（原始／近景精簡／中距離圖集／遮罩 v2）；美術與幾何驗收拆分（新規格待雙方確認）；剩餘素材生成規格；視覺差距盤點。**不接正式執行期，不進 04D，不改契約** | Claude | 完成（[最終報告](phase-04c-g3-final-report.md)；遮罩 v2 通過 Gate 並發佈，未接執行期；C3M 使 309 區 ≤ 16 批；LOD1 驗收新規格待雙方確認，G2 1.5% 結果仍不合格；三張素材未收到） | 04C-G2、04C-F（F4 成本 d537209） | `scripts/phase04c/g3_*`、schema／validate／fixtures（只增加）、`data-src/phase04/{texture-assets,provenance,textures}/`、`public/assets/phase04/textures/p04-atlas-lod-mask-v2/`、`experiments/phase04c-g3/`、`experiments/phase04c-g/bench-build.mjs`、`artifacts/phase04c/04c-g3/`、`docs/phase-04c-g3-*.md` | —（不碰 SceneCanvas.vue、islandScene.ts、建造器、paint.ts、streaming、manifest.json、SceneChunk 契約） | `claude/phase04c` |
| 04C-G4 | 04C 最終美術資產收尾：三張新圖驗收（door v3、古銅窗、玻璃店面）；窗戶圖集 v2（近中景一致的玻璃變體、v1 UV 遷移表）；遮罩 v3（alphaTest 0.3 倍率＋不累乘 mip 鏈）；最終 LOD 驗收規格提案 A／B；給 Codex 的交接。完成後停止新增美術研究，等待整合驗收。**不接正式執行期，不進 04D，不覆蓋 v1／遮罩 v2** | Claude | 完成（[報告](phase-04c-final-assets.md)；古銅窗、店面模組、窗戶 v2、遮罩 v3 通過 Gate 並發佈，未接執行期；door v3 經使用者決定改以像素密度驗收（§1.2）：原尺寸 fail 保留，烘焙羽化雙門 1792×2048 以 ready 發佈，條件是共用既有 ornament 材質（不增批次），未接執行期；遮罩 v3 勘誤（beam 消失→倍率 0.998）；Asset Gate 新增 texel density 檢查 92／92；同機位 GPU 對照維持未驗證，交 Codex 整合；LOD1 正式判定仍不合格） | 04C-G3、U-03、U-04、04C-F（68bc0c6） | `scripts/phase04c/final_assets.py`、`data-src/phase04/{texture-assets,provenance,textures,images/incoming}/`、`public/assets/phase04/textures/{p04-trim-window-framed-v2,p04-atlas-lod-mask-v3,p04-trim-window-bronze-v1,p04-trim-storefront-glass-v1}/`、`artifacts/phase04c/04c-final/`、`docs/phase-04c-final-assets.md` | —（不碰 SceneCanvas.vue、islandScene.ts、建造器、streaming、manifest.json） | `claude/phase04c` |
| 04C-F | SceneChunk 執行期實作：依 04C-B 契約實作分區載入、預載、延遲卸載、LOD、資源釋放；優化首次可探索時間；驗證整張圖塊的效能（平均 FPS ≥ 60，並檢查 P99、1% low、長幀、記憶體） | Codex | 最終驗收 3d40a47，證據 bff0670。309 區批次及 Worker 通過。載入、長幀、切片、退出基準及 LOD 未全過，保留功能分支待決策 | 04C-B | src/scene/streaming、islandScene.ts、SceneCanvas.vue、地表及驗收腳本 | 已解鎖（2026-12-18） | `codex/phase04c` |

**交付順序**
- 04C-A：合併到 develop，並在 HANDOFF 寫明素材交付規格後 → Codex 開始 04C-E。
- 04C-B：契約合併到 develop，並由 Codex 在 HANDOFF 回覆「確認」後 → Codex 開始 04C-F。

## 2. 使用者待辦

| ID | 任務 | 狀態 |
|---|---|---|
| U-02 | 確認 `traveler.vrm` 的使用授權（維持本機保留，不推送） | 進行中 |
| U-03 | 重新生成廟門門板。v2 不通過（門神人物）。**v3（2026-12-17）內容合格，但 887×1774 未達 1:2 短邊 1024，判 needs-regeneration、不發佈**（[報告](phase-04c-final-assets.md) §1.2）。ChatGPT 1:2 輸出就是 887×1774，達不到 1024×2048：使用者決定不重生、改以像素密度驗收（2026-12-17）。**依建造器實際門板（主門 2.1×3.0 m、側門 1.3×2.5 m）重新核算後，原估 845／853 px/m 與差 0.94% 不成立**：實際為主門 422.4、側門 682.3 px/m，比規格原意（975.2）低 56.7%。新門檻依相機導出 314.8 px/m（最近 4.4 m、FOV 36、900 px），v3 通過；原尺寸 fail 保留。以 1792×2048 烘焙羽化雙門 ready 發佈，接入條件見 `temple-door-v3-contract.json`（共用 ornament 材質、不增批次；否則維持幾何門）；廟內 GPU 實拍待 Codex 整合確認 | 完成（GPU 實拍待整合） |
| U-04 | 04C-G 的 P0 素材：鐵件與窗戶 trim v1 已通過（2026-12-17）；使用者已接受明亮天空反射，原 1.5% 判定仍保留為不合格。**古銅窗 `p04-trim-window-bronze-v1`、玻璃店面 `p04-trim-storefront-glass-v1` 已收到並通過（pass-with-notes，2026-12-17）**：古銅窗裁掉白底與窗台、玻璃為壓花；店面「3 開間等寬」不合格，只用固定窗與門兩個模組、只用在 LOD1（[報告](phase-04c-final-assets.md) §1.3–1.4） | 完成 |

## 3. 已完成

| ID | 任務 | 擁有者 | 完成日 | 紀錄 |
|---|---|---|---|---|
| P04B | Phase 04B 新一代地理重建與 AI 手繪世界生成產線 | Claude | 2026-12-16 | `docs/phase-04b-final-report.md` |
| GIT-01 | GitHub 版本控制與雙 AI 協作環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
| U-01 | 確認 04C 範圍與分工、公開 repo、不用 LFS、不搬移主目錄、接受舊 PNG 連結失效 | 使用者 | 2026-12-16 | 本檔 §1 |
| GIT-02 | 建立 Claude／Codex 兩個 worktree 並初始化開發環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
| 04C-D | 海洋渲染驗收收尾，保留三民路長幀紀錄 | Codex | 2026-12-16 | [最終報告](phase-03e4c-ocean-rendering.md) |
| 04C-A | 手繪素材處理：7 張通過閘門並發佈到 `public/assets/phase04/textures/`；門神門板待重新生成 | Claude | 2026-12-16 | [稽核](phase-04c-asset-audit.md)、[交付規格](phase-04c-asset-handoff.md) |
| 04C-E | 城隍廟 35 棟開發原型，7 張素材、窗戶圖集、廟埕與前地坪，門神待 U-03，未變更正式預設 | Codex | 2026-12-16 | [驗收與限制](phase-04c-e-progress.md) |
