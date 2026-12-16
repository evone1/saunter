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

正式預設為 B Balanced。使用 GPU 高覆蓋率固定相機短測、A／B／C 實拍及三路線配對實走驗收。固定視角 16 × 9 射線估計海面覆蓋 68.06%，不計植栽及小物件遮蔽。無 disjoint 的海面 GPU query 平均為 A 0.231 ms、B 0.300 ms、C 0.249 ms。單一固定鏡頭短測僅用於篩選。[Shader 與 GPU 查詢](../artifacts/saunter-phase03e4c-shader-audit.json) · [素材稽核](../artifacts/saunter-phase03e4c-material-audit.json)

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

## 04C-D 最終驗收（2026-12-16）

**保留 B Balanced。** 三條歷史路線每輪平均都超過 60 FPS，三民路仍有明顯長幀。此次未變更正式場景，現版另驗功能，未重跑實走。

### 證據與版本

以 d73e4ec 核對。海面、海床、白沫與焦散均已接入。islandScene.ts 只在 DEV 讀取上述參數，正式版沒有除錯遮罩。未找到待掛接的 4C 效果。與 phase04a-baseline-source 比對，oceanDetail.ts、environment.ts、materials.ts 和實走腳本一致，islandScene.ts 已變更。原樣本沒有 Git SHA，Git 基線始於 04B 後，無法證明整個場景同版。

[歷史彙總](../artifacts/saunter-phase03e4c-walk-benchmark.json) 與 [逐輪複核](../artifacts/phase04c-d/audit.json) 對應 artifacts/saunter-phase03e4c-{路線}-{off或on}-run{輪次}-walk-benchmark.json。18/18 有效，共 99,711 幀。確認 Radeon 880M、ANGLE D3D11、1440×900、路線一致、版本旗標、60–61 秒、行走超過 100 m、步行幀至少 97%、幀數與幀時間總和誤差小於 0.1 ms。只有 Vue 旗標警告。無可比載入時間、顯存位元組或實走 GPU 計時。

### 實走前後比較

三輪等權平均，最長取三輪最大值，≥50 ms 為三輪合計幀數。各輪以平均幀時間換算 FPS，最慢 1% 幀的平均時間換算 Low，P95、P99 採排序後向上取整。時間單位為 ms，資源為渲染取樣平均。

| 路線 | 版 | FPS | 1% Low | 平均 | P95 | P99 | 最長 | ≥50 ms | calls | 三角面 | 紋理 | 幾何 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 白沙港 | A | 104.90 | 30.62 | 9.58 | 16.67 | 27.77 | 58.50 | 10 | 61.20 | 324729 | 83.00 | 77.30 |
| 白沙港 | B | 107.89 | 33.17 | 9.27 | 16.70 | 25.03 | 50.10 | 1 | 60.23 | 321305 | 83.00 | 77.31 |
| 厚石 | A | 87.97 | 24.78 | 11.37 | 16.80 | 33.37 | 74.90 | 28 | 113.60 | 189421 | 89.82 | 135.44 |
| 厚石 | B | 91.02 | 24.99 | 11.00 | 16.80 | 33.37 | 75.10 | 23 | 113.88 | 189666 | 90.83 | 135.37 |
| 三民路 | A | 84.63 | 23.29 | 11.82 | 16.83 | 33.40 | 66.70 | 36 | 177.59 | 454421 | 99.42 | 236.49 |
| 三民路 | B | 77.51 | 21.99 | 13.06 | 22.30 | 36.13 | 91.60 | 47 | 176.30 | 449876 | 99.37 | 235.62 |

三民路 A 各輪 83.4、83.5、86.9 FPS，B 為 83.2、83.5、65.8。第三輪 B 有 21 幀達 50 ms，保留該輪。港區 A 首輪也較慢。實走射線忽略遮蔽，各組覆蓋上限約 75%，無法代表街道可見水面。不能把組間差歸因於 Shader。固定相機 B 比 A 海面 GPU 平均多約 0.068 ms（原值相減），只代表該視角。功能開關只有影像差異，無法拆算各效果成本或估計 GPU 餘裕。

### 畫面判讀與限制

27/27 組重新比對圖幅、名稱、姿態、角色、FOV 和時間相符，兩版均無相機低於 DEM。11 張 JPG 比較圖與正式拍攝 JSON 可用。原始 PNG 未納入此工作樹，既有比較圖足以判讀，未重拍。早期編譯失敗的試拍未採用。

- 幾何方面，礁棚水線仍有直邊、轉角與分段，港壁輪廓銳利。白沫遮罩沿接觸邊集中，無法消除輪廓本身。
- Shader 方面，港池較平靜，外海由薄荷綠過渡至深藍。淺海俯視的焦散線條偏規律，近看像重複網紋。[功能差異](../artifacts/saunter-phase03e4c-image-differences.json) 中關閉白沫的水域中央裁切 RGB 差為零，不能據此否定岸邊效果。
- 材質方面，沙礫底色可辨，遠處碎礫細節仍併成色塊。礁棚表面明暗變化有限。
- 地理解析度方面，8 m 岸距無法還原狹小凹灣，0.32 m 接觸圖只補局部水線。深淺色帶為 regional-inference，沒有實測水深依據。
- 相機與測試方面，港口出口及海岬遠景未見明顯地平線斷裂或天空拼縫。厚石與海岬的 42 點只驗證共用網格與相位，未涵蓋環視天空或全島所有接縫。固定圖無法排除移動中的閃爍。

### 現版回歸

scene:check 11 圖幅、Gate 36/36、validate 4 筆零阻擋、POI 221 個唯一 ID、build 通過，vue-tsc 維持 14 個既有錯誤。舊 check-phase03e4c.mjs 在切換視角時找不到按鈕。改用 scripts/phase04a/regress-phase03e4c.mjs，僅改輸出目錄，5183／9253 新分頁執行。[瀏覽器](../artifacts/phase04c-d/browser-qa.json) 通過地球、11 圖幅、13 次轉場、VRM、俯瞰與步行、礁岸及港區。[碰撞](../artifacts/phase04c-d/collision-audit.json) 737＋840 點對歷史 off 基線零差異，[接縫](../artifacts/phase04c-d/seam-audit.json) 42/42，[資源](../artifacts/phase04c-d/resource-audit.json) 未報洩漏。僅見既有 Vue 旗標警告。未另做完整收藏、旅行冊、行程或各種角色動作的人工操作驗收。
