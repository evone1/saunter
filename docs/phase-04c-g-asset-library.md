# Phase 04C-G 建築構件美術資產庫：盤點與設計

> 範圍：離線盤點、資產庫設計、規格。**不接正式執行期，不修改 `public/`、建造器或串流程式，不進入 04D。**
> 相關文件：[LOD 規格](phase-04c-g-component-lod.md)、[生成規格](phase-04c-g-texture-generation.md)、[成本驗證](phase-04c-g-cost-validation.md)、[進度](phase-04c-g-progress.md)。

## 1. 盤點方法

- `python scripts/phase04c/g_inventory.py .` 只讀取 manifest、TextureAsset 紀錄與實際檔案（像素尺寸、格式、alpha、GLB 三角形與內嵌貼圖），寫出：
  - `artifacts/phase04c/04c-g/inventory.json`（29 項，含每個檔案的路徑、位元組、尺寸）；
  - `artifacts/phase04c/04c-g/inventory-sheet.jpg`（縮圖總表，用於美術品質檢視）。
- 「使用位置」以程式碼查證：Phase 04B／04C-E 手繪路徑看 `src/scene/phase04b/paint.ts`；舊立面路徑看 `src/scene/buildingFacades.ts`、`materials.ts`。
- 美術品質是對照 `painted-coast-v1` 的人工判讀，不是自動量測。

## 2. 現有建築素材

### 2.1 Phase 04 手繪素材（`painted-coast-v1`，有完整 TextureAsset 與 AssetProvenance）

| ID | 用途（手繪路徑的材質鍵） | 執行期檔案 | 原圖 | 美術品質 | 跨地區 | LOD |
|---|---|---|---|---|---|---|
| `p04-tex-plaster-warm-v1` | 街屋暖白牆（`plaster`） | near 1024²、far 512² WebP | 1254² PNG | 好：水粉感、低飽和 | 可（台灣沿海通用） | near／far 兩級 |
| `p04-tex-mosaic-tile-v1` | 二丁掛／馬賽克外牆（`tile`） | 1024²／512² | 1254² | 好 | 可（台灣通用） | 兩級 |
| `p04-tex-roof-concrete-v1` | 平屋頂混凝土（`concrete`） | 1024²／512² | 1254² | 好，帶青苔色 | 可 | 兩級 |
| `p04-tex-temple-brick-v1` | 閩南紅磚（`brick`） | 1024²／512² | 1254² | 好 | 閩南建築地區 | 兩級 |
| `p04-tex-temple-roof-tile-v1` | 筒瓦屋面（`tile-roof`，目前所有斜屋頂都用它） | 1024×992／512×496 | 1254² | 好 | 閩南建築地區 | 兩級 |
| `p04-card-painted-beam-v1` | 彩繪樑（`beam`） | 1556×724／776×360 | 2172×724 | 好，色彩飽和度偏高但屬廟宇 | 閩南廟宇 | near 卡片 |
| `p04-card-swallowtail-ridge-v1` | 脊飾（雙龍，`ridge`，alpha） | 2048×636／1024×320 | 2172×724 | 好 | 閩南廟宇 | near 卡片 |
| `p04-card-door-god-panel-v1` | 門神門板 | 無（**拒絕，待重新生成**） | 887×1774 | 不合格（見 04C-A 稽核） | — | — |

授權：使用者以 ChatGPT 生成並提供給本專案。提示詞與日期**未記錄**（閘門的「未記錄」提醒，不阻擋）。

### 2.2 Phase 03 環境素材（manifest 有來源與授權文字，但**沒有** Phase 04 AssetProvenance 紀錄）

