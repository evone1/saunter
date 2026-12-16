# Phase 04A 進度（UI/UX、互動設計與場景載入體驗）

接手者：Claude Code（2026-12-13 起）。本文件每完成一個子階段即更新，中斷後請先讀此檔。

## 0. 接手盤點（2026-12-13 16:30）

### Phase 03E-4C 保留狀態
- `docs/phase-03e4c-progress.md` 最後一筆：18 筆 60 秒走動效能（port/reef/street × on/off × run1–3）已全部保存。
- `scripts/run-phase03e4c-validation.ps1` 之後仍有 `check-phase03e4c.mjs`、射線 QA、Phase 02 回歸三步；artifacts 中未見 03E-4C 之最終 check 結果，判定 **03E-4C 驗證尚未全部收尾**。
- 本階段 **不修改** `src/scene/oceanDetail.ts`、`environment.ts` 海洋相關程式、任何 03E-4C 腳本與 artifacts。海洋開關 `?phase03e4c=off` 及 `ocean-style` 等 URL 參數維持原樣。
- 所有 04A 效能比較使用相同的預設海洋設定（未加 URL 參數 = B Balanced）。

### Codex 遺留的本機程序（非本次啟動，未終止）
| PID | 內容 |
|---|---|
| 12000 | vite dev server `127.0.0.1:5183` |
| 96564 | vite dev server `localhost:5173` |
| 120388 | 無頭 Chrome（swiftshader）`:9222`，無分頁 |
| 20520 | 無頭 Chrome（swiftshader）`:9236`，約 10 個 3D 場景分頁仍開著 |
| 74420 | 無頭 Chrome（d3d11 GPU）`:9253`，約 10 個 3D 場景分頁仍開著 |
| 96024 | `node --input-type=module -` 的 CDP 可見度查詢，自 13:46 起卡住 |

這些分頁會持續占用 CPU/GPU，所以 04A 前後效能比較在同一背景負載下進行，並在報告中註明。
04A 使用獨立的 dev server（`127.0.0.1:5190`）與獨立 Chrome（`:9310`，使用者資料夾 `%TEMP%/saunter-phase04a-chrome`）。

### 備份
- `artifacts/phase04a-baseline-source/`：修改前的 `src/`、`scripts/`、`index.html`、`package*.json`、`vite.config.ts`。
- 工作區沒有 Git。

## 子階段狀態
- [x] 04A-1 一般 UI
- [x] 04A-2 Loading 介面
- [x] 04A-3 場景載入效能
- [x] 04A-4 最終整合驗收（2026-12-13 18:40）

**Phase 04A 已完成。下一位接手者不需要重跑任何步驟；若要重驗，指令見第 5 節。**

## 1. 修改的檔案
修改：`src/App.vue`、`src/main.ts`、`src/components/SceneCanvas.vue`、`src/components/SceneAssistance.vue`、
`src/scene/geography.ts`、`src/scene/structure.ts`、`src/scene/surfaces.ts`、`src/scene/islandScene.ts`、
`src/scene/landscape.ts`、`src/scene/vegetationCards.ts`、`src/scene/meadowVegetation.ts`、`src/scene/groundArt.ts`。
新增：`src/scene/timeSlice.ts`、`src/components/SceneLoading.vue`、`src/components/GeoAccordion.vue`、
`src/components/ControlGlyph.vue`、`src/styles/phase04a.css`、`scripts/phase04a/*`、`docs/phase-04a-ui-ux.md`、本檔。
未修改：海洋（`oceanDetail.ts` 等）、GIS／DEM／道路／建物／POI 資料、任何 03E-4C 腳本或 artifacts。

