# Phase 04D-2：ESA WorldCover 輔助土地覆蓋

**結論**：WorldCover 能可靠區分「樹林」與「建成區」，但分不出小塊農地與海岸裸地。它只能作為 unknown 地面的**中性底色提示**，不改任何類別，也不當成地表實測（使用者 04D-2 決策；契約 C7）。

## 1. 資料與授權

| 項目 | 內容 |
|---|---|
| 產品 | ESA WorldCover 10m 2021 v200，圖幅 N21E120 |
| DOI | 10.5281/zenodo.7254221 |
| 下載 | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E120_Map.tif`（22,768,220 bytes，sha256 `b23a1862…767bd2`），未提交 |
| 授權 | CC BY 4.0。ESA 資料頁原文：「provided free of charge, without restriction of use」，並指向 CC BY 4.0 全文 |
| 顯名 | `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium` |
| 解析度 | 1/12000°。在小琉球約 9.3 × 10.3 m |
| 參考年 | 2021 |
| 公布精度 | 全球整體準確度約 76.7%（v200 驗證報告） |

授權政策 `license-policy.json` 已允許 CC-BY-4.0，不需要修改。ODbL 的 OSM 資料與 CC BY 的 WorldCover 分開存放、分開引用：WorldCover 只出現在自己的資料夾，以及 `SurfaceSemanticsTile` 的提示柵格。

## 2. 處理

`scripts/phase04d/worldcover.py`：

1. 以最小 GeoTIFF 讀取器解析圖幅，只解碼覆蓋全島的圖塊。本機沒有 GDAL，讀取器支援 DEFLATE 圖塊與 predictor 2。
2. 把 4326 原格裁切到全島範圍：`data-src/phase04d/worldcover/liu-qiu.worldcover-v200-4326.png`。
3. 重取樣到 EPSG:3826 10 m 格網：
   - 輸出 `liu-qiu.worldcover-v200-3826-10m.png`；
   - 範圍與 11 個圖幅的外框對齊，500 × 500 格；
   - 每格取格心的最近鄰。反投影以牛頓法求 TWD97 TM2 的反函數，最大誤差 < 1 mm。
4. 寫出元資料 `liu-qiu.worldcover-v200.json`（`AuxiliaryLandCover`），包含版本、雜湊、類別表、統計與用途限制。
5. 比對國土利用調查樣本與未覆蓋陸地：`artifacts/phase04d/04d-2/worldcover-compare.json`、`worldcover-island.jpg`。

`--check` 會驗證已提交的輸出與元資料雜湊一致。

## 3. 結果

全島陸地 70,304 格，約 7.03 km²：

| 類別 | 格數 | 占比 |
|---|---:|---:|
| 樹木覆蓋 | 46,577 | 66.3% |
| 建成區 | 17,500 | 24.9% |
| 永久水體（陸地多邊形內的岸邊格） | 2,864 | 4.1% |
| 草地 | 2,084 | 3.0% |
| 農地 | 785 | 1.1% |
| 裸露／稀疏植被 | 494 | 0.7% |

**與國土利用調查（2023）比對**：比對 519 個陸地樣本，海面與道路類不列入，一致率 **80.7%**。

| 調查類別 | 樣本 | 一致 | 說明 |
|---|---:|---:|---|
| 0202 闊葉林 | 311 | 95.8% | 可靠 |
| 0203 竹林 | 26 | 96.2% | 可靠 |
| 0502 純住宅 | 39 | 92.3% | 可靠 |
| 0501 商業 | 36 | 58.3% | 有 10 點判為樹木，街道兩旁的行道樹與後院混在 10 m 格內 |
| 0101 農業使用 | 30 | **0%** | 22 點判為樹木。小塊農地周圍有林帶，10 m 解析度分不出來 |
| 0903 裸露地 | 30 | **23%** | 海岸礁岩，9 點判為水體 |
| 0507 殯葬設施 | 16（未列入一致率） | — | 14 點判為樹木。這與 04D-1 的結論一致：墓地多在林下 |

**候選土地利用（04D-1）之後仍未覆蓋的陸地**（42,842 格）：樹木 67.5%、建成區 23.2%、水體 4.9%、草地 2.7%、農地 0.9%。

**示範區**：Core 的 unknown 陸地有 98.2% 落在 WorldCover 建成區，Context 為 92.9%。也就是說，示範區裡的 unknown 幾乎都是「聚落內未繪製的地面」，中性底色應選壓實土或水泥色系，不能選草。

## 4. 使用規則（契約 C7）

- 只用於 class 20 `unknown`。提示柵格（`data-src/phase04d/tiles/*-hint.png`）只在 unknown 像素有值，其他像素一律為 0；Gate B10 會檢查。
- 只影響中性底色的傾向：
  - 建成區 → 壓實土或水泥；
  - 樹木 → 落葉土；
  - 草地 → 低對比草土混色；
  - 水體 → 不使用提示。這種格通常位在 OSM 陸地邊緣，是兩種資料的岸線差異。
- 不得畫出 10 m 方格邊界，過渡寬度至少 10 m。
- 農地與海岸裸地**不得**依 WorldCover 推估（一致率 0% 與 23%）。
- 不得升級證據等級。WorldCover 不是 `official-survey`，也不是 `osm-mapped`。

## 5. 限制

- 參考年是 2021，國土利用調查是 2023，OSM 快照是 2026-12-09，三者年份不同。
- 10 m 格無法描述街區內 0.25 m 等級的細節，例如前庭、路肩、排水溝，所以只作底色提示。
- 這次只用了 WorldCover 地圖本身，沒有下載品質圖層（InputQuality）。