| ID | 用途 | 執行期檔案 | 美術品質（對 painted-coast-v1） | 現況 | 可沿用到手繪路徑？ |
|---|---|---|---|---|---|
| `plaster` | 牆 | 2048² ＋ runtime 1024² | 好，但和 p04 plaster 角色重複 | 舊立面使用 | 不需要（已有 p04 版本） |
| `concrete` | 牆／屋頂 | 2048²／1024² | 好，但和 `plaster` 幾乎相同 | 舊立面使用 | 不需要 |
| `tile` | 方磚外牆 | 2048²／1024²，有 normal | 好，乾淨的方格磁磚 | 舊立面使用 | **可**：騎樓地坪、浴室外牆（與二丁掛不同） |
| `brick` | 淺色磚 | 2048²／1024²，有 normal | 好，偏淡橘 | 舊立面使用 | 可：老街屋淺磚 |
| `metal` | 金屬 | 2048²／1024² | 普通，藍灰色斑駁 | 舊立面使用 | 可：鐵捲門、雨遮底色 |
| `wood` | 木材 | 2048²／1024² | 普通，偏寫實木紋 | 舊立面使用 | 可：木門、木窗（近景需檢查） |
| `roof-red-tile` | 紅色洋瓦 | 2048²／1024² | 好 | 舊立面使用 | **可**：一般住宅斜屋頂（目前手繪路徑誤用廟宇筒瓦） |
| `roof-corrugated-metal` | 浪板 | 2048²／1024² | 好，藍灰浪板 | 舊立面使用 | **可**：鐵皮加蓋、鐵皮屋、鐵皮雨遮（手繪路徑目前是平塗色） |
| `awning-fabric` | 帆布條紋 | 1024²／512² | 好 | 舊立面使用 | **可**：布質雨遮（手繪路徑目前是平塗色） |
| `window-atlas` | 8 格玻璃（反射、窗簾、磨砂） | 2048×1024 runtime | 好，柔和水彩感；**只有玻璃，沒有窗框或鐵窗** | 手繪與舊立面都在用 | 已沿用（`window` 鍵） |
| `door-storefront-atlas` | 8 格門面（鐵捲門 2、拉門、拱形格柵門、展示窗、菱形格柵門、鐵門、木門） | 2048² runtime | **風格不符**：接近寫實，烘入了花盆、電表、外牆磁磚與強烈右側陰影 | 只在舊立面使用 | 不建議；改以手繪店面圖集取代（P1） |
| `wall-weathering-decal` | 4 格牆面風化（alpha） | 1024² runtime | 好 | 舊立面使用 | 可：作為 decal（需要 Codex 支援） |
| `water-tank.glb` | 屋頂水塔 | 540 面、內嵌 1 張 WebP | 好 | 舊場景擺放 | 只適合近景實例化；比程序水塔（172 面）貴 |
| `air-conditioner.glb` | 冷氣 | 604 面、2 張 WebP | 好 | 舊場景擺放 | 只適合近景；建造器的冷氣是 36 面 |
| `garden-wall.glb`、`planter-concrete.glb` | 矮牆、花台 | 112／1,316 面 | 好 | 舊場景擺放 | 街道道具，不屬建築構件 |

授權文字：「使用者透過 ChatGPT 生成並提供給 Saunter 專案；未確認其他授權」。

**要在手繪路徑沿用這些素材，需要補 TextureAsset 與 AssetProvenance 紀錄（重新處理成 near／far 兩級並過閘門），不需要使用者重新生成。**

### 2.3 其他

- `public/assets/materials/*.jpg`（5 張，1254²）：Phase 01–02 的 fallback，不納入構件庫。
- 4 個 Phase 03 材質（plaster、concrete、metal、wood）在 manifest 中列了 `normal.png`，但檔案不存在。執行期 `normalEnabled:false`，所以不會出錯。這屬於 manifest 清理（Codex 的 `materials.ts` 範圍），不影響本階段。

## 3. 缺口（依照需求的六類構件）

