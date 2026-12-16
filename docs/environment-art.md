# Saunter Layer 03 環境美術

## Phase 02 白沙港埠街景切片

示範切片位於白沙港埠的三民路 `osm:way:631441297`，由 EPSG:3826 的 E186765.20 N2472411.45 到 E186673.67 N2472483.13，沿六個 GIS 道路段長約 117.5 m。位置選擇保留現有入口、機車、盆栽、電線桿及鄰近的港區。示範設定只指定道路與兩端，立面、植栽和鋪面由既有足印、標籤及淨空生成。三民路在原始 OSM 快照的 `surface=paving_stones` 用於切片內的鋪石取樣。

植栽先找臨街口袋與後方坡地，再按坡度、土地利用、岸線及港區距離排除不適合的候選點。周邊植被以固定種子附著於喬木群，獨立處理灌木與地被。闊葉樹近景沿用島樹，套用三種冠幅與手繪葉叢；較遠處切換到簡化的同源樹模型及較稀的樹冠批次。棕櫚沿用樹幹與 GPU 風動機制，街景變體增加葉片寬度及分層。

立面描述於瀏覽器另存為 `artifacts/saunter-phase02-slice.json`。同棟共用一組門窗及陽台語彙，逐立面描述保留 GIS 足印證據，新增門窗、裝飾尺度與材質屬地區模板推估。公開 OSM 建築輪廓只作地理依據。外觀 JSON 有照片或實測覆寫時，優先沿用原有逐棟描述。

厚石礁岸的試段以原岸線展開岩棚，取多邊形差集留在原陸地遮罩以外。地貌推估只供渲染，角色在同一水域繼續受現有碰撞限制。岩棚無現地測量標高。

重跑瀏覽器擷取需開啟 Vite Dev Server 及 Chrome DevTools 偵錯埠。執行 `node scripts/capture-phase02.mjs 9253 after` 重拍八個視角並保存十一片植栽點位及視錐計數；`node scripts/capture-phase02.mjs 9253 walk` 使用既有角色控制沿切片中心線量測至少 60 秒。視錐計數按植物錨點去重，遇建築遮擋的點可能仍落在視錐內。

實走時，示範圖幅的地形、道路及入口台階會共用以原始三角形建立的 BVH 射線索引。原索引順序、可行走陸地遮罩、GIS 建物碰撞代理與高度取樣沿用既有資料。攝影機避障、腳底接地及使用地形的 POI 射線可共用相同幾何，離開圖幅時釋放索引。

## Phase 01 地表與港池

場景目錄將附有 `natural=water` 的封閉 OSM 港灣面轉為 EPSG:3826，再從圖幅的陸地多多邊形扣除。白沙觀光港使用 OSM way 232294174。相鄰圖幅共用生成結果；玩家水域判定與地形三角化都消費同一份陸地幾何。原始 DEM、道路與建築足印仍從原始圖幅輸入。內陸池塘保留原狀，待有可用水面高程再處理。港口鋪面、岸壁外觀及船位是美術推估。

`surfaces.ts` 優先採用有來源的地表標籤，未知地表再依港區距離、海岸或土地利用推估。`livingSurfaces.ts` 用建築朝向、開口、入口高差與道路距離生成前庭、低階、停車鋪面、路肩及排水帶。鋪面按陸地、道路和建築足印裁切。碎石暫用既有礁岩材質。海岸細部靠底色及法線表現，保留原 DEM 與角色高度。

使用 `npm run scene:generate` 重建目錄與圖幅檔，`npm run scene:check` 可檢查輸出。固定視角驗證使用 Dev Server 與啟用 DevTools 遠端偵錯的 Chrome。執行 `node scripts/capture-phase01.mjs 9253 D` 會用 1440 × 900 保存六張瀏覽器截圖與相機參數。可透過 `SAUNTER_DEV_URL` 設定 Dev Server，預設為 `http://127.0.0.1:5183/`。第三個參數為截圖階段標記；`before` 或 `D` 另記錄首個視角暖機後十秒的幀時間。已有的 baseline 相機資料與五階段比較圖保存在 `artifacts/`。

Layer 01 由 `geography.ts` 載入 OSM、DEM、圖幅及其鄰接關係。Layer 02 由 `structure.ts` 生成地形網格、道路、建築足印與可行走範圍。兩層已供小琉球十一片圖幅使用。第三層由 `islandScene.ts` 組裝，讀取前兩層的結果並附加可替換的外觀。

| 系統 | 實作 |
| --- | --- |
| 建築 | `architecture.ts` 依用途、道路朝向、屋頂標籤、樓層與固定種子搭配立面；保留獨立足印碰撞代理。營業型立面有玻璃門或鐵捲門和無字招牌，其他細節沿用陽台、遮棚、空調、管線與水塔。 |
| 材質 | `materials.ts` 以語意 ID 載入材質。底色使用 sRGB，Normal 和 Roughness 使用線性資料，使用 mipmap 及各向異性取樣。以一張貼圖覆蓋的實際公尺數決定 Repeat。 |
| 植栽與街道物件 | `landscape.ts` 依土地利用、坡度、海岸與道路、建築淨空生成。以投影座標作為穩定種子，按區塊實例化和裁切。支援 GLB、glTF 和透明交叉卡片，擺設可由圖幅的 `placements` 提供來源和位置。 |
| 天空與海洋 | `environment.ts` 的天空穹頂對正式圖使用 2:1 球面 UV；目前以既有天空圖作低空帶暫用素材，與解析天頂和地平線融合。海水採區域共用公尺相位，沿 GIS 岸線生成色階、浪花和受日照方向影響的反光。 |
| 光照與風格 | `artProfile.ts` 管理建築、地表、植栽、天空、海水、日光、陰影、霧及近景裁切距離。用日光陰影、冷色環境補光與立面局部暗部表現遮蔽，未啟用全畫面 SSAO。 |

