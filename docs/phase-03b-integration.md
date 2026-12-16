# Saunter Phase 03B｜大型樹冠與多層次植栽

白沙港埠三民路 117.47 公尺示範段沿用 Phase 03A 的建築、鋪石和道路。落日海岬、厚石礁岸及其他圖幅共用同一套植栽與材質載入規則。OSM 既有樹位由場景原本的 GIS 路徑保留，群聚位置、樹形、花色與庭院配置屬地方美術推估。

## 原稿、圖集與實際格位

六張原稿均為 WebP RGBA，Alpha 取值範圍含 0 與 255。灰底只用於驗收預覽；原稿內有效透明區域沒有嵌入棋盤格。原稿與兩個衍生檔共同存放於 `public/assets/environment/vegetation/`。原稿為 `<ID>.webp`，正式版為 `<ID>-phase03b.webp`，執行版為 `<ID>-phase03b-runtime.webp`。

| 素材 | 原始 → 正式 → 執行版 | 格位順序 |
|---|---|---|
| 闊葉枝葉 | 1254² → 2048² → 1024² | 密葉扇、開枝、直立葉扇、水平疏枝 |
| 大型樹冠 | 1254² → 2048² → 1024² | 向陽葉簇、深綠葉簇、疏層葉簇、圓厚葉簇 |
| 棕櫚羽葉 | 1774×887 → 4096×2048 → 2048×1024 | 掃向右羽葉、下垂雙羽葉、拱形右羽葉、長下垂雙羽葉 |
| 攀藤 | 1254² → 2048² → 1024² | 密垂、拱形、牆角垂掛、開花垂藤 |
| 九重葛 | 1254² → 2048² → 1024² | 直立紫紅、下垂粉花、粉白相間、弧形紫紅 |
| 蕨類 | 1254² → 2048² → 1024² | 放射羽葉、帶葉、細羽、弧形羽葉 |

以實際 Alpha 裁切每格，兩側保留至少 32 px，執行版等比保留 16 px。邊界 RGB 向透明區延伸，採無損 WebP 保存透明像素中的顏色。正式版與執行版使用同一組正規化 UV，`pivot` 是相對各格裁切內容的下左原點。預覽上的黃點標出錨點。枝葉採下方偏側貼合枝梢，樹冠使用葉簇中心，棕櫚旋轉到葉柄往葉尖的長軸，攀藤以頂端固定，蕨類以接近根部固定。九重葛保留部分自然垂梢。

[原稿總覽](../artifacts/saunter-phase03b-sources.jpg) · [枝葉](../artifacts/saunter-phase03b-atlas-broadleaf-branch.jpg) · [樹冠](../artifacts/saunter-phase03b-atlas-broadleaf-crown.jpg) · [棕櫚](../artifacts/saunter-phase03b-atlas-palm-frond.jpg) · [攀藤](../artifacts/saunter-phase03b-atlas-vine-decal.jpg) · [九重葛](../artifacts/saunter-phase03b-atlas-bougainvillea-cards.jpg) · [蕨類](../artifacts/saunter-phase03b-atlas-fern-cards.jpg) · [24 格 UV、錨點與裁切框](../artifacts/saunter-phase03b-preprocessing.json)

## 渲染與放置