## 2. 載入效能（`artifacts/saunter-phase04a-loading-benchmark.json`）
Time to Explore（ms，各 3 次，未平均）：
| 圖幅 | 快取 | 修改前 | 修改後 |
|---|---|---|---|
| 白沙港埠 | 冷 | 36956 / 37175 / 36241 | 12475 / 12153 / 14186 |
| 白沙港埠 | 暖 | 33103 / 31993 / 33337 | 11589 / 11741 / 11590 |
| 厚石礁岸 | 冷 | 16689 / 16866 / 16797 | 7529 / 6533 / 8995 |
| 厚石礁岸 | 暖 | 15903 / 16465 / 16421 | 9158 / 6809 / 7900 |
| 落日海岬 | 冷 | 13960 / 14354 / 14099 | 8213 / 6474 / 6630 |
| 落日海岬 | 暖 | 14856 / 13602 / 14109 | 6820 / 5945 / 5754 |

- 背景全部完成：白沙港埠 22.9–31.0 s、厚石礁岸 11.9–16.2 s、落日海岬 11.0–12.8 s（修改前所有東西都在首幀前完成，所以等於修改前的 Time to Explore）。
- 載入期間最長單一長任務：修改前 8.3–25.1 s → 修改後 1.7–3.1 s。
- 可操作後的背景長任務：3×3 輪時最高 0.4–1.4 s；之後把道路細節與植栽收尾分片，最終程式每圖幅 1 次暖快取：最高 0.18–0.54 s，走路時幀 p95 25–33 ms。
- 請求數與傳輸量不變（下載不是瓶頸）。

## 3. 驗證結果
- UI QA：`artifacts/saunter-phase04a-browser-qa.json` 27/27（3 筆 console/network 錯誤是故意注入的載入失敗）。
- 場景等價：11 圖幅 inline／deferred 與修改前 0 差異（`artifacts/phase04a/fingerprint-all.log`）。
- 空間索引：11 圖幅約 59k 點 0 差異。
- 03E-4C 回歸複本：碰撞探針 1577 點 0 差異、接縫 42/42、14 次切圖 0 資源洩漏、11 圖幅、VRM、俯瞰／步行（`artifacts/phase04a/regress-03e4c/`）。
- `npm run scene:check`、POI `--check`、`npm run build` 皆 exit 0（`artifacts/saunter-phase04a-final-build.txt`）。
- vue-tsc：14 個錯誤，皆為修改前已存在（基線 15）。

## 4. 已知問題／未完成
- 真正的依距離區塊串流未實作（碰撞與 BVH 需要整個圖幅；需重寫 GIS／碰撞架構）。背景細節依固定順序，未依相機方向排序。
- 偶爾仍有 1 次 0.3–0.55 s 的背景長任務（植栽收尾的單一函式、GPU 準備），尚可再拆。
- 白沙港埠冷快取仍需約 12–14 s，其中核心世界（碰撞必要）約 9–10 s。
- 修改前 3D 場景沒有常駐 OSM 標示，本次補上精簡 attribution。
- 環境沒有 ffmpeg，Loading 動畫以 CDP screencast 製成動畫 WebP（`artifacts/saunter-phase04a-loading-animation.webp`）及時間序列圖。

## 5. 重驗指令（dev server 5190、Chrome 9310）
`node scripts/phase04a/qa-ui.mjs`、`node scripts/phase04a/capture-ui.mjs after`、`node scripts/phase04a/benchmark-loading.mjs after 3`、
`node scripts/phase04a/check-scene-fingerprint.mjs`、`SAUNTER_DEV_URL=http://127.0.0.1:5190/ node scripts/phase04a/regress-phase03e4c.mjs 9310 on`、
`python scripts/phase04a/compose-sheets.py`。

## 6. 程序
- 本次啟動的 vite（5190）與 Chrome（9310）已於結束時關閉。
- Codex 遺留程序（第 0 節表格）未動。

## 7. UI 細節微調（2026-12-13，四項）
狀態：全部完成。只改 CSS 與一處標記；未動 3D 場景、海洋、GIS、載入架構或資料結構。

修改檔案：`src/styles/phase04a.css`、`src/App.vue`（搜尋結果關閉按鈕的 × 包成 `span.destination-close-icon`）。
新增腳本：`scripts/phase04a/capture-tune.mjs`、`scripts/phase04a/measure-postcard.mjs`、`scripts/phase04a/compose-tune.py`。

