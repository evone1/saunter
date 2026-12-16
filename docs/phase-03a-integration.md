# Saunter Phase 03A｜門窗圖集與三民路鋪石

整合範圍為 11 白沙港埠 Phase 02 三民路示範區，中心路段為 `osm:way:631441297`。23 棟臨街建築的選材採地方模板推估，既有 Building Appearance Schema 的照片、量測及個別覆寫優先。兩張圖集共用每種一個材質，鋪石沿用路面批次。場景離開時釋放貼圖與材質。

## 素材與前處理

所有輸入均為使用者透過 ChatGPT 製作、供 Saunter 專案使用的 RGB WebP，沒有 Alpha。原始檔保留為 `base-color.webp`。各目錄的正式輸出為 `base-color-phase03a.webp`，瀏覽器優先載入 `base-color-phase03a-runtime.webp`。檔案與格位詳見 [Manifest](../public/assets/environment/manifest.json) 及 [前處理記錄](../artifacts/saunter-phase03a-preprocessing.json)。

| 資產和放置目錄（相對於 `public/assets/environment/`） | 原始 | 正式 | 執行版 |
|---|---:|---:|---:|
| `atlases/window-atlas/` | 1774 × 887 | 4096 × 2048 · 252,454 B | 2048 × 1024 · 108,732 B |
| `atlases/door-storefront-atlas/` | 1774 × 887 | 4096 × 4096 · 858,722 B | 2048 × 2048 · 395,454 B |
| `materials/paved-setts/` | 1254 × 1254 | 2048 × 2048 · 630,398 B | 1024 × 1024 · 295,522 B |

兩張圖集個別依原圖內容裁切，去除分隔線與外部環境。4 × 2 格每側延伸 32 px，執行版為 16 px，正規化 UV 相同。玻璃暖光格降色溫與亮度，僅極少量高樓窗格選用。門板格保留板面，完整嵌件格保留門組內部五金、格柵或玻璃分隔。

鋪石保留中央三個較均勻受光的石列，以低頻亮度校正與窄邊混合保留石縫。覆蓋尺寸 (1.84 × 0.66 m)，約每列 0.22 m，沿道路局部切線展開 UV。混合交叉口的補面跟隨鋪石方向與相位，原始道路帶、碰撞與進度線仍使用 GIS。近景局部仍看得到重複的青苔與填縫，鋪石與柏油之間仍是兩種清楚可辨的材質邊界。Normal 和 Roughness 貼圖停用，粗糙度使用 0.93 常數。理由是同一 RGB 內含石色、陰影及接縫，從顏色直接推估容易引入假凹凸。

- [窗戶正式圖集](../artifacts/saunter-phase03a-preview-window-atlas.png) · [原圖](../artifacts/saunter-phase03a-original-window-atlas.png)
- [門與店面正式圖集](../artifacts/saunter-phase03a-preview-door-storefront-atlas.png) · [原圖](../artifacts/saunter-phase03a-original-door-storefront-atlas.png)
- [鋪石 3 × 3 平鋪](../artifacts/saunter-phase03a-setts-3x3.png) · [原圖](../artifacts/saunter-phase03a-original-paved-setts.png)

## 格位與 UV

按圖片由左到右、由上到下排列。左下為 UV 原點，每格從表格的 U 區間及所在圖集列的 V 區間組合 `[uMin, vMin, uMax, vMax]`。

| 格位 | U | 窗戶 | 門／店面 |
|---|---|---|---|
| 上 1 | .0078125–.2421875 | `cloud-reflection` 天空反射 | `shutter-blue` 藍灰鐵捲門 |
| 上 2 | .2578125–.4921875 | `sheer-right` 右側紗簾 | `shutter-silver` 銀灰鐵捲門 |
| 上 3 | .5078125–.7421875 | `frosted-silhouette` 磨砂玻璃與模糊輪廓 | `shutter-sliding-glass` 半開捲門及鋁框玻璃拉門 |
| 上 4 | .7578125–.9921875 | `blue-side-curtain` 藍灰玻璃與側簾 | `arched-grille` 拱形金屬格柵門 |
| 下 1 | .0078125–.2421875 | `swept-curtain` 側束窗簾 | `shop-display` 玻璃店面及展示窗 |
| 下 2 | .2578125–.4921875 | `muted-interior` 低彩暖色室內 | `diamond-grille` 菱形金屬格柵門 |
| 下 3 | .5078125–.7421875 | `frosted-plain` 素面磨砂玻璃 | `metal-single` 單扇金屬門 |
| 下 4 | .7578125–.9921875 | `wide-sheer` 全幅長紗簾 | `wood-double` 木雙開門 |

| 列 | 窗戶 V | 門與店面 V |
|---|---|---|
| 上 | .515625–.984375 | .5078125–.9921875 |
| 下 | .015625–.484375 | .0078125–.4921875 |

## 立面與分布

