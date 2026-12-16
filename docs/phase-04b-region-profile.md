# Phase 04B RegionProfile 與 StyleProfile

核心原則：**地區文化和建築語彙（RegionProfile）**與**繪畫風格（StyleProfile）**是兩個獨立檔案。生成程式碼不寫死任何地名，連小琉球也不寫。日後換地區，只要換 RegionProfile；換畫風，只要換 StyleProfile。

- 原始檔：`data-src/phase04/{region,style}-profiles/`
- 發佈副本：`public/assets/phase04/{region,style}-profiles/`

## 1. RegionProfile `taiwan-subtropical-island-v1`

- `evidenceDefault: regional-template`：所有由此推出的值，預設都標成區域樣板。
- `sources`：OSM 2026-12-09（ODbL），以及 Phase 04A 的區域觀察（project-owned）。**沒有任何街景影像來源。**
- `storeyHeightM` 2.95–3.4、`groundStoreyHeightM` 3.3–3.9。
- `palettes`（加權色票）：wall、tileWall、trim、plinth、door、shutter、metalRoof、tileRoof、awning、tank、templeRoof、templeWall、templeAccent。
  - 04B-4 曾把 `templeRoof`／`templeWall` 調亮。原因是 brick 與 roof-red-tile 貼圖本身偏紅，色票相乘後太暗。
- `typologyRules`：依優先序比對，條件可以是 OSM tags、POI 種類、面積、臨路寬度、是否連棟。

| 優先 | 類型 | 條件 |
|---|---|---|
| 100 | temple | `amenity=place_of_worship` 或 `building=temple/shrine` |
| 90 | open-shelter | `amenity=shelter` 或 `building=roof/carport` |
| 80 | metal-shed | `building=shed/hut/industrial/warehouse/garage(s)` |
| 60 | guesthouse | POI 為住宿類 |
| 55／50 | shophouse | POI 為商店、餐飲，且臨路 ≤ 14 m／連棟 |
| 40 | street-house | 連棟，面積 35–260 m² |
| 35 | metal-shed | 面積 < 34 m² |
| 30 | large-block | 面積 > 380 m² |
| 20 | detached-house | — |
| 10 | bungalow | 兜底 |

- **Tag 歸屬規則（04B-4 修正）**：建物本身的 OSM tag 優先；落在足跡內的 POI 點只補足建物沒有的 key。
  - 實際案例：「城隍廟」名稱點畫在廟前拜亭（1211555070，`amenity=shelter`）的足跡裡，原本讓拜亭也被判成廟宇，結果出現兩座廟。
  - 現在拜亭會被判成 open-shelter。此外，因為它內含 place_of_worship 點，屋頂改用 `temple-canopy`，證據標為 `data-inferred`。
- `typologies`：每一類都有加權的樓層、屋頂、外牆，以及騎樓、陽台、一樓型態、鐵窗、冷氣、水塔、樓梯間、雨遮、管線、招牌框的機率。廟宇另有台基、門廊深度、柱數、牆高、燕尾長度和各裝飾機率。
- `streetFurniture`、`vegetation`：街道物件與植栽語彙，已預留，04B 尚未生成。

## 2. StyleProfile `painted-coast-v1`（v1.1.0）

- `runtimeArtProfile: painted-coast-v1`：對應既有執行期的 `artProfile.ts`，天空、霧和光線沿用不改。
- `palette`：最大飽和度 0.42、牆面明度 0.84–0.95、陰影色 `#7f8fb3`（冷藍）、暖光 `#fff2df`。
- `textureSet`：沿用既有授權的 9 張材質（plaster、tile、brick、concrete、metal、roof-red-tile、roof-corrugated-metal、wood、awning-fabric），沒有新增未授權貼圖。
- `shading`（以頂點色「畫」上去，不靠後製濾鏡）：
  - 地面暗角：0.24／1.1 m。
  - 屋簷下暗角：0.16／0.55 m。
  - 簷下 0.72、開口內側 0.78。
  - 頂部提亮 0.04。
  - 每棟色差 ±3.5%。
  - 底部風化帶 0.06／0.35 m。
- `lod`：`nearDetailM` 190、`overviewUsesMassing: false`。
  - 俯瞰模式仍顯示細節，因為 35 棟的三角形不多。
  - 只有在試作模式且相機距中心超過 radius+190 m 時才切換成量體。
- `outline`：停用，以避免卡通描邊感。

## 3. 換地區／換風格的方法

1. 複製 RegionProfile，改 `id`、`palettes`、`typologyRules`、`typologies`。例如 `japan-seto-inland-v1` 可以加入瓦屋頂比例更高、沒有騎樓的類型。
2. `createPhase04b(..., {regionId, styleId})` 已支援指定 id。目前 islandScene 使用預設值，之後改成由圖塊 manifest 指定即可。
3. 發佈前跑 `node scripts/phase04/validate.mjs`，schema 會檢查 RegionProfile 的 id 格式、色票格式和必要欄位。
