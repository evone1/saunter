# Phase 04D-0：示範街區選定

日期 2026-12-18。本文件中範圍以 EPSG:3826 公尺座標定義，並以 `[西, 南, 東, 北]` 表示。證據見 `artifacts/phase04d/04d-0/pilot-area.json` 與 `pilot-area.jpg`。地圖編號對應 §3 的建物清單。

## 1. 搜尋方法

- 以城隍廟 `osm:way:727901180` 的足跡中心 **(186631.0, 2472592.8)** 為基準。
- 在 ±120 m 內每 10 m 移動一次 100×100 m 視窗，只保留包含廟宇的視窗，共 100 個。
- 每個視窗檢查 8 項條件：

| 條件 | 判定方式 | 證據 |
|---|---|---|
| 廟宇 | 視窗內有 `building=*` 加上 `amenity=place_of_worship` 的足跡 | OSM |
| 連棟街屋 | 足跡與其他足跡相接（0.5 m 內）且 < 400 m²，至少 3 棟 | 足跡幾何（OSM） |
| 一般住宅 | 不與其他足跡相接，30–250 m² | 足跡幾何（OSM） |
| 道路 | 至少 1 條非步行類 `highway` | OSM |
| 巷弄或步道 | 至少 1 條 `service`／`footway`／`steps`／`path` | OSM |
| 前庭 | 推估前庭（S20）> 50 m² | **推估** |
| 商業店面 | 至少 1 個 `shop`、餐飲或住宿 POI | OSM |
| 植栽或自然 | 視窗內有 OSM 植被或農地面 | OSM |

- 結果：34 個視窗符合全部條件。依涵蓋多樣性計分，選出建議範圍。
- 規則不使用任何建物 ID 做專屬判斷：廟宇只是用來定位視窗中心的條件。

## 2. 比較

| | 以廟為中心 | **建議範圍** |
|---|---|---|
| 中心 | (186631.0, 2472592.8) | **(186641.0, 2472552.8)** |
| 範圍 | [186581.0, 2472542.8, 186681.0, 2472642.8] | **[186591.0, 2472502.8, 186691.0, 2472602.8]** |
| 廟宇 | 有（位於中央） | 有（距北緣約 10 m；廟門朝 25°，即北北東，直接面向北側道路，廟埕大部分在範圍外。04D-1 更正：原誤寫 209°，見 [語意圖層](phase-04d-pilot-semantics.md) §4） |
| 連棟街屋 | 14 | 14 |
| 獨棟住宅 | 1（公廁） | 2 |
| 道路／巷弄步道 | 9／8 | 9／5 |
| 推估前庭 | 911 m² | 1,165 m² |
| 商業 POI（OSM） | 3（3 家機車出租） | **7**（咖啡、海鮮餐廳、2 家機車出租、麻花捲、食堂、鹹酥雞） |
| OSM 植被面 | **2 m²** | **509 m²** |
| 海面 | 447 m²（港池） | 0 |
| 未知：聚落內 | 2,973 m² | 2,372 m² |

**建議採用「建議範圍」。** 理由如下：
- 以廟為中心的範圍有 447 m² 是港池水面，植被幾乎沒有（2 m²），商業只有機車出租。
- 往南移 40 m、往東移 10 m 後：
  - 仍包含廟宇；但廟門朝北北東，廟前空間大部分落在北緣外（04D-1 更正，原寫「包含其朝向的廟埕」）；
  - 加入三民路兩側的餐飲店面與一塊有 OSM 標註的植被；
  - 港邊北側的三民路（tertiary）仍在範圍內。
- 兩個範圍都在 Phase 04B recipe 的覆蓋範圍內（圓心 (186632.2, 2472600.7)，半徑 100 m）：建議範圍的 18 棟都有 recipe。

## 3. 建議範圍的建物清單

所有 recipe 欄位都是 `regional-template` 推估，`frontEdge` 是 `data-inferred`；只有足跡是 OSM。

