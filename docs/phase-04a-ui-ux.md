# Saunter Phase 04A｜UI/UX、互動設計與場景載入體驗

實作者：Claude Code（接手 Codex）　日期：2026-12-13
範圍：本文件說明 04A 做了什麼、為什麼這樣做、如何驗證。逐步紀錄見 `docs/phase-04a-progress.md`。

## 1. 設計原則

- 沿用既有 Logo、字體（Noto Serif/Sans TC、英文襯線）、米白／灰綠／柔藍色票，不重做頁面。
- 互動回饋集中在 `src/styles/phase04a.css` 一個檔案，使用共用 tokens，不在每個元件重複定義。
- 只動畫 `transform`、`opacity`、`color`、`background-color`、`border-color`、`box-shadow`；不使用 `transition: all`。
- 時間：一般 150–210 ms（`--ui-dur-fast` / `--ui-dur`），面板 280 ms（`--ui-dur-panel`），easing `cubic-bezier(.22,.61,.36,1)`（`--ui-ease`）。
- `prefers-reduced-motion: reduce`：所有過場縮短為 1 ms、移除位移；Loading 的雲朵、航線流動與飛機漂浮停止，但階段文字與進度條保留。
- `hover: none`（觸控）：移除 hover 位移，改用 `:active` 回饋。
- 鍵盤：全站 `:focus-visible` 2 px 灰綠外框；搜尋框維持底線語言，聚焦時加深底線。

### Design tokens（`:root`）
| token | 用途 |
|---|---|
| `--ui-dur-fast` / `--ui-dur` / `--ui-dur-panel` | 150 / 210 / 280 ms |
| `--ui-ease` / `--ui-ease-panel` | 共用 easing、面板 easing |
| `--ui-shift` / `--ui-press` | 互動位移 2 px、按壓縮放 0.96 |
| `--ui-ink` / `--ui-ink-strong` / `--ui-ink-soft` / `--ui-accent` | 文字、加深文字、次要文字、強調（郵戳棕） |
| `--ui-hover-bg` / `--ui-active-bg` | hover／active 淡色底 |
| `--ui-paper` / `--ui-paper-strong` / `--ui-line` / `--ui-line-strong` | 紙張底色與邊線 |
| `--ui-focus` | focus-visible 外框 |
| `--ui-shadow-rest` / `--ui-shadow-hover` / `--ui-shadow-panel` | 靜止、hover、面板陰影 |
| `--ui-radius-sm` / `--ui-radius` | 8 / 12 px 圓角 |

## 2. 各項需求的實作

### A. 導覽列麵包屑
- 可點的項目為 `button.crumb-link`：`::after` 底線以 `scaleX(0→1)` 由左向右展開，200 ms；文字加深；`cursor:pointer`。
- 底線為絕對定位，不改變導覽列高度。分隔符號 `<b aria-hidden>` 沒有 hover。
- 目前頁面是 `span.crumb-current[aria-current=page]`，不可點也沒有 hover（例如在地理拼圖頁時的「小琉球」）。
- 導覽仍呼叫原本的 `enterWorld()`／`enterIsland()`。

### B. 3D 場景分階段載入
見第 3 節。

### B4. 飛機旅行 Loading（`src/components/SceneLoading.vue`）
- 純 SVG + CSS，蓋在 3D Canvas 上方（`z-index:2`），頂部品牌與返回按鈕保持可用。
- 弧形虛線航線、出發點（島名）、目的地圖釘（圖幅名）、緩慢飄動的雲、紙飛機。
- 飛機位置用 `getPointAtLength` 跟隨 **SceneCanvas 回報的真實進度**，每格以 8.5% 緩動趨近，不會超前；方向取航線切線。
- 主標題「正在前往{島名}」、副標題「下一站，{圖幅名}。」皆由目前選擇的島嶼與圖幅帶入。
- 階段文字由真實載入階段驅動：`data` 正在準備旅程… → `terrain` 正在繪製島嶼的輪廓… → `roads` 正在鋪設旅途中的道路… → `traveler` 正在準備旅人的行囊… → `scenery` 正在喚醒沿途的風景… → `arrive` 即將抵達目的地…
- 進度條旁顯示「n / 6」階段數，不顯示偽精確百分比；各階段權重來自實測耗時比例，`scenery` 階段內依實際已準備的材質／貼圖數前進。
- 「抵達」只在角色、碰撞、接地就緒且第一個場景畫面已渲染後才出現，然後淡出（280 ms）。
- 載入中：右側 3D 控制按鈕 `opacity:0; pointer-events:none; aria-hidden`；圖幅資訊卡隱藏。
- 核心可探索後，背景仍在補細節時，底部顯示小型提示「正在補齊沿途風景」，完成即消失。
- 錯誤：文案「這段航程遇到了亂流」、簡短說明、原始錯誤小字、`重新載入`（`retryGridScene()`）、`返回地理拼圖`。

