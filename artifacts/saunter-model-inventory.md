# Saunter 模型資產盤點

範圍為小琉球十一片 GIS 圖幅。盤點依目前檔案與載入程式，採唯讀檢查，場景與既有資產均未改動。

**20 個正式模型路徑目前皆無檔案。** 其中 5 個有可使用的暫用模型、2 個由正式手繪卡片提供外觀、2 個有程序化建築配件、11 個在 GIS 圖幅無對應擺設。舊示範街景另以簡單幾何呈現電線桿、船及碼頭，未接入這些 Manifest ID。尺寸為 Manifest 建議值，以**長（+Z／depth）× 寬（X）× 高（Y）**表示，單位公尺。面數由資產的 glTF POSITION／索引 accessor 計算，為每個模型的資料量，尚未乘以場景實例或陰影 pass。各列目標路徑均從工作區根目錄起算。

優先級按美術效益排序。P1 為街廓或港區辨識度最高的首批，P2 為近景補強，P3 為可延後的小物件，P4 為可持續共用的現有素材。

## 自然植栽

| ID／名稱 | 用途 | 正式檔案路徑 | 長 × 寬 × 高 | 目前使用及是否要做 | 建議製作方式 |
| --- | --- | --- | --- | --- | --- |
| `island-tree` 亞熱帶闊葉樹 | 樹冠、樹幹及遮蔭 | `public/assets/environment/models/island-tree.glb` | 6 × 6 × 6 | 有暫用 GLB。**P4** 保留，先做較低面數的中遠景版本 | 沿用開放素材，在 Blender 減面及整理樹冠 |
| `palm` 棕櫚 | 海岸或聚落的高植栽；程式已有條件式放置 | `public/assets/environment/models/palm.glb` | 4 × 4 × 6 | 缺 GLB/glTF。**P2** 做 1–2 種具地域感的樹冠輪廓 | 先找授權明確的開放素材，再用 Blender 調整葉簇 |
| `coastal-shrub` 海岸灌木 | 中層灌木與岸邊群落 | `public/assets/environment/models/coastal-shrub.glb` | 1.2 × 1.2 × 1 | 有暫用 GLB。正式葉叢卡片是另一條渲染路徑。**P4** 保留 | 既有開放素材搭配正式葉叢，先減 draw calls |
| `sorrel` 海岸地被 | 坡地、草地邊緣的低矮地被 | `public/assets/environment/models/sorrel.glb` | 0.55 × 0.55 × 0.5 | 有暫用 glTF。**P4** 保留，優先合併 primitives | Blender 重打包，沿用開放素材 |
| `grass-clump` 草叢 | 路肩和草地的近景群落 | `public/assets/environment/models/grass-clump.glb` | 0.55 × 0.55 × 0.65 | 缺 GLB/glTF。使用正式手繪 Alpha 交叉卡片，缺圖時才用程序化草葉。**P4** GLB 選做 | 沿用現有卡片；若少量特寫需要體積，再用 Blender 製作 |
| `wildflower` 野花 | 草地邊緣與海岸步道的局部點綴 | `public/assets/environment/models/wildflower.glb` | 0.45 × 0.45 × 0.4 | 缺 GLB/glTF。使用正式手繪 Alpha 交叉卡片。**P4** GLB 選做 | 沿用現有卡片；Blender 建模限少數近景 |
| `planter` 盆栽 | 店門、住家入口與院落 | `public/assets/environment/models/planter.glb` | 0.6 × 0.6 × 0.9 | 缺 GLB/glTF及實際擺放。**P2** 做 | Blender 共用 2–3 種盆身，葉簇沿用正式葉片 |

## 自然地景

| ID／名稱 | 用途 | 正式檔案路徑 | 長 × 寬 × 高 | 目前使用及是否要做 | 建議製作方式 |
| --- | --- | --- | --- | --- | --- |
| `shore-boulder` 珊瑚礁岩石 | 近岸孤立岩塊 | `public/assets/environment/models/shore-boulder.glb` | 1.8 × 2.3 × 1.4 | 有暫用 GLB，來源為通用風化岩。**P2** 做 2–3 種符合厚石礁岸的輪廓 | Blender 雕塑或用自攝照片掃描後重拓樸；AI Image-to-3D 可做初稿，正式比例與表面需人工校對 |

## 街道生活物件

