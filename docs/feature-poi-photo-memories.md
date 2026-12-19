# 景點照片上傳與旅遊記憶分享（POI Photo Memories）

- 任務 ID：F-PHOTO（TASK_BOARD §1c）；使用者決策：U-13（2026-12-19）
- 擁有者：Claude Code
- 分支／Worktree：`claude/poi-photo-memories`（從 `origin/develop` 77aee76 建立）／`c:\dev\saunter-worktrees\claude-poi-photos`
- 狀態：**已完成**。人工驗收通過，2026-12-19 合併至 `develop`（merge commit c7203a5，§16）；未合併 main。部署與上線前待辦見 §11、[deployment.md](deployment.md)
- 部署：見 [deployment.md](deployment.md)

這份文件記錄本功能的設計、實作、API、資料模型與實際測試結果。這是 Saunter 第一個後端與帳號系統，§5 說明之後其他功能（足跡、筆記、旅程）可以怎麼共用。

---

## 1. 摘要

| 項目 | 內容 |
|---|---|
| 完成 | 帳號（註冊、登入、登出、session）、照片上傳、旅人的視角、我的旅行記憶、放大瀏覽、編輯日期與描述、公開／私人切換、刪除確認、旅行冊「旅行照片」頁籤、訪客模式、備份還原、POI 鍵 alias、Docker 與部署文件 |
| 後端 | Node 24 `node:http`、內建 `node:sqlite`、本機檔案儲存、`sharp`。沒有加入任何框架 |
| 權限 | 由後端在每次請求時檢查（SQL 條件含擁有者），圖片也一樣；前端不負責隱藏任何東西 |
| 第 2 輪 | 訪客紀錄改存分頁（sessionStorage）、登入者紀錄存帳號；景點卡片重新排版；旅行冊整理；選單「登出」（§15） |
| 測試 | 第 2 輪：API 52/52、正式模式 6/6、瀏覽器 UI 23/23；既有測試沒有新增失敗（§9、§15.6） |
| 未完成 | 容器實際建置（本機沒有 Docker）、Linux 實機執行、檢舉與審核（列為上線前待辦，§11） |

## 2. 現況調查（Phase 0）

### 2.1 並行開發與衝突

以 `git diff origin/develop...<branch>` 比對所有進行中的分支，對 `src/App.vue`、`src/components/**`、`src/stores/**`、`src/services/**`、`src/types/**`、`src/styles*`、`package.json`、`vite.config.ts`、`.gitignore` **都沒有修改**，其他分支只改 `SceneCanvas.vue`、`src/scene/**`、`scripts/phase04d/**`、`data-src/**`、`docs/**`。Codex 的 worktree 有未提交修改，本功能沒有碰。

分支命名依專案規範（`AI_COLLABORATION.md`、`CLAUDE.md`）用 `claude/<主題>`，沒有使用 `feature/`。

### 2.2 POI ID 穩定性與地區命名空間

照片以 `poi_key` 關聯，與景點名稱、圖幅（tileId）、畫面索引、Three.js 物件都無關：

```
poiKey(poi) = poi.id 是 osm:(node|way|relation):<n> → 直接使用           例：osm:node:10777496102
              否則                                   → `${regionId}:${id}`  例：liu-qiu:cave
              示範店家（isDemo）或缺 regionId        → null（不開放照片）
```

- 實作：`src/features/poiPhotos/poiKey.ts`（前端）與 `server/services/photos.mjs` 的 `POI_KEY`（後端驗證），兩者格式一致。
- 現有 221 個 POI：215 個是 OSM ID（全球唯一），6 個策展 ID（`port`、`rock`、`cave`、`forest`、`reef`、`shanfu`）以 `liu-qiu:` 為前綴。
- **地區命名空間的規則**：`regionId` 必須是**永久不變、全專案唯一**的 slug（`^[a-z][a-z0-9-]{1,31}$`）。它來自 POI 資料本身（目前是 `liu-qiu`，與 RegionProfile 一致），不是程式寫死。新增地區時要挑一個沒用過的 slug，一旦有照片就不能改名。注意 `destinations.ts` 的目的地 ID（`xiaoliuqiu`）是另一套識別碼，**不能**拿來當照片的地區前綴。
- **OSM ID 變動的處理**：OSM 物件被刪除後重建、合併，或地區改名時，執行 `node server/scripts/poi-alias.mjs <舊鍵> <新鍵> "<原因>"`。它在同一個交易裡：寫入 `poi_key_aliases`（舊鍵請求自動導向新鍵）、把既有照片改到新鍵，並把指向舊鍵的 alias 鏈收斂。`test-api.mjs` T19 有實測。
- 後端不檢查 POI 是否存在於前端 catalog，以免後端和 GIS 檔案耦合。日後可以加一張 POI 登錄表。

### 2.3 虛擬探索與真實旅行記憶

照片功能**不讀寫** `saunter.v1` 的探索欄位（visited、poiVisits、completedGridIds、gridRoadVisits 等），也不會觸發拼圖或足跡。介面上沒有「已驗證走訪」之類的字樣，也不讀 EXIF 或 GPS 來推論是否到過。`qa-ui.mjs` U16 實測：完整操作前後，探索欄位、本機名稱與 IndexedDB 頭貼都完全相同。

## 3. 檔案清單

新增：

