# 04C-G3 最終報告與 Codex 接入指南

- 分支：`claude/phase04c`。日期 2026-12-17。
- 範圍：遮罩圖集 v2（G3-1）、成本重算（G3-2）、美術與幾何驗收拆分（G3-3）、三張素材規格（G3-4）、視覺差距盤點（G3-5）。
- **沒有接入正式執行期**：
  - 沒有改 `paint.ts`、建造器、streaming、`manifest.json`、`SceneCanvas.vue`、`islandScene.ts`（F5–F8 期間由 Codex 鎖定）；
  - 沒有改 main，沒有進入 04D；
  - 騎樓 v2 仍是實驗狀態。
- 相關文件：
  - [phase-04c-g3-atlas.md](phase-04c-g3-atlas.md)
  - [phase-04c-g3-budget.md](phase-04c-g3-budget.md)
  - [phase-04c-g3-art-audit.md](phase-04c-g3-art-audit.md)

## 1. 結論

| 項目 | 狀態 |
|---|---|
| G3-1 遮罩圖集 v2 | **完成**。Asset Gate 通過，GPU 實拍與 v1 ΔE ≤ 0.59，M1 逐像素相同 |
| G3-2 成本重算 | **完成**。309／309 分區對上 F4；遮罩 v2＋M1（C3M）讓近景與中距離全部 ≤ 16 draw call |
| G3-3 驗收拆分 | **提案**。G2 的 1.5% 不合格結果保留；依新提案，v2 合格，但 LOD1 整體因分區 60 m 邊緣召回 0.894 仍不合格 |
| G3-4 素材規格 | **規格完成**。三張圖都沒收到，**沒有驗收、不算通過** |
| G3-5 差距盤點 | **完成**（只做盤點與離線設計） |

## 2. 未通過與未驗證

| 項目 | 狀態 | 原因／下一步 |
|---|---|---|
| LOD1 窗戶差異 1.5%（G2 規格） | **不合格**（透天 4.39%、分區 4.71%，40 m） | 主要是使用者已接受的明亮玻璃。新規格待雙方確認 |
| LOD1 邊緣召回（新提案 ≥ 0.90） | **不合格**（分區 60 m 0.894） | 要把窗戶與鐵件區域拆開再量一次（需要 GPU） |
| v2 遠景閃動 80 m | 合格，但比 v1 差（2.71% 對 1.86%） | 已記錄，沒有改門檻。**需重新量測**：bench 的 mip 鏈逐級累乘倍率（2026-12-17 補註，見 `phase-04c-final-assets.md` §5） |
| `grille-hbar`、`grille-floral` 實際畫面 | **未驗證** | 只有離線滲色與接縫檢查；bench 只用 `grille-vbar` |
| GPU 時間（彩繪樑失去 early-z、合併後批次） | **未驗證** | 沒有安全的計時空檔，不和 Codex 同時跑 GPU 計時 |
| 瀏覽器 worker 時間（各版本） | **未驗證**（只有 F4 × Node 比例估計） | 由 Codex 在執行期量 |
| 兩個超過 300 ms 的分區 | **F4 既有**，G3 沒有解決 | Codex 的分批建構 |
| KTX2／Basis | **未驗證** | 本機沒有工具 |
| door v3、古銅窗、玻璃店面 | **未收到圖** | 收到後才驗收 |
| F5–F8 成本 | **未使用** | Codex 尚未提交；之後另外比對，不和 F4 混用 |

## 3. 測試

| 測試 | 結果 |
|---|---|
| `node scripts/phase04/test-gate.mjs` | 88/88（G3 新增 5 個網格與留白正負例） |
| `node scripts/phase04/validate.mjs` | 41 筆，0 blocked |
| `node scripts/phase04/test-overrides.mjs` | 12/12 |
| `node scripts/phase04c/test-region.mjs` | 27/27 |
| `node scripts/phase04c/test-chunks.mjs` | 78/78（11 tiles、1,921 個建築歸屬） |
| `node scripts/phase04c/verify-e.mjs` | 通過（exit 0） |
| `npm run scene:check` | 11 scenes |
| `npx vue-tsc --noEmit -p scripts/phase04a/tsconfig.json` | 14 個錯誤，與基準相同，沒有增加 |
| `npm run build` | 成功 |
| GPU 實拍 `bench-capture.mjs` | 頁面錯誤 0、GL 錯誤 0 |

