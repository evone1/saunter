# Phase 03E-4B｜白沙港埠港口結構

## 來源與舊版

白沙港埠 3826-E186000-N2472000 沿用既有 OSM 港池 osm:way:232294174。港池多邊形已於 GIS 處理階段從陸域扣除，碼頭頂面沿用向陸約 5.2 m 的裁切鋪面及原 DEM。舊版岸壁以間距至多 2.5 m 切成單層垂直四邊形，由 DEM 延伸至 Y −0.26 m，僅比既有海面低 2 cm。岸壁的 V 在較高地段超出 clamped 貼圖，使上段出現拉長直條。基準共 1,852 個岸壁三角形，其中 312 個屬其他現有岸壁，新版保留該批次。

現場幾何欠缺可核實的防波堤、碼頭剖面、深度與泊位高度資料。本次新增截面和各邊造型採 regional-inference，沿用 OSM feature ID，沒有修改岸線、水域、DEM、道路、舊鋪面與通行判斷。

## 截面及美術

- `portQuay.ts` 依港池邊界合併連續段。近景共七個截面頂點，形成向陸蓋板、小倒角、外緣立面、牆肩及水下主體。蓋板最大約 0.43 m，受現有道路淨空和陸域約束；牆肩最大偏移約 0.07 m。暴露底部延伸至 Y −0.76 m，水位保持 Y −0.24 m。高度取樣以既有 DEM 為主。
- 轉角使用相鄰邊共用截面站點及限幅斜接。已知港池輪廓內的突出端隨原有輪廓收邊；若遇開放端且有可用的內縮寬度，可補端面。海面外沒有新增平台、防波堤或可通行結構。
- 使用既有 concrete 和 port-quay-wall 執行版。頂面為公尺尺度 UV，垂壁 U 為累積距離，V 在乾壁與水線範圍正規化並保留 ClampToEdge。施工接縫及低強度色差由 Shader 以約 4.6 m 間距計算；岸壁濕度以場景 Y 與同一海面高度計算。沒有新增貼花批次或貼圖。
- 近中遠景保留相同岸壁站點，減少中遠景截面數。LOD 依距離切換並使用遲滯，俯瞰強制遠景。幾何各兩批，所有材質依既有場景釋放機制管理。
- 前期維持 03E-4A 礁棚、03E-3 植栽、既有海水、港區配置及 GIS 資料。開發切換為 `?phase03e4b=off`／`?phase03e4b=on`。海面、地表和通行圖層不因本階段切換。之後若有合法港口剖面，可再調整海拔與構造細節。Phase 03E-4C 起步可用既有港池遮罩和已核准岸壁素材；精確淺海深度才需要可核實測深。

## 實際畫面

[固定相機前後](../artifacts/saunter-phase03e4b-comparison.jpg) · [港壁細節](../artifacts/saunter-phase03e4b-port-details.jpg) · [近中遠景](../artifacts/saunter-phase03e4b-lod-comparison.jpg) · [實走](../artifacts/saunter-phase03e4b-after-walking.png)

初拍保留了既有濕色紋理拉線問題。正式版本改為限制 V 範圍，斜看可辨認收邊、牆肩和主體深度。港區廣場的形狀、原 DEM 高差與既有道路仍可辨，施工細節以小尺度呈現。修正 entrance-water 至 Y 2.65 m，高於該視點目前 DEM 取樣約 0.53 m，前後用同一個修正相機。既有舊地底相機留在基準檔。

## 三段 LOD

| 模式 | 蓋板三角形 | 岸壁三角形 | 合計 | 頂點數 | 幾何與材質批次 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 近景 | 1,204 | 2,408 | 3,612 | 10,836 | 2 |
| 中景 | 602 | 1,204 | 1,806 | 5,418 | 2 |
| 遠景與俯瞰 | 602 | 602 | 1,204 | 3,612 | 2 |

三段保留 302 個連續截面站點與同一岸壁外輪廓。水平距離門檻為 70／82 m 與 177／195 m，依目前 LOD 使用遲滯。幾何生成稽核記錄零重複、零退化、零無效三角形；該檢查涵蓋建置缺陷，未對所有面對窮舉自交。15 組相機的座標、四元數、FOV 和水面動畫時間已由比較程式逐組核對；旅人位置亦一致。

[截面](../artifacts/saunter-phase03e4b-section-debug.png) · [線框](../artifacts/saunter-phase03e4b-geometry-debug.png) · [濕度](../artifacts/saunter-phase03e4b-wetness-debug.png) · [UV](../artifacts/saunter-phase03e4b-uv-debug.png)

## 檢查與重跑

修改場景檔為 `portQuay.ts`、`livingSurfaces.ts`、`islandScene.ts`。舊程式與相機基準已備份至 `artifacts/phase03e4b-baseline-source/`。Manifest 與 GIS 無變更。