| 路徑 | 說明 |
|---|---|
| `server/config.mjs` | 所有環境變數、限制、儲存設定集中於此 |
| `server/index.mjs`、`server/app.mjs` | 進入點；組裝各層、路由、CSRF／CORS、圖片端點、正式模式靜態服務 |
| `server/http/{core,errors,static}.mjs` | 路由、有大小上限的 JSON／multipart 解析、Cookie、安全標頭；`dist/` 靜態服務（gzip、快取） |
| `server/db/database.mjs`、`server/db/migrations/001_init.sql` | SQLite 連線、交易、migration 執行器 |
| `server/repositories/{users,photos}.mjs` | **只有這裡寫 SQL** |
| `server/storage/localDisk.mjs` | 以 storage key 存取檔案（原子寫入、防路徑穿越） |
| `server/services/{auth,photos,images,rateLimit}.mjs` | 帳號、照片規則、圖片處理、頻率限制 |
| `server/scripts/{backup,restore,poi-alias}.mjs` | 維運腳本 |
| `src/services/api.ts` | 通用 HTTP 客戶端（相對 `/api`、CSRF 標頭、上傳進度） |
| `src/stores/auth.ts` | 帳號狀態（預設是訪客）、`requireLogin()` |
| `src/features/account/AccountDialog.vue` | 登入／註冊對話框 |
| `src/features/poiPhotos/*` | `poiKey.ts`、`types.ts`、`api.ts`、`store.ts`、`regions.ts`、`PhotoIcons.ts`、`PoiPhotoMemories.vue`、`PhotoUploadDialog.vue`、`PhotoLightbox.vue`、`JournalPhotoAlbum.vue` |
| `scripts/poi-photos/{lib,test-api,test-production,qa-ui}.mjs` | 測試 |
| `Dockerfile`、`.dockerignore`、`.env.example`、`docs/deployment.md` | 部署 |
| `artifacts/poi-photos/` | 測試結果 JSON、截圖、回歸比對紀錄 |

修改（最小範圍）：

| 路徑 | 修改 | 影響 |
|---|---|---|
| `src/App.vue` | +11／−4 行：匯入 4 個模組；景點卡片的「旅行筆記」前插入 `<PoiPhotoMemories>`；旅行冊加第 5 個頁籤「旅行照片」；掛載 `AccountDialog`；`poi-paused` 多加 `!!auth.dialog` | 既有區塊與樣式不變；帳號對話框開啟時暫停場景操作 |
| `src/components/ProfileMenu.vue` | 加入「登入／註冊」或「登出 帳號」選項 | 既有兩個選項不變 |
| `vite.config.ts` | 開發與 preview 時把 `/api` proxy 到 `SAUNTER_API_PROXY`（預設 5191） | 只影響開發伺服器 |
| `package.json`、`package-lock.json` | 新增 `sharp`；`engines.node >=24`；`server`、`start`、`server:backup`、`server:restore`、`test:photos` 指令 | 合併時若對方也改了依賴，重新 `npm install` 產生 lock |
| `.gitignore` | B 段追加 `.data/`、`*.db*`、`saunter-backup-*/` | 只是追加 |

沒有修改：`SceneCanvas.vue`、`islandScene.ts`、`src/scene/**`、GIS 資料、首頁架構。

第 2 輪（§15）新增：`server/db/migrations/002_user_data.sql`、`server/repositories/userData.mjs`、`server/services/userData.mjs`、`src/stores/travelState.ts`、`src/features/poiPhotos/PhotoAlbumDialog.vue`、`src/styles/poi-photo-memories.css`。第 2 輪修改：`src/services/storage.ts`（改為訪客分頁紀錄＋合併函式）、`src/stores/profile.ts`（依帳號切換）、`src/stores/auth.ts`、`src/services/api.ts`、`src/App.vue`（景點卡片、旅行冊）、`ProfileMenu.vue`、`ProfileSettings.vue`、`TripPicker.vue`（可選的 placeholder）、`src/main.ts`（匯入新樣式表）、`server/{app,config}.mjs`、`server/http/core.mjs`（PUT 路由）、`server/services/{images,photos}.mjs`。

## 4. 資料庫（SQLite，migration 001）

Migration 由 `server/db/database.mjs` 的 `migrate()` 在啟動時執行：依檔名順序套用 `migrations/NNN_name.sql`，每個檔案包在一個交易裡，並記錄到 `schema_migrations`。新增欄位或資料表時就加一個 `002_*.sql`，**不要改已發佈的 migration**。

| 資料表 | 主要欄位 | 說明 |
|---|---|---|
| `users` | `id`（UUID）、`username`（UNIQUE，不分大小寫）、`display_name`、`password_hash`、時間 | 不收 email |
| `sessions` | `token_hash`（PK）、`user_id`、`expires_at` | 只存 HMAC-SHA256(secret, token)，資料庫外洩也無法拿來冒用 session |
| `poi_photos` | `id`（UUID）、`poi_key`、`region_id`、`user_id`、`storage_key`、`thumb_storage_key`、`width`、`height`、`bytes`、`visibility`（CHECK public/private，預設 private）、`description`、`captured_on`、`created_at`、`updated_at`、`version` | 每張照片只有一列；`bytes` 是大圖加縮圖的實際位元組；`version` 每次修改加 1，用於圖片網址與 ETag |
| `photo_upload_log` | `user_id`、`created_at` | 每小時上傳次數；刪除照片不退還次數 |
| `storage_orphans` | `storage_key`、`reason`、`attempts` | 刪除失敗的檔案，由清理程序重試 |
| `poi_key_aliases` | `old_key`、`new_key`、`reason` | §2.2 |

索引：`(poi_key, visibility, created_at DESC, id DESC)` 給公開列表用，`(user_id, created_at DESC, id DESC)` 給個人列表用。

Migration 002（第 2 輪，§15）：