| 類別 | 現有 | 缺少 | 處理 |
|---|---|---|---|
| A 窗戶與鐵窗 | 玻璃圖集（8 格）；窗框、鐵窗都是 box 幾何，只有一種鋁框、一種直條鐵窗 | 窗框圖、鐵窗卡片、傳統窗花、木框窗、浴室小窗 | **P0-1** 鐵件 trim sheet、**P0-2** 有框窗戶 trim sheet |
| B 陽台 | 金屬直條欄杆幾何；「masonry」是實心矮牆；封閉陽台是幾何＋玻璃 | 傳統鑄鐵花欄、水泥花格欄杆 | 併入 **P0-1** |
| C 店面 | 鐵捲門是幾何橫條；門面圖集風格不符；招牌只有空白框（不生成文字） | 手繪鐵捲門、玻璃店面、木門、無字招牌底板 | **P1-1** 手繪店面 trim sheet；帆布與浪板**沿用 Phase 03 素材** |
| D 屋頂 | 程序水塔、GLB 水塔、浪板材質（未進手繪路徑）、女兒牆幾何 | 不鏽鋼水塔手繪貼圖（可選） | 幾何簡化與實例化優先；**P2-2** 屋頂設備 trim sheet |
| E 廟宇 | 筒瓦、紅磚、彩繪樑、脊飾雙龍；柱、燈籠、香爐、石獅都是平塗幾何；門神被拒 | 紅漆柱與柱珠、剪黏脊帶、綠釉瓦當、燈籠 | **P1-2** 廟宇 trim sheet；門板維持 `p04-card-temple-door-v2` 既有規格；石獅與香爐卡片列為 **P2-1** |
| F 騎樓 | 柱、樑、天花都用牆材質；地坪用 `tile`；C1 的 `rowKey` 讓同排一致 | 不需要新圖 | 沿用 `tile`（地坪）、`p04-tex-plaster-warm-v1`（柱、天花）；連續性由規則層處理 |

**避免重複要求**：牆面（灰泥、二丁掛、方磚、淺磚）、屋頂（筒瓦、洋瓦、浪板、混凝土）、帆布雨遮、玻璃、牆面風化、彩繪樑、脊飾都已經有合格素材，不列入生成清單。

## 4. 構件庫設計

### 4.1 原則

1. **以構件為單位，不以建築為單位**：每個構件有固定的公尺尺寸、樞紐與掛載規則，由 BuildingRecipe 的欄位（`grilles`、`balconies.railing`、`groundFloor`、`rooftop`、`temple`）決定選用。不為小琉球某一棟建築寫死。
2. **一個構件、三個 LOD 表示**：LOD0 幾何、LOD1 卡片或簡化幾何、LOD2 量體加圖集。詳見 [LOD 規格](phase-04c-g-component-lod.md)。
3. **貼圖用 trim sheet，不用一格一格的 atlas**：鐵窗、欄杆、窗框寬度隨窗戶變化，所以每條帶狀圖案在 U 方向無縫平鋪、V 方向對應構件高度。一張貼圖、一個材質，就能涵蓋所有寬度（已在原型驗證，見成本驗證文件 §3）。
4. **地區差異放在 RegionProfile 的機率與選項**，構件本身保持通用。例如漁村樣板的鐵窗機率較高，用的仍是同一張 trim sheet。
5. **每個新素材都必須有 TextureAsset 與 AssetProvenance 紀錄，並通過 Asset Gate**，才可以進入 `public/`。

### 4.2 構件目錄（草案）

`ComponentAsset` 是建議中的資料結構，**尚未加入 schema**。等 Codex 確認 LOD 介面後才實作（見 LOD 規格 §6）。

```jsonc
{
  "$type": "ComponentAsset",            // 草案
  "id": "cmp-window-grille-vertical",
  "category": "window.grille",          // window.* / balcony.* / storefront.* / roof.* / temple.* / arcade.*
  "recipeField": "grilles",             // 由哪個 BuildingRecipe 欄位驅動
  "sizeM": { "spacing": 0.125, "bar": 0.022, "depth": 0.08 },
  "lod0": { "geometry": "box-members", "trim": true },                 // 實體，去端面與背面
  "lod1": { "card": "p04-trim-ironwork-v1#grille-vertical", "keep": ["side-brackets"] },
  "lod2": { "drop": true },
  "regions": ["taiwan-subtropical-island-v1", "taiwan-west-coast-fishing-village-v1"],
  "evidence": "regional-template"
}
```

