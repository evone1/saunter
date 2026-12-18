# 景點照片上傳與旅遊記憶分享（POI Photo Memories）

- 任務 ID：F-PHOTO（TASK_BOARD §1c）
- 擁有者：Claude Code
- 分支／Worktree：`claude/poi-photo-memories`（從 `origin/develop` 77aee76 建立）／`c:\dev\saunter-worktrees\claude-poi-photos`
- 狀態：**Phase 0 完成；Phase 1 起暫停，等使用者決定後端基礎設施（§4）**
- 建立日期：2026-12-19

本文件記錄 Phase 0 現況調查、設計方案與風險。後續各階段的實作與測試結果也記在這裡。

---

## 1. 並行開發狀態（2026-12-19 調查）

| Worktree | 分支 | 狀態 | 與本功能的關係 |
|---|---|---|---|
| `Desktop/Saunter`（主目錄） | `develop`（本機 d73e4ec，落後 origin） | 乾淨 | 不使用 |
| `saunter-worktrees/claude` | `claude/phase04d-2-u12-review` | 乾淨 | 不使用 |
| `saunter-worktrees/codex` | `codex/phase04d-2` | **有未提交修改**（`pilotBlock.ts`、`scripts/phase04d/*`、artifacts） | 不碰 |
| `saunter-worktrees/codex-04d-0` | `codex/phase04d-0` | — | 不碰 |
| `saunter-worktrees/claude-poi-photos` | `claude/poi-photo-memories` | 新建 | **本功能** |

分支命名：使用者建議 `feature/poi-photo-memories`，但專案規範（`docs/AI_COLLABORATION.md` §3、`CLAUDE.md`）要求 Claude 分支一律為 `claude/<主題>`，因此採用 `claude/poi-photo-memories`。

### 1.1 共用檔案衝突分析

以 `git diff origin/develop...<branch>` 比對所有進行中分支，對下列路徑**沒有任何修改**：
`src/App.vue`、`src/components/**`、`src/stores/**`、`src/services/**`、`src/types/**`、`src/styles*`、`package.json`、`vite.config.ts`、`.gitignore`。
進行中分支只動 `SceneCanvas.vue`、`src/scene/**`、`scripts/phase04d/**`、`data-src/**`、`docs/**`。

| 預計修改 | 擁有者 | 衝突風險 | 說明 |
|---|---|---|---|
| `src/App.vue`（景點卡片內加一個區塊、旅行冊加一個頁籤入口） | Claude | 低 | 只插入元件標籤，不重構既有面板 |
| `src/types/index.ts`（只新增型別） | Claude | 低 | |
| `package.json`、`package-lock.json`（新增依賴與 `server` 指令） | 共用 | 中 | 其他分支目前未改；合併時若對方也加依賴，只需重新 `npm install` 產生 lock |
| `vite.config.ts`（開發時 `/api` proxy） | 共用 | 低 | |
| `.gitignore`（新增 `.data/`） | 共用 | 低 | 只追加一行 |
| `docs/TASK_BOARD.md`、`docs/HANDOFF.md` | 共用 | 低 | 只新增列／紀錄，照慣例處理 |
| `SceneCanvas.vue`、`islandScene.ts`、`src/scene/**` | 共用／Codex | **不修改** | 景點卡片在 `App.vue`；開啟卡片時 `:poi-paused="poiOpen\|\|journal"` 已暫停場景互動，不需要改畫布 |

結論：**沒有無法隔離的檔案衝突**。

---

## 2. 現有架構調查

| 項目 | 現況 | 證據 |
|---|---|---|
| 前端 | Vue 3.5 + TS + Vite 4.5 + Pinia 3；單頁 `App.vue`（303 行）掌管殼層、景點卡片與旅行冊 | `package.json`、`src/App.vue` |
| **後端** | **沒有**。純靜態前端，沒有 `server/`、API、伺服器框架 | 目錄掃描；`vite.config.ts` 只有 vue plugin |
| **登入／身分** | **沒有帳號系統**。`profile` store 的註解明說「There is no account system」：名稱存 localStorage，頭像存 IndexedDB | `src/stores/profile.ts:1-4` |
| **資料庫／ORM** | **沒有**。所有狀態（收藏、足跡、筆記、旅程）存在 localStorage `saunter.v1` | `src/services/storage.ts` |
| **檔案儲存** | **沒有**伺服器端儲存；頭像只在本機 IndexedDB | `src/stores/profile.ts` |
| 部署 | 沒有部署設定、沒有 CI（無 `.github/`、無 hosting 設定） | 目錄掃描 |
| 執行環境 | Node v24.14.1（內建 `node:sqlite`、`node:crypto` scrypt） | `node -v` |
| 測試架構 | 沒有測試框架；以 `node scripts/**.mjs` 斷言腳本、Chrome CDP 9310 做 UI QA | `CLAUDE.md` 常用指令 |
| API 規範 | 不存在（沒有 API） | — |

