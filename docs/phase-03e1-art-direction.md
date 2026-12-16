# Saunter Phase 03E-1｜整體美術方向

## 階段紀錄

- 已盤點 Phase 03A–03D 的材質與渲染流程。工作區沒有 Git 中繼資料，原始程式及 Manifest 備份於 `artifacts/phase03e1-baseline-source/`。
- 已將三套候選整合進原 Art Profile，使用既有 GIS、材質、場景光源與批次接觸陰影。
- 已通過 TypeScript、場景目錄、POI、正式建置及移動／BVH 測試。固定相機及實走另有獨立紀錄。

## 盤點

舊圖的近處草地仍偏亮黃綠，與背光冠層差距大。屋簷下有明暗結構，部分窗面依視角仍像暗色平面。海面在近岸色彩很強，遠處靠固定霧帶收斂。草地原先把草紋、低頻黃綠底色與近距離草甸混合，再以現有暖日光和 ACES 輸出。遠處的細節淡出後，底色因占比上升而更明顯。

主 Renderer 為 Linear-sRGB 工作空間、sRGB 輸出及 ACES Filmic。正式底色按 sRGB 讀入，Normal／Roughness 以 NoColorSpace 取樣；貼圖保留 mipmap 與 anisotropy 4。天空採現有手繪雲帶和解析漸層，海面由岸距、港池遮罩及世界座標波紋計算。兩個環境 Shader 均直接做色彩空間轉換。方向光、Hemisphere 冷暖補光、PCF 影圖和地面的局部接觸陰影各自承擔不同尺度。

## 候選方案

| 方案 | 實作 |
|---|---|
| A · Phase 03D | 保留街廓光照覆寫、原接觸陰影、地表及水面參數。 |
| B · 自然手繪 | 方向光 2.06、天空補光 1.17、曝光 .95。稍降方向光亮部，接觸陰影改為冷灰藍，草甸和原草紋各自使用乘色，岸池與深海調整色彩並淡化亮點。窗材質降低金屬性並提高粗糙度。 |
| C · 柔和風格化 | 與 B 共用場景參數，在水泥、磁磚、磚牆及指定屋頂額外混入平滑的直接受光曲線，保留個別貼圖、高光模型和影圖。 |

所有方案共用同一批物件、角色模型及 GIS。B 為正式設定，C 保留作為建材受光對照。Vite 開發模式可用 `?art=a`、`?art=b`、`?art=c`，另可使用 `&art-quality=balanced` 比較 1024 陰影貼圖。預設維持各場景 1536／2048 的影圖預算。視覺差異來自材質、光源與原有環境 Shader，使用同一個場景 render pass。

港池比較最容易看出 B 的差異，近岸青色和反光點較柔和，遠側仍保有深淺。坡地黃綠也收斂，樹蔭與地面的對比仍在。B、C 的正午街道與入口差異很小，C 在這組畫面中的追加曲線未提供足夠可見的改善，因此選 B。地表改善屬於色彩與光線調整，原有大面積草皮與稀疏坡地的空間分布仍可辨識。

[修改前畫面盤點](../artifacts/saunter-phase03e1-baseline.jpg) · [A／B／C 固定視角](../artifacts/saunter-phase03e1-render-comparison.jpg) · [A／B 最終比較](../artifacts/saunter-phase03e1-final-comparison.jpg) · [第三人稱實際行走](../artifacts/saunter-phase03e1-after-walking.png) · [材質稽核](../artifacts/saunter-phase03e1-material-audit.json)

白沙港埠固定視角的短樣本約為 A 104、B 119、C 116 FPS；落日海岬及厚石礁岸三者均接近此瀏覽器的 120 FPS 更新上限。短樣本省略鏡頭及角色移動，只用來檢查三方案的基本渲染成本。瀏覽器回報支援 WebGL GPU timer query，這次未做分階段 GPU 計時。[相機、Profile 與短樣本](../artifacts/saunter-phase03e1-render-settings.json)

## 地表、角色與環境

- 建築和道具保留各自的 Base Color、Normal、粗糙度與模型內嵌材質。普通窗面繼續以漸層描述室內暗部和上緣天光；03A 門窗圖集仍按原契約取樣。
- 草甸及基礎草紋的乘色只進入自然地表權重，再與岩面、土、沙及硬質鋪面混合。03D 的世界 UV、碎石、磨耗貼花、港壁水線和礁棚仍沿用。
- 植栽沿用既有透明裁切、GPU 風動、LOD、樹冠深度材質與樹影。冷色補光和較中性的方向光同時作用於葉片、樹幹、道具和建築。
- 海面縮小反光亮點，視線貼近海面時增加少量地平線散射色。近岸與港池仍用 GIS 遮罩及岸距，空氣透視只作用於渲染。天空沿用原雲帶。
- 旅人沿用 VRM 材質及骨架。原始 GLB 中 15 組材質都有 `VRMC_materials_mtoon`。從瀏覽器觀察到角色 Shader 使用 sRGB 底色及 tone mapping。角色受光跟隨共同的方向光與曝光。接地邏輯及角色影圖路徑沿用。

