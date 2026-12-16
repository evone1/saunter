# Saunter 雙 AI 協作規範（Claude Code × Codex）

建立日期 2026-12-16。適用所有後續工作。若和個別 Phase 文件衝突，以本文件與 `docs/TASK_BOARD.md` 為準。

## 1. 角色分工

| | Claude Code | Codex |
|---|---|---|
| 主責 | UI／UX、Vue 前端、網站互動與功能整合、系統架構、GIS 與資產資料管線整合、Schema／Manifest／Asset Gate、RegionProfile／StyleProfile、建築程序生成**規則**、SceneChunk 串流**架構**、文件與進度管理 | Three.js 幾何生成、Shader、材質、UV、光照與渲染、Blender 程序化建模、建築幾何與場景細節、海岸／海洋／港區／自然地形、角色控制、碰撞與物理、LOD、GPU、記憶體與效能優化、技術驗證與自動化測試 |
| 交叉 Code Review | 審 Codex 的資料契約、文件、UI 影響 | 審 Claude 的效能、渲染、幾何影響 |

兩方都可以審查對方的程式，但**不可在未協調的情況下同時修改同一個模組**。

## 2. 模組所有權（依實際檔案）

| 區域 | 檔案／路徑 | 擁有者 | 備註 |
|---|---|---|---|
| App 殼層與 UI | `src/App.vue`、`src/components/*.vue`（SceneCanvas 除外）、`src/styles*`、`src/stores/`、`src/services/`、`src/types/` | Claude | |
| POI 與目的地資料 | `src/data/poiCatalog.ts`、`places.ts`、`destinations.ts` | Claude | `src/data/geography/*.json` 是 GIS 產物，見下方 |
| 場景畫布 | `src/components/SceneCanvas.vue` | **共用（需協調）** | UI 層（載入、POI 標記、面板）歸 Claude；相機、角色控制、碰撞、渲染迴圈歸 Codex |
| 場景組裝 | `src/scene/islandScene.ts` | **共用（需協調）** | 改動前先在 HANDOFF 登記 |
| 建築渲染 | `src/scene/architecture.ts`、`buildingFacades.ts`、`buildingGeometry.ts`、`facadeArt.ts`、`facadeFinishes.ts`、`residentialDetail.ts`、`assetAttachments.ts`、`utilityWires.ts`、`streetCanopy.ts` | Codex | `architecture.ts` 的 override／phase04b 接線點改動需通知 Claude |
| 地形、地表、植栽、海岸、海洋、港區 | `landscape.ts`、`surfaces.ts`、`groundArt.ts`、`groundContact.ts`、`livingSurfaces.ts`、`meadowVegetation.ts`、`canopyVegetation.ts`、`vegetationCards.ts`、`reefRelief.ts`、`reefShelf.ts`、`oceanDetail.ts`、`portQuay.ts`、`environment.ts`、`timeSlice.ts`、`streetSlice.ts`、`homeGlobe.ts` | Codex | |
| 材質與美術設定 | `materials.ts`、`artProfile.ts`、`assetLibrary.ts` | Codex | 改 `painted-coast-v1` 參數時同步 StyleProfile（Claude） |
| GIS 結構 | `structure.ts`、`geography.ts`、`poiInteraction.ts` | Codex（碰撞相關）／Claude（資料欄位） | 道路 ID、建物 ID、EPSG:3826 不得變更 |
| 資產契約 | `environmentAssets.ts`、`buildingOverrides.ts`、`buildingAppearance.ts` | Claude | |
| Phase 04B 規則層 | `src/scene/phase04b/{types,seed,recipe,index}.ts` | Claude | |
| Phase 04B 幾何層 | `src/scene/phase04b/{kit,building,temple}.ts` | Codex（自 04C 起接手） | 由 Claude 在 04B 建立；改公開介面（`Kit`、`BuildInput`）需通知 Claude |
| 離線資料與閘門 | `data-src/phase04/**`、`scripts/phase04/**`、`scripts/phase04b/export-recipes.mjs` | Claude | |
| GIS 原始資料 | `src/data/geography/*.json`、`public/assets/scenes/**`、DEM | 雙方唯讀 | 只能用 `npm run data:liuqiu` 或 `scene:generate` 重產，且需事先在 TASK_BOARD 取得同意 |
| Blender、資產打包 | `scripts/build-*-props.py`、`scripts/pack-scene-asset.mjs`、`scripts/prepare-*.py`、`public/assets/models/**` | Codex | 新資產都要過 Asset Gate |
| 擷圖、效能、回歸腳本 | `scripts/capture-*`、`benchmark-*`、`check-*`、`scripts/phase04a/*`、`scripts/phase04b/{capture,benchmark,poses}.mjs` | 擁有該階段者；共用 | |
| 文件 | `docs/**`、`README.md`、`CLAUDE.md` | Claude | Codex 寫自己的 Phase 文件，並更新 TASK_BOARD／HANDOFF |
| Codex 規範 | `AGENTS.md` | Codex 可修改自身工作細節；分工條款改動需雙方同意 | |

**同一檔案需要兩方都改時**：先在 `docs/TASK_BOARD.md` 標明「鎖定者／預計完成」，另一方等該分支合併後再基於最新 develop 修改。

## 3. 分支

| 分支 | 用途 | 規則 |
|---|---|---|
| `main` | 穩定正式版本 | 只接受從 `develop` 經驗收後合併。禁止直接在 main 做功能開發 |
| `develop` | 整合與測試 | 功能分支合併目標；合併後跑完整回歸 |
| `claude/<主題>` | Claude Code 功能分支 | 例：`claude/04c-chunk-streaming` |
| `codex/<主題>` | Codex 功能分支 | 例：`codex/04c-temple-geometry` |