| ID／名稱 | 用途 | 正式檔案路徑 | 長 × 寬 × 高 | 目前使用及是否要做 | 建議製作方式 |
| --- | --- | --- | --- | --- | --- |
| `scooter` 機車 | 民宅、店前及港邊停放的生活道具 | `public/assets/environment/models/scooter.glb` | 1.9 × 0.7 × 1.2 | 缺 GLB/glTF 與擺設。**P1** 做 | Blender 或經核實的開放素材，烘焙小件並集中材質 |
| `bicycle` 腳踏車 | 住家、民宿和路邊休憩點 | `public/assets/environment/models/bicycle.glb` | 1.8 × 0.58 × 1.1 | 缺 GLB/glTF 與擺設。**P3** 做 | 開放素材或 Blender；細輻條及鏈條用貼圖表現 |
| `utility-pole` 電線桿 | 街道天際線與沿路配電設施 | `public/assets/environment/models/utility-pole.glb` | 0.35 × 0.35 × 8 | GIS 圖幅缺 GLB/glTF；舊示範街景有程序桿線。**P1** 做 | Blender 製作直桿、橫臂和絕緣子；跨距電線獨立附掛 |
| `street-lamp` 路燈 | 程式沿道路推估放置 | `public/assets/environment/models/street-lamp.glb` | 0.4 × 1.4 × 5.5 | 有暫用 GLB。**P2** 做地方型替代款；現有款可續用 | Blender 或經核實的開放素材，簡化燈罩與金屬附件 |
| `street-sign` 路牌 | 路口方向、道路或步道辨識 | `public/assets/environment/models/street-sign.glb` | 0.2 × 0.65 × 2 | 缺 GLB/glTF 與擺設。**P1** 做 | Blender 模組化桿件，標牌圖文另做並核實地點和內容 |
| `mailbox` 郵筒 | 聚落地標與生活細節 | `public/assets/environment/models/mailbox.glb` | 0.45 × 0.55 × 1.4 | 缺 GLB/glTF 與擺設。**P3** 做 | Blender 依有使用權的照片建模，文字可用小圖集 |
| `bench` 長椅 | 觀景點、步道及候船區座椅 | `public/assets/environment/models/bench.glb` | 0.55 × 1.6 × 0.85 | 缺 GLB/glTF 與擺設。**P3** 做 | 經核實的開放素材或 Blender，先做可共用款 |

## 建築附屬物件

| ID／名稱 | 用途 | 正式檔案路徑 | 長 × 寬 × 高 | 目前使用及是否要做 | 建議製作方式 |
| --- | --- | --- | --- | --- | --- |
| `water-tank` 屋頂水塔 | 屋頂設備與天際線 | `public/assets/environment/models/water-tank.glb` | 0.95 × 0.95 × 1.1 | 缺 GLB/glTF。部分平屋頂使用程序圓柱、底座和頂蓋。**P1** 做 | Blender 共用直立桶與支架，烘焙環肋 |
| `air-conditioner` 冷氣機 | 窗旁室外機 | `public/assets/environment/models/air-conditioner.glb` | 0.31 × 0.85 × 0.5 | 缺 GLB/glTF。部分臨街樓層使用程序箱體及格柵。**P1** 做 | Blender 出共用外機、支架；風扇與格柵以貼圖烘焙 |
| `garden-wall` 圍牆 | 住宅界面及院落分隔 | `public/assets/environment/models/garden-wall.glb` | 0.2 × 2 × 1.2 | 缺 GLB/glTF 與對應掛載；建築牆體另由 GIS 足印擠出。**P2** 做 | Blender 出直段、轉角、柱頭或透空變體；依參考尺寸調整 |

## 港口設施

| ID／名稱 | 用途 | 正式檔案路徑 | 長 × 寬 × 高 | 目前使用及是否要做 | 建議製作方式 |
| --- | --- | --- | --- | --- | --- |
| `fishing-boat` 漁船 | 港灣停泊船與岸邊景觀 | `public/assets/environment/models/fishing-boat.glb` | 7.5 × 2.7 × 3.2 | GIS 圖幅缺 GLB/glTF，舊示範街景有程序船影。**P1** 做 | Blender 依有權使用的船體、甲板及側視參考還原；AI 只做草稿，船身與水線需校準 |
| `port-fixture` 港口設施 | 碼頭小型設施的通用槽位 | `public/assets/environment/models/port-fixture.glb` | 0.7 × 0.7 × 1.3 | GIS 圖幅缺 GLB/glTF，而且 Manifest 尚未指定型式；舊示範街景有程序碼頭。**P1** 先確認現場型式再做 | Blender，分開登錄確認過的繫纜柱、護舷等設施 |