| # | 建物 | 足跡 m² | 相接 | OSM 標籤 | 推估型態 | 推估層數 | 推估一樓 |
|---:|---|---:|---:|---|---|---:|---|
| 1 | osm:way:685724526 | 88.5 | 3 | building=yes | street-house | 2 | residential |
| 2 | osm:way:685724527 | 161.8 | 3 | building=yes | street-house | 2 | residential |
| 3 | osm:way:685724528 | 175.0 | 2 | building=yes | street-house | 2 | garage-shutter |
| 4 | osm:way:685724529 | 104.0 | 3 | building=yes | street-house | 3 | garage-shutter |
| 5 | osm:way:685724560 | 65.8 | 1 | building=yes | street-house | 3 | shop-shutter |
| 6 | osm:way:685724561 | 50.7 | 2 | building=yes | street-house | 3 | residential |
| 7 | osm:way:727901150 | 389.0 | 3 | building=yes | large-block | 2 | shop-glazing |
| 8 | osm:way:727901151 | 507.4 | 2 | building=yes、name=機車出租 | shophouse | 2 | shop-glazing |
| 9 | osm:way:727901152 | 559.5 | 2 | building=yes | large-block | 2 | shop-shutter |
| 10 | osm:way:727901153 | 234.0 | 0 | building=yes | shophouse | 2 | shop-glazing |
| 11 | osm:way:727901159 | 224.9 | 1 | building=yes | street-house | 4 | shop-shutter |
| 12 | osm:way:727901160 | 59.5 | 0 | amenity=toilets | detached-house | 2 | residential |
| 13 | osm:way:727901178 | 108.4 | 3 | building=yes | street-house | 3 | shop-shutter |
| 14 | osm:way:727901179 | 74.7 | 3 | building=yes | street-house | 2 | residential |
| 15 | osm:way:727901180 | 97.9 | 2 | amenity=place_of_worship、name=玉勅鳳邑琉球城隍廟 | temple | 1 | open |
| 16 | osm:way:727901181 | 97.1 | 3 | building=yes | street-house | 4 | garage-shutter |
| 17 | osm:way:1211216868 | 82.0 | 2 | building=yes | street-house | 4 | residential |
| 18 | osm:way:1211216869 | 6.2 | 1 | amenity=restaurant、name=緣‧素食鹹酥雞 | shophouse | 2 | shop-glazing |

需要注意的資料問題：
- **#12 是公廁**，recipe 卻推估為 2 層 detached-house。04D 的型態規則應依 `amenity=toilets` 改成小型公共設施（規則層修正，不寫死 ID）。
- **#18 足跡只有 6.2 m²**，卻標了餐廳。這很可能是攤位或描圖誤差，要以照片或正射判讀確認後再決定，暫時不放大。
- #7、#8、#9 是 389–560 m² 的大足跡，判為 large-block 或 shophouse。它們是否其實由數棟連棟屋合併描繪，需要判讀確認；不可擅自切分足跡。
- 全區沒有 `building:levels`、`height`、`roof:*`，層數與屋頂全部是推估。

## 4. 道路與 POI

- 道路（12 段）：三民路 2 段（tertiary、residential）、觀光港路 3 段（tertiary、residential ×2），另有無名 residential 1 段、service 2 段、footway 3 段、track 1 段。
- POI（OSM）：
  - 晴石嶼（cafe）、真饌海鮮樓、旺來在地食堂、緣‧素食鹹酥雞（restaurant）；
  - 寶哥手作麻花捲（shop=pastry）、2 家機車出租；
  - 公廁、停車場 `osm:way:547243761`（parking=surface）、城隍廟。
- 停車場 `547243761` 在現行 catalog 中被排除（顯示為草）。它是 04D 地表語意修正的第一個驗收點。

## 5. 第二示範區候選：白沙港渡船碼頭

本輪不進行港口建造，只先記錄候選範圍。

- 範圍：[186514.3, 2472649.1, 186614.3, 2472749.1]，中心 (186564.3, 2472699.1)，沿港池 `osm:way:232294174` 岸線，每 10 m 取點搜尋。
- OSM 內容：
  - `amenity=ferry_terminal` 3 點：白沙尾渡船碼頭 2 點，另 1 點名為 Tungliu；
  - 餐廳、免稅商店、民宿各 1、地圖看板 1；
  - 建物 4 棟、道路 11 段（多為步道與 service）。
- 缺口：全島 OSM 沒有 `man_made`、`mooring`、`bollard`、`pier`、`breakwater`。目前港池只有執行期裝飾：2 個 `port-fixture` 與 1 艘 `fishing-boat`。
- 港口物件若要有真實位置，需要人工判讀或新資料。在此之前只能作為 `provenance: decoration` 的風格推估，並明確標示。

## 6. 範圍定義的規則

示範區以 `bounds` 與 `crs` 描述，存在資料檔中，不寫在程式裡：

```json
{ "$type": "PilotArea", "id": "pilot-baisha-chenghuang-v1", "crs": "EPSG:3826",
  "bounds": [186591.0, 2472502.8, 186691.0, 2472602.8], "tileId": "3826-E186000-N2472000",
  "selection": "phase-04d-pilot-area.md §1", "status": "proposed" }
```

- 生成規則只能依標籤、幾何與語意分類運作。
- 示範區只決定「在哪裡先驗收」，不決定「怎麼生成」。
- 現行 04E 原型以固定圓心 (632.2, 600.7) 加 204 m 方框畫前庭，04D-1 應改成讀取這份範圍資料。