### C5. 首頁「上次造訪」
- 移入 `.hero-copy` 垂直流（不再用底部絕對定位），位於搜尋欄下方。
- 淡米白漸層底（無厚陰影、無模糊），地名 26 px 襯線字、↗ 指示；`1 / 11 片` 使用等寬數字，進度條底色 `#d5ded6` 與完成色 `#5f8a76` 對比清楚。

### C6. 搜尋流程
- `destination()`：完整名稱／別名精確相符，或只有一筆結果 → 直接顯示目的地卡片；多筆 → 精簡清單（「找到 N 個可能的地點」），選擇後顯示卡片；無結果 → 空狀態並提供 Google Maps 搜尋；搜尋函式拋錯 → 「目的地資料暫時無法讀取」。
- Enter 與紙飛機按鈕呼叫同一個 `destination()`。
- 輸入中的自動完成保留，但正式送出不再需要二次確認。
- 卡片結構：`<section>` 內有一個鋪滿卡片的 `button.destination-hit`（兄弟元素，不包住其他互動元件），以及獨立的關閉按鈕和 Google Maps `<a>`；兩者 `z-index` 較高並 `@click.stop`，所以不會觸發進入拼圖。沒有巢狀互動元素。
- Hover：`:has(.destination-hit:hover)` 讓卡片上移 2 px、陰影加深、「進入地理拼圖 →」箭頭右移。
- 未開放目的地沒有 hit 按鈕，只顯示「尚未開放探索」標籤。
- 進入時呼叫 `enterDestination(item)`，依目的地 id 判斷；不把所有結果硬編成小琉球。
- 地球儀定位（`globeRevision`）與旋轉保留。

### D7. 資料來源
- 移除 `SceneAssistance.vue` 首次進入時自動展開 5 秒的行為。
- 開關：同一圖示切換、點外部關閉、Escape 關閉（焦點回到按鈕）、與操作說明互斥；沿用原本 `quiet-panel` 淡入＋5 px 位移。
- **常駐精簡 attribution**：地理拼圖頁顯示「© OpenMapTiles · © OpenStreetMap」，3D 場景顯示「© OpenStreetMap」（修改前 3D 場景沒有常駐標示，這次補上）。詳細面板內容不變。

### D8. 右側拼圖列表
- 每張卡片 `button.grid-card`，左側 46×46 `.grid-badge` 同時容納編號與完成郵戳；郵戳 `inset:3px`、旋轉 −12°、`mix-blend-mode:multiply`，編號在下層降低透明度，不會被裁切。
- 狀態 `em.grid-status` 放在固定的第 2 欄第 1 列，所有卡片右側內距與垂直位置一致（QA 檢查 11 張卡片右距與頂距皆只有一個值）。長地名以省略號截斷，不會擠掉狀態。
- 背景不透明度 0.95–0.96；hover 加亮、邊框加深、左移 3 px；選取狀態另有左側 3 px 郵戳棕色條與棕色邊框，與 hover 不同。滑鼠離開不影響選取（`aria-pressed`）。

### D9. 明信片
- 移除面積列的「探索中 XX%」，只保留進度條與右側百分比。
- 桌面欄寬由固定值改為 `clamp(318px,25.5vw,368px)`（1440 寬約 +15%），地名 22 px、簡介 12 px、資訊 12 px、行高與內距同步放大；圖片保持原比例。沒有使用 `transform: scale`。
- 高度不足（`max-height:760px`）時自動縮小字級；側欄可捲動，展開地理資訊後不超出視窗。

### D10. 地理資訊 Accordion（`src/components/GeoAccordion.vue`）
- `button[aria-expanded][aria-controls]` + `role=region` 面板，面板留在卡片內，使用 `grid-template-rows: 0fr → 1fr` 與透明度過場，箭頭旋轉 90°。
- 內容分行：圖幅編號／OSM 道路／建築物，資料來自目前圖幅。
- 切換圖幅時自動收合。明信片與 3D 場景卡片共用同一元件。
- 原本 `details[open]{position:fixed}` 浮動框不再使用。

### E11. 全站互動
| 元件 | Hover | Active |
|---|---|---|
| 麵包屑 | 底線展開、文字加深 | 色彩加深 |
| 品牌 | Logo 微傾 | 下壓 |
| 旅行冊／頭像 | 底線／淡色底 | 縮小 |
| 主要按鈕（solid／primary） | 背景加深、上移 1 px | 回到原位、陰影縮小 |
| 次要按鈕（outline／secondary） | 邊框與淡色底 | 背景收深 |
| 圖示按鈕（地圖控制、輔助按鈕） | 淡色圓底、圖示加深 | 縮小 0.94 |
| 返回按鈕 | 箭頭左移 3 px | 下壓 |
| 外部連結（Google Maps） | 箭頭右上移 | 色彩變化 |
| 卡片（目的地、拼圖列表） | 陰影／邊框／背景 | 輕微按壓 |
| 收藏 | 已收藏狀態換色 | 收藏成功時 420 ms 印章動畫 |
| Accordion | 淡色底、箭頭轉動 | 展開 |
| 關閉 | 淡色圓底 | 縮小 |
| 旅行冊分頁、行程、筆記 | 底線／背景 | 下壓 |

