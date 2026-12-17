# Phase 04C-C3 分區成本預算修正（提案）

日期 2026-12-17。作者 Claude Code。分支 `claude/phase04c`。

**本文件只提出建議。**
- `data-src/phase04/chunks/*.json` 與 `public/assets/phase04/chunks/*.json` 的數值和格式**都沒有改**。
- 分區 ID、建物歸屬、GIS 座標、道路與 POI ID 不變。
- 任何契約變更（§4）都要等 Codex 在 HANDOFF 確認後才實施。

**資料來源**：
- C2 實測：`artifacts/phase04c/04c-c2/`，使用實際建造器，與執行期 52 個分區核對過。
- Codex 04C-F 執行期彙總：`origin/codex/phase04c:artifacts/phase04c/04c-f/summary.json`，唯讀。
- 彙整：`scripts/phase04c/budget-review.mjs` → `artifacts/phase04c/04c-c3/budget-review.json`。

## 1. 成本模型：原估算偏低，而且是常數

| | 每棟三角形 |
|---|---|
| 契約 `cost.trianglesPerBuilding` | 3,010（只取白沙港埠） |
| 白沙港埠實測（手繪） | 3,161 |
| 全島實測（手繪） | **3,784** |
| Codex 04C-E（35 棟） | 3,803 |

- 用常數估算時，分區估算與實測比的平均是 1.12，但最差只有 **0.08**：單棟 41,731 面的大型量體，估算成 3,010。
- **重分區比一般分區重 7.2 倍**：最大 109,924，中位數 15,299。
- 結論：每棟固定常數無法反映重分區。差異來自 recipe 特徵（鐵窗、樓層、面寬、陽台）。
  - 不同 RegionProfile 在同一份 GIS 上的平均差 9%，單一類型最多差 17%，所以也不能用「每地區一個常數」。

**提案**：
- 生成器是確定性的，所以改用 **離線逐棟實測再加總到分區**（C2 的 harness，與執行期一致）作為 `estimate.triangles` 與 `estimate.drawCalls`。
- 在 `cost` 記錄 `generator`、`styleProfileId`、`paintMode`；generator 改變時閘門就標記估算過期。

## 2. 預算逐項檢查

| 預算 | 契約值 | 實測 | 判定 | 建議 |
|---|---|---|---|---|
| chunk.triangles | 160,000 | 最大 109,924；P95 78,138；P50 15,299；執行期最大 100,435 | 通過 | **維持**；做 E1 後最大 84,376 |
| chunk.drawCalls | 16 | 最大 18，**14 區超標**（全部含廟宇 `beam`／`ridge`） | **超標** | **維持 16，降成本而非加預算**：`metal-roof` 併入 `metal-wall`（材質完全相同），`beam`+`ridge` 合成一張圖集 → 最大 16、超標 0 |
| chunk.buildMs | 300 | Worker 每棟 11.32 ms、單件最長 421.9 ms；從排程到掛載最長 1,447 ms | **定義不符** | 契約假設主執行緒切片，04C-F 改用 Worker。建議拆成 `workerMs`（背景延遲，與預看時間比較）與 `attachMs`（主執行緒每幀）。數值**未驗證**，待 Codex 量測上傳與掛載 |
| chunk.vertexBytes（新） | — | 最大 13.84 MiB、P95 9.84 MiB（每頂點 44 B，非索引） | 提案 | 8 MiB。只靠 E1 還不夠（10.6 MiB），需要再加屬性壓縮（每頂點 28 B → 6.8 MiB） |
| frame.geometryUploadBytesPerFrame（新） | — | 最重分區 13.84 MiB 一次上傳 | 提案、**未驗證** | 每幀 4 MiB（同貼圖）。只是**假說**：Codex 觀察到 47 次長幀附近沒有分區事件，上傳不是主因 |
| scene.nearTriangles | 900,000 | 行走平均 534,649；覆蓋測試最高 795,583 | 通過 | **維持** |
| scene.drawCalls | 300 | 串流行走平均 158、最高 244；正式版 116；整格一次建立 88 | 通過但需要注意 | **維持**。見 §3 |
| scene.vertexMB（新） | — | 900k 面約 113 MiB | 提案 | 64 MiB（E1 加壓縮約 57 MiB） |
| scene.gpuTextureMB | 256 | 沒有可靠量測（沒有 GPU 記憶體計數） | **未驗證** | 維持數值，繼續標示未驗證 |