- **禁止**：`git push --force`（含 `--force-with-lease` 推到共用分支）、`git reset --hard`、改寫已推送的歷史、未經同意刪除他人分支。
- 合併：功能分支 → `develop` 用一般 merge 或 PR，保留歷史；`develop` → `main` 由使用者確認後進行。
- commit：範圍單一，訊息使用 Conventional Commits（`feat:`、`fix:`、`docs:`、`chore:`、`perf:`、`test:`、`refactor:`），可加範圍，例如 `feat(phase04b): …`。
- 衝突：由**後合併者**解決；碰到對方擁有的模組時，暫停並在 HANDOFF 留言，不可自行選擇覆蓋對方的版本。

## 4. Worktree（建議，尚未建立）

專案位於 OneDrive 下，評估如下：

| 問題 | 評估 |
|---|---|
| OneDrive 同步鎖定 | `.git` 內有大量小檔，同步時可能鎖檔或產生「衝突副本」。主工作目錄維持原位（依規定不搬移），建議在大量 git 操作時暫停 OneDrive 同步；長期可考慮把主 repo 移出 OneDrive，由使用者決定 |
| 磁碟 | 版控內容約 250 MB；每個 worktree 會再複製一份工作檔案，加上各自的 `node_modules`（約 160 MB），合計約 0.4 GB／個。C 槽剩 95.9 GB，足夠 |
| 大型資產重複 | 版控內最大檔 4.4 MB，不需要 LFS；重複的成本可以接受 |
| 本機限定資產 | `traveler.vrm` 等未納入版控的檔案（見 §6）不會出現在 worktree，用 `scripts/dev/setup-worktree.ps1` 從主目錄複製 |

建議位置（**放在 OneDrive 之外**）：

```
C:\Users\sxdhw\OneDrive\Desktop\Saunter      ← 主目錄（develop／main 驗收、使用者檢視）
C:\dev\saunter-worktrees\claude-<主題>        ← Claude Code 功能分支
C:\dev\saunter-worktrees\codex-<主題>         ← Codex 功能分支
```

建立（在主目錄執行）：

```powershell
git fetch origin
git worktree add C:\dev\saunter-worktrees\codex-04c-temple-geometry -b codex/04c-temple-geometry origin/develop
powershell -File scripts\dev\setup-worktree.ps1 -Target C:\dev\saunter-worktrees\codex-04c-temple-geometry
cd C:\dev\saunter-worktrees\codex-04c-temple-geometry; npm ci
```

結束：合併後執行 `git worktree remove <路徑>`（只會移除乾淨的 worktree）。兩個 AI 各用自己的 worktree，dev server 的 port 也要分開：Claude 用 5190／CDP 9310，Codex 用 5183／CDP 9253（沿用既有腳本的預設值）。

## 5. 每次工作的流程

**開始前**
1. 讀 `CLAUDE.md` 或 `AGENTS.md`、`docs/TASK_BOARD.md`、`docs/HANDOFF.md`（最新幾筆）。
2. `git status`、`git branch --show-current`、`git worktree list`：確認分支、目錄、有沒有未提交的修改。如有不是自己的未提交修改，不要動，留言詢問。
3. 確認任務屬於自己、允許修改的檔案範圍，必要時在 TASK_BOARD 登記鎖定。

**完成後**
1. 執行對應測試（見 `docs/ACCEPTANCE_CRITERIA.md`）。
2. 在 `docs/HANDOFF.md` 新增一筆：修改檔案、測試結果、未完成事項、下一步、需要對方注意的地方。
3. 更新 `docs/TASK_BOARD.md` 狀態。
4. 建立範圍單一的 commit，push 自己的分支。不直接 push 到 `main`。

## 6. 不納入版控的檔案（本機保留，不可刪除）

儲存庫是**公開的**（github.com/evone1/saunter），因此：

- `public/assets/characters/traveler/traveler.vrm`：VRM metadata `allowRedistribution=false`、`modification=prohibited`、`avatarPermission=onlyAuthor`，`ASSET-CREDITS.md` 要求先釐清授權才可發佈。clone 下來的版本沒有這個角色檔；需要角色時從主目錄複製（setup-worktree.ps1）。
- `public/assets/characters/traveler/references/`、`references/*.webp`：來源未確認的參考圖。
- `experiments/phase04a/depth-probe/input/`、`artifacts/phase04a/feasibility/depth-probe/depth-probe-sheet.jpg`：含路人與車牌，依其 ATTRIBUTION 只作內部紀錄。
- `artifacts/**/*.png`、逐幀圖、log、gif：可由擷圖腳本重產。保留 JSON 報告、MD／TXT、JPG 對照圖，以及 Phase 04B 驗收截圖。舊 Phase 文件中連到 PNG 的連結在 GitHub 上會失效，屬已知取捨，可在本機查看。
- 模型權重（`*.onnx` 等）、`.venv`、`node_modules`、`dist`、Chrome profile、`.env*`。

新增資產若授權不允許再散布，也要加入 `.gitignore` 並記錄於此。

## 7. 安全規則（雙方共同）

- 不寫入任何 Token、帳密。需要時只用環境變數（例如 `MAPILLARY_TOKEN`），可提供 `.env.example`，但不提交 `.env*`。
- 不使用 Google Maps／Street View 影像，不以截圖規避授權；未經授權與隱私檢查的照片不得進入正式資產。
- AI 推估不得標為實測（Asset Gate 會擋）。
- 不終止不屬於自己的程序；不購買付費服務。
- 不修改 GIS、DEM、道路、建物原始資料，除非任務明確要求並獲得同意。