- 闊葉樹沿用原 GLB 枝幹。從枝條 primitive 的高處按空間方向取樣掛點並轉為世界座標。寬展、偏圓和高層次三種形體，各有六個穩定核心葉簇位置。中、近景逐級加上內層及枝端，共用卡片以 3 × 3 分段形成淺曲面，共用卡片以 3 × 3 分段形成淺曲面，遠景保留同一冠形與位置，並沿用低面數樹幹。闊葉與棕櫚的樹幹、核心葉層分別共用 286 m 和 210 m 的水平裁切上限，分區中心一致。斜角近看仍可辨識部分交疊葉片的曲面邊緣。
- 棕櫚以既有 GLB 樹幹的最上部截面作為接點；每株葉片包含近水平成熟葉與較挺立的葉層。羽葉沿有五段的彎曲卡片延伸，角度與寬幅依固定亂數變化。成對羽葉格保留成對輪廓，極近看仍可辨識葉片共用曲面。
- 攀藤貼在住宅朝街立面的空白牆角，離牆 3.5 cm，挑選前先避開門窗。九重葛靠近住宅側的可種植區，以三個方向組成立體花叢；蕨類分布在部分樹冠下並避開道路、硬鋪面、裸岩和港區。這次攀藤未延伸至圍牆及陽台，九重葛也尚未套用到陽台和獨立花盆。
- 坡地補植優先選取既有自然綠地分類，僅在符合淨空、坡度及高度的區域增加少量推估林團。地面的混合介面沿用現有草地與土壤，只調整樹基周圍地表材質的權重。草叢、野花和原有灌木提供其餘低層植被。遠離林團的開放坡面仍保有大片草地。
- 六張圖集各共用一個表面材質與一個深度材質。Alpha test、mipmap、分區實例、視錐與距離裁切沿用現有渲染流程。GPU 風動以錨點與位置決定相位和振幅，遠距淡出。葉簇保有受光與內層色差，精簡選定卡片投射近景陰影；交叉卡片自身透過葉色塑形，以避免近共面時的自遮蔽條紋。植栽卡片未加入腳底射線或碰撞代理。
- [Manifest](../public/assets/environment/manifest.json) 以 `vegetationAtlases` 管理實際檔名、來源、授權依據與 fallback。原 GLB 記錄保留。新素材為使用者透過 ChatGPT 製作並交付 Saunter 的專案美術；專案使用依據不另宣稱外部授權。

## 實際瀏覽器截圖

[固定相機前後並排](../artifacts/saunter-phase03b-comparison.jpg) · [相同闊葉樹與棕櫚 LOD 並排](../artifacts/saunter-phase03b-lod-comparison.jpg) · [六張場景特寫](../artifacts/saunter-phase03b-details.jpg) · [相機與場景資料（前）](../artifacts/saunter-phase03b-before.json) · [相機與場景資料（後）](../artifacts/saunter-phase03b-after.json)

| 視角 | Phase 03A | Phase 03B |
|---|---|---|
| 落日海岬街景 | [之前](../artifacts/saunter-phase03b-before-cape.png) | [之後](../artifacts/saunter-phase03b-after-cape.png) |
| 厚石礁岸坡地 | [之前](../artifacts/saunter-phase03b-before-coast.png) | [之後](../artifacts/saunter-phase03b-after-coast.png) |
| 棕櫚完整樹冠 | [之前](../artifacts/saunter-phase03b-before-palm.png) | [之後](../artifacts/saunter-phase03b-after-palm.png) |
| 棕櫚羽葉 | [之前](../artifacts/saunter-phase03b-before-frond.png) | [之後](../artifacts/saunter-phase03b-after-frond.png) |
| 三民路街道 | [之前](../artifacts/saunter-phase03b-before-port-street.png) | [之後](../artifacts/saunter-phase03b-after-port-street.png) |
| 樹冠及鋪石樹影 | [之前](../artifacts/saunter-phase03b-before-shade.png) | [之後](../artifacts/saunter-phase03b-after-shade.png) |
| 開闊坡地與遠景 | [之前](../artifacts/saunter-phase03b-before-hill.png) | [之後](../artifacts/saunter-phase03b-after-hill.png) |
| 闊葉樹枝梢 | [之前](../artifacts/saunter-phase03b-before-branch.png) | [之後](../artifacts/saunter-phase03b-after-branch.png) |
| 同一闊葉樹近景 | [之前](../artifacts/saunter-phase03b-before-tree-near.png) | [之後](../artifacts/saunter-phase03b-after-tree-near.png) |
| 同一闊葉樹中景 | [之前](../artifacts/saunter-phase03b-before-tree-mid.png) | [之後](../artifacts/saunter-phase03b-after-tree-mid.png) |
| 同一闊葉樹遠景 | [之前](../artifacts/saunter-phase03b-before-tree-far.png) | [之後](../artifacts/saunter-phase03b-after-tree-far.png) |
| 住宅入口 | [之前](../artifacts/saunter-phase03b-before-entry.png) | [之後](../artifacts/saunter-phase03b-after-entry.png) |
| 牆面固定視角 | [之前](../artifacts/saunter-phase03b-before-vine.png) | [之後](../artifacts/saunter-phase03b-after-vine.png) |
| 蕨類與樹下植被 | [之前](../artifacts/saunter-phase03b-before-understory.png) | [之後](../artifacts/saunter-phase03b-after-understory.png) |
| 角色行走 | [之前](../artifacts/saunter-phase03b-before-walking.png) | [之後](../artifacts/saunter-phase03b-after-walking.png) |

