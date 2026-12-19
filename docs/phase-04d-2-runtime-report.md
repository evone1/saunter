# Phase 04D-2 街區試接與驗證

## 版本及範圍

功能分支 codex/phase04d-2。地表 1c14763、立面 b74523a、Context 與模組 9b7e58a、校驗與機位 d7ebf41。合入 develop 25dd470 的本地合併為 2b4673c，npm install 在 Node 24.14.1 加入 5 個套件，304f1ea 同步根鎖檔 Node ≥24。npm 回報 1 moderate、3 high、1 critical，未強制升級。後端使用 SQLite、repository、storage 與 sharp，Claude 擁有 server、features、照片工具與部署檔。本輪未改帳號、照片、資料庫或個資同步。試接以訪客模式驗證。

[試接](http://127.0.0.1:5183/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04d=pilot) 選白沙港埠、第三人稱探索。移除 phase04d=pilot 回到 04C 串流手繪比較組，全部參數清除回正式模式。無需改 catalog。只供 Vite 開發環境讀取候選資料。100 × 100 m Core 為原驗收範圍，140 × 160 m Context 補外圈。其他圖幅未擴張。候選程式未合併，不變更 04C 債務。

## 契約與視覺

Core 蓋過 Context 重疊，0.25 m 格距、格心、最近鄰、獨立地形覆蓋，保留路面與 DEM 接地。覆蓋 765 面。舊 Living surfaces 僅在試接區對建物與非道路地表裁切。未知採中性底色，WorldCover 只給整區未知像素一個微量色調，不改證據或畫 10 m 方格。細線、植栽與生活物件取 Core，外圈尚未擴充等密度配置。C6 仍可見階梯狀遮罩邊緣，C3 左右鋪面單調，C1 柱列遮擋正門。未取得平台高程，沒有動地形碰撞。

U-12 依 f3ff42f 目錄與審查固定 20 份 GLB 雜湊。原目錄 29 份含 9 份被取代的歷史證據。只讀已審查的平移 Anchor、無縮放旋轉、索引 ushort 的 Blender 輸出。反向平移 anchor，以 Kit 世界 UV、painted-coast-v1、現有 Worker 和批次組裝，沒有為每個 GLB 另建 GPU 材質。支架限開口加 0.3 m 及兩側餘量，柱身留出柱頭 0.24 m 與斗拱 0.54 m。維持原建物 LOD、索引切換及低模。生活物件採區域池加權與可重複雜湊，檢查入口、建物距離、周圍分類、坡差與既有配置。沒有新增實體阻擋，仍可能走穿小件。原型採保守半徑避讓，並未驗證每個支架和每件物品的三角形相交。

實際建造命中 17 款。未命中曬衣架、供桌、香爐。城隍廟 727901180 的正式 recipe 設 incenseBurner=false，未強制新增。若允許香爐，試接路徑須有門道外的安全平台位置，台座高 0.47 m，模型缺失可用程序化爐體。此路徑未有現場命中證據。試接外原本懸浮的香爐仍待修正。舊模組回退只使用程序化幾何，不載被取代的 GLB。

## 對照圖的位置與資料需求

依 [Claude U-12 與地點診斷](phase-04d-2-u12-review-and-site-gap.md)，Saunter 的「大海的天空」距離 60 m，城隍廟距該 POI 約 222 m。較可能是無名廟 685714323 周邊。街景查詢座標、幼兒園卡片、行政路 21 號標籤和實際拍攝點是不同資訊。兩張圖片沒有配準依據，無法確認同一廟或同機位。街景僅供人工辨別，未入庫或量取。

- 截圖區缺少語意 tile，10 m 地表分色及預設植栽可造成草地。城隍廟有獨立 1211555070 足印，recipe 推估瓦頂拜亭，截圖區無已確認棚架足印。不能把兩處套成同一屋頂。
- 請 Claude 另提供合法來源的區域 tile、棚架足印、獨立 shelter 類別、屋型與構造材質證據。屋型未知維持推估。道路寬度、路肩、入口與排水需分別附來源，標明推估。
- 支持 TerrainFeature 候選。平台需多邊形、頂高及基準，階梯需有向起迄線、階數、上下高，擋牆與坡道需高低側、接地與入口。任何可通行高差另需接地、BVH 及碰撞契約。未直接利用街景生成。

## 驗收證據

[合併後資料](../artifacts/phase04d/d2-sync/) 對應 c8dac6c 的場景。舊 d2-check、d2kit、d2final、d2trial、d2-u12 均分開保存。d2-u12 補拍污染 C1 且成本重測曾遇字型網路錯誤，均不併入新版。d2-sync 的 lod1、lod2 為失敗診斷，測試重播曾誤把單棟工作加入原始工作清單，lod3 固定原工作集合後量測。

[機位參數](../artifacts/phase04d/d2-sync/pilot/review.json) 與 [同機位比較](../artifacts/phase04d/d2-sync/diff/comparison.json) 含位置、旋轉、FOV、解析度、光照、相位檢查。比較組為 d2before。比較圖依序為前、後、差值放大。C6 為 1000² 正射，其餘為 1440 × 900。

|機位|前|後|差異|
|---|---|---|---|
|C1|[前](../artifacts/phase04d/d2before/pilot/C1.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C1.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C1.jpg)|
|C2|[前](../artifacts/phase04d/d2before/pilot/C2.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C2.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C2.jpg)|
|C3|[前](../artifacts/phase04d/d2before/pilot/C3.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C3.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C3.jpg)|
|C4|[前](../artifacts/phase04d/d2before/pilot/C4.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C4.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C4.jpg)|
|C5|[前](../artifacts/phase04d/d2before/pilot/C5.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C5.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C5.jpg)|
|C6|[前](../artifacts/phase04d/d2before/pilot/C6.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C6.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C6.jpg)|
|C7|[前](../artifacts/phase04d/d2before/pilot/C7.jpg)|[後](../artifacts/phase04d/d2-sync/pilot/C7.jpg)|[比較](../artifacts/phase04d/d2-sync/diff/C7.jpg)|

[第三人稱實走](../artifacts/phase04d/d2-sync/sanmin/10.jpg) · [入口](../artifacts/phase04d/d2-sync/pilot/entrance.jpg) · [住宅](../artifacts/phase04d/d2-sync/pilot/residence.jpg) · [塑膠凳](../artifacts/phase04d/d2-sync/pilot/object3.jpg)

### D1–D8

- D1、D4 的 [逐格檢查](../artifacts/phase04d/d2-sync/surface-audit.json) 在 Core 160,000 格 RGB 完整一致，推估旗標差 0。S30 共 26,720 格未露出 DEM，S31 缺樣。分類除錯與可見表面分開檢查，不能代替材質視覺驗收。
- D2 未通過。547243761 的原始多邊形含 8,309 格，其中 1,024 格分到車道，542 格分到步道。停車語意剩 6,743 格，實際可見 6,688 格。全多邊形 80.49% 低於 95%，只算停車語意為 99.18%。請 Claude 核對中心線推估寬度與優先順序，不在渲染端蓋道路。廟埕 112/112、前庭 4343/4365、覆頂地面 1354/1354。其餘類別及全幅未全驗。
- D3 以格心距建築、道路均不超過 8 m 且排除道路和足印的 21,212 格估算，仍露出 DEM 146 格（0.69%）。這是地表層判讀，未把所有 DEM 當成草，未授予完整通過。
- D5 [C5 強制中景重播](../artifacts/phase04d/d2-sync/lod3/metrics.json) 依相同 owner 取交集。26 棟中 19 棟有交集，量體 509 px、中景 593 px、交集 324 px。合計亮度差 −0.001，但 10 棟個別絕對差超過 6，部分只有數個像素，不判通過。仍缺屋頂與立面分列。C4 到 Core 最遠角不足 150 m，不拿區外舊量體冒充新版本。
- D6 未改原始建物、道路、POI 或碰撞，221 POI，額外小件標 decoration。D7 相對 d2before 的平均 HSV 飽和度最高 0.316，C1、C2 的 ΔL 分別 −5.929、−3.167，超過 ±3。此組僅技術基準，並非人工核可概念稿。D8 待使用者審查。
- 地面切換仍有明顯鋸齒，入口柱、階梯和角色通行高差仍需資料確認。建築前後段肌理及物件陰影也未達連續手繪街道的要求。

### 回歸與成本

[資料檢查](../artifacts/phase04d/d2-sync/static.txt) 含 StreetBlock 33/33、模組 16/16、Asset Gate 92/92、WorldCover、SurfaceSemanticsTile、SceneChunk、RegionProfile、BuildingOverride、verify-e、scene:check 及正式 Build。vue-tsc 退出 2，App、SceneCanvas、poiCatalog、landscape、portQuay 原有 9 筆，App 行號隨合併改變。正式與串流各 11 圖幅、VRM、俯瞰、轉場、接縫 42/42，兩批碰撞 737+840 次各零差異。兩組記錄 Vue feature flag 警告。UI 27/27 含故意斷網的失敗與重試，收藏、旅遊筆記、行程、拜訪及道路進度重載通過。未重測獨立照片 API。

Core 缺檔時整組回退，Context features 缺檔僅保留 400²，斗拱缺檔載入 19 款並回到程序化。表面及路緣兩組幾何、兩組材質和遮罩各釋放一次。快取 idle 12，active 0，未宣稱 04C 冷退出資源債已解決。

[白沙港 52 個有效區](../artifacts/phase04d/d2-sync/isolated-cost/3826-E186000-N2472000.json) 無生成失敗，建築共駐面數、批次及 Worker 均未超 160k／16／300 ms，最大 Worker 261.6 ms。右區較 d2-check 多 54,178 面，高於原估，含外圈接入與大量重複雨遮、簷帶。右區近景測點可見 105,624 面、全中景 44,304 面。批次只計建物，不能當全景 draw calls。右區可用時間 366.8 ms，52 區有 8 區總等待超過 300 ms，與 Worker CPU 分列。

Radeon 880M ANGLE D3D11、1440 × 900、Balanced。其他 Vite、Node、SwiftShader 背景負載存在，未終止任何不明程序。僅作診斷。單次 [60 秒實走](../artifacts/phase04d/d2-sync/diagnostic.json) 107.93 m，97.32 FPS、1% Low 53.38、平均 10.28 ms、P95 16.70、P99 16.80、最長 33.40，平均 131.18 calls、501,241 面。重複表示檢查零異常，該路線未跨區。首次輸入移動 6.61 s，移動切片峰值 2.1 ms，整體 8.3 ms 超過 8 ms。非三輪正式樣本。三民路另錄 30 秒 16 張圖。以下為區域短測，面數與批次為所處建築分區，全景為 6 秒測點平均。攝影機與視野不同，不能按 FPS 推論個別模組成本。

|當地 E,N|分區原點|面數|批次|Worker ms|全景面數|全景 calls|FPS|
|---|---|---:|---:|---:|---:|---:|---:|
|601.0,545.0|E186500-N2472500|50318|15|93.8|427434|103|107.5|
|639.0,608.9|E186625-N2472500|131146|16|248.3|531729|159|97.5|
|611.0,631.0|E186500-N2472625|50013|15|114.3|536000|189|97.5|
|607.0,495.0|E186500-N2472375|32933|15|132.9|540571|158|98.2|
|639.0,631.0|E186625-N2472625|—|—|—|527520|158|101.9|
|632.0,498.0|E186625-N2472375|91843|16|216.2|483022|135|105.0|

東北空區沒有獨立建築批次。另兩個嘗試點 (645,490)、(650,495) 均被建物擋下，保留 BUILDING_COLLISION。右區未放寬預算。正式回退只需關閉試接旗標，若需程式回退，從功能分支反向撤銷 d7ebf41、9b7e58a、b74523a、1c14763 並保留 develop 合併、原資料及試驗證據。

## 接續

先由使用者審查 C1–C5 及住宅、廟口、街道照片。請 Claude 確認停車分類優先序、棚架類型與局部高程資料。待共同確認後再決定地表邊界平滑、支架相交檢查、遠景分層配色、物件可通行代理與其他候選區，不擴張正式範圍。

資料來源含 © OpenStreetMap contributors、內政部國土測繪中心 2023 年國土利用現況調查成果（指定坐標查詢 API），[政府資料開放授權條款第 1 版](https://data.gov.tw/license)。© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium，CC BY 4.0。詳見專案資料來源及 WorldCover 文件。