| 資料表 | 主要欄位 | 說明 |
|---|---|---|
| `user_travel_state` | `user_id`（PK）、`state_json`、`revision`、`updated_at` | 登入者的探索紀錄（足跡、拼圖、收藏、筆記、旅程），以一份 JSON 文件保存；伺服器不解讀內容。`revision` 用於多分頁的樂觀鎖 |
| `user_profiles` | `user_id`（PK）、`traveler_name`、`avatar_storage_key`、`avatar_version`、`updated_at` | 旅人名稱與頭貼（256×256 WebP，只有本人能讀取） |

## 5. 後端分層與擴充性

```
http（core／static）→ app.mjs 路由 → services（規則）→ repositories（SQL）
                                                      → storage（檔案）
config.mjs：唯一讀取環境變數的地方
```

- **換成 PostgreSQL**：改寫 `db/database.mjs`（連線、交易）、migration SQL，以及兩個 repository。services 和 routes 不用動。注意：SQLite 是同步 API，PostgreSQL 驅動是非同步的，repository 介面要改成 async，services 呼叫處要加 `await`。
- **換成 S3 相容儲存**：實作同樣五個方法（`put`、`open`、`remove`、`list`、`check`）。前端只拿到 `/api/photos/:id/image` 網址，從不知道實體路徑或 storage key。私人圖片仍然經過 API 檢查權限，不能直接給 bucket 網址；公開圖片日後可以改成短效 signed URL。
- **其他功能共用**：足跡、筆記、旅程上雲時，沿用 `auth` service、`requireUser`、CSRF 檢查與 migration 機制，為每個功能新增 repository 和 service 即可。本次**沒有**遷移或綁定任何既有的 localStorage 或 IndexedDB 資料（依使用者指示，跨裝置同步另行規劃）。

## 6. API 規格

共通規則：JSON 回應；錯誤格式為 `{"error":{"code","message"}}`（message 是繁體中文，可直接顯示）；登入中的分頁每個請求都帶 `X-Saunter-Account: <userId>`，與 session 不符時回 409 `account_changed`（防止過期分頁寫進另一個帳號，§15.3；這不是授權依據）；`POST`、`PUT`、`PATCH`、`DELETE` 必須帶 `X-Saunter-Request: 1`，且 `Origin` 必須同源或在允許清單中，否則回 403；`user_id` 一律取自 session，請求裡帶的 `userId`／`user_id` 都會被忽略。

| 方法 | 路徑 | 權限 | 請求 | 回應 |
|---|---|---|---|---|
| GET | `/api/health` | 公開 | — | `{status,database,storage,time}` |
| POST | `/api/auth/register` | 公開 | `{username,password,displayName?}` | 201 `{user}`＋Set-Cookie；409 帳號重複；400 格式錯誤；429 |
| POST | `/api/auth/login` | 公開 | `{username,password}` | 200 `{user}`＋Set-Cookie；401；429（含 `Retry-After`） |
| POST | `/api/auth/logout` | — | — | 200，刪除 session 並清除 Cookie |
| GET | `/api/auth/me` | — | — | `{user}`，訪客為 `null`；Cookie 無效時一併清除 |
| GET | `/api/pois/:poiKey/photos?cursor=&limit=` | 公開 | — | `{items,nextCursor}`，只含公開照片；預設 24 筆、最多 60 筆，keyset 分頁 |
| GET | `/api/pois/:poiKey/photos/mine` | 登入 | — | `{items}`，本人在該景點的全部照片 |
| POST | `/api/pois/:poiKey/photos` | 登入 | multipart：`file`、`visibility`（預設 private）、`description`、`capturedOn`（YYYY-MM-DD）、`regionId` | 201 `{photo}`；400／401／413／415／422／429 |
| GET | `/api/me/photos?cursor=&limit=` | 登入 | — | `{items,nextCursor,usage}`（旅行冊用） |
| GET | `/api/me/photo-usage` | 登入 | — | 已用容量、上限、本小時上傳數與各項限制 |
| PATCH | `/api/photos/:id` | 本人 | `{description?,capturedOn?,visibility?}` | 200 `{photo}`；不是本人或不存在都回 **404**（不透露照片是否存在） |
| DELETE | `/api/photos/:id` | 本人 | — | 204；不是本人回 404 |
| GET | `/api/photos/:id/image?size=thumb\|full&v=` | 公開照片任何人；私人照片僅本人 | — | `image/webp`；其他情況一律 404 |
| GET | `/api/me/travel-state` | 登入 | — | `{state,revision,updatedAt}`；尚未保存過時 `state:null, revision:0` |
| PUT | `/api/me/travel-state` | 登入 | `{state:object, revision}`（revision 是上次讀到的版本） | 200 `{revision,updatedAt}`；409 `state_conflict`（其他分頁先存了）；413 超過 512 KB；400 |
| GET | `/api/me/profile` | 登入 | — | `{travelerName,avatarUrl,updatedAt}` |
| PATCH | `/api/me/profile` | 登入 | `{travelerName}` | 同上；移除控制字元、最多 24 字 |
| PUT | `/api/me/avatar` | 登入 | multipart：`file` | 同上；重新編碼為 256×256 WebP、移除 EXIF；舊檔刪除；每小時 20 次 |
| DELETE | `/api/me/avatar` | 登入 | — | 同上，刪除檔案 |
| GET | `/api/me/avatar?v=` | 本人 | — | `image/webp`，`private, no-store`；沒有頭貼回 404。不能讀取其他帳號的頭貼 |

