# Saunter 部署指南

- 建立：2026-12-19（F-PHOTO，`claude/poi-photo-memories`）
- 對象：要把 Saunter 部署成公開網站的開發者
- 狀態：**已具備部署條件，尚未實際部署**。本機沒有 Docker，`Dockerfile` 只做了靜態檢查與等效的正式模式測試，容器建置未實測（§8）。

---

## 1. 架構

```
瀏覽器 ──HTTPS──> 平台／反向代理（TLS 終結）──HTTP──> Node 24 單一服務（PORT）
                                                     ├─ /        dist/（Vite 建置的前端）
                                                     ├─ /api/*   帳號、照片 API
                                                     └─ /data    持久化磁碟：saunter.db＋storage/photos/
```

- 前端與 API **同源**：不需要 CORS，Cookie 是第一方 Cookie，前端用相對路徑 `/api`，沒有寫死任何網址。
- **只能跑單一實例**：SQLite 檔案與本機圖片存在同一顆磁碟上，多實例會造成資料不一致；登入與上傳的頻率限制也存在記憶體中。需要水平擴充時，要先改用 PostgreSQL 與 S3 相容儲存（程式已預留替換點，見 `docs/feature-poi-photo-memories.md` §5）。
- 平台要能提供：Docker 或 Node 24 執行環境、一顆會在重新部署後保留的磁碟（volume）、HTTPS。

## 2. 指令

| 用途 | 指令 |
|---|---|
| 安裝 | `npm ci` |
| 前端正式建置 | `npm run build`（輸出 `dist/`） |
| 正式啟動 | `NODE_ENV=production SAUNTER_SESSION_SECRET=... npm start` |
| 用 .env 啟動 | `node --env-file=.env server/index.mjs` |
| 健康檢查 | `GET /api/health` → `{"status":"ok","database":"ok","storage":"ok"}` |
| 備份 | `npm run server:backup -- /backups`（服務執行中也可以） |
| 還原 | 先停止服務，再 `npm run server:restore -- /backups/saunter-backup-<時間> --yes` |
| POI 鍵遷移 | `node server/scripts/poi-alias.mjs <舊鍵> <新鍵> "<原因>"` |

## 3. 環境變數

完整清單與預設值見 `.env.example`；程式只在 `server/config.mjs` 讀取環境變數。

| 變數 | 正式環境建議 | 說明 |
|---|---|---|
| `NODE_ENV` | `production` | 開啟 Secure Cookie、HSTS、靜態檔服務、信任代理 |
| `PORT`／`HOST` | 平台指定／`0.0.0.0` | |
| `SAUNTER_SESSION_SECRET` | 48 bytes 以上隨機字串 | **必填**，少於 32 字元時正式模式會拒絕啟動；更換後所有人需重新登入 |
| `SAUNTER_DATA_DIR` | `/data`（掛載點） | 資料庫在 `/data/saunter.db`，照片在 `/data/storage/` |
| `SAUNTER_DB_PATH`、`SAUNTER_STORAGE_DIR` | 選填 | 想把兩者分開放時使用 |
| `SAUNTER_TRUST_PROXY` | `true` | 平台在前面做 TLS 終結時必須開啟，才能取得正確的用戶端 IP 與 https 來源 |
| `SAUNTER_ALLOWED_ORIGINS` | 留空 | 只有前端放在不同網域時才需要（不建議，見 §6） |
| 照片與登入限制 | 預設值 | 見 `.env.example` |

## 4. Docker

```bash
docker build -t saunter .
docker run -d --name saunter -p 8080:8080 \
  -e SAUNTER_SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")" \
  -v saunter-data:/data saunter
curl http://localhost:8080/api/health
```

