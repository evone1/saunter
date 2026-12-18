# Phase 04D-0：地表語意分類提案

日期 2026-12-18。這是提案，未接執行期。`scripts/phase04d/gis_audit.py` 依本文件的規則產生提案圖（`artifacts/phase04d/04d-0/semantic-3826-E186000-N2472000.jpg`、`evidence-*.jpg`、`island-evidence.jpg`），推估類別在圖上以斜線標示。

## 1. 原則

1. **未知就是未知。** 沒有證據的區域標成「未知」，不得預設為草。畫面上要畫成什麼，由 StyleProfile 依「聚落內／聚落外」決定中性底色，並在報告與除錯圖上保持可見。
2. **真實與推估分開存放。** 每個像素或面都記錄 `evidence`：
   - `mapped`：OSM 面或線；
   - `inferred`：規則推估，附規則 ID；
   - `unknown`：沒有證據。
   推估結果不寫回 OSM 衍生欄位，也不得標為實測。
3. **不新增實體。** 推估只能為既有建物與道路之間的地表分類，不得生成不存在的建物、道路、圍牆或景點。
4. **以面為單位決定、以遮罩呈現。** 建物到道路的中位距離只有 2.5 m，而地形頂點間距是 10 m，所以分類結果要輸出成 ≤ 0.5 m 的地表遮罩（04E 原型 `forecourt.ts` 已用 0.27 m 畫布），不能只靠逐頂點上色。

## 2. 類別

| ID | 類別 | evidence | 來源（OSM 標籤或規則） | 可信度 | 執行期現況 |
|---|---|---|---|---|---|
| S01 | 水域／圖幅外 | mapped | 陸地多邊形外；港池 `natural=water`＋`leisure=marina`／`landuse=harbour` | 高 | 正確 |
| S02 | 建物足跡 | mapped | `building=*` 閉合 way | 高（位置）；量體推估 | 正確 |
| S03 | 車道 | mapped 線＋inferred 寬度 | `highway` 非步行類；寬度依 `width`→`lanes`→類別規則 | 中心線高、寬度中 | 帶狀網格 |
| S04 | 人行道、步道、階梯 | mapped 線 | `highway=footway/path/steps`、`footway=sidewalk` | 中心線高、寬度中 | 1.65 m 帶 |
| S05 | 停車空間 | mapped | `amenity=parking` 面、`parking=surface` | 高 | **被排除 → 草** |
| S06 | 廣場、行人區 | mapped | `highway=pedestrian`＋`area=yes`、`place=square` | 高 | **只畫外框** |
| S07 | 水泥硬鋪面 | mapped | `area=yes`＋`surface=concrete/asphalt/paving_stones/paved` | 高 | 有收 |
| S08 | 港區、工業用地 | mapped（分區） | `landuse=harbour/industrial/commercial` | 中（分區不等於地表） | 水泥 |
| S09 | 農地、果園 | mapped | `landuse=farmland/orchard` | 高 | 土 |
| S10 | 自然植被 | mapped | `natural=wood/scrub/grassland`、`landuse=grass/forest/meadow`、`leisure=park/garden` | 高 | 草或林；park **被排除** |
| S11 | 墓地 | mapped | `landuse=cemetery`、`amenity=grave_yard`（含 multipolygon） | 高（範圍）；地表混合 | **被排除 → 草** |
| S12 | 沙灘、礫灘、裸岩 | mapped | `natural=beach/sand/shingle/bare_rock/stone` | 高 | 沙或岩 |
| S13 | 運動場、泳池、其他已知 | mapped | `leisure=pitch/swimming_pool/track/playground` | 高 | **被排除 → 草** |
| S14 | 軍事用地 | mapped（範圍） | `landuse=military` | 範圍高、地表未知 | **被排除 → 草** |
| S20 | 住宅前庭 | inferred `R-forecourt` | 未分類，離建物 ≤ 8 m、離道路 ≤ 8 m，且兩者距離和 ≤ 12 m | 中 | 草 |
| S21 | 建物周邊硬鋪面 | inferred `R-apron` | 未分類，離建物 ≤ 2 m | 中低 | 草 |
| S22 | 港邊作業帶 | inferred `R-harbour` | 未分類，離港池 < 15 m，且高程 < 5 m（同 `surfaces.ts`） | 中 | 水泥 |
| S23 | 岸邊 | inferred `R-shore` | 未分類，離海岸線 < 30 m（同 `surfaces.ts`） | 低（缺潮間帶實測） | 岩 |
| S30 | 未知：聚落內 | unknown | 其他，離建物 ≤ 30 m | — | 草 |
| S31 | 未知：聚落外 | unknown | 其他 | — | 草 |

提案要求的分類與 ID 對應：

| 要求 | 類別 ID |
|---|---|
| 道路 | S03 |
| 水泥硬鋪面 | S07、S08 |
| 住宅前庭 | S20 |
| 停車空間 | S05 |
| 廣場 | S06 |
| 農地 | S09 |
| 自然植被 | S10 |
| 裸地 | S12 |
| 岸邊 | S12、S23 |
| 未知地表 | S30、S31 |

