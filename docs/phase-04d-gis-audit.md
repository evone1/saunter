# Phase 04D-0：GIS 資料診斷

日期 2026-12-18。作者 Claude Code（`claude/phase04d`）。本文件只做離線診斷，不改任何 GIS、DEM、道路、建物資料或執行期程式。

- 工具：`scripts/phase04d/gis_audit.py`（唯讀，`python scripts/phase04d/gis_audit.py` 可重現）
- 證據：`artifacts/phase04d/04d-0/`
  - `coverage.json`：各圖幅統計；
  - `osm-inventory.json`：原始標籤與各階段保留情形；
  - `pilot-area.json`、`harbour-candidate.json`；
  - 地圖 `island-evidence.jpg`、`runtime-surface-3826-E186000-N2472000.jpg`、`semantic-3826-E186000-N2472000.jpg`、`evidence-3826-E186000-N2472000.jpg`、`pilot-area.jpg`。
- 柵格 0.5 m，與發佈的陸地多邊形面積差 ≤ 0.14%（`rasterLandErrorPct`）。
- **執行期地表是逐 DEM 頂點上色（10 m 格），所以 0.5 m 柵格是資料能支撐的上限，不是畫面實況。**
- 比較基準：
  - 正式執行期 develop 5e43d8d；
  - Codex 候選 6256dc7（`origin/codex/phase04c`，唯讀 `git show`）。
  - 兩者的 `surfaces.ts` 分類邏輯相同。Codex 只把 `groundArt.ts` 改成分段執行，以及縮小 `forecourt.ts` 的道路查詢範圍，結果不變。

## 1. 三層資料與管線

| 層 | 內容 | 來源與檔案 |
|---|---|---|
| Layer01 地理 | 陸地多邊形、道路線、建物足跡、POI、土地利用中心點、DEM 10 m | `src/data/geography/liuqiu-osm.json`（Overpass 2026-12-09T17:20:05Z，ODbL）→ `scripts/build-liuqiu-scene-data.mjs` → 圖幅 JSON；`scripts/generate-scene-catalog.mjs` → `liu-qiu.catalog.json`（海岸線、`landUse` 多邊形、港池、跨格建物） |
| Layer02 結構 | 道路帶（寬度規則）、建物外殼與碰撞、地形網格 | `src/scene/structure.ts` |
| Layer03 美術 | 地表分類與上色、植栽、立面、LOD | `surfaces.ts`、`materials.ts paintTerrain`、`groundArt.ts`、`landscape.ts`、`architecture.ts`；Codex 候選另有 `streaming/*` |

## 2. 原始資料盤點（Layer01，`osm-inventory.json`）

原始快照共 3,030 個元素：way 2,690、node 339、relation 1。

| 標籤 | 數量 | 說明 |
|---|---:|---|
| building | 1,868 | `yes` 1,818（97%）。另有 industrial 20、school 18、residential 5、roof 3、temple 2、commercial 1、hut 1 |
| building:levels | 1 | 全島只有 1 棟標樓層 |
| height | 0 | 高度全部是區域推估 |
| roof:shape／roof:colour | 1／21 | |
| highway | 663 | residential 260、service 133、footway 102、track 50、steps 39、path 27、tertiary 21、unclassified 18、pedestrian 13 |
| width | 0 | 道路寬度全部依 `structure.ts` 規則推估 |
| surface | 74 | 大多標在道路上，面狀只有 15 個 `area=yes` |
| landuse | 49 | grass 21、cemetery 19、orchard 4、industrial 2、forest 1、harbour 1、military 1。**沒有 residential、farmland、commercial** |
| natural | 63 | wood 27、water 11、beach 10、coastline 8、stone 3、shingle 2、wetland 1、cave 1 |
| amenity | 285 | grave_yard 64、restaurant 49、place_of_worship 42、shelter 18、parking 8… |
| leisure | 12 | pitch 5、marina 3、swimming_pool 3、park 1 |
| barrier、man_made、place、natural=tree | 0 | 沒有圍牆、碼頭設施、樹木點 |
| relation | 1 | `amenity=grave_yard` multipolygon（3 個成員） |

