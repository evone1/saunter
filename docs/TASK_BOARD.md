# Saunter 任務看板

## 2026-12-21｜Codex 接手 TOD

依使用者指示由 codex/daylight-integration 接續 4d5fc39 未提交工作。僅本分支鎖定 SceneCanvas.vue、islandScene.ts 及時段模組至交付，Claude 工作樹不變。

- 審查中｜Codex 01 福安宮手繪街角與先前港邊路口校準｜共用鎖已釋放。

- 審查中｜Codex codex/cape01｜01 落日海岬場景、日照、預報與面板已接入。共用鎖釋放，待補實拍核對及完整路線回歸。

- 狀態：`待辦`／`可開始`／`進行中`／`審查中`／`完成`／`擱置`。
- 擁有者：Claude（Claude Code）、Codex、Copilot（GitHub Copilot）、使用者。
- **協調狀態以 `origin/develop` 上的本檔為準**（`docs/AI_COLLABORATION.md` §8）。
- 「鎖定」欄列出正在修改的共用檔案；其他人等該任務合併後再動。
- 完成的項目移到 §3，保留歷史。

## Phase 04D-0｜已整合，04D-1 技術準備完成

- Codex（codex/phase04d-0，codex-04d-0）完成 6256dc7 渲染診斷、所有權探針、固定相機工具與混合模組方案。無共用鎖，未改正式執行期。候選版未通過全部驗收。PR #1 已整合開發基礎，U-07 範圍已確認。等待街區契約、目標概念圖及正式指示。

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
| 04C-F | SceneChunk 執行期實作：依 04C-B 契約實作分區載入、預載、延遲卸載、LOD、資源釋放；優化首次可探索時間；驗證整張圖塊的效能（平均 FPS ≥ 60，並檢查 P99、1% low、長幀、記憶體） | Codex | PR #1 ec2680b 已整合為有技術債的開發基礎。證據 bff0670。載入、長幀、切片、退出基準、LOD、TS 保留，未切換正式預設 | 04C-B | src/scene/streaming、islandScene.ts、SceneCanvas.vue、地表及驗收腳本 | 已解鎖（2026-12-18） | `codex/phase04c` |

**交付順序**
- 04C-A：合併到 develop，並在 HANDOFF 寫明素材交付規格後 → Codex 開始 04C-E。
- 04C-B：契約合併到 develop，並由 Codex 在 HANDOFF 回覆「確認」後 → Codex 開始 04C-F。

## 1b. Phase 04D

**2026-12-19 使用者指示：暫停 Phase 04D 後續擴展（圖幅擴展、沒有觀測依據的模組池擴充），重新確認場景生成方向。** 方向調查見 04E-0；**04D-2 已凍結於 84f2a50**（使用者決定），不再修正或擴展。

04C 未全部通過驗收（見 04C-F 與 04C-G4 狀態），04C 的程式、素材、證據與未通過紀錄全部保留；`codex/phase04c` 未合併，待使用者決定。