[選材規則](../src/scene/facadeArt.ts)採用建築用途、前緣可用寬度、樓層、窗型及穩定種子。擴寬捲門或玻璃入口時，只排除與入口重疊的底層窗，並跟隨調整模板遮棚。[立面網格](../src/scene/buildingFacades.ts)保留深度、外側收邊、門檻、窗框、窗格、外部防護欄及窗台；門圖集供應內部門框、把手及格柵，窗圖集供應窗簾與反射。室內外觀使用非自發光材質，原有分批與距離裁切機制持續生效。

三民路 23 處推估入口分布為拱形格柵 6、藍灰鐵捲門 4、銀灰鐵捲門 4、單扇金屬門 3、木雙開 3、鋁框玻璃拉門 2、菱形格柵 1。真實場景的這段臨街建築用途資料為住宅，因此此區玻璃商店展示格為 0。待有可使用的實際商業建物或合法外觀依據，再驗收展示窗在街景中的外觀。

## 瀏覽器比較

在 1440 × 900 的 Chrome WebGL 開啟原場景，修改前後使用相同相機座標、視角及 FOV。[修改前相機](../artifacts/saunter-phase03a-before.json) · [修改後相機、門型與 HTTP 載入](../artifacts/saunter-phase03a-after.json)

| 視角 | Phase 02 | Phase 03A |
|---|---|---|
| 第三人稱街道 | [之前](../artifacts/saunter-phase03a-before-street.png) | [之後](../artifacts/saunter-phase03a-after-street.png) |
| 窗戶 | [之前](../artifacts/saunter-phase03a-before-window.png) | [之後](../artifacts/saunter-phase03a-after-window.png) |
| 陽台與玻璃 | [之前](../artifacts/saunter-phase03a-before-balcony.png) | [之後](../artifacts/saunter-phase03a-after-balcony.png) |
| 住宅入口 | [之前](../artifacts/saunter-phase03a-before-entry.png) | [之後](../artifacts/saunter-phase03a-after-entry.png) |
| 鐵捲門方向 | [之前](../artifacts/saunter-phase03a-before-shutter.png) | [之後](../artifacts/saunter-phase03a-after-shutter.png) |
| 格柵門方向 | [之前](../artifacts/saunter-phase03a-before-grille.png) | [之後](../artifacts/saunter-phase03a-after-grille.png) |
| 玻璃入口方向 | [之前](../artifacts/saunter-phase03a-before-store.png) | [之後](../artifacts/saunter-phase03a-after-store.png) |
| 鋪石地面 | [之前](../artifacts/saunter-phase03a-before-setts.png) | [之後](../artifacts/saunter-phase03a-after-setts.png) |
| 柏油與鋪石 | [之前](../artifacts/saunter-phase03a-before-junction.png) | [之後](../artifacts/saunter-phase03a-after-junction.png) |
| 樹冠與鋪石 | [之前](../artifacts/saunter-phase03a-before-shade.png) | [之後](../artifacts/saunter-phase03a-after-shade.png) |
| 角色行走 | [之前](../artifacts/saunter-phase03a-before-walking.png) | [之後](../artifacts/saunter-phase03a-after-walking.png) |

固定視角圖保留原命名；其中玻璃入口方向屬住宅街景。圖集裡的店面展示窗另見正式圖集第五格。立面詳查以實際開口與 GIS 足印定位。

## 效能與回歸

AMD Radeon 880M／ANGLE D3D11，1440 × 900。同一三民路路線，以原 Phase 02 暖機、角色走路及取樣程式測量。

| 指標 | Phase 02 | Phase 03A |
|---|---:|---:|
| 平均 FPS | 87.72 | 71.37 |
| 1% Low FPS | 33.55 | 31.59 |
| 平均幀時間 | 11.40 ms | 14.01 ms |
| 平均 draw calls | 157.98 | 157.51 |
| 平均三角面 | 511,176 | 501,179 |
| 行走距離 | 108.00 m | 108.00 m |

[基準資料](../artifacts/saunter-phase02-walk-benchmark.json) · [本次實測](../artifacts/saunter-phase03a-walk-benchmark.json) · [走、跑、跳、碰撞與收藏回歸](../artifacts/saunter-phase03a-movement-qa.txt)

## 重跑與後續素材

```powershell
py -m pip install Pillow numpy
py scripts/prepare-phase03a.py
node scripts/capture-phase03a.mjs 9253 after
node scripts/check-phase03a.mjs 9253
$env:SAUNTER_BENCH_PREFIX='saunter-phase03a'
node scripts/capture-phase02.mjs 9253 walk
```

下一批窗圖建議把窗簾、磨砂及反射直接畫於窗內平面；如需分層，窗框獨立輸出供 3D 幾何對照。門組建議分開交付純板面及完整嵌件，採水平視角、正交構圖，裁切邊緣留足 32 px，去除周圍牆面、地面及店名。鋪石建議交付至少六列、等向漫射光、沒有投影的無縫底色，另附只表達石面與填縫的獨立線性高度或粗糙度資料。外牆、遮棚與入口前庭仍可用後續專用貼花增加使用痕跡。