- 兩階段建置：`build` 階段 `npm ci` 加 `npm run build`；`runtime` 階段只安裝正式依賴，以非 root 的 `node` 使用者執行。映像內建 `HEALTHCHECK`。
- `/data` 是 `VOLUME`。**沒有掛載持久化磁碟時，每次重新部署資料都會消失。**
- `.dockerignore` 排除 `artifacts/`（261 MB）、文件、`.env`、資料庫，以及 **`.gitignore` §D 的受限檔案（`traveler.vrm` 等）**，避免從本機目錄建置時把不可散布的檔案帶進公開映像。
- `sharp` 在 Linux x64／arm64（glibc）有預編譯檔；基底映像用 `node:24-bookworm-slim`（glibc）。改用 Alpine（musl）時要重新安裝依賴。

## 5. 平台評估

價格與限制是 2026-12-19 的查詢結果，**實際部署前請到各平台官網再確認一次**。

| 方案 | 持久化磁碟 | 估計費用 | 優點 | 限制與注意事項 |
|---|---|---|---|---|
| **Render** | 只有付費服務能掛 Persistent Disk；免費方案不能掛磁碟，閒置也會休眠 | 付費 web service 加上磁碟費用（第三方資料：約 US$0.25／GB／月） | 支援 Docker、自動 HTTPS、介面簡單 | 掛了磁碟就不能零停機部署，也不能多實例（符合本專案的單一實例設計）。**免費方案無法使用**：資料會在重新部署後消失 |
| **Railway** | Volume：Hobby 預設 5 GB，可線上擴充 | Hobby US$5／月（含 US$5 用量）；Volume 約 US$0.15／GB／月 | 支援 Docker、設定少、自動 HTTPS | 用量計費，流量大時費用會增加；Volume 只能掛在一個服務上 |
| **Fly.io** | Volume 1–500 GB，依佈建容量計費，無法縮小 | Volume 約 US$0.15／GB／月；Machine 依秒計費 | 可選亞洲區域（例如東京），對台灣延遲較低 | Volume 綁定單一 Machine 與區域；需要綁信用卡；官網有「2026 Pricing Update（2026-10-01 生效）」頁面，內容未完整確認 |
| **VPS**（自管 Linux 主機） | 主機本身的磁碟 | 依廠商而定 | 完全掌控、流量通常較便宜、適合 130 MB 靜態資源 | 要自己處理 nginx／Caddy、HTTPS 憑證、系統更新、防火牆與備份 |

**建議**：課程展示與初期上線用 **Railway** 或 **Render 付費方案加磁碟**，最省事；在意亞洲延遲用 Fly.io 東京區；有維運能力再考慮 VPS。無論哪一種都必須：(1) 掛載 `/data` volume；(2) 設定 `SAUNTER_SESSION_SECRET`；(3) 定期把 `npm run server:backup` 的輸出複製到磁碟以外的地方。

### 5.1 反向代理（VPS）範例

```nginx
server {
  listen 443 ssl http2;
  server_name saunter.example;
  client_max_body_size 16m;            # 照片上限 15 MB 加表單欄位
  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 120s;
  }
}
```

Caddy 只要 `saunter.example { reverse_proxy 127.0.0.1:8080 }` 加上 `request_body { max_size 16MB }`。

## 6. HTTPS、Cookie、CORS

- 正式模式的 Cookie 名稱是 `__Host-saunter_sid`，屬性為 `HttpOnly; Secure; SameSite=Lax; Path=/`。所以網站**必須以 HTTPS 提供**，瀏覽器才會送出這個 Cookie。
- 所有寫入請求都需要 `X-Saunter-Request: 1` 標頭，而且 `Origin` 必須與網站同源（或列在 `SAUNTER_ALLOWED_ORIGINS`）。
- 正式模式會加上 HSTS（180 天）、`nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy`。
- 前端與 API 分開部署（例如前端放在靜態託管）時：設定 `VITE_API_BASE` 後重新建置前端、在 `SAUNTER_ALLOWED_ORIGINS` 列出前端網域，並設定 `SAUNTER_COOKIE_SAMESITE=None`。這樣會變成第三方 Cookie，部分瀏覽器會擋，**不建議**。

## 7. 備份與還原