1. **右側列表**：恢復半透明直角紙條（`rgba(236,242,236,.7)`，比原本 .5 稍不透明），移除圓角、外框、陰影、咖啡色左條與外框、hover 位移；hover 只提高不透明度，選取為灰綠半透明 `rgba(214,229,219,.88)`，已完成保留淡綠底與勳章。編號改用標題字體 `var(--serif)`、italic、400、19 px、灰綠。根層級 `font-synthesis:none` 會關掉合成斜體，所以只在編號上設 `font-synthesis-style:auto`（已在 3× 截圖確認斜度自然）。勳章疊放與狀態欄位置保留。
2. **明信片**：原因經實測確認：`.island-side-column{overflow-y:auto}` 在可視高度不足時，展開後 `scrollHeight > clientHeight` 出現傳統捲軸（約 10–17 px），佔掉欄寬使卡片變窄（1366×650：325.8→315.8 px）。不是 transform、flex-shrink 或程式縮放。修正：欄寬只依視窗決定 `clamp(296px,min(24.5vw,46vh+8px),350px)`（初始寬約 −5%，366→348 px），稍微收緊內距與列距，矮視窗再縮小 Accordion 行距；高度 ≤640 px 才保留捲動 fallback，並用 `scrollbar-gutter: stable` 預留空間，展開前後寬度依然相同。
3. **搜尋結果關閉**：按鈕本身不旋轉、不縮放、無背景與陰影，只有 × 圖示 220 ms 旋轉 90°；點擊範圍 32×32，focus-visible 保留，點擊只關閉卡片。
4. **旅行冊**：移除文字底線；整個按鈕 hover 時上移 2 px，書本與文字同為暖棕 `#9a735b`；書本只保留 −3° 傾斜，不再自己上移，避免位移疊加；reduced-motion 時不位移。

驗收（`artifacts/phase04a/tune/tune-qa.json`，6/6 通過）：
| 尺寸 | 收合→展開寬度 | 高度 | 捲軸 |
|---|---|---|---|
| 1920×1080 | 348 → 348 | 377 → 449 | 無 |
| 1440×900 | 348 → 348 | 377 → 449 | 無 |
| 1366×768 | 332.7 → 332.7 | 370 → 442 | 無 |
| 1280×720 | 305.2 → 305.2 | 326 → 388 | 無 |
| 1536×730（125% 縮放瀏覽器可視區） | 334 → 334 | 338 → 400 | 無 |
| 1366×650（瀏覽器可視區） | 298 → 298 | 323 → 385 | 無 |
| 1280×600（極矮 fallback） | 278 → 278 | 314 → 376 | 有，預留 gutter，寬度不變 |
每個尺寸測了 4 個圖幅（含簡介較長的白沙港埠、中正街廓、蛤板灣畔）；左、上位置、圖片寬、字級、進度條長度在展開前後皆相同。

其他：UI QA `qa-ui.mjs` 27/27（3 筆錯誤為刻意注入的載入失敗）；vue-tsc 14 個既有錯誤、無新增；`npm run build` exit 0。
截圖：`artifacts/saunter-phase04a-tune-list.jpg`、`artifacts/saunter-phase04a-tune-postcard.jpg`、`artifacts/saunter-phase04a-tune-hover.jpg`，原圖在 `artifacts/phase04a/tune/`。

## 8. UI 細修（2026-12-13，五項）
狀態：全部完成。只改 UI 元件與樣式；未動 3D 場景資料、載入邏輯、探索進度計算或 GIS 結構。