## 60 秒實走

使用同一台 Radeon 880M、ANGLE D3D11、1440 × 900，沿用三民路路線與 3.2 秒暖機。A、B 交錯各跑三次。

| 方案／輪次 | FPS | 1% Low | 幀時間 ms | P95／P99 ms | 最長幀 ms | Draw calls | 三角面 | GPU 貼圖 | 距離 m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A 1 | 76.42 | 24.94 | 13.09 | 25.00／33.40 | 66.60 | 166.39 | 456,212 | 95.42 | 108.00 |
| A 2 | 71.82 | 19.39 | 13.92 | 25.00／41.80 | 108.20 | 160.26 | 443,477 | 94.40 | 108.00 |
| A 3 | 70.70 | 21.21 | 14.14 | 25.00／41.70 | 75.00 | 167.77 | 462,453 | 95.43 | 108.00 |
| A 平均 | 72.98 | 21.85 | 13.72 | 25.00／38.97 | 83.27 | 164.81 | 454,047 | 95.08 | 108.00 |
| B 1 | 72.78 | 24.64 | 13.74 | 25.00／33.40 | 66.70 | 169.56 | 469,839 | 95.42 | 108.00 |
| B 2 | 71.07 | 20.54 | 14.07 | 25.00／41.70 | 75.00 | 163.20 | 452,403 | 95.43 | 108.00 |
| B 3 | 71.14 | 23.61 | 14.06 | 25.00／33.40 | 75.00 | 163.69 | 454,587 | 95.43 | 108.02 |
| B 平均 | 71.66 | 22.93 | 13.96 | 25.00／36.17 | 72.23 | 165.48 | 458,943 | 95.42 | 108.01 |

B 各次均高於 60 FPS。和本次 A 相比，B 平均少 1.32 FPS，1% Low 高 1.08 FPS，P99 低 2.80 ms，平均最長幀低 11.04 ms。歷史 03D 為 75.05 FPS／1% Low 30.75 FPS；本次 A 與 B 均低於該次紀錄。不同輪次進入 LOD 與影圖可見範圍的取樣有差異，保留逐次範圍和原始資料供比較。[實走逐次結果及範圍](../artifacts/saunter-phase03e1-walk-benchmark.json)

## 回歸

TypeScript、`npm run scene:check`、`npm run build` 和 221 筆 POI 資料檢查通過。測到 1,224 次 BVH 射線對照，誤差為 0。走路、跑步、跳躍、建築與水域碰撞、跨幅 DEM、道路進度、收藏、旅行冊與行程保存通過。避障檢查量測相機由 6.50 m 收至約 4.53 m。既有提示包括 Vite chunk 大小、Vue feature flag，以及 BVH 對照腳本的 Three.js 重複匯入。[移動與收藏](../artifacts/saunter-phase03e1-movement-qa.txt) · [BVH 與避障](../artifacts/saunter-phase03e1-rays-qa.json)

11 片圖幅均完成載入及模式切換。首頁地球儀旋轉後四元數改變。白沙港埠切換至厚石礁岸時，抽樣追蹤的 146 份 Geometry、3 個 Material 和 3 張 Texture 全部收到釋放事件；跨幅鋪石的 5 cm 間距取樣高差為 1.50 mm，兩側 DEM 接縫差為 0。[圖幅載入](../artifacts/saunter-phase03e1-browser-qa.json) · [首頁](../artifacts/saunter-phase03e1-globe-qa.json) · [跨幅與釋放](../artifacts/saunter-phase03e1-supplemental.json)

## 美術限制與下一階段

窄窗及較深開口在強逆光仍可能像平面，屋頂與陽台的剪影主要受既有型體限制。03E-2 可先針對白沙港埠的臨街面，改善窗洞深度、檐口及陽台輪廓，延續目前的逐棟外觀 Schema。這一階段現有素材足夠；若後續重建真實店面或住宅，優先準備有使用權的正立面及斜角照片，並附對應建築 ID。

## 重跑

本機 Vite 埠為 5183，Chrome DevTools 埠為 9253。固定畫面使用同一組位置、四元數、FOV 和角色位置；截圖時隱去會遮住畫面的 POI 圖示，功能走獨立回歸。活動中的第三人稱行走另存一張。

```powershell
foreach ($v in 'a','b','c') {
  node scripts/capture-phase03e1.mjs 9253 $v short
  node scripts/capture-phase03e1.mjs 9253 $v extra
}
for ($i = 1; $i -le 3; $i++) {
  foreach ($v in 'a','b') {
    $env:SAUNTER_DEV_URL = "http://127.0.0.1:5183/?art=$v"
    $env:SAUNTER_BENCH_PREFIX = "saunter-phase03e1-$v-run$i"
    node scripts/capture-phase02.mjs 9253 walk
  }
}
node scripts/summarize-phase03e1.mjs
py scripts/contact-phase03e1.py
```