`/api/me/photos` 與 `/api/me/photo-usage` 的 usage 多了 `warnAtBytes`（上限 × `SAUNTER_PHOTO_QUOTA_WARN_PERCENT`，預設 90%），旅行冊只有用量達到這個值時才提示容量。

照片物件：`id, poiKey, regionId, ownerName, description, capturedOn, createdAt, width, height, thumbUrl, fullUrl, mine`。只有 `mine` 為 true 時才會有 `visibility, updatedAt, bytes`。回應中不包含 `user_id`。

## 7. 圖片處理與儲存

1. 先驗證登入，**才開始讀取上傳內容**：未登入的上傳不會被解析，也不會寫檔。
2. 讀取時就限制大小：單檔 15 MB 加 64 KB 表單欄位；超過時回 413，並讀完剩餘內容（最多 64 MB），讓瀏覽器確實收到錯誤訊息。
3. 用 magic bytes 判斷格式（JPEG／PNG／WebP），**不看副檔名和宣告的 MIME**，並且必須與 sharp 解析出的格式一致。GIF、SVG、HEIC、偽裝成圖片的 HTML 或文字一律拒絕（415）。
4. 先讀檔頭判斷像素：超過 4000 萬像素回 413 `too_many_pixels`；解碼時也設 `limitInputPixels`，防止解壓縮炸彈。
5. `rotate()` 依 EXIF 方向轉正，然後重新編碼為 WebP：大圖長邊最多 2048 px（品質 84），縮圖長邊最多 480 px（品質 76）。**所有 metadata 都不保留**，包含 EXIF、GPS、XMP、IPTC。原始上傳檔不保存。
6. 在交易裡**再次**檢查頻率與容量（避免並行上傳一起超額），接著寫入資料列與上傳紀錄。
7. 檔案以原子方式寫入（暫存檔加 rename）。storage key 是 `photos/<uuid>/full.webp`、`photos/<uuid>/thumb.webp`，放在 `SAUNTER_STORAGE_DIR`，**不在 Git 或 `public/` 裡**。
8. 失敗處理：任何一步失敗都刪除已寫入的檔案；刪除照片時先刪資料列再刪檔案，刪檔失敗就記入 `storage_orphans`。啟動時與每 6 小時執行清理：重試失敗的刪除、移除超過 1 小時仍沒有對應資料列的檔案、清理暫存檔、清除過期的 session 與舊上傳紀錄。
9. sharp 同時最多處理 2 張，`sharp.cache(false)`。

## 8. 公開與私人權限

| 層 | 做法 |
|---|---|
| 列表 | 公開列表的 SQL 固定帶 `visibility='public'`；個人列表的 SQL 固定帶 `user_id=<session 使用者>` |
| 單張照片 | `findVisible(id, viewer)`：`visibility='public' OR user_id=viewer`；修改與刪除用 `WHERE id=? AND user_id=?` |
| 圖片 | 每次請求都查資料庫。私人圖片回 `Cache-Control: private, no-store`，瀏覽器和代理都不會保存；公開圖片回 `public, no-cache` 加 ETag，每次都要回伺服器驗證。所以公開改私人後，**舊網址、新網址和條件請求都會立即變成 404**（T06 實測） |
| 不可猜測 | 照片 ID 是 UUID v4；不是本人一律回 404 |
| 帳號切換 | 前端 store 在使用者改變時中止所有請求、清空所有列表與相簿；私人圖片設了 no-store，瀏覽器不會留快取（U13 實測：登出後畫面上沒有私人圖片，用原網址請求回 404） |
| XSS | 描述只用 Vue 文字插值顯示（不用 `v-html`；`v-html` 只用在固定的圖示 SVG）。後端去除控制字元與雙向控制字元，並限制 500 字；圖片回應帶 `CSP: default-src 'none'; sandbox` |
| CSRF／CORS | 自訂標頭加上 Origin 檢查；預期由同一服務提供前端與 API，所以預設不開放任何跨來源存取 |
| 帳號 | scrypt（N=2^15, r=8, p=1, 32-byte salt）；帳號不存在時也做同樣的雜湊計算，避免以回應時間判斷帳號是否存在；同一帳號 15 分鐘內失敗 10 次、同一 IP 失敗 30 次就鎖定；同一 IP 每小時最多註冊 10 次；session 30 天到期，登出立即失效 |

## 9. 測試結果（2026-12-19 實際執行）

### 9.1 自動化測試

| 測試 | 指令 | 結果 |
|---|---|---|
| 後端 API（兩個帳號加訪客，實際 HTTP 請求） | `node scripts/poi-photos/test-api.mjs` | 第 1 輪 41/41；**第 2 輪 52/52 通過**（`artifacts/poi-photos/test-api.json`） |
| 正式模式（dist 加 API 同源、反向代理標頭） | `node scripts/poi-photos/test-production.mjs` | **6/6 通過** |
| 瀏覽器 UI（CDP 實際點擊、輸入、選檔） | `node scripts/poi-photos/qa-ui.mjs` | 第 1 輪 17/17；**第 2 輪 23/23 通過**；截圖在 `artifacts/poi-photos/qa/` |
| 型別檢查 | `npx vue-tsc --noEmit -p scripts/phase04a/tsconfig.json` | 9 個錯誤，與未含本功能的 worktree **完全相同**（只差路徑字串），**沒有新增** |
| `npm run build` | | 成功（既有的 chunk 超過 500 KB 警告） |
| `npm run scene:check` | | 11 scenes |
| Asset Gate／Override／validate | `scripts/phase04/*` | 92/92、12、83 筆 0 blocked |

### 9.2 驗收標準對照