修改檔案：
- `src/components/SceneCanvas.vue`：新增 `gridTooltip()`，用 DOM 組出兩列提示框，只用 textContent。同一圖幅移動時只呼叫 `setLngLat`，換圖幅才重建，所以進度條不會重播。地圖定位邏輯不變。
- `src/components/SceneLoading.vue`：只改 template 與 style，改成登機證樣式；進度、飛機位置的計算邏輯不變。
- `src/App.vue`：三個進度填色加上 `class="ui-charge"`。明信片那一條以 `:key="selectedGrid.id"` 綁定，換圖幅才重播。
- `src/styles/phase04a.css`：
  - 共用 `.ui-charge` 動畫。
  - 拼圖提示框樣式。
  - 上次造訪資訊卡。
  - 3D 地理資訊列的 hover／active／focus-visible。
  - reduced-motion fallback。

新增腳本：`scripts/phase04a/capture-polish.mjs`、`scripts/phase04a/compose-polish.py`。

1. **拼圖提示框**：固定寬 288 px，圓角 4 px，半透明米白，細邊框，淡陰影。
   - 第 1 列：斜體襯線編號・標題（不截斷）＋副標題（單列省略號）。
   - 第 2 列：面積｜進度條｜百分比。
2. **進度條充電動畫**：共用 class `.ui-charge`，寫在 `phase04a.css`。
   - 用 `clip-path` 從 0 展開，1000 ms，ease-out 曲線，帶一道很淡的亮面掃過。
   - 套用在：提示框、上次造訪、島嶼標題進度線、明信片進度。
   - 只在元素新出現時播放：hover 列表不重播；換圖幅、重新顯示時才播。
   - reduced-motion 時直接顯示最終值。
   - Loading 的進度條原本就由實際進度從 0 平滑推進，所以不疊加 `.ui-charge`。
3. **登機證 Loading**：
   - 元素：BOARDING PASS 小標、FROM／TO 島嶼與圖幅、虛線航線、飛機（隨實際進度移動，另有約 2 px 的輕微浮動）、目的地 pin、大標題、下一站、階段文字、進度條「n / 6」。
   - 票根區：以打孔虛線與上下半圓缺口分隔，內含 NO. 編號、島嶼／圖幅／航段，以及一枚淡色「拾境」印章。
   - 紙張點紋；背景加了淡點陣航圖與虛線航道。
   - 寬度 < 760 px 時，票根改到下方。
4. **上次造訪資訊卡**：
   - 圓角 6 px，半透明米白，輕微霧面，細白邊。
   - 「小琉球」31 px 襯線字，旁邊是小箭頭。
   - 下方整列：「1 / 11 片」＋進度條。
   - hover 上浮 2 px、提亮，箭頭往右上微移。
   - 整張卡可點，沿用原本的按鈕動作。
5. **3D 地理資訊列**：
   - hover 直角，淡灰綠底，文字加深，箭頭右移 2 px（展開時維持 90° 旋轉）。
   - 點擊範圍與 Accordion 行為不變。

驗收（`artifacts/phase04a/polish/polish-qa.json`，14/14 通過，0 個 JS 錯誤）：
- 1920×1080、1440×900、1366×768：
  - 上次造訪：位置在搜尋欄下方、不出畫面，hover 有變化，點擊進入小琉球。
  - 提示框：兩列結構、多個圖幅寬度相同，同圖幅移動時是同一 DOM 節點，進度條在動畫中。
  - Loading：登機證欄位正確、卡片水平置中且不出畫面，看到 ≥2 個階段。
  - 地理資訊：hover 圓角 0、底色改變、尺寸不變，展開與收合正常。
- 明信片：200 ms 時仍在動畫中，1.5 s 已完成；hover 列表不重播，換圖幅才重播。
- reduced-motion：三處的動畫皆為 none。

其他：
- 既有 UI QA `qa-ui.mjs` 27/27 通過（3 筆錯誤是刻意注入的失敗）。
- vue-tsc 14 個錯誤，與之前完全相同的一組，沒有新增（`artifacts/phase04a/polish/tsc.txt`）。
- `npm run build` exit 0（`artifacts/phase04a/polish/build.txt`）。

