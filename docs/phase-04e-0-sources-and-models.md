# Phase 04E-0：實景資料來源與 AI 模型評估

- 日期：2026-12-19
- 擁有者：Claude Code
- 依據：U-14 決策（2026-12-19）：以「可合法、可自動化、可擴展到其他城市」的實景資料為優先，不以實地拍攝為主；不購買付費服務、不租 GPU、不下載大型模型、不使用授權未確認的影像。
- 證據標記：【官方】＝本輪讀到官方頁面原文；【二手】＝只有二手來源；【實測】＝本輪實際查詢；【未查證】。
- 本輪**沒有**下載任何影像或模型、沒有註冊任何帳號，也沒有付費。Commons 只查詢了中繼資料（座標、授權、EXIF 方向）。

---

## 1. 結論

| 來源 | 合法 | 可自動化 | 可擴展 | 小琉球可用性 | 判定 |
|---|---|---|---|---|---|
| **Mapillary** | 有條件（§2） | ✔（官方 API） | ✔ 全球 | **未知，需要 Token 才能查** | **第一優先**，等使用者申請 Token |
| 國土測繪中心三維建物 LOD1 | 需申請、需付費（§3） | ✔（取得後） | 只限台灣 | 涵蓋範圍未確認 | 寄詢問信 |
| 國土測繪中心正射影像 | WMTS 可公開顯示，但禁止大量下載；數值檔需付費 | 有限 | 只限台灣 | 應涵蓋，未確認 | 寄詢問信 |
| 1 m DEM、光達 | 機密等級，需發函申請【二手】 | — | 只限台灣 | 未確認 | 寄詢問信 |
| Wikimedia Commons | ✔（逐檔授權） | ✔ | ✔ | **無法支撐驗證案例**（§4） | 只用於地標參考 |
| KartaView、Panoramax、OpenAerialMap | ✔ | ✔ | ✔ | 0 筆（04A-2 實測） | 不可用 |
| 實地拍攝 | ✔ | ✕ | ✕ | 可 | 依 U-14 不作為主要方案，保留為備案 |
| Google 街景 | ✕ | — | — | — | 專案禁止 |

第一個驗證案例（3–5 棟連續建築）**目前找不到合法影像**。最有希望的是 Mapillary，但在使用者取得 Token 之前無法查詢覆蓋。

---

## 2. Mapillary

### 2.1 條款重點【官方：mapillary.com/terms，生效日 2024-02-15】

| 項目 | 條款內容 | 對本專案的意義 |
|---|---|---|
| 內容授權 | §3.2：其他使用者上傳的內容適用 CC BY-SA，「unless we indicate otherwise」；部分資料集可能改用 CC BY-NC-SA | 使用前要逐張確認授權；衍生資料若公開，可能要以相同方式分享 |
| 衍生作品 | §5.1 禁止「make any derivative works based upon the Mapillary Services」 | 與 §3.2 的 CC BY-SA 有張力。**一般解讀**是：服務本身不能做衍生作品，但使用者內容依 CC BY-SA 授權。這點需要確認，本專案不自行下定論 |
| 擷取資料 | §5.1 禁止未經核准的 data mining、機器人與爬取；只能透過「currently available, published interfaces」 | 只用官方 API，不爬網頁 |
| 隱私 | §5.4 禁止嘗試還原模糊的人臉或車牌 | 照片沿用 Mapillary 的模糊，不做任何還原 |
| 商用 | §12 允許用於「improvement, training, and development of products, services, maps … datasets」等；**沒有定義何謂商用**，也沒有提到學生或教育用途 | 本專案是否算商用，條款沒有回答。若要公開上線，建議向 Mapillary 詢問 |
| 開發者 | §11：使用 API 必須註冊應用程式；從 API 或向量圖磚取得的資料，要顯示 Mapillary 標誌並連回首頁 | 網站要加署名 |
| OSM | §13 明文允許用來「develop, edit and contribute content to OpenStreetMap」 | 見 §2.3 |
| 3D 重建、AI 處理 | 條款沒有明文提到 | 屬未明確規範，需確認 |

授權說明頁（help.mapillary.com）本輪讀取時回傳 403，所以 CC BY-SA 的版本只能從條款中的連結推得是 4.0。

### 2.2 API 能力【官方：developer/api-documentation】