## 正式檔案與授權

天空與三種植栽原圖保存在各自的公開資產目錄，執行 `python scripts/prepare-environment-nature.py` 可從原圖重製衍生檔。天空原圖雖為 2:1，地平線位於畫面底部且未含可核對的極點，因此採用環繞雲帶。左右邊緣以窄幅融合接合；天空穹頂以攝影機為中心，天頂與地平線由解析漸層銜接。清單保留 `equirectangular` 選項供未來正式球面全景使用。

草、低矮葉叢與野花由一組 Alpha Test 材質依實例類別選擇貼圖。按公尺分區批次提交，近處用交叉面，遠處只留稀疏單面，野花只在近景。共同 Shader 時間依固定種子與位置提供相位差，根部位移為零，最高處稍微擺動，遠距漸停。圖幅地理掛載點仍可指定完整模型，既有外部樹木繼續提供樹幹與樹冠。尚無精確點位的草、葉及野花是地理條件推估的美術放置。[原圖與輸出檢查](../artifacts/saunter-nature-assets.json)

十二個底色目前使用使用者提供的 Saunter 專案圖。原圖保存在 `source-assets/environment/materials/<materialId>/base-color.webp`，不在 Vite 的公開目錄。執行 `python scripts/prepare-environment-materials.py` 可從原圖重製正式 2048px、執行用 1024px、衍生貼圖和 3 × 3 驗收圖。腳本需要 Pillow 和 NumPy；首次從各目錄匯入原圖時使用 `--archive-originals`。若要改用新一版原圖，先將上一版移至版本備份，再換入來源檔。

法線為近似表面結構，只有磁磚、磚牆、礁岩、樹皮有輸出。現有掃描樹以指定樹幹材質搭配投影底色，原法線、葉片及分枝通道保留。金屬底色的風化筆觸不足以推斷實體凹凸，使用底色與粗糙度。十二張粗糙度均以各材質的物理分類選定常數。處理後原尺寸、位元組、法線、粗糙度與接邊測量可見 [材質驗收報告](../artifacts/saunter-materials-report.json) 及 [平鋪預覽](../artifacts/saunter-materials-tiling.webp)。

逐項規格與完整路徑詳見 [環境資產清單](../public/assets/environment/manifest.json)。`status: placeholder` 表示目前用既有圖片、CC0 模型或參數材質。`missing` 表示正式檔案未提供。清單的 `/assets/...` 路徑對應專案 `public/assets/...`。

- **材質**放在 `public/assets/environment/materials/<materialId>/`。十二種材質均需 2048 × 2048 無縫、無透明的頂視或正視底色圖。以清單所列公尺數校準一張貼圖，去除透視、文字、投影與強烈方向光。底色可用 WebP、PNG 或 JPEG，Normal 建議 PNG，Roughness 使用灰階 WebP 或 PNG。貼圖存在時才將 `normalEnabled` 或 `roughnessEnabled` 設為 true。
- **天空**放在 `public/assets/environment/sky/summer-afternoon.webp`。建議 4096 × 2048，2:1 equirectangular，水平首尾連續，地平線居中，夏日積雲主要位於上半部。避免將明信片或含地景的平面插圖轉作全景。
- **植栽卡片**放在 `public/assets/environment/vegetation/`。草、野花、葉片各需一張 1024 × 1024 透明 WebP 或 PNG，正視、保持透明邊緣，植物根部對齊底緣，無須平鋪。
- **植栽與道具模型**放在 `public/assets/environment/models/`。用 glTF 2.0，優先自包含 GLB，公尺、Y 向上、+Z 為正面，Pivot 在底部中心。各項建議高度、用途及缺件都列在清單。模型可使用內嵌材質，或指定一個共用 `material` ID。原型中的水塔和冷氣是立面細節；精細模型可依圖幅掛載，以便平行保留地理與場景邏輯。

模型和紋理完成時，更新路徑、作者／來源連結、授權與 `status: ready`。載入器會在正式素材不可用時讀取 `fallback`；缺少備援時使用地區模板或省略選用裝飾。既有材質和天空為 Saunter 專案資產。現有樹、灌木、葉地被、岩石及路燈為 Poly Haven CC0 素材。[素材署名](../public/assets/models/ASSET-CREDITS.md)

## 逐棟匯入

逐立面描述、證據欄位、附件錨點、圖幅道具掛載和 Blender 共用模型的產製指令，詳見[建築外觀與共用模型](building-appearance.md)。

1. 從圖幅建築資料取得地理 ID，例如 `osm:way:529085445`。保存合法參考與作者、授權。
2. 使用 Blender、手工建模或其他可匯出 glTF 2.0 的工具，將模型依實際公尺製作，包含貼圖。將檔案放在 `public/assets/environment/models/`。
3. 在清單 `models` 登錄唯一資產 ID，填入 `path`、`category`、`nominalHeightMeters`、`forward`、`pivot`、`material`、`collision`、`source`、`license` 及 `status: ready`。
4. 在 `buildingOverrides` 按地理 ID 設定替換。例：

```json
{
  "osm:way:529085445": {
    "assetId": "building-529085445",
    "headingDegrees": 0,
    "offsetMeters": [0, 0, 0],
    "scale": 1,
    "reference": "在此填入可追溯的合法參考來源"
  }
}
```

偏移依東、北、高排列。模型定位在 GIS 足印平均中心及地形基準高度，程式使用包圍盒底部中心校正 Pivot。碰撞仍由原有足印與空間代理決定。若模型與原有 GIS 足印不合，請先校準位置、方向和大小，再覆核角色動線。其他地區可新增自己的 Region Profile 並共用載入器。
