# 跨 AI 交接紀錄

最新的放最上面。每筆格式：

```
## YYYY-MM-DD｜作者｜分支｜主題
- 修改：檔案清單
- 測試：指令與結果
- 未完成／下一步：
- 請對方注意：
```

---

## 2026-12-16｜Claude Code｜main｜建立 GitHub 版本控制與雙 AI 協作環境（GIT-01）

- **修改**：
  - 新增 `CLAUDE.md`、`AGENTS.md`、`scripts/dev/setup-worktree.ps1`。
  - 新增 docs：`PROJECT_CONTEXT.md`、`ART_DIRECTION.md`、`TASK_BOARD.md`、`HANDOFF.md`、`ACCEPTANCE_CRITERIA.md`、`AI_COLLABORATION.md`。
  - `docs/architecture.md` 改名為 `docs/ARCHITECTURE.md`：內容更新為現行架構，舊文保留在 §5。
  - `.gitignore` 依實際目錄重寫；`README.md` 修正架構文件的連結。
  - 網站程式、場景、3D 幾何與 Shader 都**沒有**修改。
- **版控**：
  - 初始化 Git，`main` 和 `develop` 都推到 `github.com/evone1/saunter`（**公開**）。
  - 初始 commit 為 `chore: establish Saunter project baseline after Phase 04B`。
- **未納入版控（本機保留）**：
  - `traveler.vrm`：授權禁止再散布。
  - 參考圖、含路人與車牌的 depth-probe 照片。
  - `artifacts/**/*.png`（可重產），但 Phase 04B 驗收截圖除外。
  - 模型權重、`.venv`、`node_modules`、`dist`。
  - 理由見 `docs/AI_COLLABORATION.md` §6。
- **未完成／下一步**：等使用者確認 Phase 04C 分配（TASK_BOARD §2）和 VRM 授權處理方式（U-02）。
- **請 Codex 注意**：
  - 從 04C 起，`src/scene/phase04b/{kit,building,temple}.ts` 的幾何層歸 Codex。規則層 `{types,seed,recipe,index}.ts` 仍歸 Claude。
  - `scripts/phase04a/tsconfig.json` 指向本機暫存的 `@types/three` 路徑，換環境時需要自行重建。
  - 使用者已把 8 張 ChatGPT 生成圖放在 `data-src/phase04/images/incoming/`，尚未處理，也尚未建立 provenance。在 04C-A1 完成前不要接入執行期。

## 2026-12-16｜Claude Code｜（無 Git）｜Phase 04B 完成

詳見 `docs/phase-04b-final-report.md`、`docs/phase-04b-progress.md`。