截圖：
- `artifacts/saunter-phase04a-polish-tooltip-progress.jpg`
- `artifacts/saunter-phase04a-polish-loading.jpg`
- `artifacts/saunter-phase04a-polish-last-visit.jpg`
- `artifacts/saunter-phase04a-polish-geo-hover.jpg`
- 原圖在 `artifacts/phase04a/polish/`。

## 9. 操作圖示與上次造訪（2026-12-13）
狀態：完成。沒有修改 3D 場景、GIS、角色控制、路由或資料結構。

### 修改檔案
- `src/components/ControlGlyph.vue`：重寫的共用圖示元件。
  - 全部改用 SVG，用 `kind` prop 切換圖示類型，所有頁面都透過它顯示。
  - 所有圖示共用 68×46 的版格：
    - 滑鼠本體固定在同一位置，大小 20×28，不會因為加上箭頭或 ×2 而縮小。
    - 鍵帽 15×15；WASD 與方向鍵的排列完全相同；Space 是 50×16 的長條；E 是 17×17。
  - 未操作的滑鼠區域是透明的；按下的按鍵或滾輪用淡米褐色；點擊短線用暖棕色。
- `src/styles/phase04a.css`：
  - 新增 `--glyph-*` 色彩變數。
  - 操作說明三欄列距調整。
  - 上次造訪改成白色細框標記。
- `src/App.vue`：上次造訪加上經緯度。`formatCoordinates()` 讀取目的地資料的 lat/lon，依正負號判斷 N/S/E/W；沒有座標時不顯示這一行。
- 新增腳本：`scripts/phase04a/capture-glyphs.mjs`、`scripts/phase04a/compose-glyphs.py`。

### Hover 閃爍
- **原因**：舊版用 `:global(.assistance-controls>div:hover) .x` 寫 hover 規則，但 Vue 編譯時會丟掉 `:global()` 後面的選擇器，動畫實際套到整列上。整列的 opacity 跳到 .45 再回來，看起來就是閃一下。
- **修正**：
  - hover 規則改放在不經 scoped 處理的 `<style>` 區塊，選擇器只會比對 `g-*` 圖示內部元素。
  - 只用 220 ms 的 transform 過渡：箭頭外移 1.5 px、點擊短線外移、鍵帽面下壓 1 px、滾輪下移 1 px。
  - 整列背景與透明度完全不變。
  - 減少動態偏好時，以上動作全部取消。

### 上次造訪
- 2px 白色直角外框，背景完全透明，沒有 blur 或陰影；hover 時也不加背景。
- 四行：上次造訪／小琉球 ↗／22.34° N, 120.37° E／1 / 11 片＋細進度條（沿用充電動畫）。
- hover 時地名加深、箭頭往右上移 3 px（220 ms）。
- 整個框都可點擊，與原本一樣進入目的地。

### 驗收
`artifacts/phase04a/glyphs/glyphs-qa.json`，10/10 通過，0 個 JS 錯誤：
- **上次造訪**（1920×1080、1440×900、1280×720、1024×700）：
  - 背景透明、2px 白框、圓角 0、無陰影與 blur，hover 時背景與 transform 不變。
  - 名稱與片數和 app 狀態一致，經緯度正確。
  - 寬度與搜尋欄相同（380 px），沒有頁面捲軸，點擊進入小琉球。
- **四個頁面的操作說明**（地球儀、拼圖、微縮俯瞰、第三人稱，另加第三人稱 1280×720）：
  - 面板在畫面內，而且不需要內部捲動。
  - 每列圖示都是 68×46，滑鼠本體大小一致；三欄垂直置中，誤差 ≤3 px。
  - hover 每一列時，背景、透明度與位置連續取樣都不變；圖示有微動。
  - WASD 與方向鍵的鍵帽尺寸相同；Space 寬度大於高度的 2.5 倍。
- **按 W 角色仍會移動**。

### 其他檢查
- 既有 UI QA：27/27 通過。
- vue-tsc：14 個錯誤，與既有那一組相同。
- `npm run build` 成功。