## 3. 優先順序與衝突處理

由高到低，先命中者勝：

1. S01 水域；
2. S02 建物；
3. S03 車道；
4. S04 步道；
5. 已對應的 OSM 面（S05–S14）：**兩個面重疊時，面積較小者勝**，因為小面通常是大面內更具體的描述，例如停車場在港區內；
6. S20 前庭；
7. S21 建物周邊；
8. S22 港邊；
9. S23 岸邊；
10. S30／S31 未知。

其他衝突規則：
- **mapped 一律優先於 inferred**；inferred 不得覆蓋 mapped。
- 分區型標籤（S08、S14）只代表範圍。內部若有更具體的面或線，以具體者為準。
- 道路帶與 OSM 面重疊時，道路勝；例如道路穿過墓地，以道路畫出。
- 同一像素符合多條推估規則時，取上述順序中最先者，並記錄 `ruleId`。

## 4. 資料格式提案（給 04D-1）

每圖幅一個離線檔：`data-src/phase04/surface-semantics/<tileId>.json`。

- 內容：`$type: SurfaceSemanticsTile`、`schemaVersion`、`tileId`、`crs: EPSG:3826`、`resolutionM: 0.5`、`classes`（ID、標籤、evidence）、`rules`（ID、參數、版本）、`sources`（OSM 快照時間與授權）、`stats`。
- 柵格另存為無損 PNG 或 WebP：每像素 1 byte 類別 ID，另有 1 byte evidence＋ruleId。
- 執行期由 Codex 決定如何取樣：以遮罩貼圖混合地表材質，取代逐頂點上色。
- 這份語意資料只描述地表，不改變碰撞、道路 ID、建物 ID 或座標。
- 本輪**不**建立 schema 與資料檔，只提出格式。實作在 04D-1 登記後進行（Claude：schema、匯出、Gate；Codex：執行期取樣與材質）。

## 5. 提案後的覆蓋（全島，柵格 0.5 m）

| 項目 | 占陸地 % |
|---|---:|
| 有 OSM 面或線的資料（含建物 5.11、道路 4.66＋0.26） | 34.6 |
| 推估：前庭 2.82、建物周邊 1.61、港邊 0.43、岸邊 4.38 | 9.2 |
| 未知：聚落內 20.83、聚落外 35.24 | 56.1 |

**這份提案不能消除未知。** 全島仍有 56% 沒有證據，白沙港為 40.6%。要再減少未知，只有兩條路：
- 取得新資料（§phase-04d-gis-audit.md §6，需使用者決定）；
- 人工標註示範區（只限示範區，標記 `evidence: manual-annotation`，並附判讀依據）。

不可用推估規則把未知「填滿」。

## 6. 既有規則的對照

| 執行期現況 | 提案 |
|---|---|
| 白名單外的 OSM 面一律變草 | 全部對應到 S05–S14 |
| `area=yes` 的行人區被當成道路線 | 改為面（S06） |
| 未知 → 草 | 未知 → S30／S31，用中性底色，並在除錯圖顯示 |
| 入口鋪面只在有門的開間（`livingSurfaces.ts`）；連續前庭只在 04E 原型、廟周邊 204 m 內 | S20 規則化成整段臨街面，用在所有圖幅（不依建物 ID）；既有入口鋪面保留為 S20 內的細節 |
| 港邊 15 m、海岸 30 m | 保留為 S22、S23，但標成 inferred |

## 7. 04D-1 增補類別

示範區語意圖層（[pilot-semantics](phase-04d-pilot-semantics.md)）新增下列類別。ID 接在原表後面，原有類別都不變。

| ID | 類別 | evidence | 來源 |
|---|---|---|---|
| S15 | 內陸水域（池塘、濕地） | mapped | `natural=water`（非港池）、`natural=wetland`。執行期目前畫成草並種植栽 |
| S24 | 排水溝 | inferred `R-drain` | 車道外 0.58–0.76 m，參數同 `livingSurfaces.ts`，另以線表示 |
| S25 | 建築間隙 | inferred `R-gap` | 離兩棟不同建物都 ≤ 2.5 m |
| S26 | 機車停放帶 | template `T-scooter` | 商業前庭靠路 2.2 m |
| S27 | 花圃、盆栽帶 | template `T-planter` | 住宅前庭貼牆 0.8 m（前庭深度 ≥ 4 m） |
| S28 | 空置地 | survey | 國土利用調查 0905xx |
| S29 | 興建中 | survey | 國土利用調查 050801 |
| S06（子類） | 覆頂地面（開放棚架下） | mapped | recipe 型態為 `open-shelter` 的 OSM 足跡，例如廟前頂棚 `amenity=shelter`；地面可通行與否由碰撞決定，語意只描述地面 |

新的 evidence 等級是 `official-survey`（國土利用現況調查），對應 phase04 `Evidence` 的 `gis`。它與 OSM 分開存放，可以覆蓋推估，但不覆蓋 OSM。

分區型標籤（只表示範圍，地表由其他證據決定）新增 `cemetery`。依調查樣本，OSM 墓地面有 46/69 點是林地。