## 其他與實際檔案統計

這 20 個 ID 已按主要用途歸入上述五類，其他類為零。根目錄 `public/assets/models/` 還有角色用 Casual Walker、Quaternius 跑步與跳躍資產，皆不屬於這批模型。

| ID | 現用完整路徑 | 頂點 | 三角面 | 主檔 bytes | 含外部依賴 bytes | primitives | 來源 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `island-tree` | `public/assets/models/island-tree/saunter-tree.glb` | 22,650 | 10,577 | 1,060,256 | 1,060,256 | 3 | Island Tree 01，Rob Tuytel、Rico Cilliers |
| `coastal-shrub` | `public/assets/models/shrub_02/saunter-shrub.glb` | 4,152 | 3,818 | 555,468 | 555,468 | 4 | Shrub 02，Rico Cilliers |
| `sorrel` | `public/assets/models/shrub_sorrel_01/shrub_sorrel_01.gltf` | 2,844 | 3,319 | 17,428 | 1,186,333 | 11 | Shrub Sorrel 01，Rico Cilliers |
| `street-lamp` | `public/assets/models/street_lamp_01/saunter-lamp.glb` | 2,130 | 2,659 | 703,288 | 703,288 | 3 | Street Lamp 01，Josh Dean |
| `shore-boulder` | `public/assets/models/namaqualand_boulder_02/saunter-coast.glb` | 3,146 | 4,197 | 1,137,632 | 1,137,632 | 1 | Namaqualand Boulder 02，Greg Zaal、Rico Cilliers |

