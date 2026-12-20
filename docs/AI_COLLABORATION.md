# Saunter AI 協作規範（Claude Code × Codex × GitHub Copilot）

建立日期 2026-12-16；2026-12-20 加入 GitHub Copilot（§9）。適用所有後續工作。若和個別 Phase 文件衝突，以本文件與 `docs/TASK_BOARD.md` 為準。

## 1. 角色分工

| | Claude Code | Codex |
|---|---|---|
| 主責 | UI／UX、Vue 前端、網站互動與功能整合、系統架構、GIS 與資產資料管線整合、Schema／Manifest／Asset Gate、RegionProfile／StyleProfile、建築程序生成**規則**、SceneChunk 串流**架構**、文件與進度管理 | Three.js 幾何生成、Shader、材質、UV、光照與渲染、Blender 程序化建模、建築幾何與場景細節、海岸／海洋／港區／自然地形、角色控制、碰撞與物理、LOD、GPU、記憶體與效能優化、技術驗證與自動化測試 |
| 交叉 Code Review | 審 Codex 的資料契約、文件、UI 影響 | 審 Claude 的效能、渲染、幾何影響 |

GitHub Copilot 只負責圖幅 11 的指定景點，規則見 §9。

各方都可以審查對方的程式，但**不可在未協調的情況下同時修改同一個模組**。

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
| Phase 05 導航資料與路線規劃 | `src/navigation/**`、`src/data/navigation/**`、`data-src/phase05/**`、`scripts/phase05/**`、`artifacts/phase05b/**` | Claude | 契約見 `docs/phase-05b-navigation-contract.md`；車輛控制、導航介面與 3D 呈現屬 Codex |

| 04F 地標資料、工具組與貼圖 | `data-src/phase04f/**`、`scripts/phase04f/**`、`artifacts/phase04f/**`（不含下一列） | Claude | Codex 的執行期驗證放在 `artifacts/phase04f-runtime/**` |
| 04F 圖幅 11 的單元 | `data-src/phase04f/tile11/{units,models,records}/`、`scripts/phase04f/tile11/units/`、`artifacts/phase04f/tile11/<單元>/` | **依清單：Claude 或 Copilot** | 一個單元一個負責人，見[清單](phase-04f-3-tile11-inventory.md)與 §9 |
| 地標執行期 | `src/scene/landmarks04f.ts` | Codex | Claude、Copilot 不修改 |
| GIS 原始資料 | `src/data/geography/*.json`、`public/assets/scenes/**`、DEM | 雙方唯讀 | 只能用 `npm run data:liuqiu` 或 `scene:generate` 重產，且需事先在 TASK_BOARD 取得同意 |
| Blender、資產打包 | `scripts/build-*-props.py`、`scripts/pack-scene-asset.mjs`、`scripts/prepare-*.py`、`public/assets/models/**` | Codex | 新資產都要過 Asset Gate |
| 04D 街區模組（例外） | `data-src/phase04d/modules/**`、`scripts/phase04d/build_street_modules.py`、`public/assets/modules/phase04d/**` | Claude | 依 Codex 896e633（2026-12-18）要求「Claude 保有資料、Gate、產線和模組規格，請提供 Gate 合格且含 Anchor 的正式 GLB」。只限這些路徑；其他 Blender 產製與 `public/assets/models/**` 仍屬 Codex。Codex 負責接入建造器，不改模組檔 |
| 後端與帳號、照片功能 | `server/**`、`src/features/**`、`scripts/poi-photos/**`、`Dockerfile`、`.dockerignore`、`.env.example` | Claude | F-PHOTO（2026-12-19 合併）。資料存取與儲存經 repository／storage 層，其他功能要共用帳號或後端時先在 TASK_BOARD 登記 |
| 擷圖、效能、回歸腳本 | `scripts/capture-*`、`benchmark-*`、`check-*`、`scripts/phase04a/*`、`scripts/phase04b/{capture,benchmark,poses}.mjs` | 擁有該階段者；共用 | |
| 文件 | `docs/**`、`README.md`、`CLAUDE.md` | Claude | Codex 寫自己的 Phase 文件，並更新 TASK_BOARD／HANDOFF |
| Copilot 規範 | `.github/copilot-instructions.md` | Claude | 分工條款改動需使用者同意 |
| Codex 規範 | `AGENTS.md` | Codex 可修改自身工作細節；分工條款改動需雙方同意 | |