- 使用本機 Vite 5183 並由 AMD Radeon 瀏覽器的 CDP 9253 執行 `scripts/capture-phase03e4b.mjs`。可按 `before`、`after`、`geometry`、`section`、`wetness`、`uv` 選擇畫面組。比較圖由 `scripts/contact-phase03e4b.py` 生成。
- `scripts/run-phase03e4b-validation.ps1` 按指定港池與控制路線依序保存 60 秒樣本及回歸。主路線 232294157:5 沿用現有約 112 m 路線，行走 108 m 為預期。全部已寫入的有效樣本由 `scripts/summarize-phase03e4b.mjs` 彙整。
- TypeScript、11 圖幅場景目錄、221 筆 POI 一致性檢查及 production build 均已通過。Build 仍有 bundle 體積警告。
- 數據以實際輸出的 [幾何稽核](../artifacts/saunter-phase03e4b-geometry-audit.json)、[碰撞稽核](../artifacts/saunter-phase03e4b-collision-audit.json)、[60 秒結果](../artifacts/saunter-phase03e4b-walk-benchmark.json) 為準。



<!-- performance:start -->
## 實體 GPU 實走

Radeon 880M／ANGLE D3D11、1440 × 900，3.2 秒暖機及 60 秒實走。建置、截圖、軟體渲染回歸分開執行。

| 路線 | 版本 | 次數 | 平均 FPS | 1% Low FPS | 平均 ms | P95／P99 ms | 最慢幀 ms | 幀時間 SD ms | Draw calls | Tris | Geometry | GPU Texture | 行走 m |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 白沙港邊 | off | 3 | 88.09 | 26.19 | 11.37 | 16.80／27.90 | 59.00 | 5.12 | 61.29 | 327278 | 73.32 | 83.00 | 108.38 |
| 白沙港邊 | on | 3 | 83.12 | 27.24 | 12.04 | 16.83／30.63 | 66.60 | 5.34 | 62.45 | 329248 | 77.36 | 83.00 | 108.36 |
| 三民路 | off | 3 | 66.41 | 22.40 | 15.06 | 25.07／33.47 | 158.30 | 6.29 | 178.24 | 457755 | 230.63 | 99.42 | 107.97 |
| 三民路 | on | 3 | 64.93 | 20.15 | 15.41 | 25.10／39.00 | 83.30 | 6.66 | 183.28 | 466030 | 236.45 | 99.40 | 108.01 |
| 厚石礁岸 | off | 1 | 68.55 | 19.82 | 14.59 | 25.00／41.60 | 166.50 | 6.54 | 114.24 | 190312 | 130.82 | 91.35 | 107.89 |
| 厚石礁岸 | on | 1 | 69.79 | 22.69 | 14.33 | 24.90／33.40 | 100.00 | 5.80 | 114.47 | 190612 | 130.29 | 91.35 | 108.03 |

除最慢幀取各組最大值，其他欄位為單次統計再取平均。港邊開啟版三次分別有 4,886／4,974／5,101 幀送繪港區。
<!-- performance:end -->

## 回歸結果

- 港池 On／Off 各 840 個探針，510 個落在水域阻擋。高度及阻擋原因差異為 0。新碼頭 Mesh 未加入地表或攝影機碰撞清單。港池內舊漁船的位置仍為 WATER_COLLISION。
- BVH 比對 1,224 次，最大差 0 m。既有相鄰圖幅 DEM 61 個取樣點的高程差為 0。走路、跑步、原地及行進中起跳、落地、建築與海岸阻擋、道路進度、POI、收藏、旅行冊及行程保存均通過。
- 地球儀旋轉、11 圖幅、13 次進場、12 次跨圖幅切換及兩種探索模式通過。兩次港區送繪後離場各收到 6 個 Geometry、2 個 Material、2 張底色 Texture 的 dispose 事件。厚石礁岸三段 LOD 仍存在，植栽及地被模組均已載入。未另外逐株驗證風動幅度。
- 開發版保留既有 Vue feature flag 警告；診斷程式另外載入 Three.js，觸發重複匯入警告，production build 保留大型 chunk 警告。

[瀏覽器 QA](../artifacts/saunter-phase03e4b-browser-qa.json) · [資源釋放](../artifacts/saunter-phase03e4b-resource-audit.json) · [角色與接縫](../artifacts/saunter-phase03e4b-regression-observations.json) · [BVH 與行程](../artifacts/saunter-phase03e4b-rays-qa.json) · [Build](../artifacts/saunter-phase03e4b-final-build.txt)

## 效能限制與後續

三民路補兩輪後，開啟版仍比同期對照多 5.53 ms 的 P99，1% Low 低 2.25 FPS。近港側可送繪中、遠景港壁，整體平均約多 5.05 draw calls，該差值含其他場景批次波動，未用 GPU timer 分離港壁成本。已將初版 4,776 面收斂至 3,612 面，再以最終幾何完成全部暖機與採集。白沙港主要路線平均維持 83.12 FPS，平均減少約 5 FPS，1% Low 未降低。厚石礁岸是一組無新版港壁的控制樣本。
修正入口相機的實拍仍可看見舊天空接縫，兩版在相同位置皆存在。此階段維持既有天空。港壁頂高依 DEM，局部仍有高陡剖面，精確高度與構造須有可核實的現地資料。
