# Saunter Phase 03D｜自然地表與海岸美術

## 素材與備份

原圖均為使用者以 ChatGPT 製作並交付 Saunter 的 1254 × 1254 WebP。地表、岸壁和礁壁為 RGB，道路圖集為 RGBA，真實 Alpha 介於 0–255。原檔保留，可用前處理紀錄的 SHA-256 核對。正式版一律 2048²，瀏覽器執行版一律 1024²。未衍生法線或粗糙度貼圖，避免將筆觸、礁石孔洞畫法與岸壁污帶誤當高程。底色採 sRGB，材質採固定粗糙度，原岩面既有法線路徑仍可用。

| Asset ID | 原件相對於 `public/assets/environment/` | 平鋪 |
|---|---|---|
| `ground-gravel` | `materials/ground-gravel/base-color.webp` | 4 × 4 m，水平與垂直 |
| `grass-meadow-blend` | `materials/grass-meadow-blend/base-color.webp` | 7 × 7 m，水平與垂直 |
| `port-quay-wall` | `materials/port-quay-wall/base-color.webp` | 4 m 水平重複，垂直區間固定 |
| `reef-cliff` | `materials/reef-cliff/base-color.webp` | 4 m 沿岩棚側面，保留垂直層序 |
| `road-detail-decal` | `decals/road-detail-decal/base-color.webp` | 2 × 2 圖集，四格獨立使用 |

衍生圖放在各原件目錄內，檔名為 `base-color-phase03d.webp` 與 `base-color-phase03d-runtime.webp`。碎石和草地只校正 repeat 邊帶，草地另作輕量降彩。岸壁與礁壁保留原畫垂直色層，僅校正橫向接縫。礁壁仍有畫入的孔洞明暗，使用於朝向符合的岩棚側面。

道路圖集由左上至右下為 `hairline-cracks` 髮絲裂紋、`worn-edge` 路緣磨耗、`asphalt-patch` 修補塊及 `surface-specks` 表面斑點。路緣格旋轉 25° 使長邊接近沿路方向。每格使用中心 Pivot，正式版安全邊 32 px、執行版 16 px，RGB 延伸進透明區，兩版共用無因次 UV。各格數值及原圖裁切框見前處理紀錄。

[原圖／正式／執行版比較](../artifacts/saunter-phase03d-artwork-comparison.jpg) · [四格 UV 與 Pivot 預覽](../artifacts/saunter-phase03d-road-atlas.jpg) · [前處理 JSON](../artifacts/saunter-phase03d-preprocessing.json) · [碎石 3 × 3](../artifacts/saunter-phase03d-repeat-ground-gravel.jpg) · [草地 3 × 3](../artifacts/saunter-phase03d-repeat-grass-meadow-blend.jpg) · [岸壁橫向平鋪](../artifacts/saunter-phase03d-repeat-port-quay-wall.jpg) · [岩壁橫向平鋪](../artifacts/saunter-phase03d-repeat-reef-cliff.jpg)

## 地表、道路與海岸