## 4. Codex 接入指南（遮罩圖集 v2）

這是提案。接不接、何時接，由 Codex 決定。

### 4.1 素材路徑與 ID

| 項目 | 值 |
|---|---|
| 素材 ID | `p04-atlas-lod-mask-v2`（`data-src/phase04/texture-assets/p04-atlas-lod-mask-v2.json`，status ready） |
| 來源紀錄 | `prov-p04c-p04-atlas-lod-mask-v2`（derivedFrom：`p04-trim-ironwork-v1`、`p04-card-swallowtail-ridge-v1`、`p04-card-painted-beam-v1`） |
| near | `public/assets/phase04/textures/p04-atlas-lod-mask-v2/base-color.webp`（2048²，681,224 B） |
| far | `public/assets/phase04/textures/p04-atlas-lod-mask-v2/base-color-far.webp`（1024²，242,858 B，已套第 1 級覆蓋率倍率） |
| 版面 | `data-src/phase04/textures/p04-atlas-lod-mask-v2.layout.json` |
| 合約 | `data-src/phase04/textures/lod-trim-contract-v2.json`（`atlases.mask`；`atlases.window` 沿用 v1） |
| 重新產生 | `python scripts/phase04c/g3_atlas.py`（確定性，WebP 位元組相同） |

v1 的三張圖與紀錄都保留，沒有覆蓋。

### 4.2 v1 與 v2 的 UV 差異

| 角色 | v1 | v2 |
|---|---|---|
| 鐵件 | 鐵件 trim v1 的 cell uv | 合約 v2 `cells[].uv`。模組已重新取樣成 64 px 倍數，**不能由 v1 uv 換算**。`moduleM` 不變 |
| 燕尾脊 | 獨立貼圖，quad uv 0..1 | 一個 quad，uv = `ridge-swallowtail.uv` = [0.03125, 0.166992, 0.96875, 0.458008]。位置與尺寸沿用 `temple.ts` |
| 彩繪樑 | 獨立貼圖，u 0..N 加 RepeatWrapping | 逐週期 quad，見 §4.3 |

- uv 格式是 `[u0, v0, u1, v1]`，v 向上（three.js `flipY = true`）。

### 4.3 彩繪樑逐週期 quad

1. 取建造器原本給 `panel(kit, 'beam', …, [0, v0, N, v1])` 的 uv。
2. 週期數 n = round(u1 − u0)，也就是現行的 N，週期數與 v1 相同。
3. 把面板沿長邊等分成 n 個 quad。第 i 個 quad：
   - u 對應整個格子：cellU0 → cellU1；
   - v 對應 cellV0 + v0·cellH → cellV0 + v1·cellH。
   - 格子 uv = [0.53125, 0.53125, 0.9375, 0.71875]，cellH = 0.1875。
4. v2 週期比例 2.167（v1 為 2.15），每段水平拉伸 < 1%。
5. 每段多 2 個三角形。廟宇測試多 38 個三角形。
6. 實作參考：`experiments/phase04c-g3/bench/main.ts` 的 `toMask()`。panel 頂點順序 0,1,2,0,2,3，uv 索引 l = uv[12q]，b = +1，r = +2，t = +5。

### 4.4 材質、alphaTest 與 mipmap

- 一個 `MeshStandardMaterial`，整個場景共用一份：
  - `map` = 遮罩 v2，`alphaTest: 0.3`；
  - `side: DoubleSide`，`transparent: false`，`depthWrite: true`；
  - `vertexColors: true`，`roughness: 0.9`，`metalness: 0`。
- 不使用 `alphaToCoverage`（G2：遠景覆蓋率最差）。
- 貼圖設定：
  - `colorSpace = SRGBColorSpace`，`anisotropy = 4`；
  - `wrapS = wrapT = ClampToEdgeWrapping`，**不可用 RepeatWrapping**。
- mipmap：
  - **只上傳第 0–6 級**：`texture.mipmaps = [L0..L6]`＋`generateMipmaps = false`，或設定 `TEXTURE_MAX_LEVEL = 6`；
  - 第 7 級以上會跨格滲色（64 px 網格只保證到第 6 級）；
  - 各級的 alpha 要乘 `cells[].mipAlphaScale[level-1]`（覆蓋率保持），濾波規則見合約 `mips.filter`。
