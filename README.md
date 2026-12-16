# 拾境 Saunter

拾起一片風景，拼出自己的世界。以小琉球為首發地點的繁體中文 3D 探索與旅遊規劃體驗。

## 開發啟動

```bash
npm install
npm run dev
```

`npm run build` 會產生正式版網站；`npm run preview` 可預覽建置結果。

## 已實作

- Three.js 互動 3D 地球、可旋轉縮放的小琉球微縮模型，以及程序化港邊街景。
- 地球使用 Natural Earth 1:110m 海岸與國界資料；拖曳旋轉、滾輪及畫面按鈕可調整視角。
- 搜尋地點後，地球會聚焦該地並顯示「已開放／尚未開放」狀態；港口初遇是目前唯一開放街景。
- 港邊場景提供 WASD／方向鍵行走、第三人稱跟隨、路線提示、景點互動及街道碰撞邊界。
- 靠近景點先顯示通知，使用者選擇後才開啟詳情；可收藏、寫旅行筆記及建立行程。
- Google Maps 連結以地點名稱建立搜尋與路線，不傳入座標；示範店家會排除。
- LocalStorage schemaVersion 1 儲存收藏、足跡、筆記與旅程。

## 資料與場景可信度

景點名稱參考[交通部觀光署](https://www.taiwan.net.tw/)及[大鵬灣國家風景區管理處](https://www.dbnsa.gov.tw/zh-tw/attraction/AttractionAreaPage?a=142)。景點座標是公開地理位置的近似值，不是官方地籍或步道測量資料。

世界地球輪廓來自 Natural Earth 1:110m 資料，適合全球視角，不是街道圖。小琉球地形、六區切分、道路、建築、港口、植栽、角色及散步路線均為程序化示意場景，不是現地導航資料。海風茶屋是虛構示範店家，不是真實商家。

搜尋採專案內的離線精選地名索引，涵蓋小琉球、台灣及部分主要城市，不是全球完整地名資料庫。未收錄不代表該地不存在，網站會提示確認拼字或地名尚未收錄。參考圖位於 `references/`，僅用於設計方向。

## 目前進度與協作

- 專案背景與進度：`docs/PROJECT_CONTEXT.md`；任務看板：`docs/TASK_BOARD.md`；交接紀錄：`docs/HANDOFF.md`。
- 本專案由 Claude Code（`CLAUDE.md`）與 Codex（`AGENTS.md`）共同開發，規範見 `docs/AI_COLLABORATION.md`。
- 公開儲存庫**不含** `public/assets/characters/traveler/traveler.vrm`（VRM 授權禁止再散布）、來源未確認的參考圖及可重產的原始截圖；clone 後網站可以建置，但沒有旅人角色檔。詳見 `docs/AI_COLLABORATION.md` §6。

## 技術與結構

- Vue 3、TypeScript、Vite、Pinia、Three.js、Natural Earth TopoJSON。
- `src/components/SceneCanvas.vue`：地球、微縮島嶼、街景與視角控制。
- `src/App.vue`：目的地選取、景點通知、收藏、旅行冊及行程操作。
- `src/data/destinations.ts`、`src/data/places.ts`：離線目的地索引與景點種子資料。
- `src/services/storage.ts`：統一的本機資料持久化。
- `docs/ARCHITECTURE.md`：系統架構與資料流；協作規範見 `docs/AI_COLLABORATION.md`。

## 尚待完成

- 離線目的地索引未涵蓋世界上所有村里、景點、別名及拼寫；沒有完整即時地名查詢服務。
- 小琉球六區切分及港邊街景為示意；目前只開放港邊街景，其餘五區尚未開放。
- 探索進度尚未依真實道路線段覆蓋率計算；旅行冊完整分頁、拖曳排序、成就及重置流程仍待擴充。
- 本次已確認正式版可建置及首頁可在 Edge 顯示；未完成瀏覽器端到端互動驗收。

## 地理資料授權

地球使用 Natural Earth 衍生的 `world-atlas` 1:110m TopoJSON；Natural Earth 資料為公共領域，詳見[使用條款](https://www.naturalearthdata.com/about/)。本版未匯入 OSM 道路或建築；若之後發佈 OSM 衍生資料庫，需遵守 ODbL 與[來源標註規範](https://www.openstreetmap.org/copyright)。