| 編號 | 情境 | 驗證方式 | 結果 |
|---|---|---|---|
| T01 | A 上傳公開照片，A、B、訪客都看得到 | API T01、UI U06 | PASS |
| T02 | A 上傳私人照片，只有 A 看得到 | API T02 | PASS |
| T03 | B 直接請求 A 的私人照片 API | API T03（列表、mine、/me、PATCH 探測） | PASS |
| T04 | B 嘗試取得 A 的私人原圖或縮圖 | API T04（B 與訪客，thumb 與 full 都是 404） | PASS |
| T05 | 私人改公開，B 看得到 | API T05、UI U14 | PASS |
| T06 | 公開改私人，B 無法取得 | API T06（舊網址、新網址、If-None-Match 都是 404）、UI U08 | PASS |
| T07 | B 編輯 A 的照片 | API T07 | PASS |
| T08 | B 刪除 A 的照片 | API T08 | PASS |
| T09 | A 刪除自己的照片 | API T09（列表、檔案、資料夾、圖片 404）、UI U09 | PASS |
| T10 | 不支援的檔案 | API T10（文字、GIF、SVG、HTML 偽裝 PNG、截斷 JPEG）、UI U05 | PASS |
| T11 | 超過限制 | API T11（超過 15 MB、8000×5001、4000×3000 存成 2048×1536） | PASS |
| T12 | 重新整理或重新登入 | API T12（重啟後端）、UI U11（重新整理頁面） | PASS |
| T13 | 離開景點後重新進入 | API T13、UI U10 | PASS |
| T14 | 不同景點不會錯誤關聯 | API T14 | PASS |
| T15 | 景點沒有照片時的空狀態 | API T15、UI U02 | PASS |
| T16 | 未登入上傳要求登入 | API T16（401，未寫入任何檔案）、UI U03 | PASS |
| T17 | 未登入瀏覽公開照片 | API T17 | PASS |
| T18 | 開關照片介面不影響角色操作與探索 | UI U15；步行模式實測：開介面前按 W 移動 0.48、介面開啟時移動 0（場景暫停）、關閉後移動 0.11 | PASS（關閉後位移較小，推測是碰撞或面向牆面，但確實可以移動） |
| T19 | 同一景點重新載入或從不同區塊進入 | API T19（tileId／名稱改變鍵不變；alias 後新舊鍵回傳相同結果）、UI U12（從旅行冊進入） | PASS |
| T20 | GPS EXIF 不外洩 | API T20（輸入含 GPS 與 orientation=6；儲存檔與回應檔都沒有 EXIF／XMP／IPTC，方向已轉正） | PASS |

補充項目：帳號註冊、登入、登出、session 失效（A01–A09）、CSRF（A08）、CORS（A11）、正式模式 Cookie 與 HSTS（A12）、登入頻率（A10）、上傳頻率（Q02）、容量上限與統計（Q01、Q03）、偽造 userId（S01）、XSS 與輸入驗證（S02）、分頁（S03）、非法鍵與路徑（S04）、孤立檔（S05）、備份還原（B01）、本機資料不受影響（U16）、窄螢幕（U17），**全部通過**。

### 9.3 既有功能回歸（A/B 比較）

在同一台機器、同一個 headless Chrome（軟體渲染）下，分別測試 `origin/develop`（暫時 worktree）與本功能分支：

| 測試 | baseline（develop） | 本功能 | 結論 |
|---|---|---|---|
| Phase 04A UI QA（27 項） | 第 1 輪 20/27、第 2 輪 20/27 | 第 1 輪 21/27、第 2 輪 21/27 | 本功能的失敗項目（search-multiple、sources-toggle、postcard-accordion、loading-layer、repeated-entry-exit、touch-tablet）**都在 baseline 也失敗過**；baseline 每輪失敗的項目不同，屬於環境不穩定，**沒有新增失敗** |
| 03E-4C 回歸 | globe、11 圖幅、13 次轉場、VRM、步行、礁岸港口、資源、無洩漏全部通過 | 相同 | 相同；兩邊的 console 訊息也相同（Vue feature flag 警告是既有的；KHR 擴充警告來自軟體渲染） |

紀錄在 `artifacts/poi-photos/regression/`。這兩套既有測試在這個環境下本來就無法全部通過，所以本次只能證明「沒有變差」，**不能**證明那些項目本身正常。

### 9.4 沒有驗證或無法驗證

- `docker build`／`docker run`：本機沒有 Docker，**未執行**。
- Linux 實機執行：**未執行**。
- 真實手機觸控操作：只做了 390×844 的模擬。
- 真實相機照片（HEIC 轉檔、各家相機的 EXIF 變體）：只用 sharp 產生的測試圖。

## 10. UI 與操作流程