**同一檔案需要兩方都改時**：先在 `docs/TASK_BOARD.md` 標明「鎖定者／預計完成」，另一方等該分支合併後再基於最新 develop 修改。

## 3. 分支

| 分支 | 用途 | 規則 |
|---|---|---|
| `main` | 穩定正式版本 | 只接受從 `develop` 經驗收後合併。禁止直接在 main 做功能開發 |
| `develop` | 整合與測試 | 功能分支合併目標；合併後跑完整回歸 |
| `claude/<主題>` | Claude Code 功能分支 | 例：`claude/04c-chunk-streaming` |
| `codex/<主題>` | Codex 功能分支 | 例：`codex/04c-temple-geometry` |
| `copilot/<主題>` | GitHub Copilot 功能分支 | 例：`copilot/phase04f-tile11` |

- **禁止**：`git push --force`（含 `--force-with-lease` 推到共用分支）、`git reset --hard`、改寫已推送的歷史、未經同意刪除他人分支。
- 合併：功能分支 → `develop` 用一般 merge 或 PR，保留歷史；`develop` → `main` 由使用者確認後進行。
- commit：範圍單一，訊息使用 Conventional Commits（`feat:`、`fix:`、`docs:`、`chore:`、`perf:`、`test:`、`refactor:`），可加範圍，例如 `feat(phase04b): …`。
- 衝突：由**後合併者**解決；碰到對方擁有的模組時，暫停並在 HANDOFF 留言，不可自行選擇覆蓋對方的版本。

## 4. Worktree（2026-12-16 建立）

| 環境 | 路徑 | 分支 | Vite | Chrome CDP | 用途 |
|---|---|---|---|---|---|
| 主目錄 | `C:\Users\sxdhw\OneDrive\Desktop\Saunter` | `develop`（或 `main`） | — | — | 使用者管理、整合、合併、驗收；不做功能開發 |
| Claude Code | `C:\dev\saunter-worktrees\claude` | `claude/phase04c` | 5190 | 9310 | Claude 的 04C 工作 |
| Codex | `C:\dev\saunter-worktrees\codex` | `codex/phase04c` | 5183 | 9253 | Codex 的 04C 工作 |
| GitHub Copilot | `C:\dev\saunter-worktrees\copilot` | `copilot/phase04f-tile11` | 5200 | 9320 | 圖幅 11 指定單元（本機已建立，見 §9） |

各 worktree 有自己的 `node_modules`，並已用 `scripts/dev/setup-worktree.ps1` 從主目錄**複製**本機限定資產（`traveler.vrm`、角色參考圖）。這些檔案在 `.gitignore` §D，`git status` 不會出現，也不可以強制加入。

**風險（已知，依決策不搬移主 repo）**

| 風險 | 說明與對策 |
|---|---|
| Git 資料仍在 OneDrive | worktree 的 `.git` 只是一個指向 `…\OneDrive\Desktop\Saunter\.git\worktrees\<名稱>` 的檔案；所有 commit 和 object 都寫進 OneDrive 內的 `.git`。OneDrive 同步時可能鎖檔（`index.lock`、`unable to create … File exists`）或產生衝突副本。對策：遇到鎖檔先等同步完成再重試，**不要手動刪除 `.git` 內的檔案**；大量 git 操作前可暫停 OneDrive 同步。兩個 AI 不要在同一秒同時 commit；若出現 `index.lock`，等待後重試，不可刪除對方的 lock |
| 主目錄被搬移或重新命名 | worktree 會失聯。依決策主目錄不搬移；若未來必須搬移，先在主目錄執行 `git worktree repair` |
| 刪除 worktree | 只用 `git worktree remove <路徑>`（工作區乾淨才會成功），不要直接刪資料夾；誤刪時在主目錄執行 `git worktree prune` |
| 同一分支只能被一個 worktree checkout | 主目錄不要 checkout `claude/*` 或 `codex/*` 分支 |
| 本機限定資產不同步 | VRM 若在主目錄更新，需重跑 `setup-worktree.ps1`（已存在的檔案會保留，要更新時先刪 worktree 內的副本） |
| 磁碟 | 每個 worktree 約 0.4 GB（版控檔案 ＋ node_modules ＋ VRM），C 槽足夠 |