- `backup.mjs`：先用 `VACUUM INTO` 取得資料庫的一致快照，再複製 `storage/`，最後寫入 `manifest.json`（檔案數與大小）。服務執行中也可以備份。快照之後才上傳的檔案會變成多餘檔案，還原後由孤立檔清理移除。
- `restore.mjs`：**先停止服務**。目前的資料會被搬到 `before-restore-<時間>/` 保留，不會刪除，然後才複製備份進來。
- 建議每日備份，並複製到另一個地方（另一顆 volume、物件儲存或本機）。平台的 volume 快照（Fly snapshots、Railway backups）可以當作第二層保護。
- 測試結果：`scripts/poi-photos/test-api.mjs` B01 實際備份、還原到新目錄，再以新服務登入並取得圖片，通過。

## 8. 驗證狀態

| 項目 | 結果 |
|---|---|
| 正式模式（同源提供 `dist`、gzip、快取標頭、SPA fallback、路徑穿越防護、代理標頭、Secure Cookie、重新啟動後資料仍在） | `scripts/poi-photos/test-production.mjs` **6/6 通過** |
| 正式模式缺少 `SAUNTER_SESSION_SECRET` 時拒絕啟動 | `test-api.mjs` A12 通過 |
| `docker build`／`docker run` | **未執行**：本機沒有安裝 Docker。Dockerfile 的指令與 `test-production.mjs` 測試的啟動方式相同，但容器本身未實測 |
| Linux 相容 | 程式只用 `node:path` 組路徑，沒有 Windows 專屬路徑；`sharp` 有 Linux 預編譯檔。**未在 Linux 實機執行** |

## 9. 大型資源的部署評估

實測（2026-12-19）：

| 項目 | 數值 |
|---|---|
| `dist/` 總大小 | 113 MB（不含受限的 VRM）；`public/` 125 MB（含本機 VRM 副本） |
| 主程式 `index-*.js` | 2.88 MB，gzip 後 0.85 MB（建置警告：單一 chunk 超過 500 KB） |
| 首頁初次載入（正式模式、停用快取） | **4.8 MB／21 個請求** |
| 進入一個街區（港口圖幅）額外下載 | **約 52.7 MB／193 個請求**，其中 `traveler.vrm` 16.4 MB，其他主要是 GLB 模型與材質圖（每個 1–2 MB） |

風險與建議（**本次不修改場景系統**，只提供給後續規劃）：

1. **角色模型阻礙部署（最重要）**：`traveler.vrm` 的授權不允許散布（U-02），已被 `.gitignore` 與 `.dockerignore` 排除。**實測：缺少這個檔案時，進入任何街區都會在第 4 階段失敗**（「旅人角色載入失敗：…404」，截圖 `artifacts/poi-photos/regression/no-vrm-walk.jpg`），放回後正常（stage 6 ready；該截圖含受限角色，所以沒有提交）。公開部署前必須取得授權、換成可散布的角色，或讓場景在角色載入失敗時有替代方案（場景與角色屬 Codex 範圍）。
2. **流量**：每位訪客進入一個街區約 50 MB。以 1,000 人次估算約 50 GB 流量；PaaS 若按流量計費要先估算。建議把 `dist/assets` 放到 CDN，或在平台前加 Cloudflare 之類的快取。
3. **快取**：Vite 輸出（`assets/<名稱>-<8 碼雜湊>`）給一年的 immutable 快取；`public/` 複製來的檔案沒有雜湊，只給 1 小時快取，因為它們更新後名稱不變。日後若讓這些資產檔名帶雜湊，就能大幅減少重複下載。
4. **壓縮**：Node 服務對 JS／CSS／JSON／SVG／glTF 做 gzip（記憶體快取上限 96 MB）；圖片與 GLB 本身已壓縮，不再處理。前面有 CDN 時可改由 CDN 壓縮。
5. **記憶體**：`sharp` 處理照片時，每張最多 4000 萬像素，同時最多處理 2 張。建議 512 MB 以上記憶體；256 MB 的方案可能在上傳大圖時因記憶體不足（OOM）而被終止。
6. **磁碟**：每人照片上限 500 MB。磁碟容量要依使用者數規劃（例如 100 位重度使用者最多 50 GB），並監控磁碟使用量。
