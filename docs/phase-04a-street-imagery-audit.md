# Phase 04A-2：合法街景影像與地理資料稽核

查詢日期：**2026-12-16**（台灣時間）。查詢程式：`experiments/phase04a/coverage/query-coverage.mjs`（獨立原型，不進正式建置）。
原始結果：`artifacts/phase04a/feasibility/imagery-coverage-2026-12-16.json`、`aerial-and-commons-checks-2026-12-16.json`、`temple-osm-context.json`。
證據標記：**【實測】** 實際 API 查詢；**【官方】** 官方條款頁面於 2026-12-16 讀取；**【推估】**；**【未驗證】**。

本次**沒有**使用或擷取 Google Street View／Google Maps 影像，往後也不會用它當重建素材或拿截圖繞過授權。NLSC 正射圖磚只在暫存資料夾開過一次，用來確認覆蓋與解析度，沒有存進專案。

## 1. 查詢點

| ID | 名稱 | 緯度 | 經度 | 所在圖幅 |
| --- | --- | --- | --- | --- |
| temple | 城隍廟（OSM `way 727901180`「玉勅鳳邑琉球城隍廟」、`node 7262704177`） | 22.35146 | 120.38476 | E186000-N2472000 |
| baishawei-ferry | 白沙尾渡船碼頭 | 22.352728 | 120.384307 | E186000-N2472000 |
| sanmin-road | 三民路（既有街景切片段中點） | 22.350078 | 120.385613 | E186000-N2472000 |
| zhongzheng-blocks | 中正街廓（中正路段） | 22.34001 | 120.370823 | E185000-N2471000 |
| sunset-cape | 落日海岬（落日亭） | 22.324806 | 120.353406 | E183000-N2469000 |
| houshi-reef | 厚石裙礁 | 22.325272 | 120.36598 | E184000-N2469000 |

座標由專案 TWD97 資料反投影求得，城隍廟反投影後與題目座標一致到小數第 5 位。

## 2. 覆蓋結果（半徑 50／100／250／500 m）

| 區域 | Wikimedia Commons（有座標的檔案） | KartaView | Panoramax | OpenAerialMap（1 km 方框） | Mapillary |
| --- | --- | --- | --- | --- | --- |
| 城隍廟 | 1 / 2 / 10 / 18 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證（需 Token） |
| 白沙尾渡船碼頭 | 1 / 1 / 10 / 37 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證 |
| 三民路 | 0 / 0 / 3 / 13 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證 |
| 中正街廓 | 2 / 5 / 13 / 19 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證 |
| 落日海岬 | 0 / 0 / 0 / 1 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證 |
| 厚石裙礁 | 0 / 0 / 0 / 1 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 | 未驗證 |

以上全為【實測】。對照組：KartaView 在 Cluj-Napoca 300 m 內回傳 5 張；Panoramax 在巴黎方框有結果，可見查詢方式本身沒問題。KartaView 舊主機 `api.openstreetcam.org` 連線失敗，新主機 `api.kartaview.org` 可用，API 半徑上限 500 m。

### Wikimedia Commons 細看（城隍廟 500 m 內 18 筆）

- 50 m 內唯一一張是 26 m 外港內渡輪「泰富3號」（2016-08-07，iPhone 5，3264×2171，CC BY-SA 4.0），**不是廟**。
- 72 m 處是 iNaturalist 的海洋生物照，與建築無關；500 m 內共 4 張這類照片。
- 其餘為 2016、2018、2022 年的單張紀念照，包括福泉宮、武財神廟、大眾千歲廟、瓦厝內、遊客中心、人孔蓋、路牌，各為單一視角。
- `Category:Temples in Liouciou Township`（23 個成員）沒有城隍廟；全文搜尋「Liuqiu City God」0 筆。
- 授權：CC BY-SA 4.0 13 筆、CC BY 4.0 4 筆、「Attribution」1 筆（大鵬灣國家風景區管理處）。只有 3 張 EXIF 帶拍攝方向（GPSImgDirection）。
- 結論：**沒有任何一棟建築有多視角照片**，不適合做攝影測量或 3DGS，只能當單張外觀參考，而且必須逐張保留署名。

## 3. 各來源比較表