建立方式（已完成，僅供日後新增）：

```powershell
git fetch origin
git worktree add C:\dev\saunter-worktrees\<名稱> -b <分支> origin/develop
powershell -File scripts\dev\setup-worktree.ps1 -Target C:\dev\saunter-worktrees\<名稱>
cd C:\dev\saunter-worktrees\<名稱>; npm ci
```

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

## 8. 跨 AI 交付與協調（2026-12-16 起）

- **協調狀態的唯一來源是 `origin/develop` 上的 `docs/TASK_BOARD.md` 與 `docs/HANDOFF.md`。** 不可以只看自己 worktree 裡尚未合併的版本，就判斷對方的進度。開工前執行：
  ```
  git fetch origin
  git show origin/develop:docs/TASK_BOARD.md
  git show origin/develop:docs/HANDOFF.md
  ```
- **登記鎖定與交接**：只改 TASK_BOARD／HANDOFF 的「協調 commit」可以直接提交到 `develop`：在主目錄或從自己的分支 cherry-pick，`docs:` 前綴，只含這兩個檔案。push 後對方即可看到。其他程式變更一律經功能分支合併。
- **依賴關係**：
  - 04C-A（素材）合併進 `develop`，並在 HANDOFF 寫明交付規格後，Codex 才開始 04C-E。
  - 04C-B 的介面契約文件合併進 `develop`，並由 Codex 在 HANDOFF 回覆「確認」後，Codex 才開始 04C-F。
- **取得對方成果**：用 `git merge origin/develop`（或 rebase 自己尚未推送的 commit）。**不可直接 checkout、修改或 push 對方的分支。**
- 每個子任務都要有獨立 commit（或一組連續的 commit）、驗收證據（`artifacts/phase04c/<任務>/`）和回退方式（`git revert <commit>`），並記在 HANDOFF。
- 合併到 `main` 只能在使用者驗收並同意後進行。

## 9. GitHub Copilot（2026-12-20 加入）

- **範圍**：只製作[圖幅 11 清單](phase-04f-3-tile11-inventory.md)中標為 GitHub Copilot 的單元。規格依[圖幅 11 重建規範](phase-04f-3-tile11-plan.md)，工作規則在 `.github/copilot-instructions.md`。
- **分支與 worktree**：`copilot/*`，本機在 `C:\dev\saunter-worktrees\copilot`。GitHub 雲端代理可自行建立 `copilot/*` 分支，一個 PR 只做一個單元，目標為 `copilot/phase04f-tile11`。
- **現況（2026-12-20）**：本機 worktree 與分支已存在，停在 `ec6d046`；分支尚未推送到 GitHub。Copilot 開始前先取得最新規範與共用工具：
  ```powershell
  git fetch origin
  git -C C:\dev\saunter-worktrees\copilot merge origin/claude/phase04f-tile11
  git -C C:\dev\saunter-worktrees\copilot push -u origin copilot/phase04f-tile11
  ```
- **不可修改**：`src/**`、`public/**`、`server/**`、GIS、DEM、共用工具組、共用貼圖、`decisions.v1.json`、`photos.v1.json`，以及已驗收的花瓶岩與靈山寺。
- **共用檔案**：需要新增零件、貼圖或照片時，在 HANDOFF 提出，由 Claude 處理。
- **單元所有權**：一個單元只有一個負責人。交換負責人時，由 Claude 修改 `decisions.v1.json` 並推送後生效。
- **驗收**：Claude 檢查契約、授權與證據標示，Codex 檢查效能與執行期，**使用者決定是否驗收與合併**。
- Copilot 同樣遵守 §3、§5、§6、§7 與 §8。