**島上沒有任何住宅區、農地或商業區的土地利用面。** 全島 697.6 ha 陸地中，有 OSM 面狀地表資料（植被、墓地、沙灘、停車、廣場等）的只有 24.6%；其餘是建物（5.1%）、道路（4.9%），以及沒有任何地表資料的區域。

## 3. 各階段保留與排除（C：匯入或轉換時被排除）

| 特徵 | 原始 | 圖幅 JSON | Catalog `landUse` 多邊形 | 執行期結果 |
|---|---:|---|---|---|
| landuse=cemetery | 19 面 | 只存中心點 | **不收**（不在白名單） | 草（fallback） |
| amenity=grave_yard | 25 面＋38 點＋1 relation | POI 中心點 | **不收**；relation 也不處理 | 草 |
| amenity=parking | 5 面＋3 點 | POI 中心點 | **不收** | 草 |
| leisure=park／pitch／swimming_pool | 1／5／3 面 | 中心點 | **不收** | 草 |
| landuse=military | 1 面 | 中心點 | **不收** | 草 |
| natural=water（池塘）／wetland | 5／1 面 | 中心點 | **不收**（港池另行處理） | 草 |
| landuse=harbour | 1 面 | 中心點 | 白名單有列，但這個面沒有進 catalog | 港邊 15 m 規則補成水泥 |
| highway=pedestrian 及其他 `area=yes` | 15 個閉合 way | **放進道路清單** | 只有 1 個因 surface 被收 | **沿多邊形外框畫一條 1.65 m 步道帶**，內部仍是草 |
| natural=wood、landuse=grass、beach、orchard、industrial、shingle、forest | 67 面 | 中心點 | 全收 | 正確 |

- 被排除面積：全島 10.76% 的陸地（約 75 ha）落在白名單外的 OSM 面內，執行期全部畫成草；其中墓地占 9.91%。
- 白沙港（3826-E186000-N2472000）被排除 12.2 ha，墓地占 11.8 ha。
- 證據：`generate-scene-catalog.mjs` 的 `areas` 白名單，以及 `coverage.json` 各圖幅的 `droppedOsmM2`。

## 4. 各圖幅統計（`coverage.json`）

- **「有資料」**：OSM 面或線，包括建物與道路。
- **「推估」**：本次語意提案的規則，例如前庭、港邊與岸邊。
- **「草 fallback」**：地形分類沒有任何依據、畫成草的比例，含 §3 被排除的面。
- **範圍值**：`livingSurfaces.ts`（正式預設）會在地形上另外加兩種鋪面：
  - 入口鋪面：建物的臨路面在道路 12 m 內，而且有門時才加；
  - 市區道路兩側：0.58 m 水泥路肩，加 0.18 m 排水溝。

  腳本假設「每棟符合條件的建物都有門、鋪面寬到整個面寬」，用這個上限估計。執行期實際值落在「上限扣除後」與「地形分類」兩個數字之間，表中標示為「上限扣除後–地形分類」。

