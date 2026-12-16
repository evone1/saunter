# Saunter Phase 03 Asset Specification

你可以依本文件逐項製作並交付 18 種美術素材。這是規格盤點，以下 Asset ID、檔名、路徑、UV 契約與材質尺寸皆為 Phase 03 提案。目前的場景、Manifest、Schema、模型及既有素材維持原樣。

## 交付規則

- 下表路徑以專案根目錄 `C:\Users\sxdhw\OneDrive\Desktop\Saunter` 為起點，已列完整專案相對位置。瀏覽器 URL 去掉最前面的 `public`。例 `public/assets/environment/materials/roof-red-tile/base-color.webp` 對應 `/assets/environment/materials/roof-red-tile/base-color.webp`。
- 色彩母檔使用 sRGB PNG 或分層繪圖原檔。上線以 WebP，透明素材保留 straight alpha，建議無損 WebP。交付法線使用同目錄的 `normal.png`，採切線空間 OpenGL +Y、線性資料。粗糙度使用 `roughness.webp`，採線性灰階，RGB 三通道同值供 glTF／Three.js 取綠通道。資料貼圖不套用 sRGB。
- 有 `base-color.webp` 的平鋪材質以表列實際面積做一個完整 repeat。現有 `coverageMeters` 是純量，因此建議平鋪素材均採正方形公尺覆蓋。屋瓦、鐵皮與岩層的方向交由 UV 設定。母檔與執行檔可分存，未來可另交付 `base-color-runtime.webp`，16:9 畫布、棋盤背景與文字水印均不進執行素材。
- 透明邊緣保留附近葉色或污漬色的 RGB 延伸，建議 8–16 px。圖集採每格內縮與獨立 mip 安全邊；保留 RGB 延伸和 Alpha coverage 後再縮小。從原圖產生 Normal 或 Roughness 前先區分真正凸凹、手繪明暗及顏色。玻璃、葉片及貼花初版使用材質常數即可。
- 底色保留手繪筆觸、自然色差和微小縫線。方向性日照、長投影、天空倒影與其他環境反射由場景光照和既有材質處理。交付時記錄作者、來源及使用依據，整合驗證後才將新項目設為 `ready`。

## 18 項素材一覽

支援欄的「部分」表示既有資料或材質可承載一部分功能，放入檔案後仍需程式引用或新綁定。Normal／Roughness 的檔名採上面的統一規則。「選」表示可先用材質常數或幾何完成首版。