### 2.1 POI 資料與 ID 穩定性

- 來源：`src/data/geography/liuqiu-pois.json`（221 筆，由 `scripts/generate-pois.mjs` 從 OSM 產生）與 `src/data/places.ts` 的 `legacyPois`（7 筆策展）。
- 每筆有 `id`、`regionId`（`liu-qiu`）、`tileId`（`3826-E…-N…`）、`projected`（EPSG:3826）、`sourceUrl`。
- ID 形式：
  - **`osm:node:<n>` ／ `osm:way:<n>`（215 筆）**：OSM 元素 ID，全球唯一，不隨場景重載、分區（tileId）或 GIS 重算而改變。適合作為照片關聯鍵。
  - **策展短 ID（6 筆：`port`、`rock`、`cave`、`forest`、`reef`、`shanfu`）＋示範店家 `tea`**：沒有地區命名空間；擴展到其他地區後可能撞名（例如另一個島也有 `port`）。
- 不穩定、**不得**用來關聯的：景點名稱、畫面索引、Three.js 物件 ID、`tileId`（同一景點可能因分區調整換 tile；1 km² 區塊切法未來也可能變）。

**決定：照片以「正規化 POI 鍵」`poi_key` 關聯，與場景分區無關。**

```
poiKey(poi) = poi.id 以 "osm:" 開頭 → poi.id            （例：osm:node:10777496102）
              否則                   → `${poi.regionId}:${poi.id}`（例：liu-qiu:cave）
```

- `poiKey` 放在通用模組 `src/features/poiPhotos/poiKey.ts`，不寫死小琉球；`regionId` 由資料提供。
- 示範店家（`isDemo`）不開放上傳（它不是真實地點）。
- 後端另存 `region_id` 欄位（只供依地區整理旅行冊），**不參與**唯一關聯。
- 後端驗證 `poi_key` 格式（`^osm:(node|way|relation):\d+$` 或 `^[a-z0-9-]+:[a-z0-9_-]+$`），不驗證是否存在於前端 catalog（後端不讀 GIS 檔，避免耦合；未來可加 POI 登錄表）。

### 2.2 現有景點資訊介面

`App.vue:257-283` 的 `.poi-card`：圖片／佔位 → 標籤 → 名稱 → 地址座標 → 描述 → 收藏／Google Maps → 加入旅程 → 旅行筆記。
本功能在「旅行筆記」之前插入一個 `<PoiPhotoMemories :poi="place"/>` 區塊（內含「旅人的視角」「我的旅行記憶」兩個小頁籤），不改動既有區塊與樣式。

### 2.3 旅行冊現況

`App.vue:285-298` 的旅行冊抽屜，4 個頁籤（拾起的風景／探索足跡／小小筆記／我的旅程），依目的地分組。全部讀 localStorage，與本功能的伺服器資料完全分離。
目前沒有其他分支在修改旅行冊。規劃：新增第 5 個頁籤「旅行照片」，內容由獨立元件 `JournalPhotoAlbum.vue` 呈現，資料來自同一個 API（`GET /api/me/photos`），不複製資料、不寫進 `saunter.v1`。

### 2.4 虛擬探索與真實旅行記憶分離

照片功能**不讀寫** `SaunterState`（`visited`、`poiVisits`、`completedGridIds`、`gridRoadVisits` 等），不觸發拼圖或足跡；UI 不使用「已驗證走訪」等字樣。

---

## 3. 缺少的基礎設施

需求要求「真正的跨使用者共享、後端權限、不可用 localStorage 冒充」，但專案目前**缺少以下全部**：

1. 後端服務（API 伺服器）
2. 使用者帳號、登入、session
3. 資料庫
4. 伺服器端圖片儲存與受控存取
5. 伺服器端圖片處理（驗證格式、重新編碼、移除 EXIF、縮圖）
6. 部署環境（正式上線需要能跑 Node 的主機；目前網站只是靜態檔）

依需求 §七，這屬於「缺少必要的基礎設施」，**Phase 1 起暫停，等使用者選擇方案**。

---