- Token：在 `mapillary.com/dashboard/developers` 註冊應用程式，取得 Client Token；請求時以 `Authorization: OAuth <token>` 傳送。
- 搜尋範圍：bbox 必須小於 0.01 平方度；`/images` 每次最多回傳 5,000 筆。
- 覆蓋：向量圖磚 `mly1_public`、`mly1_computed_public`。
- 影像欄位：
  - 位置與朝向：`computed_geometry`、`computed_compass_angle`、`computed_rotation`
  - 相機：`camera_parameters`（焦距、k1、k2）、`camera_type`（perspective、fisheye、spherical）
  - 時間與序列：`captured_at`、`sequence`
  - 尺寸與品質：`width`、`height`、`quality_score`
  - 重建資料：`sfm_cluster`（點雲）、`mesh`
  - 縮圖：`thumb_2048_url` 等
  - 偵測結果：`detections`
- 速率限制：本輪只讀到摘要，沒有讀到原文【未查證】。
- 2026-12-16 changelog：美國與加拿大以外的影像，多數不再提供 `computed_altitude`。

以上欄位足以進行 S2 相機定位：直接用 Mapillary 算好的位置與朝向作為初值，必要時再用 COLMAP 細修。

### 2.3 一條可擴展、授權乾淨的路線：經由 OSM

Mapillary §13 明文允許把影像中看到的資訊貢獻到 OSM。所以可以這樣做：

1. 從 Mapillary 影像判讀樓層、屋頂、入口、圍牆等屬性；
2. 依 OSM 規範，以人工編輯的方式補上 `building:levels`、`roof:shape`、`barrier`、`entrance` 等標籤；
3. Saunter 透過既有的 OSM 產線讀到這些標籤，證據等級是 E2。

優點：

- 授權最清楚：ODbL，與現行產線相同；
- 其他城市也能用；
- 資料能回饋開放社群。

限制：

- 只能人工編輯。OSM 不允許未經社群程序就自動匯入 AI 偵測結果；
- 立面上的構件位置（每扇窗在哪裡）沒有對應的 OSM 標籤，仍然要走 Saunter 自己的逐棟外觀資料。

### 2.4 Token 申請步驟（使用者操作）

1. 用自己的帳號登入 mapillary.com（建議使用不含真實姓名的帳號名稱）。
2. 進入 Dashboard → Developers → Register application。
3. 名稱可以填「Saunter research」；用途填「Coverage research and building-attribute extraction for a non-profit student 3D map project」；網址可以填公開 repo 的網址。只需要讀取權限。
4. 複製 **Client Token**（格式為 `MLY|…`）。
5. 設定為 Windows 使用者環境變數 `MAPILLARY_TOKEN`。**不要**貼到任何 repo 內的檔案或對話中，repo 是公開的。設定好之後告訴我即可。

取得 Token 後的第一步只查詢中繼資料，不下載照片：對 `artifacts/phase04e/candidate-rows.json` 的每一排建物，用 bbox 查詢附近影像的位置、方向、日期、尺寸與相機類型，再依 §5 的標準評分。

---

## 3. 國土測繪中心

### 3.1 讀到的規定【官方】

| 資料 | 取得方式 | 費用（新臺幣） | 授權 | 小琉球 |
|---|---|---|---|---|
| 圖資服務雲 WMS、WMTS（含通用電子地圖正射影像） | 免申請 | 免費（條款第 4 點；保留改為付費的權利） | 可在網路或論文等合法用途中「公開顯示內容並附上來源資訊，但不得大量下載內容」；不得改變或遮蔽版權標示；條款沒有提到衍生作品與商用 | 未說明 |
| 臺灣通用電子地圖正射影像數值檔 | 申請（臨櫃、傳真、郵寄，或 e 商城） | 每幅：非加值型 1,200，加值型 3,600 | 非加值型要簽署使用注意事項；加值型限機關與團體 | 未說明 |
| 空載光達正射影像數值檔 | 同上 | 非加值型 1,200，加值型 3,600（單位未讀到） | 同上 | 110 年版共 660 幅，範圍圖是 PDF，本輪沒有讀 |
| 三維建物模型 LOD1 | 申請；資料以儲存媒體在臺中售圖站交付 | 每公頃：非加值型 4，加值型 8；**以直轄市或縣市為供應單位** | 同上；109 年版曾公告「開放機關團體免費申請」 | 111 年更新涵蓋屏東縣部分地區；琉球鄉未確認 |
| 三維建物 3D Tiles、I3S 介接 | 多維度國家空間資訊服務平臺；登入將改為只能用自然人憑證 | 是否免費、是否需要申請，**沒有讀到** | 平臺條款：服務「不可移轉」，只能用在宣傳或表示使用了本服務；可限制使用量 | 未說明 |
| 1 m／2 m DEM（空載光達） | 機密等級，需發函【二手】 | 未讀到 | — | 未確認 |
| 光達點雲、DSM | 費用表中沒有列出 | — | — | 未確認 |

其他規定：

- 加值型的定義是「以獲取利益為目的…經有償贈與或交易…營利性行為」。非營利的學生網站是否屬於非加值型，需要書面確認。
- 學術單位可以依收費標準申請減徵，需以公文申請並檢附切結書。