| ID | 任務 | 擁有者 | 狀態 | 相依 | 預計修改 | 鎖定 | 分支／Worktree |
|---|---|---|---|---|---|---|---|
| 04D-0 | 地理資料診斷與示範街區設計：11 圖幅 Layer01–03 稽核、問題成因 A–F 判定、地表語意分類提案、示範區與港口候選、美術驗收規格、資產規劃。**只做離線診斷，不改執行期與正式預設** | Claude | 完成（[計畫](phase-04d-plan.md)、[GIS 稽核](phase-04d-gis-audit.md)、[語意](phase-04d-surface-semantics.md)、[示範區](phase-04d-pilot-area.md)、[美術](phase-04d-art-direction.md)、[資產](phase-04d-asset-plan.md)；全島 70.1–71.2% 陸地執行期為草 fallback；與 Codex `codex/phase04d-0` 渲染診斷互補，路徑不重疊；驗收規格 D1–D8 待 Codex 確認） | develop 5e43d8d | `scripts/phase04d/`、`artifacts/phase04d/`、`docs/phase-04d-*.md` | — | `claude/phase04d` |
| 04D-1a | 地理語意補全與示範街區資料：資料來源與授權稽核、候選土地利用（白名單擴充，不覆蓋正式 catalog）、示範區 0.25 m 語意圖與證據圖、StreetBlockRecipe 與 schema 提案、Blender 模組規格、Codex 介面契約、機位 C1／C2 校正 | Claude | 完成（[計畫 §7](phase-04d-plan.md)、[來源](phase-04d-data-sources.md)、[土地利用](phase-04d-landuse-candidate.md)、[語意圖](phase-04d-pilot-semantics.md)、[Recipe](phase-04d-street-block-recipe.md)、[模組](phase-04d-blender-modules.md)、[契約](phase-04d-codex-contract.md)）。只有國土利用調查點查詢 API 通過授權（政府資料開放授權條款第 1 版）；正射影像授權不明，所以沒有人工判讀。示範區未知 24.8% → 16.7%；全島地表面覆蓋 14.1% → 26.7%（候選）。契約 C1–C6 待 Codex 確認；最小測試資料待補 | 04D-0、U-05～U-08 | `data-src/phase04d/`、`scripts/phase04d/`（不含 Codex 的 review.mjs、compare.py）、`experiments/phase04d-1/`、`artifacts/phase04d/04d-1/`、`docs/phase-04d-*.md` | —（未改 phase04.schema.json、validate.mjs、正式 catalog、執行期） | `claude/phase04d` |
| 04D-1 準備 | 執行期設計、C1–C7 機位、D1–D8 回覆 | Codex | 完成 14e7c8b，C1 站位碰撞、C2 取景需校正。未開始場景改造 | 04D-0 | scripts/phase04d/review.mjs、compare.py、docs、artifacts | 無 | codex/phase04d-1-prep |
| 04E-0 Codex | [逐棟重建與渲染銜接 v0.1](https://github.com/evone1/saunter/blob/865a53e/docs/phase-04e-0-runtime-contract.md)，對應 Claude 897c470 | Codex | 提案完成。**Claude 已逐項回覆 E01–E06（[契約 v1.0](phase-04e-0-data-contract.md)），待 Codex 回簽 S1–S6**。使用者已確認 U-14 第 6 項暫停 04D-2 視覺修正與擴展，凍結 84f2a50。後續僅先規劃合法影像 3–5 棟驗證 | 04E-0 | 文件 | 無鎖 | codex/phase04e-0-contract |
| 04D-2 | 示範街區執行期整合、固定機位及驗收 | Codex | **凍結於 84f2a50（使用者決定）**。已試接 C1–C8 及 U-12，D8 未驗收，未合併（[報告](https://github.com/evone1/saunter/blob/b8dac96/docs/phase-04d-2-runtime-report.md)） | 28db69f | streaming、phase04b 內部實作、islandScene.ts、review.mjs、compare.py | 已解除 islandScene.ts 鎖，後續修改請先核對 b8dac96 | codex/phase04d-2 |
| 04D-1b | 執行期：語意遮罩取代逐頂點分類、未知地表中性底色、建物道路交界；限 `?phase04d=pilot` | Codex | 待辦（Codex 已確認 D1–D8；04D-1a 已交付，等 Codex 確認契約 C1–C6、概念圖及正式指示） | 04D-1a | `surfaces.ts`、`materials.ts`、`groundArt.ts`、`forecourt.ts`；`islandScene.ts` 需先登記 | 待登記 | `codex/*` |
| 04D-2a | 契約同步：C1–C6 確認狀態、Core／Context（U-09）、`SurfaceSemanticsTile`、C7 輔助土地覆蓋（WorldCover）、C8 模組目錄與模組 Gate、固定機位確認（[同步文件](phase-04d-2-contract-sync.md)） | Claude／Codex | C1–C6 與固定機位**已由 Codex 確認**（896e633）；Context 讀取規則、C7、C8 格式與 Q6–Q17 已由 Codex 回覆（見 HANDOFF） | 04D-1a | `docs/phase-04d-2-contract-sync.md` | — | `claude/phase04d-2` |
| 04D-2b | Claude 資料端：Core／Context 範圍與 Context 語意圖、WorldCover 整合、`SurfaceSemanticsTile`、Context Recipe 與 `modulePools`、模組目錄、**正式模組 GLB 20 個**（依 Codex 896e633 要求）、模組 Gate、11 個 loader fixture。不改執行期、正式 catalog、Codex 模組 | Claude | 完成（[計畫 §8](phase-04d-plan.md)、[同步 §4](phase-04d-2-contract-sync.md)、[WorldCover](phase-04d-worldcover.md)、[模組 §5](phase-04d-blender-modules.md)、[語意圖 §6](phase-04d-pilot-semantics.md)、[Recipe §6](phase-04d-street-block-recipe.md)）。Core 逐位元組不變；Context 重疊 99.74% 相同；WorldCover 一致率 80.7%，只作 unknown 提示；模組 976 面、85 KB，示範區淨增估計 +0.3k 至 +5.2k、0 新增批次；模組 `status: review` 待使用者審查 | 04D-2a（格式若經 Codex 修改則重產） | `data-src/phase04d/**`、`scripts/phase04d/**`（不含 Codex 的 review.mjs、compare.py）、`public/assets/modules/phase04d/`、`data-src/phase04/{reconstruction-assets,provenance}/*p04d*`、`experiments/phase04d-2/`、`artifacts/phase04d/04d-2/`、`docs/phase-04d-*.md`、`docs/AI_COLLABORATION.md`（模組例外一列） | — | `claude/phase04d-2` |
| 04D-2c | U-12 第一輪審查後的修正：9 個 v2 模組（雨遮兩型、柱頭、梁頭、供桌、香爐、瓦斯桶、塑膠凳、斗拱），v1 保留為證據並標 `supersededBy`；離線組裝預覽 A–D（背面剔除）；參考資料與成本重估；通知 Codex 接點與尺寸變更（[模組 §6](phase-04d-blender-modules.md)、[同步 §5](phase-04d-2-contract-sync.md)）。不改執行期、場景預設、原始 GIS | Claude | 完成；**U-12 第二次審查幾何通過**（2026-12-18）。使用中 20 個模組 2,710 面、182 KB；示範區淨增估計約 +16.0k 至 +27.4k（已更正口徑）、0 新增 MatKey；全部 `status: review` | 04D-2b | `data-src/phase04d/{modules,region-rules,context,schemas}/`、`scripts/phase04d/{build_street_modules.py,validate-modules.mjs,street_block.py}`、`public/assets/modules/phase04d/*-v2*.glb`、`data-src/phase04/{reconstruction-assets,provenance}/*p04d*`、`experiments/phase04d-2/`、`artifacts/phase04d/04d-2/`、`docs/phase-04d-*.md` | — | `claude/phase04d-2-u12` |
| 04D-2d | U-12 第二次審查紀錄（幾何通過、狀態維持 `review`）；面數估算口徑更正；使用者截圖的資料端位置診斷（推估為 `osm:way:685714323` 一帶，不是示範區城隍廟）；資料與 recipe 能力矩陣；候選資料來源與授權；通用街區語意方案；真實程度分級（[文件](phase-04d-2-u12-review-and-site-gap.md)）。不改執行期、GIS、Core、契約、生成器 | Claude | 完成，等人工確認截圖位置與 Codex 回覆 Q11–Q17 | 04D-2c | `docs/phase-04d-*.md`、`artifacts/phase04d/04d-2/u12/review-round2.json` | — | `claude/phase04d-2-u12-review` |
| 04C-G5 | 04C 遺留：遮罩直條 L5 實測 0.375 vs checkVector 0.3646（差 0.0104），對照編碼前後 alpha | Claude | 待辦 | 04C-G4 | `scripts/phase04c/final_assets.py`、遮罩 v3 紀錄 | — | `claude/phase04d` |
| 04E-0 | 場景重建方向調查與準備：逐項確認生成依據（[規劃](phase-04e-0-street-evidence-reconstruction-plan.md)）；統一證據等級（`data-src/phase04e/evidence-levels.v1.json`）；全島建築特徵來源報表（`scripts/phase04e/feature-source-report.mjs`）；實景來源與 AI 模型評估、國土測繪中心詢問信草稿（[來源與模型](phase-04e-0-sources-and-models.md)）；實景重建契約提案（[契約](phase-04e-0-codex-contract.md)）；第一個驗證案例（3–5 棟連續建築）候選清單。**只做調查與準備，不改執行期** | Claude | 完成，**使用者已確認（2026-12-19）**；Q-E1–Q-E6 併入 04E-R1 的契約。全島 1,868 棟適用欄位：E0 60.2%、E1 23.1%、E2 5.6%、none 11.1%、E3–E5 0%；候選 30 排（3–5 棟）＋7 排（6 棟以上），尚未確認任何一排有足夠合法影像；Commons 實測無法支撐 | U-14 | `docs/phase-04e-0-*.md`、`data-src/phase04e/`、`scripts/phase04e/`、`artifacts/phase04e/`、TASK_BOARD、HANDOFF | — | `claude/street-evidence-reconstruction-plan` |
| 04E-R1 | 不依賴影像的基礎：契約 v1.0（回覆 E01–E06）；Schema 與 Gate；足印登記表；匯入、撤回與公開包工具；Mapillary 覆蓋率查詢與驗證地區評估（[覆蓋率](phase-04e-1-imagery-coverage.md)）。**不改執行期與正式資料** | Claude | 成果已由使用者確認（2026-12-19）；**契約待 Codex 回簽 S1–S7，未定版** | 04E-0 | `docs/phase-04e-*.md`、`data-src/phase04e/`、`scripts/phase04e/`、`scripts/phase04/validate.mjs`（只匯出 `checkSchema`）、`artifacts/phase04e/` | — | `claude/phase04e-r1` |
| 04E-R2 | 技術驗證案例的資料端：同側街面候選比較、人工瀏覽頁、離線標註頁、姿態解算與觀測轉換、建築特徵資料、Mapillary 詢問信、驗收規劃（[文件](phase-04e-2-validation-case.md)）。**不改執行期與正式圖幅** | Claude | **暫停（使用者決定，2026-12-19）**：改以小琉球代表性景點為驗證目標，見 04F-0。工具與資料保留；首選民生西路 4 棟第一次瀏覽未通過 | U-17、U-18 | `docs/phase-04e-2-*.md`、`data-src/phase04e/validation/`、`scripts/phase04e/`、`artifacts/phase04e/candidate-comparison.json` | — | `claude/phase04e-r1` |
| 04F-3 | V2 白沙港埠實驗整合 | Codex | 待人工驗收 | 8b9a579 revision 2 | src/scene、SceneCanvas.vue、測試 | 共用鎖解除，未合併 | codex/phase04f-runtime |
| 04F-0 | 重點景點精準重建＋一般街區程序化的混合策略規劃：221 個 POI 分類（[表](phase-04f-0-poi-table.md)）、首批景點、照片角度、沿用評估與專屬模型方案（[規劃](phase-04f-0-landmark-plan.md)）。**只做規劃，不改執行期** | Claude | **完成（使用者確認，2026-12-20）**；執行期缺口 K1–K6 待 Codex 回覆 | 04E-R1 | `docs/phase-04f-0-*.md`、`data-src/phase04f/`、`scripts/phase04f/`、`artifacts/phase04f/` | — | `claude/phase04f-landmarks` |
| 04F-1/2 | 花瓶岩＋靈山寺資料準備與離線模型試作：GIS 定位、Commons 照片與授權紀錄、LOD0／LOD1、實景對照、場景預覽與效能（[V1](phase-04f-1-landmark-trial.md)、[V2 美術精修](phase-04f-2-landmark-v2.md)）。**不改執行期** | Claude | **V2 已通過人工驗收（2026-12-20）**；補拍照片（U-22）後可再修正 | 04F-0 | `docs/phase-04f-1-*.md`、`docs/phase-04f-2-*.md`、`data-src/phase04f/`、`scripts/phase04f/`、`artifacts/phase04f/` | — | `claude/phase04f-landmarks` |
| 04F-3 | 地標執行期功能：K1 遠景 LOD1、K2 無建物足印擺放、K3 串流排除已覆寫建物、K6 平台整地與鋪面（[說明](phase-04f-1-landmark-trial.md) §7） | Codex | 待開始：等 Codex 確認 | 04F-1/2 驗收 | `src/scene/` 相關模組 | — | — |
| 05CD | 騎乘穩定與導航 | Codex | 待人工驗收 | 53e996c | [報告](phase-05cd-navigation.md) | 本分支 SceneCanvas.vue 解鎖，效能未達標 | codex/phase05cd-navigation |
| TOD | 全域時段：太陽計算、時段狀態（Pinia）、氣象快取、時段面板與光照共用模組，11 個圖幅可用；整合 codex/cape01 的 01 美術（僅 01） | Claude | 進行中 | c61f80e＋codex/cape01 | src/scene/time/*、src/stores/timeOfDay.ts、src/services/weather.ts、TimeOfDayPanel.vue、App.vue、capeLighting.ts、environment.ts、oceanDetail.ts | **`SceneCanvas.vue`（光照呼叫、時段快捷鍵）、`islandScene.ts`（daylight 掛載）由 Claude 鎖定，預計 2026-12-21 交付後解除** | claude/time-of-day（claude-tod） |
| 05A | 白沙港埠速克達 | Codex | 審查中 | 012c774 | [操作與驗收](phase-05a-scooter.md) | 本分支 SceneCanvas.vue 已解鎖 | codex/phase05a-scooter |
| 04F-T11-F | 全區精修與驗收 | Codex | 審查中 | 08f0b5f | 場景、測試 | 已解鎖 islandScene.ts，待人工驗收 | codex/phase04f-tile11-runtime |
| 04F-T11-R | K7–K10 白沙港埠全區實驗 | Codex | 待人工驗收 | e0a0cbb、b99f81a | [報告](phase-04f-tile11-runtime.md) | 共用鎖解除，未合併 | codex/phase04f-tile11-runtime |
| 04F-T11-0 | 圖幅 11「白沙港埠」全 POI 盤點、分工與共用規範（[規劃](phase-04f-3-tile11-plan.md)、[清單](phase-04f-3-tile11-inventory.md)、[拍照清單](phase-04f-3-tile11-photo-list.md)） | Claude | 完成：88 個 POI、82 個單元；改採 A／B／C 等級，缺照片不再阻擋製作 | 04F-1/2 | `docs/phase-04f-3-*`、`data-src/phase04f/tile11/`、`scripts/phase04f/tile11/` | — | `claude/phase04f-tile11` |
| 04F-T11-A | 圖幅 11：Claude 的單元（廟宇、碼頭、船舶、咖啡店與多數住宿） | Claude | **30 個單元全部完成建模，待驗收（U-26）**：A 級 3、B 級 1、C 級 26（外觀全為推估） | 04F-T11-0 | 各單元資料夾 | — | `claude/phase04f-tile11` |
| 04F-T11-B | 圖幅 11：Copilot 的單元（餐廳、商店、碼頭航廈與港邊住宿） | Copilot | `harbour-terminal`、百海餐廳（B 級）與全部 48 個 C 級均已建成，待人工驗收 | 04F-T11-0 | 各單元資料夾 | — | `copilot/phase04f-tile11` |
| 04F-T11-R | 圖幅 11 執行期：K7 資料驅動載入、K8 依距離載入、K9 共用貼圖、K10 標記（[說明](phase-04f-3-tile11-plan.md) §6） | Codex | 待 Codex 回覆 | 04F-3 | `src/scene/` 相關模組 | — | — |

## 1e. Phase 05 交通工具與智慧導航

| ID | 任務 | 擁有者 | 狀態 | 相依 | 預計修改 | 鎖定 | 分支／Worktree |
|---|---|---|---|---|---|---|---|
| 05A | 白沙港埠速克達（[操作與驗收](https://github.com/evone1/saunter/blob/9800a47/docs/phase-05a-scooter.md)） | Codex | 審查中：9800a47，待使用者人工確認 | 04F 候選 6c8a7fd | 見 Codex 報告 | `SceneCanvas.vue` 已由 Codex 釋放 | `codex/phase05a-scooter` |
| 05B | 全島道路網路、路線規劃、轉彎指令、偏離重新規劃與驗證（[說明](https://github.com/evone1/saunter/blob/d762d97/docs/phase-05b-navigation.md)、[契約 v1.1](https://github.com/evone1/saunter/blob/d762d97/docs/phase-05b-navigation-contract.md)） | Claude | **完成並交付：d762d97**。契約雙方已確認，尚未接入網站 | — | `src/navigation/`、`src/data/navigation/`、`data-src/phase05/`、`scripts/phase05/`、`artifacts/phase05b/` | — | `claude/phase05b-navigation`／`claude-05b` |
| 05C、05D | 導航接入車輛與前端執行期（細部範圍由 Codex 登記） | Codex；Claude 支援道路資料與指令修正 | 可開始 | 05A、05B | 由 Codex 登記 | — | — |

## 1c. 獨立功能

| ID | 任務 | 擁有者 | 狀態 | 相依 | 預計修改 | 鎖定 | 分支／Worktree |
|---|---|---|---|---|---|---|---|
| F-PHOTO | 景點照片上傳與旅遊記憶分享：Saunter 第一個後端與帳號系統（Node 24＋內建 SQLite＋本機儲存＋sharp）、旅人的視角／我的旅行記憶、上傳、放大瀏覽、編輯、公開／私人、刪除、旅行冊「旅行照片」頁籤、訪客模式、Docker 與部署文件（[文件](feature-poi-photo-memories.md)、[部署](deployment.md)）。不改場景、GIS、探索進度 | Claude | **已完成：人工驗收通過，2026-12-19 合併至 develop（merge commit c7203a5），未合併 main**。合併後重跑：build、vue-tsc 9、照片 API 52/52、正式模式 6/6、照片 UI 23/23、Phase 04A 26/27（失敗項在 develop 也失敗）、03E-4C 全部通過。**保留待辦**：Docker 建置、Linux 實機、`traveler.vrm` 授權（U-02）、檢舉／審核、使用條款與隱私權政策、帳號刪除、密碼找回。以下為歷程：第 2 輪：API 52/52、正式模式 6/6、UI 23/23、Phase 04A 26/27（失敗項在 develop 也失敗）；舊裝置資料：使用者決定方案 B，不匯入、不讀取、不主動刪除（功能文件 §15.5）。第 1 輪：API 41/41、正式模式 6/6、UI 17/17；vue-tsc 9（與 baseline 相同）；Phase 04A QA 與 03E-4C 和 develop A/B 比對，沒有新增失敗。未驗證：docker build（本機無 Docker）、Linux 實機。**部署阻礙**：缺少 `traveler.vrm` 時無法進入街區（U-02）；上線前需要檢舉／審核與帳號刪除 | U-13 | `server/**`、`src/features/**`、`src/services/api.ts`、`src/stores/{auth,travelState,profile}.ts`、`src/services/storage.ts`、`src/styles/poi-photo-memories.css`、`scripts/poi-photos/**`、`src/App.vue`（景點卡片、旅行冊）、`src/components/{ProfileMenu,ProfileSettings,TripPicker}.vue`、`src/main.ts`、`package.json`、`vite.config.ts`、`.gitignore`、`Dockerfile`、`.dockerignore`、`.env.example`、`docs/{feature-poi-photo-memories,deployment}.md`、`artifacts/poi-photos/` | —（不碰 SceneCanvas.vue、islandScene.ts、src/scene） | `claude/poi-photo-memories`／`claude-poi-photos` |

## 2. 使用者待辦

| ID | 任務 | 狀態 |
|---|---|---|
| U-02 | 確認 `traveler.vrm` 的使用授權（維持本機保留，不推送） | 進行中 |
| U-03 | 重新生成廟門門板。v2 不通過（門神人物）。**v3（2026-12-17）內容合格，但 887×1774 未達 1:2 短邊 1024，判 needs-regeneration、不發佈**（[報告](phase-04c-final-assets.md) §1.2）。ChatGPT 1:2 輸出就是 887×1774，達不到 1024×2048：使用者決定不重生、改以像素密度驗收（2026-12-17）。**依建造器實際門板（主門 2.1×3.0 m、側門 1.3×2.5 m）重新核算後，原估 845／853 px/m 與差 0.94% 不成立**：實際為主門 422.4、側門 682.3 px/m，比規格原意（975.2）低 56.7%。新門檻依相機導出 314.8 px/m（最近 4.4 m、FOV 36、900 px），v3 通過；原尺寸 fail 保留。以 1792×2048 烘焙羽化雙門 ready 發佈，接入條件見 `temple-door-v3-contract.json`（共用 ornament 材質、不增批次；否則維持幾何門）；廟內 GPU 實拍待 Codex 整合確認 | 完成（GPU 實拍待整合） |
| U-04 | 04C-G 的 P0 素材：鐵件與窗戶 trim v1 已通過（2026-12-17）；使用者已接受明亮天空反射，原 1.5% 判定仍保留為不合格。**古銅窗 `p04-trim-window-bronze-v1`、玻璃店面 `p04-trim-storefront-glass-v1` 已收到並通過（pass-with-notes，2026-12-17）**：古銅窗裁掉白底與窗台、玻璃為壓花；店面「3 開間等寬」不合格，只用固定窗與門兩個模組、只用在 LOD1（[報告](phase-04c-final-assets.md) §1.3–1.4） | 完成 |
| U-05 | 04D：是否採用新的土地利用資料來源（例如國土利用調查；授權與覆蓋未查證、未下載）。不採用時未知地表約全島 56%，只能以中性底色呈現（[GIS 稽核](phase-04d-gis-audit.md) §6） | 已決定：同意調查。結果：只有國土利用調查點查詢 API 合法可用，已取樣，見 [來源](phase-04d-data-sources.md) |
| U-06 | 04D：示範區是否允許人工標註（依正射或照片判讀，標 `manual-annotation`，不得標為實測） | 已決定：同意人工標註，但 04D-2 起**不作為開工條件**；仍沒有授權明確的影像，缺少的資訊維持 inferred 或 unknown |
| U-07 | 04D：確認示範區範圍。建議 [186591.0, 2472502.8, 186691.0, 2472602.8]（EPSG:3826），或改以廟為中心（[示範區](phase-04d-pilot-area.md) §2） | 已確認採用建議 100 × 100 m |
| U-08 | 04D：同意擴充 catalog 地表白名單（墓地、停車、公園、運動場、池塘、grave_yard relation）並重產 `liu-qiu.catalog.json`；道路與建物 ID 不變 | 已決定：先做候選。候選檔已完成，正式 catalog 未重產，見 [土地利用](phase-04d-landuse-candidate.md) |
| U-09 | 04D：示範區是否擴充到廟前空間。廟門實際朝 25°（北北東），前方頂棚 `osm:way:1211555070` 大部分在北緣外。選項：維持 U-07 範圍並以 `contextMarginM` 20 m 作背景，或改用以廟為中心的範圍（[語意圖](phase-04d-pilot-semantics.md) §4） | 已決定（04D-2）：保留 100 × 100 m 為 Core，另設 Context Area 涵蓋完整廟宇、頂棚、相鄰道路及街屋；固定機位與比較基準不變 |
| U-10 | 04D：正式 catalog 是否改用候選土地利用。使用者 04D-2 決定**暫不替換**，等執行期整合與驗收完成後再決定 | 擱置至 04D 驗收 |
| U-11 | 04D：ESA WorldCover。使用者 04D-2 同意下載整合，只作大範圍輔助證據，不視為高精度實測 | 已決定 |
| U-12 | 04D：審查正式街區模組。第一次審查（2026-12-18）：未正式核准，要求修正。第二次審查（2026-12-18）：使用中 20 個模組（含 9 個 v2）**幾何審查通過**，陽台托架與柱礎維持 v1，不需第三輪。核准範圍只限基礎幾何；因 `ready` 代表執行期完整核准，紀錄維持 `status: review`，被取代的 9 個 v1 不核准（[紀錄](phase-04d-2-u12-review-and-site-gap.md) §A、`artifacts/phase04d/04d-2/u12/review-round2.json`） | 幾何已通過；`ready` 待 Codex 整合、效能與材質驗證後由使用者決定 |
| U-13 | F-PHOTO：後端基礎設施（[文件](feature-poi-photo-memories.md) §10） | **已決策（2026-12-19）**：方案 A（Node.js＋Node 24 內建 SQLite＋本機圖片儲存）；同意新增 `sharp`；帳號名稱＋密碼、不收 Email、暫無密碼找回；JPEG／PNG／WebP、單檔 15 MB、4000 萬像素、儲存長邊 2048 px、每人每小時 30 張、總量 500 MB。另要求具備正式部署條件（Docker、環境變數、持久化磁碟），本次不實際部署 |
| U-14 | 04E-0：場景重建方向（[文件](phase-04e-0-street-evidence-reconstruction-plan.md) §10） | **已決策（2026-12-19）**：暫停 04D 後續擴展、保留成果；實景資料以合法、可自動化、可擴展的來源為優先，不以實地拍攝為主；同意評估並申請 Mapillary Token；調查國土測繪中心資料並整理詢問信；評估 AI 模型，但不付費、不租 GPU；缺少證據的部分採保守推估或簡化呈現。04D-2 是否繼續待 Codex 回覆 Q-E6 |
| U-15 | 04E-0：申請 Mapillary Client Token，設定為環境變數 `MAPILLARY_TOKEN` | 完成（2026-12-19）。覆蓋率已查詢，只取中繼資料 |
| U-16 | 04E-0：國土測繪中心詢問信（[定稿](phase-04e-0-nlsc-inquiry.md)） | 已決定：同意整理，**暫不寄送、不購買資料** |
| U-17 | 04E：Mapillary 影像用途 | **已決定（2026-12-19）**：查詢、個別照片下載、人工判讀可以進行，保留來源與授權紀錄；AI 處理、3D 重建、公開發布有疑義的部分先詢問，不因此暫停其他開發（[整理](phase-04e-2-image-rights.md)） |
| U-18 | 04E：技術驗證地區 | **已變更（2026-12-19）**：暫停大稻埕驗證，改以小琉球代表性景點驗證。原決定：臺北大稻埕，備選臺南中西區；正式展示地區維持小琉球 |
| U-19 | 04E：在瀏覽頁確認大稻埕候選照片 | 取消：大稻埕驗證暫停 |
| U-20 | 04E：是否寄出 Mapillary 詢問信（[草稿](phase-04e-2-mapillary-inquiry.md)） | 擱置：隨大稻埕驗證暫停 |
| U-21 | 04F：POI 分類與混合式方案已確認；首批試作改為花瓶岩＋靈山寺，碧雲寺暫緩；照片採授權相容的 Commons 來源 | **已決定（2026-12-20）**；白燈塔補登仍待決定 |
| U-22 | 04F：補拍花瓶岩、靈山寺缺少的角度並附授權說明（[清單](phase-04f-1-landmark-trial.md) §8） | 待提供 |
| U-23 | 04F：V1 輪廓與主要配置初步通過，階梯採 2022 年淺藍白（**已決定，2026-12-20**）；V2 美術品質（[項目](phase-04f-2-landmark-v2.md) §9） | **V2 通過（2026-12-20）** |
| U-24 | 04F 圖幅 11：依[拍照清單](phase-04f-3-tile11-photo-list.md)提供照片與授權說明，可分批 | 待提供：77 處依優先順序排列；不再阻擋製作，收到後升級 |
| U-25 | 04F 圖幅 11：招牌要留白、用通用字樣，或取得店家同意後製作；歇業或改名的店是否重建 | 待決定；決定前留白 |
| U-26 | 04F 圖幅 11：驗收 Claude 的 30 個單元：三座廟、碼頭候船棚、城隍廟、兩艘船、15 家旅宿、8 家咖啡店（[結果與限制](phase-04f-3-tile11-plan.md) §7） | 待驗收 |

## 3. 已完成

| ID | 任務 | 擁有者 | 完成日 | 紀錄 |
|---|---|---|---|---|
| P04B | Phase 04B 新一代地理重建與 AI 手繪世界生成產線 | Claude | 2026-12-16 | `docs/phase-04b-final-report.md` |
| GIT-01 | GitHub 版本控制與雙 AI 協作環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
| U-01 | 確認 04C 範圍與分工、公開 repo、不用 LFS、不搬移主目錄、接受舊 PNG 連結失效 | 使用者 | 2026-12-16 | 本檔 §1 |
| GIT-02 | 建立 Claude／Codex 兩個 worktree 並初始化開發環境 | Claude | 2026-12-16 | `docs/HANDOFF.md` |
| F-PHOTO | 景點照片上傳與旅遊記憶分享＋第一個後端與帳號系統（合併 commit c7203a5；部署與上線前待辦見 §1c） | Claude | 2026-12-19 | [功能文件](feature-poi-photo-memories.md) §16 |
| 04C-D | 海洋渲染驗收收尾，保留三民路長幀紀錄 | Codex | 2026-12-16 | [最終報告](phase-03e4c-ocean-rendering.md) |
| 04C-A | 手繪素材處理：7 張通過閘門並發佈到 `public/assets/phase04/textures/`；門神門板待重新生成 | Claude | 2026-12-16 | [稽核](phase-04c-asset-audit.md)、[交付規格](phase-04c-asset-handoff.md) |
| 04C-E | 城隍廟 35 棟開發原型，7 張素材、窗戶圖集、廟埕與前地坪，門神待 U-03，未變更正式預設 | Codex | 2026-12-16 | [驗收與限制](phase-04c-e-progress.md) |