[寬展樹冠](../artifacts/saunter-phase03b-detail-shape-0.png) · [偏圓樹冠](../artifacts/saunter-phase03b-detail-shape-1.png) · [高層次樹冠](../artifacts/saunter-phase03b-detail-shape-2.png) · [牆面攀藤](../artifacts/saunter-phase03b-detail-vine-decal.png) · [建築旁九重葛](../artifacts/saunter-phase03b-detail-bougainvillea-cards.png) · [蕨類](../artifacts/saunter-phase03b-detail-fern-cards.png) · [落日海岬植被](../artifacts/saunter-phase03b-after-cape-canopy.png) · [礁岸裸露地表](../artifacts/saunter-phase03b-after-reef-edge.png)

## 實走效能

AMD Radeon 880M／ANGLE D3D11，1440 × 900、原三民路路線、相同暖機和鍵盤控制。使用相同取樣語義與角度，數據同時含所有 3D 場景成本。

| 指標 | Phase 03A | Phase 03B |
|---|---:|---:|
| 平均 FPS | 71.37 | 65.37 |
| 1% Low FPS | 31.59 | 23.15 |
| 平均幀時間 | 14.01 ms | 15.30 ms |
| 平均 Draw calls | 157.51 | 145.69 |
| 平均三角面 | 501,259 | 454,871 |
| 平均 GPU 貼圖數 | 85.63 | 88.41 |
| 最慢一幀 | 50.0 ms | 92.4 ms |
| 行走距離 | 108.00 m | 108.02 m |

本次 3,923 幀的幀時間標準差為 5.99 ms。平均達標，1% Low 較基準下降。第一輪曾測得 566.8 ms 長幀。其後精簡陰影與清理舊分頁的平面卡片版本測得 69.25 FPS、27.36 FPS 低位，曲面卡片版本保留更多葉片空間轉折並改用本表成績。各輪條件與版本有變動，不能用兩次走路數值分離各項成本。面數下降與移除舊葉片 primitive 一致；新材質仍有 Alpha 層重疊與影圖取樣成本。尚無 GPU timer query 分項資料，無法將 Alpha overdraw、陰影和 Shader 各自換算為毫秒。角色和攝影機使用原 BVH 及碰撞路徑。LOD 批次計數已寫入渲染樣本。

[Phase 03A 基準](../artifacts/saunter-phase03a-walk-benchmark.json) · [Phase 03B 原始逐幀資料](../artifacts/saunter-phase03b-walk-benchmark.json)

## 素材下一步

後續棕櫚素材建議每格只交一支完整羽葉，葉柄落於指定錨點、葉尖朝畫面上方。樹冠素材可增加側面狹長與內層薄葉變體，避免不同方向的葉簇有相同厚度。攀藤可交細長貼牆枝條、水平牽引枝和頂端垂掛的獨立格，方便圍牆與陽台應用。自然草地混合素材依原規格提供可無縫平鋪且無固定投影的底色；本次透過既有草地、土壤材質建立可接替的混合權重。

```powershell
py -m pip install Pillow numpy
py scripts/prepare-phase03b.py
node scripts/capture-phase03b.mjs 9253 after
$env:SAUNTER_BENCH_PREFIX='saunter-phase03b'
node scripts/capture-phase02.mjs 9253 walk
```


## 圖幅及視角統計