## 4. 方案比較（待使用者決定）

### 方案 A（建議）：倉庫內自架輕量 Node 後端

| 層 | 選擇 | 理由 |
|---|---|---|
| 伺服器 | `server/`，Node 24 內建 `node:http`＋極小路由（或 Hono，約 20 KB、無原生模組） | 不引入大型框架 |
| 資料庫 | SQLite，Node 內建 `node:sqlite`（無需安裝） | 單檔、免費、可之後換 Postgres；SQL migration 以編號檔管理 |
| 帳號 | 帳號名＋密碼（`crypto.scrypt` 雜湊），HttpOnly＋SameSite=Lax session cookie，session 存 DB | 無外部服務；不收集 email |
| 圖片儲存 | 檔案系統 `.data/photos/<uuid>/{full,thumb}.webp`，`.gitignore` 排除；**不在 `public/`**，只能經 API 取用 | 私人照片無法靠猜 URL 取得 |
| 圖片處理 | `sharp`（npm，免費，約 10 MB 預編譯二進位）：解碼驗證、限制像素、自動轉正、**重新編碼為 WebP 並丟棄全部 metadata（含 GPS）**、產生 480 px 縮圖 | 不信任前端；重新編碼同時防多語系 polyglot 檔案 |
| 開發 | `npm run server`（port 5191）＋ Vite proxy `/api` | 與既有 5190／5183 不衝突 |
| 正式上線 | 需要一台能跑 Node 的主機（自有電腦、學校伺服器、任一 VPS）。**本次不處理部署**，只交付可在本機完整驗證的版本 | 不購買付費服務 |

優點：完全掌控權限、零外部服務、可完整做 T01–T20 自動化測試。
缺點：要自己維護帳號安全；上線需要主機。

### 方案 B：BaaS 免費方案（Supabase）

Auth＋Postgres Row Level Security＋Storage 私有 bucket／signed URL。權限模型成熟，但：需要使用者自行註冊並提供專案金鑰；資料存在第三方；免費額度有上限、超過會停用或需付費；EXIF 移除要另寫 Edge Function 或依賴前端。依 `CLAUDE.md`「不購買付費服務」「外部請求需謹慎」，列為次選。

### 方案 C：只做前端＋契約，後端延後

只做 UI 與 API 型別、以 mock server 在測試中跑。**不符合本次「真正可用」的目標**，僅在 A、B 都不接受時採用。

---

## 5. 資料模型（方案 A）

```sql
-- server/migrations/001_init.sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- UUID
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,         -- scrypt$N$r$p$salt$hash
  created_at TEXT NOT NULL
);
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,            -- SHA-256(token)；cookie 只存原 token
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE poi_photos (
  id TEXT PRIMARY KEY,                 -- UUID v4（不可猜）
  poi_key TEXT NOT NULL,               -- §2.1
  region_id TEXT,                      -- 只供分組
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,           -- 相對 .data/photos 的路徑
  thumb_storage_key TEXT NOT NULL,
  width INTEGER NOT NULL, height INTEGER NOT NULL, bytes INTEGER NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  captured_on TEXT,                    -- YYYY-MM-DD，使用者自填，不讀 EXIF
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1   -- 圖片 URL 的快取破壞參數
);
CREATE INDEX poi_photos_public ON poi_photos(poi_key, visibility, created_at DESC, id);
CREATE INDEX poi_photos_owner  ON poi_photos(user_id, poi_key, created_at DESC);
```

同一張公開照片只有一列；「旅人的視角」與「我的旅行記憶」是兩個查詢。

## 6. API 草案（方案 A）

| 方法 | 路徑 | 權限 | 說明 |
|---|---|---|---|
| POST | `/api/auth/register`、`/api/auth/login`、`/api/auth/logout` | — | 帳號 |
| GET | `/api/auth/me` | 選擇性 | 目前使用者或 401 |
| GET | `/api/pois/:poiKey/photos?cursor=` | 公開 | 只回 `visibility='public'`；keyset 分頁 24 筆 |
| GET | `/api/pois/:poiKey/photos/mine` | 登入 | 本人在此景點全部照片 |
| GET | `/api/me/photos?cursor=` | 登入 | 旅行冊用，依 region／poi 分組由前端處理 |
| POST | `/api/pois/:poiKey/photos` | 登入 | multipart：`file`、`visibility`、`description`、`capturedOn`；`user_id` 只取自 session |
| PATCH | `/api/photos/:id` | 本人 | `description`、`capturedOn`、`visibility`；非本人一律 **404**（不洩漏存在與否） |
| DELETE | `/api/photos/:id` | 本人 | 先刪 DB 列，再刪檔；檔案刪除失敗記入孤立清單，啟動時清理 |
| GET | `/api/photos/:id/image?size=thumb\|full&v=` | 公開照片任何人；私人照片僅本人 | 每次請求都查 DB 權限。公開：`Cache-Control: public, max-age=300`；私人：`private, no-store`。改成私人後，舊 URL 下一次請求即 404；公開快取最長 5 分鐘殘留（已記錄） |