| 來源 | 小琉球覆蓋 | 時間 | 解析度 | GPS／方向／相機參數 | 序列／多視角 | 攝影測量／3DGS | API 限制與費用 | 授權（官方） | AI 推論／衍生／再散布 | 相同方式分享 | 隱私 | 結論 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Mapillary** | 未驗證（需 Token；Graph API 無 Token 回 error 190）【實測】 | 未驗證 | 未驗證 | API 欄位有 `compass_angle`、`camera_parameters`（焦距、k1、k2）、`sfm_cluster`（點雲）、`mesh`【官方】 | 有 `sequence`【官方】 | 若覆蓋足夠是最好的免費街景來源【推估】 | 需註冊取得 client token；bbox 須小於 0.01 平方度；`/images` 每次最多 5000 筆【官方】；速率上限數字未能逐字確認【未驗證】 | 他人上傳內容為 **CC BY-SA 4.0**，除非另行標示（可能有 CC BY-NC-SA）；條款生效 2024-02-15【官方】 | CC BY-SA 允許衍生；但條款禁止未經核准的資料探勘、機器人擷取，只能用公開介面，且不得對服務本身做衍生作品【官方】。重建模型是否屬「內容衍生」屬法律解讀【未驗證】 | 是（衍生貼圖或模型若公開須同為 CC BY-SA）【官方】 | 自動模糊人臉與車牌；禁止反模糊或再識別【官方】 | **下一步先查覆蓋**，在使用者提供 Token 前不可下結論 |
| **KartaView** | **0**（6 區 × 4 半徑）【實測】 | — | — | API 有 heading、sequenceId【實測，對照組】 | — | 無資料 | 免費公開 API，半徑 ≤500 m【實測】 | CC BY-SA 4.0（次級來源一致；官方條款頁為 JS 殼，未能讀取）【未驗證】 | — | 是 | 自動模糊【實測，對照組欄位 `BLURRED`】 | **不可用（無覆蓋）** |
| **Panoramax** | **0**【實測】 | — | — | — | — | 無資料 | 免費 | 依各實例自訂，官方文件未列預設【官方】 | — | — | — | 不可用 |
| **OpenStreetMap** | 已有完整快照：城隍廟 100 m 內 35 棟足印、21 個 POI、24 條道路；0 棟有高度或樓層【實測】 | 2026-12-09 快照 | 向量 | 精確座標 | — | 提供足印、道路、POI 語意（非影像） | 已離線 | ODbL（專案既有紀錄）【官方，引用 scene-pipeline.md】 | 允許，資料庫衍生須 ODbL | 是（資料庫） | — | **核心骨架，繼續用** |
| **Wikimedia Commons** | 見第 2 節：城隍廟 500 m 內 18 張，無廟本身【實測】 | 2016–2026 | 0.6–17 MP | 有檔案座標；方向僅少數 | 無 | **不可**（單張） | 公開 API，無 Token | 逐檔授權（CC BY、CC BY-SA、CC0 等）【官方】 | 依檔案授權，CC BY／BY-SA 允許衍生；人物照商用可能需肖像同意【官方】 | 部分檔案是 | 未模糊；人物照需注意肖像權【官方】 | 只能當單張色彩與材質參考 |
| **OpenAerialMap** | **0**【實測】 | — | — | — | — | — | 免費 | CC BY 4.0【官方】 | 允許 | 否 | — | 不可用 |
| **NLSC 正射影像 WMTS（PHOTO2）** | **有**，城隍廟圖磚 z18–z20 皆 HTTP 200【實測】 | 未標示拍攝年份【未驗證】 | 名目 z19 約 0.28 m/px；z20 明顯放大，有效約 0.25–0.3 m【實測，目視】 | 正射，無立面 | 單一垂直視角 | 只能用於屋頂輪廓、廟埕、地面鋪面、樹冠位置，**不能**重建立面 | 公開 WMTS，無 Token；大量下載的使用規範【未驗證】 | NLSC 網站「資料開放宣告」對網站內容採**政府資料開放授權條款第 1 版**，但未點名 WMTS 或正射影像，另有「特別聲明須同意者除外」【官方】；圖磚燒有「NLSC」浮水印【實測】 | 若適用 OGDL 1.0，允許衍生並可再授權，須依附件格式標示出處，否則授權自始無效；與 CC BY 4.0 相容【官方】 | 否 | 正射影像解析度下無個資疑慮【推估】 | **可作描圖底圖**，大量使用前需向國土測繪中心書面確認 |
| **內政部 20 m DTM／DSM** | 全台與部分離島【官方】 | 2024、2025 版 | 20 m 網格 | — | — | 只供地形，比現有 Terrarium DEM 可靠 | data.gov.tw 免費【官方】 | 政府資料開放授權條款第 1 版【官方】 | 允許 | 否 | — | 建議替換或校正現有 DEM（Phase 04B 以後） |
| **1 m DEM／光達點雲** | 未找到公開開放資料集【未驗證】 | — | — | — | — | 若取得，可校正建物高度 | 可能需向主管機關申請、可能收費【未驗證】 | 未驗證 | 未驗證 | — | — | 列為待洽詢 |
| **使用者自行拍攝** | 需到現場拍攝 | 可控制 | 手機 12–50 MP | 手機 GPS＋EXIF 焦距；方向可用指南針 App | 可依規格拍多視角 | **最適合**（見 temple pilot plan） | 免費（只需交通與時間） | 使用者擁有著作權，可自訂授權 | 完全允許 | 由使用者決定 | 須避開或模糊人臉、車牌；寺廟內部拍攝須取得廟方同意 | **城隍廟先導的主要來源** |
| **Google Street View／Maps** | 不查詢 | — | — | — | — | — | — | Google 條款不允許拿來當重建素材 | **禁止**（本專案規則） | — | — | 排除 |
| 其他（Flickr、iNaturalist 等） | Flickr 需 API Key，未查詢【未驗證】；iNaturalist 照片多為海洋生物【實測，經 Commons 鏡像】 | — | — | — | — | 不適合 | — | 逐張授權 | 依授權 | — | — | 不作為主要來源 |