### 3.2 費用推估與風險

- 三維建物若必須購買整個屏東縣，以縣面積約 27.8 萬公頃估算【推估】，非加值型約 111 萬元。這**不可行**，必須詢問能否只供應琉球鄉、能否以學術減徵，或能否透過 3D Tiles 介接取得。
- 正射影像：小琉球約 6.8 km²，大約需要 2–4 幅五千分之一圖幅【推估】，非加值型約 2,400–4,800 元。費用不高，但屬於付費服務，**需要使用者同意**。另外，加值型限機關與團體申請。

### 3.3 詢問信草稿

> 寄件對象：內政部國土測繪中心 圖資供應管理科（官網「申請書、更新及授權資訊」或「申請方式」頁的聯絡窗口）
> 主旨：詢問琉球鄉三維建物模型、正射影像及高程資料之涵蓋範圍、費用與授權
>
> 您好：
>
> 我是〇〇大學〇〇系的學生，正在進行一個非營利的課程專題：以開放地理資料建立屏東縣琉球鄉的 3D 探索網站，成果將以公開網址提供瀏覽，不收費、不販售資料。想請教下列問題：
>
> 1. 三維建物模型（LOD1）、空載光達正射影像、臺灣通用電子地圖正射影像、1 m DEM／DSM 及光達點雲，是否涵蓋琉球鄉？各為哪一年度的成果？
> 2. 三維建物模型以縣市為供應單位。請問能否只申請琉球鄉範圍？學生專題能否依收費標準申請學術減徵？所需文件為何？
> 3. 多維度國家空間資訊服務平臺提供的三維建物 3D Tiles／I3S 介接服務，是否免申請、免費？是否允許從中讀取建物高度，轉成本專題網站使用的屬性資料（例如每棟建物的高度數值），並在公開網站上呈現？
> 4. 圖資服務雲的正射影像 WMTS，是否允許以人工方式參考影像描繪屋頂輪廓、判讀屋頂顏色與樹冠位置，並在公開網站上呈現這些衍生資料？若需要申請，應屬「非加值型」還是「加值型」？
> 5. 上述衍生資料若與 OpenStreetMap（ODbL 授權）資料合併後公開，是否有授權上的限制？出處標示應採用什麼格式？
>
> 謝謝您撥冗回覆。
> 〇〇〇（聯絡方式）

送出前請使用者填入學校與聯絡方式。**這些個人資料不要寫進 repo。**

---

## 4. Wikimedia Commons 實測篩選【實測，2026-12-19】

- 以小琉球中心查詢半徑 10 km 內帶座標的檔案：共 197 筆，其中 183 筆在島上。
- 授權：CC BY-SA 4.0 110 筆、CC BY 4.0 69 筆、CC BY 3.0 1 筆、「Attribution」2 筆、CC0 1 筆。授權都很明確。
- 帶拍攝方向（`GPSImgDirection`）的只有 20 筆。
- 拍攝位置 25 m 內有 3 棟以上相連建物的，只有 2 筆：「小琉球碧雲寺.jpg」，以及「停在白沙尾觀光港的泰富3號.jpg」（拍的是渡輪）。各自都只有單張照片。
- 結論：Commons **無法**提供第一個驗證案例。照片零散、沒有同一排建物的多個角度，只適合當地標外觀參考。

---

## 5. 第一個驗證案例的選擇標準

候選清單：`artifacts/phase04e/candidate-rows.json`，由 `scripts/phase04e/feature-source-report.mjs` 產生，只用幾何資料。

- 條件：沿街（質心距可通行道路 15 m 以內）、相鄰牆距小於 0.9 m。
- 結果：全島 30 排是 3–5 棟相連，另有 7 排超過 6 棟（可以從中取 3–5 棟的段落）。

取得影像資料後，依下列標準評分。全部達到才採用：

| 標準 | 門檻 |
|---|---|
| 授權 | 每張都已確認（CC BY-SA 4.0 或更寬鬆），而且不是 NC |
| 每棟臨街立面 | 至少 3 張、拍攝位置不同的照片，其中至少 1 張接近正面（與立面法線夾角小於 30°） |
| 解析度 | 可以取得長邊 2048 px 以上（`thumb_2048_url`） |
| 相機 | `perspective` 優先；全景（spherical）可用，但需要先轉成透視影像 |
| 定位 | 有 `computed_geometry` 與 `computed_compass_angle`；同一序列連續 |
| 時間 | 盡量在 5 年內；不同年份的照片要檢查立面是否有改變 |
| 隱私 | 沿用 Mapillary 的模糊，不另外處理原圖 |