| 圖幅 | 大型闊葉 | 中型闊葉 | 棕櫚 | 攀藤 | 九重葛 | 蕨類 | 枝端卡 | 冠層卡 | 寬／圓／高 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3826-E183000-N2469000 | 20 | 32 | 5 | 0 | 8 | 72 | 260 | 624 | 20/17/15 |
| 3826-E183000-N2470000 | 22 | 27 | 4 | 1 | 6 | 60 | 245 | 588 | 17/18/14 |
| 3826-E184000-N2469000 | 21 | 31 | 6 | 0 | 4 | 71 | 260 | 624 | 17/11/24 |
| 3826-E184000-N2470000 | 19 | 33 | 1 | 2 | 21 | 76 | 260 | 624 | 19/20/13 |
| 3826-E184000-N2471000 | 20 | 32 | 3 | 0 | 16 | 74 | 260 | 624 | 15/21/16 |
| 3826-E184000-N2472000 | 24 | 28 | 4 | 0 | 0 | 76 | 260 | 624 | 12/17/23 |
| 3826-E185000-N2470000 | 22 | 30 | 4 | 1 | 6 | 72 | 260 | 624 | 16/18/18 |
| 3826-E185000-N2471000 | 27 | 25 | 0 | 0 | 15 | 72 | 260 | 624 | 9/27/16 |
| 3826-E185000-N2472000 | 30 | 22 | 0 | 0 | 27 | 66 | 260 | 624 | 23/12/17 |
| 3826-E186000-N2471000 | 21 | 31 | 7 | 0 | 7 | 76 | 260 | 624 | 17/19/16 |
| 3826-E186000-N2472000 | 75 | 35 | 2 | 1 | 34 | 168 | 550 | 1320 | 48/32/30 |

大型闊葉以 6 m 為界。每棵闊葉樹有六個主冠錨點、十張核心卡、兩張中景補卡，枝端最多五張。以下核心、中、近是距離判斷保留的卡片批次統計；視錐株數對個別卡片包圍球估算，送繪株數則計入被送往 GPU 的整個實例批次。地圖遮擋及像素級覆蓋未排除。

| 固定相機 | 核心／中／近卡 | 視錐株 | 送繪株 | 視錐卡 | 送繪卡 |
|---|---:|---:|---:|---:|---:|
| cape | 352/12/0 | 8 | 12 | 80 | 106 |
| cape-canopy | 375/4/5 | 7 | 8 | 70 | 80 |
| coast | 241/2/0 | 9 | 9 | 83 | 83 |
| palm | 249/2/0 | 9 | 9 | 83 | 83 |
| frond | 249/2/0 | 8 | 8 | 80 | 80 |
| reef-edge | 249/2/0 | 0 | 0 | 0 | 0 |
| port-street | 920/48/35 | 34 | 39 | 313 | 341 |
| shade | 920/48/35 | 9 | 9 | 64 | 64 |
| hill | 857/54/25 | 14 | 25 | 133 | 264 |
| branch | 920/48/35 | 7 | 9 | 58 | 64 |
| tree-near | 923/48/35 | 9 | 11 | 64 | 77 |
| tree-mid | 902/56/40 | 9 | 19 | 92 | 209 |
| tree-far | 885/50/10 | 22 | 27 | 222 | 286 |
| entry | 920/48/25 | 20 | 30 | 162 | 226 |
| vine | 920/48/25 | 20 | 27 | 159 | 224 |
| understory | 920/48/35 | 9 | 9 | 61 | 64 |
| walking | 920/48/35 | 36 | 47 | 338 | 432 |

## 回歸驗證

11 片圖幅均載入旅人，出生點可通行，兩種攝影模式皆可切換。六張貼圖在瀏覽器回傳 HTTP 200。連續切換的 10 次離場中，新植栽資源共觀察到 1436 個、100 個、50 個 Geometry、Material、Texture 對應的 dispose 事件，逐圖幅事件數與追蹤資源數相符。

走路、跑步、跳躍、接地、建築與水域阻擋、道路探索記錄、景點收藏和旅行冊均通過。另以 1,020 次 BVH／原始射線比對驗證等價，並檢查攝影機避障、港池、水域和行程保存。正式 Vite 建置、場景 TypeScript、GIS 目錄及 POI 資料檢查通過。既有 Vue 編譯旗標及 Vite chunk 提示仍會顯示。

[角色與景點回歸](../artifacts/saunter-phase03b-movement-qa.txt) · [BVH、避障與行程](../artifacts/saunter-phase03b-rays-qa.json)