- **景點卡片**（第 2 輪重新排版，§15.4）：「加入旅程」是一行（標題＋選單）；「旅行照片」標題列右側是兩個小頁籤「旅人的視角」「我的旅行記憶」和圓形「＋」；照片是固定高度的單排拍立得縮圖，可用 ‹ › 或橫向滑動切換，最後一格「全部 N 張」開啟完整相簿。我的照片右下角用鎖頭或地球圖示標示公開權限。「旅行筆記」預設是一行預覽，點一下才展開編輯（取消／保存筆記）。
- **空狀態**：「這裡還沒有旅人留下的照片／成為第一位留下這片風景的人吧。」訪客切到「我的旅行記憶」時顯示登入引導。
- **上傳**：拖放或選擇檔案 → 拍立得風格預覽 → 拍攝日期與描述（選填，500 字計數）→「私人：只留給自己的回憶」（預設）或「公開：與其他旅人分享這片風景」→ 上傳進度 → 成功畫面「已經把這片風景留在〇〇了」。表單會提醒「上傳時會移除照片中的拍攝地點等資訊」；選擇公開時也會顯示將出現的旅人名稱。
- **放大瀏覽**：這時才載入大圖；可用 ←／→ 切換、Esc 關閉、Tab 只在對話框內循環。本人的照片可以編輯、切換公開／私人，刪除時要再確認一次（「保留／刪除照片」）。
- **帳號**：從個人選單的「登入／註冊」，或在需要登入的動作時跳出。重用個人設定對話框的樣式，並說明「目前不支援找回密碼」。選單登出項目只寫「登出」。
- **旅行冊**：新增「旅行照片」頁籤，用與「拾起的風景」「我的旅程」相同的地區摺疊列（＋／－），展開後每個景點是一列，可再展開縮圖；只顯示照片數量，接近容量上限才提示；按 ↗ 回到該景點的卡片。所有頁籤都移除了標題下的頭像列與底部 footer。
- **效能**：只有打開景點卡片時才請求照片（U02 實測：開卡前沒有任何照片 API 請求）；列表只載縮圖（`loading="lazy"`）；大圖要點開才載入（U06、U07 實測）；60 秒內重開同一景點使用快取；關閉卡片時用 AbortController 取消請求；預覽用的 ObjectURL 在關閉時釋放；最多快取 24 個景點的列表。

## 11. 已知限制與上線前待辦

1. **角色模型阻礙公開部署**：`traveler.vrm` 不可散布，實測缺少時無法進入任何街區（[deployment.md](deployment.md) §9）。這不屬於本功能範圍，需要 U-02 決定或由 Codex 處理。
2. **檢舉與審核**：還沒做。公開照片可能出現不當內容、侵權或他人肖像。上線前至少需要：檢舉按鈕與管理員下架工具、使用條款與隱私權政策、違法內容處理流程、肖像權提醒。
3. **沒有密碼找回與帳號刪除**：依 U-13 決定。上線前建議加上「刪除帳號（連同照片）」，以符合個資保護要求。
4. **單一實例**：頻率限制存在記憶體中，重啟會歸零（每小時上傳數存在資料庫，不受影響）。
5. **公開圖片的中介快取**：已設 `no-cache`。若前面加了會忽略 `no-cache` 的 CDN，改私人後可能還有短暫殘留，需要設定 CDN 不快取 `/api/*`。
6. **旅行冊頁籤**：390 px 寬實測沒有溢出；更窄的螢幕（例如 320 px）未測。
7. **地區名稱**：`regions.ts` 只是顯示名稱對照表（目前只有 `liu-qiu` → 小琉球），找不到時顯示 regionId。之後 RegionProfile 有顯示名稱時應改為讀取那裡。旅行冊目前只依地區與景點分組，還沒有「國家」層級，因為 POI 資料沒有國家欄位。
8. **HEIC**：不支援，前端會提示先轉成 JPEG。
9. **時區**：拍攝日期是使用者輸入的日期，伺服器允許比 UTC 多 36 小時，以容納 UTC+14 的地區。
10. **舊的裝置資料不再顯示**（第 2 輪）：訪客改用分頁紀錄，第 1 輪以前存在 localStorage `saunter.v1`、`saunter.profile.v1` 與 IndexedDB `saunter-profile` 的資料**不讀取、不匯入、不主動刪除**。使用者已決定採方案 B（§15.5），不提供匯入。
11. **帳號紀錄載入期間的操作**：登入後到帳號紀錄載入完成前（通常不到 1 秒），畫面是空白紀錄，這段期間的變更不會保存；載入失敗時不會寫回伺服器（避免空白紀錄覆蓋），每 8 秒重試。
12. **多分頁合併**：同一帳號兩個分頁同時修改時，以三方合併處理（進度取聯集，收藏、筆記、旅程保留雙方的新增、修改與刪除）；兩邊同時改**同一則**筆記時以後存的分頁為準。

## 12. 與其他開發的衝突

- 本分支只動 §3 列出的檔案。目前所有進行中的分支都沒有修改這些檔案，**預期合併時不會衝突**。
- 可能的衝突點：(1) `package.json`／`package-lock.json`：如果其他分支也新增依賴，以合併後的 `package.json` 為準，重新 `npm install`；(2) `docs/TASK_BOARD.md`、`docs/HANDOFF.md`：只是新增列，照慣例合併；(3) `App.vue`：如果日後 Codex 或其他人重構景點卡片或旅行冊，要保留 `<PoiPhotoMemories>`、旅行冊頁籤，以及 `poi-paused` 的 `!!auth.dialog`。
- **新的執行需求**：合併後，`npm run dev` 若沒有同時啟動 `npm run server`，前端仍然可以正常使用（訪客模式；`auth.online=false`），只是照片區塊會顯示載入錯誤。所以其他開發者不需要後端也能繼續開發場景。（已實測：停止後端後，`auth.online=false`、景點卡片正常、照片區塊顯示「伺服器暫時無法使用」與重試按鈕，console 沒有錯誤；截圖 `artifacts/poi-photos/qa/13-no-backend.jpg`）

## 13. 合併與整合建議