共通：回應 `X-Content-Type-Options: nosniff`；寫入操作檢查 `Origin`（CSRF）；JSON 錯誤格式 `{error:{code,message}}`。

## 7. 安全與限制

| 風險 | 措施 |
|---|---|
| 偽造身分／IDOR | `user_id` 只來自 session；所有寫入以 `WHERE id=? AND user_id=?` 執行；非本人回 404 |
| 私人圖片外洩 | 檔案不在靜態目錄；圖片端點每次查權限；UUID 不可猜；私人回應 `no-store` |
| 假副檔名／惡意檔 | 以 magic bytes＋sharp 實際解碼判斷；只接受 JPEG、PNG、WebP（HEIC 不支援，提示轉檔）；一律重新編碼 |
| 解壓縮炸彈 | 上傳上限 15 MB；`limitInputPixels` 40 MP；輸出長邊 2048 px |
| EXIF／GPS | 重新編碼不保留 metadata；測試以解析輸出檔驗證無 EXIF／GPS（T20） |
| XSS | 描述只以 Vue 文字插值顯示（不使用 `v-html`）；後端限長、去除控制字元 |
| 濫用 | 每位使用者每小時 30 張、總容量 500 MB（可設定）；登入失敗節流 |
| 孤立檔 | 寫檔→寫 DB 交易；任一步失敗即回滾並刪檔；啟動時掃描無對應列的目錄 |
| 帳號 | scrypt 雜湊；session token 32 bytes 隨機、DB 只存雜湊；30 天到期 |

**正式對外開放前仍需處理（本次不實作）**：公開照片檢舉與審核、違法內容處理流程、隱私權政策與使用條款、HTTPS 與部署、備份、帳號找回（目前不收 email）、肖像權提醒。

## 8. 預計新增與修改的檔案（方案 A）

新增：
- `server/`：`index.mjs`、`db.mjs`、`auth.mjs`、`photos.mjs`、`images.mjs`、`migrations/001_init.sql`
- `src/features/poiPhotos/`：`poiKey.ts`、`api.ts`、`types.ts`、`PoiPhotoMemories.vue`、`PhotoUploadDialog.vue`、`PhotoLightbox.vue`、`JournalPhotoAlbum.vue`、`AuthDialog.vue`、`poiPhotos.css`
- `scripts/poi-photos/`：`test-api.mjs`（T01–T17、T19、T20 以兩個帳號實際打 API）、`qa-ui.mjs`（CDP，T13、T15、T18）
- `docs/feature-poi-photo-memories.md`（本文件）

修改（最小範圍）：`src/App.vue`（插入兩個元件）、`src/types/index.ts`（只加型別，可能不需要）、`package.json`（`sharp`、`server` 指令）、`vite.config.ts`（proxy）、`.gitignore`（`.data/`）。

不修改：`SceneCanvas.vue`、`islandScene.ts`、`src/scene/**`、GIS 資料、`storage.ts` 的探索狀態、首頁架構。

## 9. 效能

照片只在景點卡片開啟、且 `poiKey` 改變時請求；列表只載縮圖（`loading="lazy"`、`decoding="async"`）；大圖點開才載入；以 `AbortController` 取消關閉卡片後的請求；每個 `poiKey` 的列表在 store 中快取到上傳／編輯為止；本地預覽的 `ObjectURL` 在對話框關閉時釋放。與 3D 資源完全分開，不經過 SceneChunk。

---

## 10. 待使用者決定

1. 採用方案 A（自架 Node＋SQLite＋sharp）、B（Supabase）或 C？
2. 方案 A 需新增 npm 依賴 `sharp`（免費、約 10 MB 二進位）。是否同意？
3. 帳號形式：只用帳號名＋密碼（不收 email，忘記密碼無法找回）是否可接受？
4. 照片限制建議：JPEG／PNG／WebP、單檔 15 MB、40 MP、輸出長邊 2048 px、每人每小時 30 張、總量 500 MB。是否需要調整？