上表五項皆為 Poly Haven **CC0 1.0**，修改方式與作者見[專案素材署名](../public/assets/models/ASSET-CREDITS.md)與[官方授權](https://polyhaven.com/license)。其餘 15 項無主檔或外部依賴可量測。正式草和花卡片來自使用者提供的 Saunter WebP，依專案使用指示收錄；程序配件為專案程式生成。近景交叉卡片單株基礎為 12 頂點、8 三角面，遠景單片為 6 頂點、4 三角面。水塔、外機係建築區塊內的批次幾何，無獨立檔案大小。另查到 Manifest 部分中文來源及構圖欄位已被實際寫成問號，下次更新元資料時可用使用者提供的資料與署名檔修復。

## 建築外觀系統

- **生成**。Layer 02 由局部投影建築足印、高程、標籤及道路網組成結構描述。Layer 03 擠出牆與基座、三角化屋面，依道路選正面，再用固定種子配置窗框、門、窗台、陽台、遮棚、無字招牌、鐵捲門、管線、空調與水塔。牆面和屋面按材質合批，小件依約 80 m 區塊及材質實例化，近景細節在俯瞰關閉，第三人稱距離約 210 m。
- **已有類型**。暖白抹灰、磁磚、磚及金屬外牆，住宅式木門、店面玻璃或鐵捲門，金屬或混凝土屋面。幾何實作是平屋頂、雙坡與單坡三種。OSM 四坡或金字塔屋頂標籤目下歸入雙坡近似。
- **來源覆蓋率**。目前目錄有 1,921 個逐圖幅建築記錄，按 OSM ID 去重為 1,868 棟。有 1 筆樓層、2 筆四坡屋頂標籤，明確高度、牆面材質、屋頂材質各 0 筆。儲存欄位為 `osmId`、投影多邊形 `geometry`、建築分類 `building`、`heightM`、`levels`，另有區域標籤 `directHeight`、`roof`、`roofMaterial`、`material`。足印、道路、標籤及 DEM 有資料來源。入口朝向、尺寸、窗門配置、地方立面與大部分高度依道路距離、足印面積、樓層或固定種子推估。樓層轉高度採每層 3.1 m 估算。
- **結構化描述可行性**。現有產生器已經可以自動排出上述立面細節，可作為擴充基底。尚無逐棟、逐立面的正式描述格式。建議以 `geographicFeatureId` 連到立面邊索引、樓層和開口尺寸，分欄紀錄屋頂型式與坡度、遮棚、陽台、設備錨點、材質與來源。欄位可註明實測、照片核對或推估，缺項沿用現有規則。
- **逐棟替換**。先保存可使用的參考照片及權利依據，拍攝正面、兩側與可見屋頂，記下比例尺和 GIS 足印對照。用 Blender 或獨立工具輸出公尺、Y 向上、自包含 GLB。在 Manifest 的 `models` 登錄路徑、來源、授權與 `ready`，再以 `buildingOverrides["osm:way:<ID>"]` 指定 `assetId`、`reference`、`headingDegrees`、`offsetMeters`、`scale`。現有程式將視覺模型放到足印頂點平均位置與地形基準，並校正包圍盒底部中心。碰撞代理在替換前獨立建立，位置、道路網與地形沿用 GIS；匯入後要檢查挑檐、台階和側牆與既有碰撞是否一致。
- **擺設與工具獨立**。`buildingOverrides` 目前為空，十一圖幅亦無登錄 `placements`。新道具即使已註冊，通常仍要補圖幅掛載點；水塔和外機需再接到立面錨點，才可自動替換程序件。glTF 是交換格式，照片、描述及授權紀錄存於專案。AI Image-to-3D 可選用於初稿，尺寸、拓樸、UV、LOD 及 GIS 對齊在本機驗收，執行期只載入成品。

## 面數與貼圖預算建議

以下是每件近景資產的起始預算，需以同一街道與裝置實測。上一輪落日海岬軟體渲染僅約 2 FPS，約 114 draw calls、29.1 萬三角面；現階段優先用替代件交換預算。控制材質數、Alpha 疊層及投影，比看 GLB 大小更能抓出瓶頸。

| 類別 | 近景三角面／件 | 貼圖建議 | LOD 與實例化 |
| --- | ---: | --- | --- |
| 自然植栽 | 樹木或棕櫚 4,000–8,000；灌木 300–1,200；草花維持現有 4–8 | 樹木 1024px 共用圖集，小植栽 512–1024px，Alpha Test | 中景樹 1,500–3,000 面；遠樹 200–800 或低面卡片；按物種與區塊實例化。保留現有卡片距離 58／102 m，草花關閉投影 |
| 自然地景 | 礁岩 1,000–3,000，少量主礁石可到 5,000 | 512–1024px 共用或材質平鋪，凹凸烘焙 | 300–800 面中景、遠景低面，岩石變體共材質 |
| 街道生活物件 | 機車 1,200–3,000、腳踏車 900–2,000；桿、牌、椅、郵筒 120–800 | 小件共用 512–1024px，輪胎與格柵烘焙 | 中景約原面數的 30–50%；小物件可在 60–100 m 裁切；重複件依 32–64 m 分區實例化 |
| 建築附屬物件 | 外機 150–400、水塔 200–600、每段圍牆 80–300 | 256–512px 圖集，重用既有金屬與混凝土 | 格柵、水塔環肋烘焙；與同材質附件分區共批；遠處留輪廓 |
| 港口設施 | 船 2,000–5,000；小型港設 100–600 | 船體 1024px，小件 256–512px | 中景船 800–1,800；遠景 200–500；重複護舷與繫纜柱用實例化 |
| 單棟精細建築 | 一般 2,000–6,000，少量地標 8,000–15,000 | 優先共用正式平鋪材質；局部立面圖集 1024px，少量地標才用 2048px | 近景 1–3 個材質；中景壓平窗門附件，遠景回到足印屋殼。新 GLB 值得補上專用 LOD 並限制投影，現有替換路徑目前採全模型 |

## 依優先順序的待製作清單

1. **P1 首批**：白沙港埠的漁船、現地確認的港口設施；街廓共用的機車、電線桿、路牌、水塔、冷氣機。同時挑選 1–2 棟可取得合法多視角照片的建築試做逐棟替換。
2. **P2 第二批**：厚石礁岸礁岩變體、棕櫚、地方型路燈、盆栽、分段圍牆。
3. **P3 第三批**：腳踏車、長椅、郵筒；在參考圖能確定位置時安排掛載。
4. **P4 延後**：闊葉樹和灌木先保留，海岸地被先合批，草叢與野花繼續用正式卡片。需要近景特寫或高品質設定時，再排替代模型。