如果 30＋7 排都達不到，就回報給使用者決定：放寬標準、改用其他城市的街區作為驗證案例（流程本身不綁定小琉球），或啟用實地拍攝備案。

---

## 6. AI 模型與重建工具評估

本機硬體【實測】：AMD Ryzen AI 9 365（含 NPU）、Radeon 880M 內顯、系統記憶體 23 GB（與內顯共用）、**沒有 NVIDIA CUDA**。

| 用途 | 候選 | 授權 | 權重大小（約） | 本機可行性 | 建議 |
|---|---|---|---|---|---|
| 多視角定位（SfM） | COLMAP | BSD【既有，04A-4】 | 不需要權重 | CPU 可以處理數十到數百張照片 | **採用**（必要時才用；先用 Mapillary 算好的姿態） |
| | GLOMAP | 本輪沒有查到【未查證】 | — | — | 先查授權 |
| 免姿態的多視角重建 | VGGT-1B | 預設權重 CC BY-NC；2025 年另有可商用的 checkpoint【二手】 | GB 級 | 內顯負擔重 | 暫不採用 |
| | DUSt3R、MASt3R | CC BY-NC-SA【二手】 | GB 級 | — | **排除**（非商用） |
| 分割 | SAM 2（tiny／small） | Apache-2.0【既有】 | 數十到數百 MB | CPU 可以慢速執行 | 可以評估 |
| 開放詞彙偵測（窗、門、雨遮、冷氣等） | OWLv2、Grounding DINO | Apache-2.0【二手】 | 數百 MB | CPU 可以慢速執行 | 可以評估 |
| | Florence-2 base | MIT【二手】 | 約 0.23B 參數 | CPU 可以執行 | 可以評估 |
| | YOLO-World | GPL-3.0【二手】 | — | — | **排除** |
| | Ultralytics YOLO | AGPL-3.0 | — | — | **排除** |
| 深度估計 | Depth Anything V2 Small | Apache-2.0（Base 以上是 CC BY-NC）【既有】 | 約 100 MB | CPU 可以執行 | 可以評估（只用 Small） |
| | Depth Pro、MoGe | 本輪沒有查到【未查證】 | — | — | 先查授權 |
| 視覺語言模型（屬性判讀） | Qwen2.5-VL-7B | Apache-2.0；3B 的授權來源互相矛盾【二手】 | 7B 約 15 GB（fp16） | 本機不可行（除非量化，品質未知） | 暫不採用 |

結論：

1. **第一個驗證案例不需要任何 AI 模型。** Mapillary 姿態加上人工標註（E4）就能完成整條流程，並建立對照資料。
2. 之後如果要評估 AI，第一批只考慮數百 MB 以內、授權寬鬆的小模型（SAM 2 small、OWLv2 base、Florence-2 base、Depth Anything V2 Small）。下載前會列出確切的檔案與大小，**經你同意後才下載**。權重是否超過專案「GB 級」的限制，屆時一併說明。
3. 內顯能否透過 DirectML／ONNX Runtime 或 NPU 加速，本輪沒有驗證。在那之前，以 CPU 為準估算時間。
4. 標註為【二手】的授權，正式使用前一律讀官方 LICENSE 檔再確認。

---

## 7. 參考來源

- Mapillary Terms of Use：https://www.mapillary.com/terms
- Mapillary API documentation：https://www.mapillary.com/developer/api-documentation
- 國土測繪圖資服務雲 服務使用條款：https://maps.nlsc.gov.tw/pro/use_clause.jsp
- 國土測繪中心 申請書、更新及授權資訊：https://www.nlsc.gov.tw/cp.aspx?n=1548
- 國土測繪中心 供應對象及費用：https://www.nlsc.gov.tw/cp.aspx?n=1549
- 國土測繪中心 申請方式、繳費及領取資訊：https://www.nlsc.gov.tw/cp.aspx?n=1550
- 三維建物線上申請公告（110-08-19）：https://www.nlsc.gov.tw/NLSC_Content.aspx?n=11987&sms=9680&s=235836
- 110 年度空載光達正射影像供應公告：https://www.nlsc.gov.tw/NLSC_Content.aspx?n=1742&sms=9680&s=264397
- 測繪成果電子資料流通作業要點：https://glrs.moi.gov.tw/LawContent.aspx?id=FL003232
- 多維度國家空間資訊服務平臺：https://3dmaps.nlsc.gov.tw/
- 模型授權二手來源：https://robotinaction.tech/depth/depth-model-licenses.html 、https://robotinaction.tech/open-vocabulary/open-vocabulary-model-licenses.html 、https://roboflow.com/model-licenses/yolo-world 、https://roboflow.com/model-licenses/florence-2 、https://en.wikipedia.org/wiki/Qwen 、https://github.com/gmberton/awesome-3D-vision