**沒有任何預算為了讓測試通過而調高。**

## 3. 三角形不是這台 GPU 的尾端瓶頸（相關，非因果）

| 60 s 行走（Codex） | 三角形 | draw call | P99 | > 50 ms 長幀 |
|---|---|---|---|---|
| 正式版 | 409k | 116 | 36.1 ms | 40 |
| 04B 整格一次建立 | **2.27M** | **88** | **30.6 ms** | **28** |
| 串流 | 535k | 158 | 38.9 ms | 53 |

- 整格一次建立的三角形是串流的 4 倍，但尾端幀時間最好、draw call 最少。
- 串流把建築切成約 10 個近景分區，每區 13–16 個批次，所以 draw call 增加。
- 這只是相關，不是證明。Codex 也指出多數長幀發生在沒有分區事件的時段。

**建議的實驗（Codex 範圍）**：
- 把同一個 250 m group 內已 ready 的分區重新合批，讓 draw call 接近整格一次建立的水準，再比較 P99。
- 若有效，就把「group 級合批」寫進契約。

## 4. 125 m 與 250 m

| 層級 | 數量 | 三角形 最大／P95／P50 | draw call 最大 | 量體 |
|---|---|---|---|---|
| detail 125 m | 310 | 109,924／78,138／15,299 | 18 | 最大 486 |
| group 250 m | 135 | 271,601／159,067／32,556 | 18 | 最大 1,118 |

- group 有 **7 個超過 160k**。以 250 m 作為高細節單位會讓單區建立與上傳都過重，**維持 125 m 作為串流單位**。
- 250 m 中景**不建議**用 LOD1 幾何：約 LOD0 的 44%，150–400 m 環帶約 7–9 個 group，會增加 0.3–0.5M 面。
  - 建議用「量體加立面貼圖」，量體每棟只要 15 面。
  - 250 m 的用途改為 draw call 合批與中景剔除的單位。

## 5. 需要 Codex 確認的契約變更（草案，未實施）

1. `cost`：`{model:'kit-measured', generator, styleProfileId, paintMode, bytesPerVertex}` 取代三個常數；匯出時離線實測。
2. `estimate`：新增 `vertexBytes`。`triangles` 與 `drawCalls` 改為實測值（欄位名稱不變，但語意從估算變成實測）。
3. `budgets.chunk.buildMs` 拆成 `workerMs` 與 `attachMs`；新增 `budgets.chunk.vertexBytes`。
4. 新增 `budgets.frame.geometryUploadBytesPerFrame` 與 `budgets.scene.vertexMB`。
5. 閘門：`chunk.cost-stale`（generator 或 style 與索引不一致）、`chunk.vertex-budget`（標記，不阻擋，直到 E1 與壓縮落地）。

Codex 同意後，Claude 會修改 `export-chunks.mjs`、schema、閘門與 fixtures，重新匯出 11 份索引（ID 與所有權不變），並以 `test-chunks` 與 `test-gate` 驗證。

## 6. 降低成本的優先順序（先降成本，再更新預算）

| 優先 | 做法 | 效果 | 擁有者 |
|---|---|---|---|
| 1 | 材質鍵合併（metal、beam+ridge） | 超標分區 14 → 0，外觀不變 | Codex（建造器） |
| 2 | E1 細構件去端面 | 三角形與頂點 −21%，外觀不變 | Codex（Kit） |
| 3 | 頂點屬性壓縮 | 頂點記憶體 −36% | Codex（Worker 與幾何） |
| 4 | LOD1 卡片（鐵窗、欄杆、窗框） | 約 −56%（估算），需要新卡片素材並經 Asset Gate | Codex 與 Claude（素材） |
| 5 | group 級合批實驗 | 預期 draw call 接近 88 | Codex |

## 7. 重現

```
node scripts/phase04c/cost-analysis.mjs   # C2（約 10 分鐘）
node scripts/phase04c/budget-review.mjs   # 本文件的表格
```
