# Phase 03E-4C｜海水與淺海渲染

## 基準與資料

03E-4B 海面是一個 11,900 m 方形、不透明、水平 Mesh，位於場景 Y −0.24 m。原 192 × 192 的 RG DataTexture 分別記錄近岸距離及港池，按圖幅大小取樣；遠近均先計算五組 value noise，浪花再取一組。反光及舊浪花會在某些角度形成規律亮帶。03E-4C 的 A 路徑仍使用該 Shader 及遮罩。備份包含原始環境程式、場景、材質管理、Vite 設定、Manifest 與舊相機。

新版沿用 OSM 全局岸線、港池輪廓、已分類的沙岸／碎石岸，未改動 GIS、DEM、碰撞、水位或既有港壁。海床深度與分布標記為 regional-inference。

## 渲染

- 海面由同一個不透明 pass 繪製。近岸距離、港池柔化權重、沙岸權重及接觸距離使用對齊共同 EPSG:3826 網格的 8 m RGBA 資料。區域相位原點讓波面使用較小座標；沙地和碎礫 UV 亦根據投影原點週期對齊。
- 淺海以岸距、岸型及低頻色塊推估光吸收。視角及距離調整海床露出程度，同時在單一 Shader 裡混合柔和水色和天空反光。沿用 terrain 材質管理已載入的 sand 與 ground-gravel，不增加海床模型、反射 pass 或新貼圖。沙、礫尺寸為 6 m、4 m。較深水域退至海洋藍，遠距混入共用天際色。
- 自然白沫具有前進與衰減週期。礁棚及掛載礁石以實際近景三角面求 Y −0.24 m 截線，再烘焙至 0.32 m 的有限範圍資料貼圖；該局部資源獨立於 LOD。港池以較小振幅、速度、反光及白沫呈現。
- 焦散由近距離的兩組低強度曲線網紋近似，受推估深度、視角、港池及水面時間控制。地形、礁岩和岸壁照常遮蔽海面，因此只在由海面繪製的像素上合成。沿用既有海天 Linear-sRGB 與輸出色彩空間轉換。雲帶貼圖縱向投影保留，循環邊界以窄範圍跨邊混合。
- A 為舊海洋。B 的優先方向是清澈且柔和的海床與浪花。C 使用同一海床，調整稀疏反光的範圍與提高斷續白沫筆觸的權重。Performance 省略碎礫取樣及焦散；High 增加近景波紋並延長海床和焦散的視距。

## 驗收與重跑

正式候選為 B Balanced。使用 GPU 高覆蓋率固定相機短測、A／B／C 實拍及三路線配對實走驗收。固定視角 16 × 9 射線估計海面覆蓋 68.06%，不計植栽及小物件遮蔽。無 disjoint 的海面 GPU query 平均為 A 0.231 ms、B 0.300 ms、C 0.249 ms。單一固定鏡頭短測僅用於篩選。[Shader 與 GPU 查詢](../artifacts/saunter-phase03e4c-shader-audit.json) · [素材稽核](../artifacts/saunter-phase03e4c-material-audit.json)

- 開發版以 phase03e4c=off 或 ocean-style=a 回到舊路徑，ocean-style=b/c 選擇新版。ocean-quality 接受 performance、balanced、high；用 ocean-caustics、ocean-foam、ocean-seabed 設為 off 可分離各效果。
- ocean-debug 支援 shore-distance、shore-type、depth-inference、harbor-mask、foam、caustics、seabed。其輸出獨立於正式畫面。Balanced 的遠景只走岸距取樣，近景最多另外取沙、礫及礁接觸遮罩各一次。
- 場景程式調整 oceanDetail.ts、environment.ts、islandScene.ts、materials.ts。開發環境端口 5183，硬體 CDP 9253，軟體 CDP 9236。
- npm run scene:check、POI、TypeScript、npm run build 已通過。既有 chunk 警告保留。
- 可依進度以 scripts/run-phase03e4c-validation.ps1 重跑；已有效的長測樣本跳過。正式採集階段不併行建置、轉圖或其他瀏覽器測試。

[相機基準](../artifacts/saunter-phase03e4c-before.json) · [正式相機](../artifacts/saunter-phase03e4c-after.json) · [接續進度](phase-03e4c-progress.md)

## 實拍驗收

27 組 A/B 以相同位置、四元數、FOV、角色位置和 18 秒場景時刻拍攝，包含白沙港、厚石礁岸、落日海岬及大福港。沒有低於 DEM 的相機。B 的礁岸俯視可辨沙礫和較深的色塊，港池波紋較緩。C 在接觸白沫的筆觸更亮，B 的較低強度更適合作為日常探索預設。

同一礁岸相機的 18、22、26 秒影像在水下細節區具有可觀測變化。關閉焦散及海床的實拍分別分離光紋和底部顏色效果。白沫的差異集中於岸線及礁石交界，水域中央的取樣區在關閉白沫時顏色一致。

- [27 組正式 A/B 前後比較](../artifacts/saunter-phase03e4c-comparison.jpg) · [A/B/C](../artifacts/saunter-phase03e4c-render-comparison.jpg) · [海面細節](../artifacts/saunter-phase03e4c-ocean-details.jpg)
- [海床](../artifacts/saunter-phase03e4c-seabed-details.jpg) · [白沫](../artifacts/saunter-phase03e4c-foam-comparison.jpg) · [焦散](../artifacts/saunter-phase03e4c-caustics-comparison.jpg)
- [港池](../artifacts/saunter-phase03e4c-harbor-comparison.jpg) · [地平線](../artifacts/saunter-phase03e4c-horizon-comparison.jpg) · [三種品質](../artifacts/saunter-phase03e4c-quality-comparison.jpg) · [水面時間](../artifacts/saunter-phase03e4c-animation-comparison.jpg)
- [白沙港實走](../artifacts/saunter-phase03e4c-after-port-walking.png) · [厚石礁岸實走](../artifacts/saunter-phase03e4c-after-reef-walking.png)

## 限制與下一階段

海床深度不具測量依據。專案可先沿用現有手繪沙地及碎礫，實際珊瑚碎屑形狀有待合法近岸照片或測深資料。後續若要製作專用材質，沿用規格中的 subtidal-coral-rubble（2048² 正式、1024² 執行，5 × 5 m、RGB 無透明、雙軸無縫）。航行時遠處海床仍以色塊近似，既有岸壁和礁棚形狀在近景仍可辨識為程序生成。Phase 03E-4D 可沿用岸型與港池分類準備耐鹽植被分布，保持目前 GIS 遮罩和正常步行範圍。