## 4. 城隍廟周邊結論

1. **現有公開街景不足以重建城隍廟。** KartaView、Panoramax、OpenAerialMap 都是 0；Commons 沒有廟本身的照片；Mapillary 尚未驗證。【實測】
2. 可用的合法資料：OSM 足印（廟 98 m²，鄰近 shelter 208 m²）、NLSC 正射影像（屋頂、廟埕、鋪面）、20 m DTM，以及 Commons 上數張周邊參考照。【實測】＋【官方】
3. 若要做 A 級（多視角幾何）或 B 級（照片校正外觀），需要**使用者現場拍攝**，或在 Mapillary 驗證後確認有序列影像。
4. 白沙尾碼頭與中正街廓在 Commons 上相對多，但仍是零散單張，同樣只能當參考。

## 5. Mapillary Token 的安全申請與設定方式（使用者決定是否申請）

1. 用 Mapillary 帳號登入開發者頁面 `https://www.mapillary.com/dashboard/developers`，註冊應用，權限只勾 **read**。註冊免費，不需要付款資料。
2. 取得 **Client Token**（`MLY|...` 格式），只放在本機環境變數，**不寫入程式、不進版本控制、不放 `public/`**：
   ```powershell
   # 只對目前的 PowerShell 視窗有效
   $env:MAPILLARY_TOKEN = '<貼上 Token>'
   node experiments/phase04a/coverage/query-coverage.mjs artifacts/phase04a/feasibility/imagery-coverage-mapillary.json
   Remove-Item Env:MAPILLARY_TOKEN
   ```
   若要存檔，使用專案根目錄的 `.env.local`。這個檔名預設就會被 Vite 讀取，所以**不要**加 `VITE_` 前綴，否則會被打包進前端。日後若導入 Git，也要把 `.env.local` 加入 `.gitignore`。
3. 查詢腳本以 `Authorization: OAuth <token>` 標頭傳送，不放在 URL；結果 JSON 只存數量與中繼資料，不存 Token。
4. 依 Mapillary 條款：只用公開 API，不批次爬取原圖；之後若用於重建，應逐張記錄 image id、拍攝者與 CC BY-SA 署名，並保留模糊處理。

## 6. 官方來源（讀取日期 2026-12-16）

- Mapillary Terms（生效 2024-02-15）：https://www.mapillary.com/terms
- Mapillary API 文件：https://www.mapillary.com/developer/api-documentation
- Mapillary 授權說明頁（HTTP 403，未能讀取）：https://help.mapillary.com/hc/en-us/articles/115001770409-Licenses
- KartaView 條款（JS 殼，未能讀取）：https://kartaview.org/terms
- OpenAerialMap Legal：https://openaerialmap.org/legal
- Wikimedia Commons 再利用說明：https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia
- 政府資料開放授權條款第 1 版：https://data.gov.tw/license
- NLSC 政府網站資料開放宣告（更新 111-12-19）：https://www.nlsc.gov.tw/cp.aspx?n=1632
- NLSC WMTS Capabilities：https://wmts.nlsc.gov.tw/wmts?SERVICE=WMTS&REQUEST=GetCapabilities
- 內政部 20 m DSM／DTM：https://data.gov.tw/dataset/175240
- Panoramax 文件：https://docs.panoramax.fr/
- OSM 著作權：https://www.openstreetmap.org/copyright