1. ~~使用者先在本機試用~~：人工驗收已通過。
2. ~~合併至 develop~~：已完成（§16，直接 `--no-ff` 合併，未經 PR）。仍建議 Codex 審查 `App.vue` 的 3 處插入點，以及 `poi-paused` 的改動對角色控制的影響。
3. ~~合併後在 `AI_COLLABORATION.md` 的模組所有權表加入~~（已加入） `server/**`（Claude）與 `src/features/**`（Claude）。
4. 部署前先處理 §11 第 1–3 項，再依 [deployment.md](deployment.md) 選擇平台。
5. 第 2 輪已讓足跡、拼圖、收藏、筆記、旅程與頭貼跟著帳號（§15）。舊的裝置資料依使用者決定（方案 B）不遷移。

## 14. 本機啟動與測試

```bash
cd c:\dev\saunter-worktrees\claude-poi-photos
npm ci
npm run server                      # 後端 http://127.0.0.1:5191，資料存在 .data/（已 gitignore）
npx vite --host 127.0.0.1 --port 5190 --strictPort   # 另開終端；/api 會 proxy 到 5191
# 打開 http://127.0.0.1:5190/ → 右上角頭像 →「登入／註冊」→ 進入小琉球並點任一景點 →「留下一張旅行記憶」
```

- 測試：`npm run test:photos`（API）；`npm run build && node scripts/poi-photos/test-production.mjs`（正式模式）；UI 測試需要 Vite（預設 5192）與 Chrome CDP（預設 9312），參數見 `scripts/poi-photos/qa-ui.mjs` 開頭。
- 想用兩個帳號測試：用一般視窗和無痕視窗各登入一個帳號。
- 清除本機測試資料：停止後端，再刪除 `.data/`。

## 15. 第 2 輪：人工驗收後修正（2026-12-19）

### 15.1 帳號與訪客資料隔離

| 資料 | 訪客 | 登入者 | 登出後 |
|---|---|---|---|
| 探索足跡、拼圖進度、上次造訪、收藏、筆記、旅程 | 這個分頁的 `sessionStorage`（`saunter.guest.state.v1`）：重新整理保留，關閉分頁就消失，不送到任何地方 | 伺服器 `user_travel_state`，換裝置或重新登入都能恢復 | 畫面改回這個分頁的訪客紀錄（登入前的訪客內容），不會顯示帳號的紀錄 |
| 旅人名稱、頭貼 | `sessionStorage`（`saunter.guest.profile.v1`，頭貼是 256 px 的 data URL） | 伺服器 `user_profiles`＋儲存層 `avatars/` | 同上；帳號頭貼的 ObjectURL 會被釋放 |
| 旅行照片 | （照片只屬於帳號） | 伺服器（第 1 輪） | 清除畫面與記憶體中的私人照片（第 1 輪） |

- 實作：`src/stores/travelState.ts` 依 `auth` 狀態切換範圍（pending／guest／userId），整份紀錄直接替換，**不會把一個範圍的資料寫進另一個範圍**。登入時不會自動把訪客紀錄併入帳號；登出前會先把尚未保存的變更送出（`auth.onBeforeLogout`）。帳號紀錄在變更後 0.7 秒保存，分頁隱藏或關閉時也會送出。
- 帳號尚未確認時（pending）顯示空白紀錄且不保存，所以重新整理時不會先閃過訪客資料。
- 舊的裝置資料沒有讀取、沒有修改、也沒有刪除（UI 測試 G02、U16 實際比對）。

### 15.2 多分頁

同一帳號在兩個分頁修改時，`PUT` 帶上次讀到的 `revision`；版本不符回 409 `state_conflict`，分頁重新讀取後做三方合併（§11 第 12 項）再保存。

### 15.3 過期分頁防護

同一個瀏覽器的分頁共用 Cookie。分頁 1 顯示 B 時，若分頁 2 改登入 A，分頁 1 之後的保存原本會寫進 **A 的紀錄**。現在每個請求都帶 `X-Saunter-Account`，與 session 不符時伺服器回 409 `account_changed` 且不寫入，分頁隨即重新確認登入狀態並切換成目前的帳號；分頁回到前景時也會重新確認（至少間隔 5 秒）。這個標頭只用來擋過期分頁，擁有者一律以 session 為準（API D10、UI L03）。

### 15.4 介面

- 景點卡片（3D 街區浮動卡片）：上緣固定在頂欄下方 104 px 以內，不會再貼住視窗頂端。1440×900 時，有 7 張照片的卡片高 **489 px**（修正前沒有照片也要 685 px）；1280×720 時 466 px，展開筆記編輯是 557 px，都在視窗內且沒有捲軸。只有更矮的視窗才會出現捲軸。
- 側邊卡片（地球、島嶼）：頁首圖片由 230 px 改為 180 px，在 1440×900 與 1280×720 都不需要捲動。
- 截圖：`artifacts/poi-photos/round2/`（`before-grid-1440x900.jpg` 是修正前）與 `artifacts/poi-photos/qa/13`–`17`。
- 新樣式都放在 `src/styles/poi-photo-memories.css`，沒有改 `ui-refinement.css`，降低與其他分支的衝突。

### 15.5 舊裝置資料的處理方案（已決策：方案 B，2026-12-19）

**決策**：使用者選擇**方案 B**。Saunter 尚未正式上線，既有瀏覽器資料主要是開發測試紀錄，不需要遷移機制。維持現有的訪客／帳號資料隔離；舊資料不讀取、不匯入、不主動刪除。以下保留當時的方案比較作為紀錄。

要求是「不得擅自清除或綁定既有本機資料，若涉及大規模遷移，先提出方案」。所以本輪只讓舊資料原封不動。可選方案：

