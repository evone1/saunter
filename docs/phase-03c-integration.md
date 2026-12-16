# Saunter Phase 03C｜建築風化、屋頂與遮雨棚

## 接續點與範圍

接手時已存在四原件、八個衍生檔、素材比較、平鋪預覽、前處理紀錄和六組 Phase 03C 修改前相機與實際截圖。`facadeFinishes.ts` 與拍攝腳本已有初稿，尚未連接場景或 Manifest。重新比對四份原圖 SHA-256，原檔未變。本地 Chrome 測試介面仍可連線，接手時沒有前一輪正在跑的測試頁。工作區缺少 Git 中繼資料，`git status` 無法取得差異。盤點依實際程式、資產及執行結果。

本次主驗證為白沙港埠三民路。落日海岬與厚石礁岸共用屋面規則，僅在符合臨街與開口條件時補風化與棚布。建物選材屬區域美術推估，以 GIS 屋型與現有建築配置為基礎；逐棟覆寫、照片核對與量測資料沿用既有規則。

## 四份素材

下表相對 `public/assets/environment/`。四張原圖均為 1254 × 1254。衍生版各存放於原圖資料夾，使用 `base-color-phase03c.webp` 與 `base-color-phase03c-runtime.webp`。紅瓦原件的實際副檔名為 PNG。

| 資料夾 | 原檔 | 正式版 | 執行版 | 場景用途 |
|---|---|---:|---:|---|
| `decals/wall-weathering-decal/` | `base-color.webp` · RGBA，Alpha 0–253 | 2048² | 1024² | 牆腳青苔、雨痕及局部牆面風化 |
| `materials/roof-red-tile/` | `base-color.png` · RGB | 2048² | 1024² | 住宅及傳統斜屋面的紅瓦 |
| `materials/roof-corrugated-metal/` | `base-color.webp` · RGB | 2048² | 1024² | 簡易加蓋、金屬單坡及倉儲型屋面 |
| `materials/awning-fabric/` | `base-color.webp` · RGB | 1024² | 512² | 採藍灰及米色條紋的臨街入口棚布 |

風化依 Alpha 裁切為 2 × 2，上左為 `foot-moss`、上右為 `rain-streak`、下左為 `fine-crackle`、下右為 `plaster-wear`。正式版留 32 px，執行版留 16 px，正規化 UV 一致。延伸透明像素底下的 RGB，以無損 WebP 儲存。其餘三張以邊界相位比較選擇最接近原圖範圍的裁切，只在極窄邊帶融合。重複覆蓋長寬按紋樣估算，紅瓦 3.05 × 3.10 m，鐵皮 1.65 × 1.90 m，棚布 1.38 × 1.50 m。三種材料沿用 sRGB、mipmap、anisotropy 與固定粗糙度。Normal 與 Roughness 貼圖未啟用。

[原圖／正式／執行版比較](../artifacts/saunter-phase03c-artwork-comparison.jpg) · [裁切、UV、SHA-256、路徑](../artifacts/saunter-phase03c-preprocessing.json) · [紅瓦平鋪](../artifacts/saunter-phase03c-repeat-roof-red-tile.jpg) · [鐵皮平鋪](../artifacts/saunter-phase03c-repeat-roof-corrugated-metal.jpg) · [棚布平鋪](../artifacts/saunter-phase03c-repeat-awning-fabric.jpg)

## 場景整合

- 風化集中在臨街面，每面最多一處。以開口、牆腳、牆端與棚架選擇候選位置，另以固定種子改變格位、尺度、左右方向與水平位置。門窗外留出淨空，牆腳樣式讀取立面外側 DEM 高程。貼花透過共用的乘色材質保留底層磁磚接縫，無額外投影。
- 平屋頂保留既有混凝土。斜屋頂優先看有辨識度的原始屋面材質資訊；沒有材質資訊時，單坡與倉儲型優先選鐵皮，傳統及部分坡屋頂住宅用紅瓦。坡面採公尺 UV，U 平行屋簷，V 沿坡。在山牆與簷側維持立面用材及獨立公尺 UV。屋型、高度、足印與碰撞代理沿用原值。
- 棚布選用符合高度、深度與立面尺寸的既有臨街遮棚錨點。使用兩個坡面三角形和兩個前緣三角形，條紋在布面與前緣連續。保留相容的托架及原本的遮棚 fallback。應用為視覺表面，現有角色與攝影機碰撞代理保留。
- [Manifest](../public/assets/environment/manifest.json) 登記使用者交付的 Saunter 專案美術和原始／衍生路徑，不另宣稱外部授權。材質與貼圖沿用現有資源池及場景釋放機制。每種新表面跨建築合批。

## 真實瀏覽器畫面

[六組固定視角並排](../artifacts/saunter-phase03c-comparison.jpg) · [開始相機參數](../artifacts/saunter-phase03c-before.json) · [最終相機與圖幅回歸](../artifacts/saunter-phase03c-after.json)