| 圖幅 | 陸地 ha | 建物 | 有資料 % | 推估 % | 未知 % | 草 fallback %（地形分類） | 建物到道路距離中位數 m | 建物 10 m 內為草 %（上限扣除後–地形分類） |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| E183000-N2469000 | 36.3 | 81 | 24.0 | 13.5 | 62.5 | 81.4 | 4.03 | 86.1–95.0 |
| E183000-N2470000 | 26.2 | 110 | 17.3 | 20.1 | 62.5 | 73.5 | 2.50 | 90.0–97.9 |
| E184000-N2469000 | 44.2 | 51 | 25.3 | 11.6 | 63.1 | 71.7 | 2.00 | 90.8–98.7 |
| E184000-N2470000 | 97.6 | 262 | 30.8 | 6.9 | 62.3 | 75.5 | 3.44 | 93.0–99.9 |
| E184000-N2471000 | 75.4 | 187 | 32.8 | 9.2 | 57.9 | 82.8 | 3.54 | 89.9–98.0 |
| E184000-N2472000 | 35.3 | 42 | 33.7 | 5.1 | 61.2 | 78.2 | 3.26 | 92.3–98.8 |
| E185000-N2470000 | 41.3 | 158 | 27.8 | 22.1 | 49.5 | 69.3 | 2.15 | 91.8–98.7 |
| E185000-N2471000 | 99.8 | 165 | 28.1 | 3.3 | 68.5 | 77.3 | 2.69 | 91.1–99.5 |
| E185000-N2472000 | 90.3 | 208 | 25.5 | 6.8 | 67.6 | 84.4 | 4.26 | 88.4–95.9 |
| E186000-N2471000 | 65.7 | 120 | 71.5 | 8.1 | 20.3 | 26.4 | 4.50 | 51.9–60.0 |
| **E186000-N2472000 白沙港** | 85.5 | 537 | 47.8 | 11.4 | 40.6 | 62.1 | 2.50 | 76.1–85.8 |
| **全島** | 697.6 | 1,921 | — | — | 56.1 | **71.2**（扣除上限 70.1） | — | **86.6–94.6** |

建物 1,921 是依圖幅計數，跨格建物會重複計入，原始建物為 1,868 棟。

全島建物足跡到最近道路帶的距離分布（共 1,921 筆）：

| 距離 | 0–0.5 m | 0.5–2 m | 2–5 m | 5–10 m | 10–20 m | 20–50 m | >50 m |
|---|---:|---:|---:|---:|---:|---:|---:|
| 棟數 | 315 | 401 | 508 | 287 | 237 | 152 | 21 |

**78.7% 的建物距離道路不到 10 m，但這段距離在執行期幾乎都是草。**

## 5. 使用者觀察的原因判定

判定代號：
- A：原始 GIS 缺失；
- B：圖幅與背景範圍；
- C：匯入或轉換排除；
- D：地表 fallback；
- E：生成規則不足；
- F：LOD 或可視範圍。