- **微觀。** 7 m 草甸、4 m 碎石共用貼圖，依地表權重混入原草地與土壤；約 37–125 m 隨距離淡出，紋理使用經裁切的局部世界相位。既有硬質地面和岩面優先。
- **中尺度。** 坡度、DEM、道路淨空、港池與建築距離、土地利用及既有地表權重一併使用。道路距離使用分區索引，在場景載入時把權重寫入頂點。道路、草地與自然土壤的過渡以權重和不規則斑塊形成。樹基沿用 Phase 03B 與草、土的過渡，植栽卡片與樹冠 LOD 保留。
- **大尺度。** 以 EPSG:3826 世界位置取樣低頻場，跨格共用原點。此場負責開放坡地的顏色區塊；原本的細草 UV 在某些角度仍可能露出接縫。映射的硬鋪面、沙地及岩面優先，資料不足的碎石路肩標示為區域推估。城市水泥路緣和排水邊保留。
- **道路。** 真實 `paving_stones`／`sett` 在三民路跨界沿用同一鋪石相位。交會處的短柏油末端採小幅圓弧收尾，最大內縮 0.43 m，保留 GIS 中心線、寬度、路口的硬鋪面與通行判定。靠邊磨耗貼近實際路幅，其他格位依穩定種子和道路方向布置。每塊以九點射線貼合既有柏油，離可見面 8 mm，並驗證九點皆在柏油與陸域上。共用材質，約 65 m 分區裁切，獨立於接地與碰撞。
- **港壁。** 維持原有港池、水面及碼頭上部水泥，僅垂直面使用新底圖。U 為岸壁累積距離，V 在目前場景海面 −0.24 m 處定位到偏濕區，向上過渡到乾壁，垂直 clamp。此風化分布和高度呈現屬美術推估，港壁沿原有水域線。
- **礁棚。** 原有逐段岩棚使用各自的外輪廓與高度相位，造成許多內部切邊。厚石礁岸試段將貼在海側的狹窄岩棚先做聯集，再裁去陸面，使用連續的視覺高程。岩棚頂面用原本岩材，獨立側面沿輪廓取 U、依高度取 V。試段維持約 39 m 的原驗收範圍，不作為可碰撞或可通行地形。

[Manifest](../public/assets/environment/manifest.json) 記錄來源、專案使用依據、URL、Alpha、覆蓋尺寸、UV 和 fallback。工作區無 Git 中繼資料；修改前的關聯程式與 Manifest 已留在 `artifacts/phase03d-baseline-source/`。前幾階段記錄的 Three.js 重複匯入、Vue feature flag 和 Vite chunk 警告另列於回歸，下階段再統一處理。

## 瀏覽器畫面

[19 組固定相機前後比較](../artifacts/saunter-phase03d-comparison.jpg) · [材質與用法特寫](../artifacts/saunter-phase03d-details.jpg) · [相機與美術設定（前）](../artifacts/saunter-phase03d-before.json) · [圖幅測試與相機（後）](../artifacts/saunter-phase03d-after.json) · [三民路第三人稱](../artifacts/saunter-phase03d-after-walking.png) · [權重除錯](../artifacts/saunter-phase03d-weights.png)

| 視角 | 前 | 後 |
|---|---|---|
| 三民路街景 | [前](../artifacts/saunter-phase03d-before-street.png) | [後](../artifacts/saunter-phase03d-after-street.png) |
| 柏油與鋪石 | [前](../artifacts/saunter-phase03d-before-junction.png) | [後](../artifacts/saunter-phase03d-after-junction.png) |
| 柏油 | [前](../artifacts/saunter-phase03d-before-asphalt.png) | [後](../artifacts/saunter-phase03d-after-asphalt.png) |
| 路面磨耗 | [前](../artifacts/saunter-phase03d-before-wear.png) | [後](../artifacts/saunter-phase03d-after-wear.png) |
| 碎石路肩方向 | [前](../artifacts/saunter-phase03d-before-shoulder.png) | [後](../artifacts/saunter-phase03d-after-shoulder.png) |
| 入口 | [前](../artifacts/saunter-phase03d-before-entry.png) | [後](../artifacts/saunter-phase03d-after-entry.png) |
| 草地與水泥 | [前](../artifacts/saunter-phase03d-before-grass-border.png) | [後](../artifacts/saunter-phase03d-after-grass-border.png) |
| 樹根 | [前](../artifacts/saunter-phase03d-before-roots.png) | [後](../artifacts/saunter-phase03d-after-roots.png) |
| 地被 | [前](../artifacts/saunter-phase03d-before-understory.png) | [後](../artifacts/saunter-phase03d-after-understory.png) |
| 落日海岬坡地 | [前](../artifacts/saunter-phase03d-before-cape.png) | [後](../artifacts/saunter-phase03d-after-cape.png) |
| 草地近景 | [前](../artifacts/saunter-phase03d-before-meadow.png) | [後](../artifacts/saunter-phase03d-after-meadow.png) |
| 山坡中遠景 | [前](../artifacts/saunter-phase03d-before-hill.png) | [後](../artifacts/saunter-phase03d-after-hill.png) |
| 岸壁 | [前](../artifacts/saunter-phase03d-before-quay.png) | [後](../artifacts/saunter-phase03d-after-quay.png) |
| 水線 | [前](../artifacts/saunter-phase03d-before-waterline.png) | [後](../artifacts/saunter-phase03d-after-waterline.png) |
| 白沙港池 | [前](../artifacts/saunter-phase03d-before-harbor.png) | [後](../artifacts/saunter-phase03d-after-harbor.png) |
| 岩棚 | [前](../artifacts/saunter-phase03d-before-shelf.png) | [後](../artifacts/saunter-phase03d-after-shelf.png) |
| 礁岩頂面與側面方向 | [前](../artifacts/saunter-phase03d-before-cliff.png) | [後](../artifacts/saunter-phase03d-after-cliff.png) |
| 厚石礁岸 | [前](../artifacts/saunter-phase03d-before-coast.png) | [後](../artifacts/saunter-phase03d-after-coast.png) |
| 實際行走 | [前](../artifacts/saunter-phase03d-before-walking.png) | [後](../artifacts/saunter-phase03d-after-walking.png) |