| 方案 | 做法 | 優點 | 代價 |
|---|---|---|---|
| A（建議） | 登入後，若這台裝置有舊的 `saunter.v1` 資料，在旅行冊顯示一次性提示「把這台裝置上的舊紀錄加入帳號？」，使用者按下才以 `mergeStates` 合併到帳號（進度取聯集、收藏與筆記保留雙方）；舊資料仍不刪除，另提供「不再提示」 | 使用者主動選擇、不會遺失、可重複使用現有合併邏輯 | 需要多一個提示元件與測試；同一台電腦有多個帳號時，要避免把別人的舊紀錄併入（提示會寫明來源與內容數量） |
| B | 不提供匯入，舊資料留在瀏覽器直到使用者清除 | 最單純 | 早期使用者會看到紀錄「不見了」 |
| C | 提供匯出成檔案，再由使用者匯入 | 可跨裝置 | 操作步驟多 |

### 15.6 第 2 輪測試結果（實際執行）

| 測試 | 結果 |
|---|---|
| API（`test-api.mjs`） | **52/52**。新增 D01–D10（訪客 401、帳號隔離、偽造 userId 無效、409 版本衝突、大小與格式驗證、CSRF、旅人名稱、頭貼重新編碼與 EXIF 移除與僅本人可讀、更換與移除會刪檔、登出後 Cookie 失效、過期分頁防護）、Q04（容量提示門檻）；T12 擴充為重啟後探索紀錄、名稱、頭貼仍在 |
| 瀏覽器 UI（`qa-ui.mjs`） | **23/23**。新增 G01（訪客不讀舊資料；上次造訪存在分頁、重新整理保留）、G02（新分頁不保留；舊 localStorage 未改動）、L01（登入後紀錄存帳號、不帶入訪客紀錄、重新整理恢復）、L02（新分頁重新登入恢復收藏、上次造訪、名稱）、L03（過期分頁）、C01（卡片不超出視窗且無捲軸、＋圖示、單排縮圖可橫向切換、完整相簿、筆記收合與保存）；U12 改為驗證旅行冊無頭像列與頁尾、只顯示照片數量、摺疊列與「拾起的風景」字體、大小、間距、分隔線相同；U13 驗證登出後不顯示帳號紀錄與名稱；U14 驗證 B 看不到 A 的紀錄、名稱與頭貼；選單登出文字驗證為「登出」 |
| 正式模式（`test-production.mjs`） | **6/6** |
| 型別檢查 | 9 個錯誤，與基準相同，沒有新增 |
| `npm run build` | 成功（既有 chunk 大小警告） |
| Phase 04A UI QA（27 項） | **26/27**；唯一失敗 `search-multiple-results-list` 在 develop baseline 也失敗（§9.3）。3 個 console 錯誤來自該測試自己的「斷線載入失敗」情境 |
| 03E-4C 回歸 | 所有檢查為 true |
| scene:check／Asset Gate／Override／validate | 11 scenes／92/92／12／83 筆 0 blocked |
| L03 的觸發路徑 | 最後一輪是「分頁回到前景時重新確認」先生效；前一輪是 409 路徑先生效（兩者都通過）。409 路徑另由 API D10 固定驗證 |

沒有驗證：Docker 建置、Linux 實機、真實手機（與第 1 輪相同）；Phase 04A 測試腳本的 localStorage seed 對訪客不再生效，該腳本本輪仍為 26/27，未修改。

## 16. 合併至 develop（2026-12-19）

- 使用者完成最後一次人工驗收後，`claude/poi-photo-memories` 以 `--no-ff` 合併到 `develop`：**merge commit c7203a5**（parent：develop 77aee76 與功能分支 dbeceb4）。develop 這段期間沒有新提交，沒有衝突，合併結果的程式與功能分支完全相同。**沒有合併到 main。**
- 合併前檢查：Codex worktree（`codex/phase04d-2`）有 3 個未提交的腳本修改，沒有碰；其他分支（`origin/codex/phase04d-2`、`codex/phase04d-0`、`claude/phase04d-2-u12-review`）都沒有修改本功能的檔案。主目錄的本機 develop 沒有動。

### 16.1 合併後測試（在 c7203a5 上實際執行）

| 項目 | 結果 |
|---|---|
| `npm run build` | 成功 |
| vue-tsc（`scripts/phase04a/tsconfig.json`） | 9 個錯誤，與基準相同 |
| `npm run scene:check` | 11 scenes |
| Asset Gate／overrides／validate | 92/92、12、83 筆 0 blocked |
| `scripts/poi-photos/test-api.mjs` | 52/52 |
| `scripts/poi-photos/test-production.mjs` | 6/6 |
| `scripts/poi-photos/qa-ui.mjs`（Vite 5196、API 5197、CDP 9312） | 23/23 |
| `scripts/phase04a/qa-ui.mjs` | 26/27，失敗的 `search-multiple-results-list` 在 develop 原本就失敗 |
| `scripts/phase04a/regress-phase03e4c.mjs` | globe、11 tiles、13 transitions、VRM、overviewAndWalk、reefAndPort、resourcePass 全部 true；errors 只有 Vue feature-flag 既有警告 |

未驗證（與前幾輪相同）：Docker 實際建置、Linux 實機、真實手機與相機照片（含 HEIC）。

### 16.2 保留的待辦

1. Docker 實際建置與 Linux 實機驗證（[deployment.md](deployment.md)）。
2. `traveler.vrm` 授權：不可散布，公開部署時缺少它就無法進入街區（U-02，§11 第 1 項）。
3. 正式上線前：公開照片的檢舉與審核、使用條款與隱私權政策、帳號刪除（連同照片）、密碼找回（§11 第 2、3 項）。