| 觀察 | 主因 | 次因 | 證據 |
|---|---|---|---|
| **建築與道路之間有大片草地** | **D＋A** | E、解析度 | OSM 沒有前庭、圍牆、鋪面或住宅區面（§2）。`surfaces.ts` 最後一行 `return {surface:'grass',source:'regional'}`，把未知一律當草。白沙港建物 10 m 內有 76.1–85.8% 顯示為草，全島 86.6–94.6%；下限已扣除 `livingSurfaces.ts` 的入口鋪面與路肩上限估計。地形頂點間距 10 m（`terrainGeometry` 的 `sampleSpacingMeters`），而建物到道路的中位距離 2.5 m，就算分類正確，逐頂點上色也畫不出來 |
| **道路與住宅前庭缺乏自然過渡** | **E** | A、解析度 | 道路是獨立的帶狀網格，寬度依類別固定（tertiary 6.2 m、residential 4.4 m、service 3.2 m、步道 1.65 m），現有過渡規則都只有窄帶或局部：<br>• `livingSurfaces.ts`：市區道路兩側 0.58 m 水泥路肩、0.18 m 排水溝；有門的建物才加入口鋪面（寬度不到臨路面的 0.96 倍，深度到道路為止、最多 8 m）。<br>• `groundArt.ts`：在路邊 0–4 m 的草地上做「路肩」混色。<br>• 04E 原型 `phase04b/forecourt.ts`：只在廟周邊 204 m 方框內依 recipe 畫前庭，正式預設不啟用。<br>路肩以外、兩個入口之間、側院與後院仍是草，Codex 擷圖 `row.jpg` 也看到門前的草帶與直角斷口（`codex/phase04d-0` 的 `phase-04d-render-audit.md`）。整段臨街面沒有連續的前庭規則 |
| **微縮俯瞰出現大片沒有細節的綠地** | **D＋C＋F** | B | 地形分類中全島 71.2% 陸地是草 fallback（無資料 60.45%＋被排除的 OSM 面 10.76%；扣除 livingSurfaces 上限後仍有 70.1%）。俯瞰時植栽卡片、草叢、近景建築細節都隱藏（`vegetationCards.ts`、`landscape.ts` 的 `!overview`，以及 `architecture.ts` 的 `visual.visible=!overview&&…`），只剩地形底色。相鄰圖幅是 40 m 格的地形預覽（`terrainGeometry(...,true)`），沒有道路、建物、植栽（B）。白沙港距離任何資料 50 m 以上的空地只有 0.2%，綠色主要來自建物之間的 fallback 與被排除的墓地（11.8 ha） |
| **港口缺少環境物件** | **A＋E** | — | OSM 沒有 `man_made`、`mooring`、`bollard`、`pier`，只有 3 個 `seamark:type=harbour`、5 個 `ferry_terminal`、3 個 `marina`。執行期白沙港只放了 2 個 `port-fixture` 與 1 艘 `fishing-boat`（`environment/manifest.json` 的 `regionPlacements`，`provenance: decoration`）。`portQuay.ts` 只生成岸壁幾何，而且只認白沙港池 `osm:way:232294174` |
| **遠景建築呈現灰色方塊** | **F** | A | Codex 候選的 `streaming/massing.ts`：每棟一個平頂盒，四種米灰色頂點色、粗糙度 0.96、沒有貼圖與屋頂。`policy.ts` 在俯瞰時只顯示量體；分區 150 m（`nearLoadM`）內才載入細節，建物 40 m（`levels.ts`，遲滯 48 m）內才換 LOD0。正式預設（legacy）在 210 m 外或俯瞰時只顯示外殼（`artProfile.ts detail.architecture:210`）。建物沒有高度、樓層與屋頂資料（A），量體只能靠推估 |

**結論**
- 問題主要不是資料「被畫錯」，而是資料本來就少（A），加上「未知＝草」的 fallback（D）把缺口放大成大片綠地。
- C 的排除約占全島 10.8%，修正成本最低。
- E 和地形解析度決定 2–10 m 的建物與道路交界能不能畫出來。
- F 只影響俯瞰與遠景。

## 6. 尚未取得或不可用的資料

| 資料 | 狀態 |
|---|---|
| 國土利用調查（土地使用分類） | 候選來源，**未查證授權與小琉球覆蓋，本輪未下載**；是否使用由使用者決定 |
| NLSC 正射影像 | 解析度約 0.25–0.3 m，授權未確認（`phase-04b-data-source-update.md`）；只能人工判讀參考，不得描圖發佈 |
| NLSC 三維建物 | 不使用（`phase-04b-nlsc-3d-building-audit.md`） |
| Google 街景 | 不使用 |

## 7. 限制

- 執行期重現依 `surfaces.ts` 規則改寫成 Python。海岸距離與港邊距離只在圖幅內計算，圖幅邊緣 30 m 內可能略為高估距離。
- 道路帶用 PIL 粗線加圓形接頭近似執行期的斜接。
- 「推估」類別是本次提案的規則（§phase-04d-surface-semantics.md），不是執行期現況。
- `livingSurfaces.ts` 只做上限估計，沒有逐棟比對門的位置。
- Claude 這一輪沒有做瀏覽器擷圖。Codex 在 `codex/phase04d-0`（未合併）已對候選版 6256dc7 做 10 個固定機位與渲染診斷（`phase-04d-render-audit.md`、`phase-04d-visual-review.md`）。兩份診斷的範圍互補：Codex 做渲染端，本文件做資料端；結論方向一致，都是道路之間連續草面、門前草帶、俯瞰只剩地形。