### 截圖
- `artifacts/saunter-phase04a-glyphs-guides.jpg`
- `artifacts/saunter-phase04a-glyphs-last-visit.jpg`
- `artifacts/saunter-phase04a-glyphs-home.jpg`
- 原圖在 `artifacts/phase04a/glyphs/`。

### 備註
- 第 8 節的 `capture-polish.mjs` 中，上次造訪 hover 會上浮的檢查條件已被本次需求取代，所以本次沒有重跑那一項。

### 9a. 上次造訪字級縮小（2026-12-13）
- 外框仍與搜尋欄同寬（380 px）。
- 字級調整：
  - 「上次造訪」12 px，與搜尋欄文字相同。
  - 地名 32 → 23 px，箭頭 13 px。
  - 經緯度 13 → 11 px。
  - 片數 13 → 11 px。
- 進度條改為 3 px，內距也一併收小；框的高度約 124 px。
- 已在 1440×900、1920×1080、1280×720 檢查：都在畫面內，hover 正常，點擊會進入小琉球。
- 截圖：`artifacts/phase04a/glyphs/last-visit-small-*.png`。

---

## Phase 04A 可行性研究：真實地理風格化重建（2026-12-16）

> 這是新的子研究，以上的 UI／UX 紀錄保持原樣。本研究只新增文件、artifacts 與 experiments，**未修改** `src/`、`public/`、`scripts/` 及建置設定。

### 接手狀態
- Phase 03E-4C：18 組實走效能 JSON 已保存，總結段落尚未寫，本研究不處理。
- 殘留程序（非本研究啟動，未處理）：vite PID 14096、多組 headless Chrome（`%TEMP%/saunter-*`）。

### 已完成
| 子項 | 文件 | 機器可讀結果 |
| --- | --- | --- |
| 04A-1 架構盤點 | docs/phase-04a-current-architecture.md | artifacts/phase04a/feasibility/temple-osm-context.json |
| 04A-2 影像稽核 | docs/phase-04a-street-imagery-audit.md | imagery-coverage-2026-12-16.json、aerial-and-commons-checks-2026-12-16.json、license-register-2026-12-16.json |
| 04A-3 AI 模型 | docs/phase-04a-ai-model-comparison.md | depth-probe/（DAv2 Small 實測） |
| 04A-4 重建比較 | docs/phase-04a-reconstruction-comparison.md | license-register-2026-12-16.json |
| 04A-5 風格化 | docs/phase-04a-stylization-pipeline.md | — |
| 04A-6 硬體 | docs/phase-04a-hardware-feasibility.md | depth-probe/depth-probe-report.json |
| 04A-7 架構 | docs/phase-04a-next-generation-architecture.md | — |
| 04A-8 Schema | docs/phase-04a-data-schema.md | phase04-schemas.schema.json |
| 04A-9 先導 | docs/phase-04a-temple-pilot-plan.md | — |
| 路線圖 | docs/phase-04a-implementation-roadmap.md | — |

### 關鍵實測數字
- 城隍廟周邊 50／100／250／500 m 的覆蓋：
  - KartaView 0／0／0／0、Panoramax 0、OpenAerialMap 0。
  - Commons 1／2／10／18，沒有任何一張是廟本身。
  - Mapillary 未驗證（需 Token）。
- NLSC PHOTO2 正射影像：z18–z20 可取得，有效解析度約 0.25–0.3 m，圖磚帶浮水印，授權未逐項確認。
- Depth Anything V2 Small ONNX：CPU 0.974 s、DirectML 0.971 s（518×392）。

### 新增檔案（可整批刪除，不影響網站）
- `experiments/phase04a/`：coverage 查詢、depth-probe、`.venv`（約 240 MB）、ONNX 模型（99 MB）。
- `artifacts/phase04a/feasibility/`。

### 未完成與待使用者決定
- Mapillary 覆蓋（需使用者申請免費 Token，並依文件以環境變數設定）。
- NLSC 正射影像大量使用前的書面授權確認。
- 是否到現場拍攝城隍廟（拍照規格見 temple pilot plan）。