| 視角 | Phase 03B | Phase 03C |
|---|---|---|
| 三民路 | [之前](../artifacts/saunter-phase03c-before-street.png) | [之後](../artifacts/saunter-phase03c-after-street.png) |
| 入口 | [之前](../artifacts/saunter-phase03c-before-entry.png) | [之後](../artifacts/saunter-phase03c-after-entry.png) |
| 窗與牆 | [之前](../artifacts/saunter-phase03c-before-wall.png) | [之後](../artifacts/saunter-phase03c-after-wall.png) |
| 沿街雨遮 | [之前](../artifacts/saunter-phase03c-before-awning.png) | [之後](../artifacts/saunter-phase03c-after-awning.png) |
| 屋頂中遠景 | [之前](../artifacts/saunter-phase03c-before-roofs.png) | [之後](../artifacts/saunter-phase03c-after-roofs.png) |
| 第三人稱行走 | [之前](../artifacts/saunter-phase03c-before-walking.png) | [之後](../artifacts/saunter-phase03c-after-walking.png) |

[四種實際場景特寫並排](../artifacts/saunter-phase03c-details.jpg) · [牆面風化](../artifacts/saunter-phase03c-detail-10-weathering.png) · [紅瓦](../artifacts/saunter-phase03c-detail-10-roof-red-tile.png) · [波浪鐵皮](../artifacts/saunter-phase03c-detail-10-roof-corrugated-metal.png) · [遮棚](../artifacts/saunter-phase03c-detail-10-awning-fabric.png) · [落日海岬](../artifacts/saunter-phase03c-detail-0-roof-red-tile.png) · [厚石礁岸](../artifacts/saunter-phase03c-detail-2-roof-corrugated-metal.png)

### 套用範圍統計

| 圖幅 | 風化 | 紅瓦 | 浪板 | 棚布 |
|---|---:|---:|---:|---:|
| 白沙港埠 | 134 | 52 | 57 | 9 |
| 落日海岬 | 12 | 8 | 5 | 0 |
| 厚石礁岸 | 16 | 4 | 2 | 0 |

這些數字是場景產生的表面級配置，未按相機視錐或遮擋剔除。八個其餘圖幅沿用既有美術。

## Radeon 880M 60 秒實走

AMD Radeon 880M／ANGLE D3D11、1440 × 900、同一路線，同一暖機及取樣腳本。表格使用最終重測。

| 指標 | Phase 03B | Phase 03C |
|---|---:|---:|
| 平均 FPS | 65.37 | 91.43 |
| 1% Low FPS | 23.15 | 51.93 |
| 平均幀時間 | 15.30 ms | 10.94 ms |
| 平均 draw calls | 145.69 | 153.89 |
| 平均三角面 | 454,871 | 464,002 |
| 平均 GPU 貼圖 | 88.41 | 92.42 |
| 最慢一幀 | 92.40 ms | 41.80 ms |
| 行走距離 | 108.02 m | 108.00 m |

首跑為 74.30 FPS、1% Low 18.87 FPS，最慢幀 216.70 ms。重跑的幀時間標準差為 3.92 ms。四張貼圖共用快取，棚布每件四個三角形，貼花每件兩個三角形並關閉投影。全場景 draw calls 和三角面會隨視錐、影圖更新及坡面入鏡比例而變動。瀏覽器逐幀資料可定位長幀，這組採樣無法把波動歸因到單一貼圖或 Shader。

[Phase 03B 基準](../artifacts/saunter-phase03b-walk-benchmark.json) · [Phase 03C 首跑](../artifacts/saunter-phase03c-walk-run1.json) · [Phase 03C 重測與逐幀數據](../artifacts/saunter-phase03c-walk-benchmark.json)

## 回歸

十一片圖幅均可載入旅人並切換俯瞰與第三人稱，四張正式執行版貼圖回傳 HTTP 200。六組修改前後相機位置、四元數、FOV 和 1440 × 900 解析度一致。

實測走跑跳、接地、建築與水域碰撞、道路探索、POI、收藏、旅行冊和行程保存。攝影機測例由 6.50 m 折讓到 4.53 m。BVH 1,020 次對照與原始射線一致，最大距離誤差 0 m。最終 `npm run build`、場景 TypeScript、GIS 目錄及 POI 資料檢查通過。保留既有 Vue 旗標與 chunk 體積提示。

[移動與互動紀錄](../artifacts/saunter-phase03c-movement-qa.txt) · [BVH、攝影機、港池及行程](../artifacts/saunter-phase03c-rays-qa.json)

## 尚待改善與下一批素材

近距離仍能看到同一底圖上重複的螺栓與磨耗，棚布也只使用一種條紋色調。三民路以兩層以上的平屋面居多，紅瓦的視覺差異在中遠景更明顯。若後續可補交素材，優先是獨立的瓦稜邊、屋脊收邊、浪板端帽，以及同一比例的棚布替換色與窄幅前緣。牆面風化可補充無背景底色的細長雨痕，便於牆身高差設定。後續素材可沿用目前的 Alpha、尺度與邊界相位規格。

## 重跑

```powershell
py -m pip install Pillow numpy
py scripts/prepare-phase03c.py
node scripts/capture-phase03c.mjs 9253 after
$env:SAUNTER_BENCH_PREFIX='saunter-phase03c'
node scripts/capture-phase02.mjs 9253 walk
npm run scene:check
npm run build
```