| 構件 ID（草案） | 類別 | LOD0 | LOD1 | LOD2 | 素材 |
|---|---|---|---|---|---|
| `cmp-window-aluminium` | 鋁框窗（2–4 扇） | 窗洞側壁＋框＋分格幾何（去端面、背面） | 窗洞側壁＋**有框窗戶 trim** | 量體（可選：量體窗貼） | 現有 `window-atlas`；P0-2 |
| `cmp-window-wood` | 木框窗 | 同上，木色框 | 有框窗戶 trim 的木框條 | 量體 | P0-2 |
| `cmp-window-bath` | 浴室小窗（磨砂、百葉） | 小開口＋框 | trim | 量體 | P0-2 |
| `cmp-window-grille-*` | 鐵窗（直條、橫條、窗花） | 實體框＋**直條或窗花卡片** | 卡片＋左右支架幾何 | 無 | P0-1 |
| `cmp-railing-metal` | 金屬直條欄杆 | 實體（去端面、背面） | 扶手幾何＋直條卡片 | 無 | P0-1 |
| `cmp-railing-cast` | 傳統鑄鐵花欄 | 扶手幾何＋花欄卡片 | 同 LOD0 | 無 | P0-1 |
| `cmp-railing-concrete` | 水泥花格欄杆 | 實體壓頂＋花格卡片 | 同 LOD0 | 無 | P0-1 |
| `cmp-balcony-enclosed` | 封閉式陽台 | 幾何＋有框窗戶 trim | 同左 | 量體 | P0-2 |
| `cmp-storefront-shutter` | 鐵捲門 | 捲門箱幾何＋手繪捲門面 | 平面 | 量體 | P1-1（暫用幾何橫條） |
| `cmp-storefront-glass` | 玻璃店面 | 框幾何＋展示窗面 | trim | 量體 | P1-1 |
| `cmp-door-wood` | 木門 | 門框幾何＋門面 | 門面 | 量體 | P1-1 |
| `cmp-sign-blank` | 無字招牌底板 | 框幾何＋底板 | 底板 | 無 | P1-1（不生成文字） |
| `cmp-awning-fabric` | 布質遮陽棚 | 幾何 | 幾何 | 無 | 沿用 `awning-fabric` |
| `cmp-awning-metal` | 鐵皮雨遮 | 幾何 | 幾何 | 無 | 沿用 `roof-corrugated-metal` |
| `cmp-roof-tank` | 不鏽鋼水塔 | 10 段、無底蓋；可實例化 | 6 段或卡片 | 無 | 可選 P2-2 |
| `cmp-roof-addition` | 鐵皮加蓋 | 幾何 | 幾何 | 量體 | 沿用 `roof-corrugated-metal` |
| `cmp-roof-parapet` | 女兒牆 | 幾何 | 幾何 | 量體 | 沿用牆材質 |
| `cmp-roof-stair` | 樓梯間、通風口 | 幾何 | 幾何 | 量體 | 沿用；通風口在 P2-2 |
| `cmp-temple-ridge` | 燕尾脊 | 幾何（地標） | 幾何 | 量體＋屋頂色 | 現有 ridge 卡片；P1-2 剪黏脊帶 |
| `cmp-temple-beam` | 彩繪樑 | 卡片 | 卡片 | 無 | 現有 beam |
| `cmp-temple-column` | 紅柱與柱珠 | 幾何＋紅漆貼圖 | 幾何 | 量體 | P1-2 |
| `cmp-temple-door` | 門板 | 幾何門（現行 fallback） | 同左 | 無 | `p04-card-temple-door-v2`（U-03） |
| `cmp-temple-lantern` | 燈籠 | 幾何 | 卡片或省略 | 無 | P1-2 |
| `cmp-temple-censer`、`cmp-temple-lion` | 香爐、石獅 | 幾何 | 卡片 | 無 | P2-1 |
| `cmp-arcade-*` | 騎樓柱、天花、退縮、地坪 | 幾何 | 幾何 | 量體 | 沿用；連續性由 `rowKey`（C1） |

### 4.3 一個材質鍵加入一個 trim sheet

每個新 trim sheet 對應一個新的繪製批次（例如 `ironwork`、`window-framed`）。

C3 的分區 draw call 上限是 16。目前有 14 個分區超過，合併 `metal-roof`、`beam`／`ridge` 後降為 0。新增批次前要先完成這兩項合併，否則會讓 draw call 再超標。

實測：最重分區在卡片方案下是 17 批次（見成本驗證）。