## 實走效能

Chrome ANGLE / AMD Radeon 880M / D3D11，固定 1440 × 900，沿用三民路取樣腳本及暖機。三次各 60 秒，皆移動約 108.00 m。統計以每次測試等權平均。

| 測試 | 平均 FPS | 1% Low FPS | 平均幀時間 ms | P95 / P99 ms | 最長幀 ms | Draw calls | 三角面 | GPU 貼圖 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Phase 03C 歷史第一次 | 74.30 | 18.87 | 13.46 | 16.90 / 33.40 | 216.70 | 160.14 | 477,848 | 91.41 |
| Phase 03C 歷史第二次 | 91.43 | 51.93 | 10.94 | 16.70 / 16.80 | 41.80 | 153.89 | 464,002 | 92.42 |
| 同環境關閉 Phase 03D | 75.00 | 32.49 | 13.33 | 16.80 / 25.00 | 75.10 | 161.59 | 483,106 | 92.41 |
| Phase 03D 第一次 | 75.82 | 26.50 | 13.19 | 16.80 / 25.10 | 75.10 | 165.54 | 455,508 | 95.30 |
| Phase 03D 第二次 | 73.35 | 35.17 | 13.63 | 16.80 / 25.10 | 66.60 | 158.31 | 442,870 | 95.42 |
| Phase 03D 第三次 | 75.98 | 30.56 | 13.16 | 16.80 / 25.10 | 83.30 | 154.08 | 432,886 | 95.41 |
| Phase 03D 平均 | 75.05 | 30.75 | 13.33 | 16.80 / 25.10 | 75.00 | 159.31 | 443,755 | 95.37 |

三次平均 FPS 範圍 73.35–75.98，1% Low 範圍 26.50–35.17，幀時間標準差平均 4.99 ms。關閉功能的同環境單次對照有接近的平均幀率；Phase 03D 平均多約 3 張 GPU 貼圖，1% Low 較該次低 1.74 FPS。新地表片段有額外採樣，貼花依分區批次繪製。未以 GPU timer query 分離各項時間，幾何及 draw call 數也會隨能見度取樣改變。[基準與逐幀資料](../artifacts/saunter-phase03d-walk-benchmark.json)

## 回歸驗證