- 只載 far 時：far 是 1024²，它的第 0–5 級對應 near 的第 1–6 級，所以 far **只上傳第 0–5 級**。
- alphaTest 變更：
  - 燕尾脊從 0.5 改 0.3，覆蓋率 +1.1%；
  - 彩繪樑從不透明改 alpha-test，失去 early-z，GPU 時間未量。
- 沒有多重取樣時的退回設定：`alphaTest 0.5`＋覆蓋率倍率。

### 4.5 批次合併

- C3：`ironwork`＋`ridge`＋`beam` → 一個 `mask` 批次（同一個材質、同一張圖）。
- `window-framed` → `window` 批次，不透明，與現行窗戶圖集同批，保留 early-z。
- **M1**：`metal-roof` 併入 `metal-wall`。
  - 條件：兩者都是同一個快取材質 `materials.getMaterial('roof-corrugated-metal', 1)` 的 clone，貼圖、參數、program 相同；UV 是 `Kit.add` 的世界公尺投影，頂點色逐頂點。
  - Codex 串流端（`buildings.ts` 每個鍵 clone 一次）與 `phase04b/index.ts` 都符合。
  - GPU 實拍 7 個場景逐像素相同（`phase-04c-g3-atlas.md` §4.2）。
  - 若之後兩者的材質參數分開（例如不同 roughness），M1 就不能再做。
- 不同 render state（不透明、alpha-test、透明）不可合併。

### 4.6 共用資源生命週期

- 遮罩 v2 的貼圖與材質整個場景各一份，**不隨分區建立或釋放**。
- 用參考計數管理：只要還有任何分區在 LOD0 或 LOD1 用到就保留；最後一個用到的分區卸載後才 `dispose()`。不可在單一分區卸載時釋放。
- 串流上傳：
  - near 2048² 的 RGBA8＋mip 約 21.33 MiB，超過 F4 的每幀上傳上限 4 MiB，要分幀或先載 far；
  - far 約 5.33 MiB，也要分 2 幀。
  - 建議先載 far，進入近景距離才換 near。

### 4.7 實測數字

| 項目 | 現行（V0，A） | 建議（C3M） |
|---|---|---|
| draw call，近景，309 分區 max／超過 16 | 18／3 | **16／0** |
| draw call，中距離 max／超過 16 | 19／16（G2 C1） | **16／0** |
| 全島上色推估，超過 16 | 14 | **0**（max 16，無餘裕） |
| 三角形 max（近景／中距離） | 105,144（V0） | 66,939／48,726 |
| 頂點 MiB max（近景／中距離） | 13.24 | 8.43／6.13 |
| 貼圖 GPU（near） | v1 三張 23.02 MiB | 21.33 MiB |
| 貼圖 GPU（far） | 現行串流 3.09 MiB（不含鐵件） | 5.33 MiB（含鐵件） |
| 單棟廟宇 draw call | 10 | 9（三角形 +38） |

### 4.8 退回方案

- 缺 v2 圖：沿用 v1 三張圖與現行執行期，v1 檔案都還在。
- 低畫質：只載 far。
- 缺任何貼圖：保留 V2 trim 幾何與現行窗戶圖集，不顯示沒有貼圖的卡片。
- 單一角色出問題（例如彩繪樑）：該角色退回 v1 獨立貼圖。但這樣廟宇分區會多 1 個 draw call，要先確認分區仍 ≤ 16。

## 5. 素材與執行紀錄

- GPU 實拍：2026-12-17 13:38 前後。Codex 沒有任何測試腳本在跑（Codex AI 停用到 15:58），Codex 瀏覽器（9253）只開著閒置分頁。
  - 只拍靜態畫面，沒有計時。
  - 結束後只關閉我自己的 vite 5190 與 Chrome 9310。
- 同一時間機器上還有其他人的 headless Chrome（`saunter-motion-chrome` 等，軟體繪製、持續佔用 CPU）。它們不屬於本次工作，沒有動；但會影響 Node 建構時間的絕對值，所以時間只當比例使用。
- 成本 bench 在 13:17–13:32 執行。Codex 測試一出現就會中止，本次沒有被中止。
