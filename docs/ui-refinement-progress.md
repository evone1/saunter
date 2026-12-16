# Saunter UI 整合優化與個人設定：進度紀錄

> 若工作中斷，請先讀這份文件與實際工作區，從「下一步」接續，不要重做已標示完成且驗收過的項目。

## 0. 起始狀態（2026-12-14）

- 工作區沒有 Git。修改前的原始檔已備份到 `artifacts/ui-refinement-baseline-source/src/`，包括：
  - App.vue、styles.css、styles/phase04a.css
  - 全部 components/*.vue
  - data/poiCatalog.ts、data/places.ts、types/index.ts、services/storage.ts
- Phase 03E-4C 的海洋與場景修改不在本次範圍，沒有動。
- 本次沒有更動 GIS、DEM、3D 美術、海洋 Shader、角色控制或碰撞。

### 盤點結果
- **POI 面板無法直接切換的原因**：在 `src/components/SceneCanvas.vue` 的 `openScenePoi()` 中，`if(props.poiPaused)return`；而 `poiPaused=poiOpen||journal`，所以面板開著時，點其他 POI 都會直接被丟掉。
  - 景點面板外層 `.veil.scene-poi-veil` 本來就是 `pointer-events:none`，沒有透明遮罩擋住地圖。
- **個人資料**：沒有 Profile 資料結構。Pinia 已在 `main.ts` 註冊，但沒有任何 store。右上角的「S」按鈕原本只會打開旅行冊。
- **POI 類別**：`liuqiu-pois.json` 只有單一 `kind`。原始 `liuqiu-osm.json` 裡 221 個 POI 都有真實的 OSM tags。
- **經緯度**：原本的格式是 `22°{lat.toFixed(3)}′ N`，度數重複，也不是真正的度分。
- **地理拼圖頁**：MapLibre 底圖從網路載入，原本沒有任何載入狀態。

## 1. 各區塊狀態（全部完成並經瀏覽器驗收）

| 區塊 | 狀態 | 實作 |
|---|---|---|
| 一、景點資訊面板 | ✅ | 單頁排版，由上到下：<br>・類別圖示＋hashtag＋關閉<br>・名稱<br>・地址＋十進位經緯度<br>・收藏、Google Maps 同列<br>・加入旅程下拉選單（新元件 `TripPicker.vue`）<br>・3 行筆記<br>・全寬「保存筆記」按鈕<br>已移除面板內重複的 OSM 資料來源；全站右下角的 attribution 保留 |
| 一之 2、Hashtag | ✅ | `scripts/ui-refinement/build-poi-tags.mjs` 只翻譯 OSM 明確的 tag 值（cuisine、shop、tourism、religion、diet、amenity、natural…），輸出 `src/data/geography/liuqiu-poi-tags.json`：168/221 個 POI 有額外標籤，其餘只顯示主分類。主分類 `kind`/`category` 不變，地圖圖示、篩選、搜尋都不受影響 |
| 二、POI 直接切換 | ✅ | 拿掉 `openScenePoi` 的 poiPaused 判斷；選中的 marker 有暖棕色環圈並保持顯示名稱；切換時內容有 220 ms 淡入；各 POI 的未保存筆記分開保存為草稿，並顯示「尚未保存」；第三人稱的 E 鍵距離限制與移動暫停照舊 |
| 三、地理資訊 | ✅ | `GeoAccordion` 改成點線對齊的 ledger：圖幅編號單獨一行，下面是道路、建築、陸地面積。明信片原本的面積列改為「探索進度」，百分比只顯示一次。3D 卡片共用同一元件（面積也移進地理資訊） |
| 四、探索模式按鈕 | ✅ | 未選中：hover 時背景、邊框、文字都會變，並上移 2 px＋淡陰影。選中：深鼠尾草綠，hover 會再加深。按下時有下壓。尺寸不變 |
| 五、雙向旅程 Loading | ✅ | `SceneLoading.vue` 改寫成「主票＋副券」，包含明信片風景圖、FROM/TO、TRAVELER/DATE/MODE/TILE、條碼、郵戳。<br>新增 `SceneCanvas.islandLoad`：地圖底圖的 4 個真實階段。<br>回程有「RETURN PASS／正在返回小琉球」。<br>進度條每個真實階段各佔一段，「n / N」一定落在第 n 段內 |
| 六、個人設定 | ✅ | `stores/profile.ts`（Pinia）、`ProfileMenu.vue`、`ProfileSettings.vue`。名稱存在 localStorage，頭貼存在 IndexedDB（256×256 WebP） |
| 七、目的地卡片 hover | ✅ | 整張卡片上移 3 px、變亮、出現鼠尾草綠邊框與柔和陰影；地名加深；新的 ↗ 會往右上移；按下有下壓。Google Maps 與關閉都是各自獨立的按鈕 |
| 八、一致性 | ✅ | 新增元件都沿用 `--ui-*` tokens；Chevron 統一 220 ms 旋轉；下拉選單與選單都有 hover/focus/active 狀態；沒有 `transition:all`；reduced-motion 時會關閉 |
| 九、瀏覽器驗收 | ✅ | 見第 4 節 |

## 2. 修改與新增的檔案
- 修改：
  - `src/App.vue`
  - `src/main.ts`
  - `src/components/SceneCanvas.vue`（只改 POI 開啟判斷、`loadView.fraction`、地圖載入階段 `islandLoad`／`retryIsland`、marker 選取 prop）
  - `src/components/SceneLoading.vue`
  - `src/components/GeoAccordion.vue`
  - `src/components/PoiMarkers.vue`
  - `src/data/poiCatalog.ts`（加入 `tags`、`poiHashtags()`）
  - `src/types/index.ts`（Poi 加 `tags?`）
  - `src/styles/phase04a.css`（明信片 compact 斷點從 760 改為 800 px）
- 新增：
  - `src/stores/profile.ts`
  - `src/components/TripPicker.vue`、`src/components/ProfileMenu.vue`、`src/components/ProfileSettings.vue`
  - `src/styles/ui-refinement.css`
  - `src/data/geography/liuqiu-poi-tags.json`（由 OSM 快照衍生；原始 GIS 資料未修改）
- 測試腳本：
  - 新增：`scripts/ui-refinement/`（`qa.mjs`、`postcard-extra.mjs`、`compose.py`、`build-poi-tags.mjs`、probe-*.mjs）
  - 更新：
    - `scripts/phase04a/qa-ui.mjs`：只更新票券標題、回程票券、地名選取器三項預期，以配合新規格
    - `scripts/phase04a/measure-postcard.mjs`：改成等待地圖 ready

## 3. 設計與資料說明
- **Profile 儲存**：
  - 名稱存在 `localStorage['saunter.profile.v1']`，格式為 `{name}`。
  - 頭貼存在 IndexedDB `saunter-profile` / `files` / `avatar`，是已裁切成 256×256 的 WebP（不支援時改用 JPEG）Blob。
  - 舊的 Object URL 會在替換或關閉對話框時釋放。
  - `saunter.v1`（收藏、旅程、筆記、進度）完全沒有改動。
  - 沒有雲端同步，對話框內也有寫明。
- **雙向 Loading 串接**：
  - `App.vue` 的 `ticketLoad` 依模式選資料來源：grid 用 `sceneCanvas.loadView`，island 用 `sceneCanvas.islandLoad`。
  - `ticketPhase` 依實際狀態切換：hidden → loading → arrived（480 ms）→ hidden；失敗時為 error。
  - 進入 arrived 時場景已經可以操作，票券設為 `pointer-events:none` 並淡出，不會延後操作。
  - 方向判斷：一個同步 watcher 監看 mode，從 grid 回到 island 就是回程，並記錄來源圖幅。
  - 地圖 4 個階段：建立地圖 → 收到 style → 加入拼圖圖層 → 第一個 idle 畫面。
    - 圖層加好後最多等 5 秒 idle（地形圖磚慢時地圖其實已可操作）。
    - 20 秒仍沒收到 style 時進入錯誤狀態，可以重試或返回世界。
  - 地球儀到地理拼圖：Three.js 會即時建好，沒有等待，所以不顯示票券。
- **圖層順序**：
  - 票券 z-index 3。
  - topbar 與 3D 頁的「返回地理拼圖」為 z-index 4，所以載入中仍然可以返回。

## 4. 驗收結果（最後一次）
- `scripts/ui-refinement/qa.mjs`：**22/22 PASS**，沒有非預期的 console 錯誤（`artifacts/ui-refinement/ui-refinement-qa.json`）。
- `scripts/phase04a/qa-ui.mjs`：**27/27 PASS**。3 筆錯誤是刻意注入的載入失敗。
- `scripts/phase04a/capture-glyphs.mjs`：**10/10 PASS**，包括操作說明、上次造訪、第三人稱 W 移動。
- 明信片：
  - 1920×1080、1440×900、1366×768、1280×720、1536×730、1366×650、1024×700：展開前後寬度相同，沒有捲軸。
  - 1280×600 這種極矮視窗：保留捲動，寬度依然不變。
- vue-tsc：14 個錯誤，和修改前完全相同。
- `npm run scene:check`、`node scripts/generate-pois.mjs --check`、`npm run build`：都 exit 0。輸出在 `artifacts/ui-refinement/*.txt`。

## 5. 截圖
- `artifacts/ui-refinement/ui-refinement-poi-panel.jpg`
- `artifacts/ui-refinement/ui-refinement-trip-and-note.jpg`
- `artifacts/ui-refinement/ui-refinement-poi-sizes.jpg`
- `artifacts/ui-refinement/ui-refinement-geography.jpg`
- `artifacts/ui-refinement/ui-refinement-mode-buttons.jpg`
- `artifacts/ui-refinement/ui-refinement-tickets.jpg`
- `artifacts/ui-refinement/ui-refinement-tickets-responsive.jpg`
- `artifacts/ui-refinement/ui-refinement-profile.jpg`
- `artifacts/ui-refinement/ui-refinement-destination-hover.jpg`
- 原始截圖：`artifacts/ui-refinement/shots/`

## 6. 限制與尚未處理
- 53/221 個 POI 的 OSM 沒有額外 tag，只顯示主分類一個標籤。
- 筆記草稿只存在這次瀏覽的記憶體中，重新整理就會消失；已保存的筆記不受影響。
- 3D 場景載入的前三個階段是大量主執行緒運算，測試腳本無法取樣到每一個階段，但抽到的樣本進度都一致。
- 每次進入地理拼圖都會重新建立 MapLibre 地圖（原有架構），所以回程都會看到票券，約 1.5–3.5 秒。
- 旅行冊表頭新增了一行小字「頭貼＋旅人名稱」，因為原本沒有任何個人資料顯示位置。

## 7. 下一步
- 本次範圍已完成。不接續 Phase 03E 美術階段。