- 實際瀏覽器載入 11 個圖幅，逐一切換俯瞰與第三人稱並檢查旅人及起點。五張執行版貼圖均回傳 HTTP 200。首頁地球儀旋轉檢查實際讀回變動後的四元數。[圖幅與網路紀錄](../artifacts/saunter-phase03d-after.json) · [首頁地球儀](../artifacts/saunter-phase03d-globe-qa.json)
- 走路、跑步、跳躍、接地、建築及海岸碰撞、跨幅 DEM、道路進度、POI 收藏與旅行冊回歸通過。白沙港埠漁船位置仍回報 `WATER_COLLISION`，行程寫入並讀回成功；建築後方攝影機距離由設定 6.50 m 收至 4.53 m。6 個 BVH Mesh 共 1,224 筆對照，交點距離誤差 0。[移動與進度](../artifacts/saunter-phase03d-movement-qa.txt) · [BVH、避障與行程](../artifacts/saunter-phase03d-rays-camera-qa.json)
- TypeScript 場景入口檢查、`npm run scene:check`、221 筆 POI 資料與 `npm run build` 通過。主瀏覽器記錄既有 Vue feature flag 提示；BVH 對照工具另有 Three.js 重複匯入提示。正式建置保留 Vite 既有 chunk 大小提示。
- 19 組畫面逐一比對相機位置、四元數與 FOV，數值相同。五張原檔 SHA-256 均與前處理紀錄相符。
- 在 OSM 鋪石道 `osm:way:631441297` 穿越北、南相鄰圖幅的位置，兩支垂直射線分別取樣離接縫 2.5 cm 處。兩側 DEM 接縫高度相同；相隔 5 cm 的道路命中高差為 1.50 mm。扣除真實取樣距離後，重複 UV 相位殘差 U/V 為 0.000004／0.000088 圈。[北側](../artifacts/saunter-phase03d-seam-north.png) · [南側](../artifacts/saunter-phase03d-seam-south.png)
- 從白沙港埠切至厚石礁岸時，追蹤到的 146 個 geometry、3 個 material、3 張 texture 全部收到釋放事件。11 個圖幅取樣中 renderer 資源計數隨圖幅上下變動。這組測試涵蓋一次切換的精確釋放及一輪全圖幅，尚無長時間反覆切換的 GPU 記憶體曲線。[地表、跨幅與資源稽核 JSON](../artifacts/saunter-phase03d-surface-audit.json)

## Phase 03 十八種素材盤點

| 階段 | 已登記素材 | 有限制或 fallback 的使用情境 |
|---|---|---|
| 03A | window-atlas、door-storefront-atlas、paved-setts | 窗門圖集集中示範街廓。玻璃展示店面保留圖集及規則，示範路段主要屬住宅。 |
| 03B | broadleaf-branch、broadleaf-crown、palm-frond、vine-decal、bougainvillea-cards、fern-cards | 大樹沿用 GLB 枝幹，圍牆及陽台攀藤待整合，近距離仍可見部分曲面葉層。 |
| 03C | wall-weathering-decal、roof-red-tile、roof-corrugated-metal、awning-fabric | 三個示範圖幅啟用，平屋面及大多數原有遮棚保留。 |
| 03D | ground-gravel、road-detail-decal、grass-meadow-blend、port-quay-wall、reef-cliff | 草地與碎石共用規則，道路裝飾集中三圖幅，礁岩側面只驗收厚石礁岸試段。 |

## 仍待改善與 Phase 03E

實拍近景中，礁棚側面已有孔洞與風化層次，試段輪廓仍帶幾何折角。岸壁濕帶能對準水線，近處仍可見既有平直壁面。較高視角仍能看到部分既有草皮規則與偏直的人造鋪面，跨圖幅預覽仍以鄰近地形為主。部分陰影下的細裂紋辨識度偏低。長期建議以更多相機及 GPU timer query 分離地表、透明貼花與影圖成本，統一管理工具側 Three.js 匯入及 Vue feature flag，再評估 chunk 分割。海岸全域地形重建需另外的實際地理依據。

```powershell
py -m pip install Pillow numpy
py scripts/prepare-phase03d.py
node scripts/capture-phase03d.mjs 9253 after
node scripts/check-phase03d.mjs 9253
$env:SAUNTER_BENCH_PREFIX='saunter-phase03d'
node scripts/capture-phase02.mjs 9253 walk
npm run scene:check
npm run build
```

開發環境網址可使用 `?phase03d=off` 回到 Phase 03C 地表路徑、`?phase03d=no-decals` 停用新增道路貼花、`?phase03d=weights` 顯示權重。此開關僅用於本機驗證。

