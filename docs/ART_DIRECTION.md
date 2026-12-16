# Saunter 美術方向

> 彙整自 `phase-03e1-art-direction.md`（正式為方案 B）、`environment-art.md`、`phase-04a-stylization-pipeline.md`、`phase-04b-region-profile.md`、`phase-04b-temple-pilot.md`。執行期參數以 `src/scene/artProfile.ts` 與 `data-src/phase04/style-profiles/painted-coast-v1.json` 為準。

## 1. 目標

- **日系手繪動畫背景的質感**：柔和、有空氣感、光線溫暖。陰影偏冷藍灰，色彩飽和度克制，細節靠「畫」出來的明暗，不靠幾何噪點。
- **真實地方感**：建築、道路、地形依真實 GIS 配置，外觀語彙依地區樣板（如台灣離島街屋、閩南廟宇），讓熟悉當地的人認得出來。
- **不要**：
  - 低多邊形卡通風、粗描邊、強烈後製濾鏡（toon shading 或大量 bloom）、寫實照片貼圖直接拼貼。
  - 招牌出現真實店名、廟宇匾額出現真實廟名，以及特定神祇的辨識標誌。

## 2. 光與色（`painted-coast-v1`，方案 B）

- 主 renderer：Linear-sRGB 工作空間、sRGB 輸出、ACES Filmic。曝光 0.95、方向光 2.06、天空補光 1.17。
- 接觸陰影使用冷灰藍；草甸與地表的黃綠要收斂；海面近岸青色要柔和、反光點要少。
- StyleProfile 色票限制：最大飽和度 0.42、牆面明度 0.84–0.95、陰影色 `#7f8fb3`、暖光 `#fff2df`。
- 手繪感著色寫在頂點色裡，參數見 StyleProfile `shading`：
  - 地面暗角、簷下暗角、開口內側暗化、頂部提亮。
  - 每棟微色差 ±3.5%、底部風化帶。

## 3. 材質與貼圖規範

- Base Color 用 sRGB；Normal／Roughness 用 NoColorSpace。保留 mipmap，anisotropy 4。
- UV 以世界公尺為單位（貼圖密度一致）。可平鋪貼圖必須四邊無縫。
- 偏紅的貼圖（brick、roof-red-tile）搭配色票相乘時，色票要用淡色，避免暗紅褐（04B 的教訓）。
- 新手繪貼圖的規格（尺寸、提示詞、負面要求）列在 `phase-04b-temple-pilot.md` §4.1；生成時只用文字描述，不上傳照片。

## 4. 3D 資產規範

- GLB：公尺單位、+Y 向上、−Z 朝前、pivot 在底部中心、貼圖內嵌、必須有法線，有貼圖就要有 UV。
- 預算：
  - landmark：LOD0 ≤ 60k、LOD1 ≤ 10k 三角形、≤ 8 MB。
  - building：20k／4k、≤ 3 MB。
  - prop：5k／1.2k、≤ 1 MB。
- 必須有 AssetProvenance，並通過 `node scripts/phase04/validate.mjs`。
- 既有 manifest 模型沿用 `forward:+Z` 的舊約定，新資產使用 −Z，兩者由 override 的方位欄位對齊。

## 5. 地區樣板與風格分離

- **RegionProfile**（文化與建築語彙）和 **StyleProfile**（畫風）是兩個獨立檔案。生成程式不得寫死地名。
- 樣板推定的外觀一律標示 `regional-template`；只有附上合法照片的 reference，才能升級為 `photo-checked`。

## 6. 素材授權

- 可用：CC0、CC-BY、CC-BY-SA（輸出維持 SA）、ODbL（標示來源）、project-owned、使用者同意提供的素材。
- 不可用：
  - 非商用（NC）、禁止改作（ND）、來源不明的素材。
  - Google Maps／Street View 影像，以及任何截圖。
- AI 生成素材：provenance 必須標 `aiUsed`，並記錄工具與輸出條款；工具程式碼的授權不等於輸出可以使用。
- 儲存庫是公開的：素材的授權必須允許再散布，否則只能留在本機（見 `AI_COLLABORATION.md` §6）。