Disabled 按鈕取消 hover 動畫並顯示 `not-allowed`。

### F12. 操作說明（`src/components/ControlGlyph.vue`）
- SVG 滑鼠（左鍵、右鍵、滾輪分別高亮）＋手勢（拖曳十字、旋轉弧、上下箭頭、單擊／雙擊波紋），CSS keycap（WASD 依鍵盤排列、方向鍵、Space、E）。
- 只列實際支援的輸入（依 `travelerInput.ts`、`SceneCanvas.vue`、MapLibre 預設）：
  - 地球：拖曳旋轉、滾輪縮放、單擊選國家、右側控制按鈕。
  - 地理拼圖：拖曳、滾輪、右鍵拖曳、單擊／雙擊拼圖、點明信片地名、右側控制按鈕。
  - 微縮俯瞰：拖曳旋轉與俯仰、滾輪、右側控制按鈕。
  - 第三人稱：WASD、方向鍵、連按兩下方向鍵跑步、Space 跳躍、滑鼠拖曳轉向、滾輪縮放、E 查看附近景點。（程式沒有 Shift 跑步，所以未列。）
- 三欄排列：圖示｜名稱｜說明；滑鼠移到某列時圖示短暫示範一次。

## 3. 場景載入架構

### 3.1 修改前
`buildGridSceneData` 依序 `await loadIslandScene()`（一次完成全部 GIS、地形、道路、建物、碰撞、植栽、草地、道路細節、相鄰預覽），再載入 VRM，最後一次 `scene.add`。全部是同步主執行緒工作，畫面在 Vue 介面下保持空白。CPU profile 顯示瓶頸是線性的點到線段／多邊形查詢（數千萬次），不是下載、貼圖或模型。

### 3.2 修改後
1. **核心世界（必要）**：GIS、DEM、地形、道路、建物、碰撞代理、海岸、海面、天空。這部分仍完整建立，因為碰撞、接地與 BVH 需要整個圖幅；但改用精確的空間索引（band index、線段 BVH、格網分桶），結果逐位元相同。
2. **旅人（必要）**：VRM 從一開始就平行下載；核心世界完成後組裝角色、接地與出生點檢查，才允許操作。
3. **顯現**：把場景加入後，暫停 render，用 `compileAsync` 預先編譯 shader、`initTexture` 分批上傳貼圖，然後才顯示第一個畫面，避免首幀卡住。
4. **背景細節（非必要）**：近景植栽 → 草地 → 道路細節 → 相鄰圖幅預覽，以 generator 分片（每格約 6 ms）建立在獨立 group，各自先準備 GPU 資源再加入場景。輸出與原本一次建立完全相同（指紋檢查）。
5. **取消**：每一步檢查 `alive()`（世代編號），過時的工作丟出 `SceneLoadCancelled` 或在背景階段直接停止；`dispose()` 後背景工作不再加入物件。
6. **隱藏分頁**：瀏覽器在背景分頁停止 rAF，`yieldFrame()` 以計時器備援，載入不會永久停住。

### 3.3 沒有做的部分（明確保留）
- **真正的依距離串流**（只下載／建立玩家附近的區塊、離開時釋放）沒有實作。原因：碰撞、接地、攝影機避障與道路探索進度依賴整個圖幅的 BVH 與幾何；分區化需要重寫 GIS 與碰撞架構，超出本次 UI 任務範圍。
- 背景細節依固定順序（近景植栽 → 草地 → 道路細節 → 相鄰預覽），尚未依相機方向排序。
- 植栽、草地仍是一次性建好的 InstancedMesh，出現時沒有淡入；因為它們一次只加入一個 group，且在一般俯瞰距離下變化不明顯，避免為大量實例加入透明排序成本。

## 4. 驗證

- 等價：`scripts/phase04a/check-spatial-index.mjs`、`scripts/phase04a/check-scene-fingerprint.mjs`。
- UI：`scripts/phase04a/capture-ui.mjs before|after`、`scripts/phase04a/qa-ui.mjs`。
- 效能：`scripts/phase04a/benchmark-loading.mjs before|after 3`。
- 回歸：`scripts/phase04a/regress-phase03e4c.mjs`（Codex 03E-4C 檢查的複本，輸出改到 `artifacts/phase04a/regress-03e4c/`）。
- 結果與數據見 `docs/phase-04a-progress.md` 第 2–4 節及 `artifacts/saunter-phase04a-*.json`。