| #／Asset ID | 主檔完整路徑 | 解析度 | Alpha／無縫 | 實際尺寸與 UV | Normal／Roughness | 物件、現況與後續模組 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 `window-atlas` | `public/assets/environment/atlases/window-atlas/base-color.webp` | 4096×2048 | 底色否，窗簾層是／否 | 4×2，每格約 0.55–2.4 m 寬、0.55–1.55 m 高。開口面 0–1 重映射至內縮格 | 否／否 | 玻璃內層、窗簾、室內暗部。部分，已有開口、窗框及玻璃著色，缺圖集綁定。改 `buildingFacades.ts`、`buildingAppearance.ts`／Schema、`materials.ts`、Manifest |
| 2 `door-storefront-atlas` | `public/assets/environment/atlases/door-storefront-atlas/base-color.webp` | 4096×4096 | 底色否，選配玻璃遮罩是／否 | 4×2，每格依門型約 0.9–3.6 m 寬、2.05–3.2 m 高。由門板內面或門內玻璃取樣 | 選，木紋或金屬槽紋／選，門板可用常數 | 木門、金屬門、鐵捲門、店面玻璃等。部分，現有材質為木、金屬或玻璃，無對應格。改 `buildingFacades.ts`、`buildingAppearance.ts`／Schema、`materials.ts`、Manifest |
| 3 `wall-weathering-decal` | `public/assets/environment/decals/wall-weathering-decal/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格約 0.35×1.8 m 至 2.5×0.7 m。立面局部沿牆與高度投影 | 否／選 | 窗台下水痕、牆腳、轉角與管線附近。尚無貼花層；`facade.texture` 是整面底色覆寫。改 `buildingFacades.ts`、`architecture.ts`、`materials.ts`、Manifest |
| 4 `roof-red-tile` | `public/assets/environment/materials/roof-red-tile/base-color.webp` | 2048×2048 | 否／是 | 2×2 m。U 平行屋簷、V 沿真實坡面由簷至脊；瓦片寬約 0.20–0.28 m | 是／建議 | 雙坡、四坡紅瓦屋面。部分，可由現有 `roof.material` 指定新 ID，需坡面方向 UV。改 `buildingGeometry.ts`、`artProfile.ts`、Manifest |
| 5 `roof-corrugated-metal` | `public/assets/environment/materials/roof-corrugated-metal/base-color.webp` | 2048×2048 | 否／是 | 2×2 m。U 橫跨浪板，V 沿浪向及排水向；浪距約 0.07–0.12 m | 是／建議 | 鐵皮棚、單坡屋頂。部分，目前多用通用 `metal`；新 ID 可註冊，需定向坡面 UV。改 `buildingGeometry.ts`、`artProfile.ts`、Manifest |
| 6 `awning-fabric` | `public/assets/environment/materials/awning-fabric/base-color.webp` | 1024×1024 | 否／是 | 1.5×1.5 m。U 沿門面寬度，V 由牆端往簷口；條紋控制在 0.12–0.25 m 間距 | 選，低強度布紋／選，偏粗糙常數即可 | 商店、民宿遮棚布面。部分，現有 awning 幾何及實例 UV 換算，但材質是純色。改 `buildingFacades.ts`、`materials.ts`、`architecture.ts`、Manifest |
| 7 `broadleaf-branch` | `public/assets/environment/vegetation/broadleaf-branch/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格枝葉約 0.65–1.35 m 展寬、0.40–0.85 m 高。枝端 UV 錨點在該格下中或側邊，由枝向葉尖 | 否／否 | 近景枝梢，4 格提供疏密與視角變體。尚無獨立枝端圖集綁定。改 `streetCanopy.ts`、`landscape.ts`、Manifest |
| 8 `broadleaf-crown` | `public/assets/environment/vegetation/broadleaf-crown/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格約 1.5–3.5 m 寬、0.9–2.3 m 高，以葉叢中心為 pivot。各格為一個體積葉簇的投影 | 否／否 | 中遠景樹冠骨架、近景冠內填充。部分，現有 `streetCanopy.ts` 重用近地 `leaf` 圖。改 `streetCanopy.ts`、`landscape.ts`、Manifest |
| 9 `palm-frond` | `public/assets/environment/vegetation/palm-frond/atlas.webp` | 4096×2048，4×1 | 是／否 | 每格單片羽狀葉約 1.8–3.5 m 長、0.45–0.95 m 寬。長軸沿 V，葉柄接點位於下中，葉尖朝上 | 否／否 | 棕櫚近、中景。部分，現有彎曲葉軸、羽葉幾何及風動，未使用葉片圖集。改 `scripts/build-island-props.py`、`landscape.ts`、Manifest |
| 10 `vine-decal` | `public/assets/environment/decals/vine-decal/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格約 0.45–1.15 m 寬、1.2–2.4 m 高。牆上 UV 垂直，主莖起點對齊底、側邊或吊掛點 | 否／否 | 牆角、低牆與棚架側邊。部分，目前用通用 `leaf` 卡片組合攀藤。改 `buildingFacades.ts`、`materials.ts`、Manifest |
| 11 `bougainvillea-cards` | `public/assets/environment/vegetation/bougainvillea-cards/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格約 0.8–1.8 m 寬、0.55–1.25 m 高；基部用下中 pivot，垂掛款另標上方掛點 | 否／否 | 圍牆、棚架與庭園。部分，目前地被卡片只有草、葉、野花三種。改 `vegetationCards.ts`、`streetSlice.ts`、Manifest |
| 12 `fern-cards` | `public/assets/environment/vegetation/fern-cards/atlas.webp` | 2048×2048，2×2 | 是／否 | 每格約 0.45–1.20 m 寬、0.30–0.75 m 高。葉柄根點對齊下中，近景交叉卡 | 否／否 | 樹蔭、陰濕牆腳與地被邊緣。部分，已有交叉卡、風動及遠景單卡，缺蕨類分類。改 `vegetationCards.ts`、`streetSlice.ts`、`artProfile.ts`、Manifest |
| 13 `paved-setts` | `public/assets/environment/materials/paved-setts/base-color.webp` | 2048×2048 | 否／是 | 3×3 m。道路段沿長度對齊，石塊約 0.12–0.32 m；前庭可獨立定向 | 是／建議 | 三民路鋪石、前庭與舖面小徑。部分，現有道路 `pavers` 使用建築 `tile` 衍生材質。改 `materials.ts`、`structure.ts`、`livingSurfaces.ts`、Manifest |
| 14 `ground-gravel` | `public/assets/environment/materials/ground-gravel/base-color.webp` | 2048×2048 | 否／是 | 4×4 m。世界 XZ 或坡面公尺 UV，粒徑約 0.015–0.08 m | 選，淺碎石／建議 | 路肩、碎石空地。部分，`gravel` 已分類，目前多借用礁岩。改 `materials.ts`、`surfaces.ts`、`livingSurfaces.ts`、Manifest |
| 15 `road-detail-decal` | `public/assets/environment/decals/road-detail-decal/atlas.webp` | 2048×2048，2×2 | 是／否 | 裂縫約 0.6×1.8 m、補丁 0.7×1.3 m、邊緣磨耗 0.5×2.5 m、輪跡 0.45×3 m。長軸沿路線 | 否／選，補丁可用粗糙度遮罩 | 柏油、水泥接縫、路邊磨耗。尚無道路貼花層，現有標線為幾何。改 `structure.ts`、`livingSurfaces.ts`、`materials.ts`、Manifest |
| 16 `grass-meadow-blend` | `public/assets/environment/materials/grass-meadow-blend/base-color.webp` | 2048×2048／張；可另交 `base-color-dry.webp`、`base-color-shade.webp` | 否／各張皆是 | 7×7 m／張。世界 XZ 公尺 UV；大尺度調制由著色器另外計算 | 選，淺層顆粒／建議基準圖或常數 | 草地、坡地、植栽過渡。部分，已有地表頂點混合與現有草地。需增加同類變體及尺度。改 `materials.ts`、`surfaces.ts`、`artProfile.ts`、Manifest |
| 17 `port-quay-wall` | `public/assets/environment/materials/port-quay-wall/base-color.webp` | 2048×2048 | 否／是 | 4×4 m。U 沿岸壁累積長度，V 以標高公尺計。水位污帶另外用遮罩，不畫進每個 repeat | 是／建議 | 港口垂直岸壁。部分，目前使用道路水泥，已有岸壁 UV 雛形。改 `livingSurfaces.ts`、`materials.ts`、Manifest |
| 18 `reef-cliff` | `public/assets/environment/materials/reef-cliff/base-color.webp` | 2048×2048 | 否／是 | 4×4 m。垂直岩壁 U 沿岸線，V 為高度；水平岩棚維持 XZ，交界可三平面混合 | 是／建議 | 岸壁、岩棚立面與礁岩變體外觀。部分，已有 `rock` 底材和法線，但岩棚目前頂面與側面同用 XZ。改 `reefShelf.ts`、`materials.ts`、`surfaces.ts`、Manifest；若要烘入正式 GLB，再改 `scripts/build-island-props.py` |

## 窗與門圖集

### 排版與採樣契約

每張圖集都是 **4 欄 × 2 列**，由左至右、先上後下。圖像原點在左上；下表 UV 採 3D 的左下原點，列標「上」對應 V 的上半部。每格四邊均保留 **32 px** gutter，窗格有效內容 960×960，門格有效內容 960×1984。有效內容之外的 gutter 做沿邊延伸。每格上傳驗收時應檢查遠距 mip、斜角與透明邊緣。整張圖集用 ClampToEdge，取樣限於對應內格。多層共用同一裁切矩形、尺寸及像素對位。若未來用 KTX2，先確認各層的低階 mip 不跨格；必要時離線分層或限制遠景 mip。

下表已列 **實際可採樣內格**，可直接做 `uvAtlas = min + uvLocal × (max − min)`。材質層原始圖像須正向交付；若日後使用 `flipY=false` 的上傳管線，應由載入器統一轉換一次。製作時可先畫自然比例的單件正投影，再依表列預設實體比例轉成有效格的規範化 UV，去掉藝術臨時留白。顯示比例由實際開口幾何決定。

| 格 | U 最小…最大 | 窗 V 最小…最大 | 門 V 最小…最大 | 窗類型與預設寬×高 m | 門類型與預設寬×高 m |
| --- | --- | --- | --- | --- | --- |
| 0 上左 | .0078125… .2421875 | .515625… .984375 | .5078125… .9921875 | 兩扇推拉窗，1.35×1.15 | 單扇木門，0.95×2.10 |
| 1 上二 | .2578125… .4921875 | .515625… .984375 | .5078125… .9921875 | 一般開扇玻璃窗，1.10×1.25 | 單扇金屬門，0.95×2.15 |
| 2 上三 | .5078125… .7421875 | .515625… .984375 | .5078125… .9921875 | 窄窗，0.55×1.35 | 雙開門，1.65×2.25 |
| 3 上右 | .7578125… .9921875 | .515625… .984375 | .5078125… .9921875 | 橫向長窗，2.15×0.75 | 雙扇玻璃店門，2.10×2.55 |
| 4 下左 | .0078125… .2421875 | .015625… .484375 | .0078125… .4921875 | 防護欄窗內層，1.40×1.15 | 合上鐵捲門，2.65×2.55 |
| 5 下二 | .2578125… .4921875 | .015625… .484375 | .0078125… .4921875 | 高位磨砂窗，0.80×0.60 | 寬幅展示店面，3.50×2.80 |
| 6 下三 | .5078125… .7421875 | .015625… .484375 | .0078125… .4921875 | 陽台玻璃長窗，1.65×1.55 | 陽台推拉玻璃門，1.75×2.20 |
| 7 下右 | .7578125… .9921875 | .015625… .484375 | .0078125… .4921875 | 遮簾或偏暗室內窗，1.25×1.15 | 騎樓後暗部，2.45×2.65 |

### 各層與現有幾何的分工

- **窗戶主圖**交付玻璃後方的低頻色差、磨砂或室內色塊。選配同目錄 `curtain.webp`，以透明遮罩保留可透出的玻璃區；窗簾完整遮住的格仍保留背面的底圖。若需更細控制，再交付線性的 `glass-mask.png`，黑色代表實體、白色代表玻璃區。現有玻璃 shader 控制反照高光及邊暗，初版仍可使用不透明材質。
- **門及店面**主圖負責門板顏色、細木紋、金屬塗層與捲門淺接縫。玻璃店門可提供同名的 `glass-mask.png`。拉手、分片框、欄杆、捲門箱、窗台、窗扇分隔及牆洞深度留給現有 3D 零件。門和窗的主圖都不需要完整框。若要做很遠距離的平面替身，可另備對齊格面的 `frame-far.webp`，只在該 LOD 啟用，同時關閉對應 3D 框。
- 在 `buildingFacades.ts` 的 recess 背板改用 `opening.style` 選格。窗戶與店面玻璃已有規範化 UV；現有其他門板按公尺縮放 UV，圖集路徑需要改成獨立的 0–1 開口面，避免挪用整面牆的公尺 UV。防護欄窗第 4 格只提供玻璃後方，配合既有金屬欄杆。近景窗簾層啟用時，對應的窗簾幾何一併由該層接替。
- 尺寸依 Building Appearance 的 `along/bottom/width/height` 放置；每格寬高只作美術母版的比例。Schema 可增設 `atlasId`、`cellId`、`panelMode` 與層遮罩，無覆寫時依現有 `style` 預設。補充逐棟時保留 `geographicFeatureId`、來源及證據等級。

## 植栽分類與樹冠 LOD

| 角色 | 素材用途與錨點 | 整合原則 |
| --- | --- | --- |
| 地面灌木卡片 | 現有 `leaf` 卡片，另加九重葛與蕨類變體；植株底部定位 | 地形高度固定，近景交叉卡、遠景單卡；按陰影、牆腳、海岸及植栽淨空生成。九重葛的垂掛款用另記的掛點 |
| 枝葉群組 | `broadleaf-branch`，枝端或側邊掛點 | 在真正枝條末端綁定較小的可辨認枝葉；不把整張卡當作整棵樹，也不把枝幹底部設為 ground pivot |
| 大型樹冠葉片卡片 | `broadleaf-crown`，葉簇體積中心 | 用一組共享的世界尺寸冠體錨點維持體積。四格建議依序做亮側外葉、陰側密葉、稀疏尖端、完整側面葉簇。每格留出不規則缺口 |
| 棕櫚羽狀葉片 | `palm-frond`，下中葉柄掛點 | 每格包含完整葉柄、羽葉與自然下垂。可交四種疏密、弧度與破葉輪廓。透明羽葉邊緣需保留約 32 px gutter；不可在圖像內烘焙多片不同方向的整冠 |
| 攀藤植物貼花 | `vine-decal`，沿牆投影 | 以拉長的主莖連接不同高度，避開門窗及排水管。近距可加少量離牆葉片。此素材的透明輪廓貼靠牆面，無需共用地面交叉卡 |

**遠景闊葉樹診斷。** `island-tree-distance.glb` 是同一棵樹的簡化模型，共 **2,569 三角面**，其中葉面 **1,850 面**、使用 Alpha MASK。它帶葉面，但葉片可見面積不足以形成連續樹冠輪廓。現有 `streetCanopy.ts` 在獨立批次上重用地面 `leaf-clump-runtime.webp` 補冠，近、遠冠分別採 11 與 6 個葉簇。樹身以約 42 m 切換，補冠切換約 68 m，遠樹模型可見距離為 205 m。這些距離適合初始測試，兩套獨立裁切中心與不相稱的卡片構圖會造成樹冠在轉視角時看起來破碎。

**建議實作。** 每種樹先定義同一個冠幅、冠高、主要冠體錨點及種子，再由不同細節層使用同一份輪廓。近景以真正枝端的 `broadleaf-branch` 加入細葉，並用少數 `broadleaf-crown` 填實冠內；中景使用低面數樹幹配同位置的 6–10 個冠簇；遠景把同一冠體離線合成較少的交叉輪廓面或多角度 impostor，保留同一底部和冠頂位置。建議起始區間 0–45 m、45–110 m、110–300 m。用相同實例樞紐及遲滯切換，近景窄重疊帶可比較抖動過渡，避免長距離雙層重疊。保留 Alpha coverage mip 與受日面／背光面的不同葉色，僅近景冠層投射細緻葉影。交付冠簇時也請提供一張由同色系素材拼成的完整側視輪廓參考，供遠景驗收。

## 地表整合與多尺度混合

1. **地理權重由現有系統決定。** `surfaces.ts` 沿用已標記道路、土地利用、岸線及港區分類；`livingSurfaces.ts` 依足印、道路、陸地遮罩裁切入口與路肩。Phase 03 可以增設材質 ID 和混合權重，地貌資料仍由原有圖幅提供。
2. **三種空間尺度。** 以 2–7 m 的公尺 UV 做基礎平鋪，0.1–0.8 m 的局部法線、細粒或貼花做近景；約 12–40 m 用世界座標低頻權重調制草地冷暖、土質或濕度。細節在遠處透過 mip 和距離淡出。草地、裸土、碎石之間以權重混合，正式道路鋪面保持可辨識的邊界。權重和雜訊使用連續投影座標與固定種子，跨圖幅同相位。
3. **道路磨耗與貼花。** 沿實際道路切線及公尺距離配置。裂縫、補丁、輪跡限制在道路面；路肩磨耗在靠邊權重帶；過渡沿坡面地表裁切。以小批合併投影或地表 shader 遮罩實作，使用 polygon offset 或一次材質混合處理共面。避免讓貼花跨水、越過建築足印或與標線互相壓蓋。井蓋等有明確位置的設施仍依資料或分開登錄。
4. **港口與岩岸。** 岸壁用沿線累積 U 與高程 V，另用海面高度取得濕痕與水位偏色。岩棚頂面沿 XZ，立面用沿岸及高程；轉折處可混合投影以免拉伸。結構和碰撞沿用現況，`reefShelf.ts` 保留試段範圍與推估性質。

## 後續接線順序

1. **先試做窗戶、門與鋪石三項。** 用三民路現有固定的入口、陽台及路肩視角驗收尺寸、開口框分工和 mip，之後套用通用圖集規則。
2. **第二批交付枝葉、樹冠、棕櫚、攀藤。** 先在同一棵近中遠景樹驗證冠幅與根部位置，再接到植栽推估場景。九重葛、蕨類進現有地面植栽群組與不同的掛點規則。
3. **最後擴充屋頂、遮棚、風化貼花與地表。** `materials.ts` 已可依 `materials` 內的 ID、`coverageMeters` 與貼圖啟用狀態載入平鋪材質；需新增對應選材位置。植栽目前由 `cards` 的路徑載入，沒有逐格型別與物理錨點。建議日後增加 `atlases`、`decals` 或對齊的資料檔，欄位包含 `assetId/path/pixelSize/layout/gutterPx/cells/worldSizeMeters/pivot/source/license/status/fallback`。貼花還需記錄接收者及投影方向。這些欄位是規格提案。
4. **GLB 只在需要時重新匯出。** 現有 Blender 腳本從特定材質資料夾讀取 `base-color-runtime.webp`，幾何自行產生 UV，會將用到的貼圖匯入模型，尚無通用圖集或貼花綁定。棕櫚若改用貼圖羽葉，需對齊 Blender 生成的葉軸和 UV 後重匯，再核對 GLB 材質、透明裁切、投影及風動。道路、窗門及地表貼花可直接在場景材質層接入。

盤點對照：[Environment Asset Manifest](../public/assets/environment/manifest.json) · [Building Appearance Schema](building-appearance.schema.json) · [立面與共用模型](building-appearance.md) · [環境美術架構](environment-art.md) · [Blender 海島道具腳本](../scripts/build-island-props.py) · [Blender 沿岸道具腳本](../scripts/build-coastal-props.py)。
