# Phase 04C-G 美術素材需求與生成規格

> 給使用者：以下是**真正需要新生成**的圖片。已經有合格素材的類別都沒有列入（見 [素材庫盤點](phase-04c-g-asset-library.md) §3）：牆面、屋瓦、浪板、帆布、玻璃、風化、彩繪樑、脊飾。
> 門神門板 `p04-card-temple-door-v2` 維持 [既有規格](phase-04c-asset-handoff.md)（待辦 U-03），本文件不重複。

## 0. 總覽

| 優先 | Asset ID | 內容 | 張數 | 為什麼需要 |
|---|---|---|---|---|
| **P0-1** | `p04-trim-ironwork-v1` | 鐵窗、窗花、欄杆、花格（6 種圖樣，一張圖） | 1 | 鐵窗與欄杆佔全島三角形 31%；LOD1 卡片與 LOD0 裝飾都需要；目前完全沒有這類素材 |
| **P0-2** | `p04-trim-window-framed-v1` | 有框窗戶（8 種：鋁窗、木窗、浴室窗、店面玻璃、封閉陽台，一張圖） | 1 | LOD1 把窗框、鐵窗烘入圖集（全島每棟 3,784 → 1,045 面）；木窗、浴室窗目前沒有 |
| P1-1 | `p04-atlas-storefront-v1` | 手繪店面（鐵捲門、玻璃店門、木門、鐵門、無字招牌） | 1 | 現有門面圖集接近寫實，並烘入花盆、電表與強烈陰影，不符 painted-coast-v1 |
| P1-2 | `p04-trim-temple-v1` | 廟宇紅柱、柱珠石雕帶、剪黏脊帶、綠釉瓦當 | 1 | 廟宇柱、脊目前是平塗色 |
| P2-1 | `p04-card-temple-props-v1` | 石獅、香爐、燈籠的正面卡片 | 1 | 廟宇 LOD1 替身（效益未驗證） |
| P2-2 | `p04-trim-rooftop-v1` | 不鏽鋼水塔、屋頂通風球、冷氣正面 | 1 | 屋頂細節；水塔先做幾何簡化 |

**建議先只做 P0-1 與 P0-2。** 這兩張就能支撐完整的 LOD1 方案。P1、P2 可以等 P0 接入並驗收後再決定。

## 1. 所有素材的共同規則

### 1.1 生成時請保留紀錄

生成時請記下以下資料，放在同名 `.txt` 檔：
- **完整提示詞原文**：直接複製實際送出的內容，修改過的也照實記錄；
- **生成日期**；
- **生成服務**；
- **有沒有上傳任何參考圖**。

沒有紀錄的項目會如實標成 missing，不會推測補寫（`provenance.prompt-claimed`）。

### 1.2 交付位置

- 放到 `data-src/phase04/images/incoming/<Asset ID>.png`。
- 不覆蓋任何既有檔案。重新生成時用新的版本號，例如 `-v2`。

### 1.3 不可以

- 不使用 Google 街景、網路照片或任何未授權圖片當參考圖。
- 不要文字、字母、數字、招牌字、店名、商標、廟名、對聯，也不要「福」「壽」等吉祥字。
- 不要人物或神祇。
- 不描述成任何真實建築或廟宇；生成結果一律是 `ai-estimated` 的區域樣板素材。

### 1.4 共同風格前綴

每個提示詞開頭都用下面這段，對應 `painted-coast-v1`：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
```

### 1.5 共同禁止項（每張都附）

```
No text, no letters, no numbers, no logos, no signage lettering, no people, no deities, no animals, no photographs, no photorealistic textures, no strong black cartoon outlines, no harsh directional cast shadows, no dramatic lighting, no perspective, no vanishing point, no lens distortion, no vignette, no watermark, no frame or border around the image.
```

### 1.6 Asset Gate 驗收（每張都適用）

| 項目 | 要求 | 檢查 |
|---|---|---|
| 紀錄 | TextureAsset＋AssetProvenance，`styleProfileId: painted-coast-v1`，`depicts: generic-regional-motif` | `validate.mjs` |
| 來源雜湊 | sha256 與 incoming 檔一致 | `file.hash-mismatch` |
| 提示詞與日期 | 有紀錄就填 `verbatim-record`／`recorded`；沒有就標 missing | `provenance.prompt-claimed` |
| 證據 | `ai-estimated`；不得描述為照片或實測 | `evidence.ai-as-real` |
| 透明 | 與紀錄的 `alphaMode` 一致 | `texture.alpha-mismatch` |
| 包覆 | 與紀錄的 wrapS／wrapT 一致 | `texture.wrap-mismatch` |
| 平鋪接縫 | 要平鋪的方向必須做週期裁切並記錄誤差 | `texture.seam-unverified` |
| 尺寸與位元組 | 符合 `license-policy.json` 的 textures 預算 | `budget.texture-size`、`budget.texture-bytes` |
| 人工審查 | 無文字、無人物、無寫實照片感、風格一致 | `review.visual: pass` |
| 發佈 | 只有 `status: ready` 的紀錄可以進入 `public/assets/phase04/textures/manifest.json` | `texture.unapproved-published` |

### 1.7 處理流程

處理沿用 04C-A 的確定性腳本（`texture_process.py` 一類）：
1. 去背；
2. 週期裁切；
3. 拆格；
4. 依本文件的版面排成 trim sheet；
5. 產生 near／far 兩級與**覆蓋率保持 mip**；
6. 產生 WebP。

重跑同一組腳本會得到位元組相同的結果。

## 2. P0-1 鐵件 trim sheet `p04-trim-ironwork-v1`

| 欄位 | 規格 |
|---|---|
| 檔名 | `data-src/phase04/images/incoming/p04-trim-ironwork-v1.png` |
| 用途 | 鐵窗卡片（LOD0 窗花、LOD1 由此烘入 P0-2）、陽台欄杆卡片（LOD0 花欄與花格、LOD1 全部） |
| 原圖比例與尺寸 | **2:1 橫式**，長邊 ≥ 1536 px（例如 1774×887 或 2048×1024） |
| 格式 | PNG |
| 透明 | 需要。**優先輸出透明背景**；工具不支援時改用**純色 #0000FF 平塗背景**，由腳本去背（圖樣中不得出現藍色） |
| 視角 | 正面正交（orthographic front elevation），無透視 |
| 版面 | 3 欄 × 2 列，共 6 格，格與格之間留 ≥ 24 px 背景。每格一種圖樣，圖樣**水平方向延伸到格子兩側邊緣**，以便腳本做水平週期裁切 |
| 平鋪 | 每格水平方向無縫（處理後 U 方向 Repeat）；垂直方向不平鋪（V 方向 Clamp） |
| 處理後 | trim sheet 2048×2048、RGBA、6 條帶，每條高 336 px，上下各留 16 px 透明邊；far 版 1024×1024 |
| UV | U = 世界公尺 ÷ 圖樣週期（見下表）；V = 帶的範圍（扣除留白） |
| 材質 | `alphaTest 0.5`，DoubleSide，覆蓋率保持 mip；與彩繪樑、脊飾共用卡片批次（M2，見 LOD 規格 §3.5） |

| 格 | 圖樣 | 實際尺寸（建議） | 週期 | LOD |
|---|---|---|---|---|
| 1（上左） | 直條鐵窗：22 mm 直條、間距約 125 mm，上、中、下三道 40 mm 橫檔 | 高 1.4 m | 8 根 = 1.0 m | LOD1 烘入 P0-2 |
| 2（上中） | 橫條鐵窗：水平扁鐵 25 mm、間距約 110 mm，兩側立框 | 高 1.4 m | 1.0 m | LOD1 烘入 P0-2 |
| 3（上右） | 傳統窗花：台灣 1970 年代常見的幾何鐵窗花（菱形、放射、圓環交錯），**不含任何字** | 高 1.4 m | 0.6–0.8 m | LOD0 卡片＋實體外框；LOD1 烘入 |
| 4（下左） | 金屬直條欄杆：直柱 22 mm、間距約 140 mm，下橫檔 40 mm（扶手由幾何負責，**圖中不畫扶手**） | 高 0.9 m | 1.12 m | LOD1 卡片 |
| 5（下中） | 傳統鑄鐵花欄：捲草紋、簡單幾何框 | 高 0.9 m | 0.6–0.9 m | LOD0、LOD1 卡片 |
| 6（下右） | 水泥花格欄杆：淺灰白水泥鏤空花磚（圓形、四葉、十字孔） | 高 0.9 m | 0.4–0.6 m | LOD0、LOD1 卡片 |

**提示詞（英文，完整）**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
A clean reference sheet of six separate architectural ironwork patterns, arranged in a 3-by-2 grid with generous empty space between the panels, each panel shown as a flat orthographic front elevation with no perspective, on a fully transparent background (if transparency is not possible, on a perfectly flat solid pure blue #0000FF background).
Each pattern runs continuously from the left edge to the right edge of its panel so it can repeat horizontally.
Top row, left: a Taiwanese window security grille with thin vertical iron bars evenly spaced and three horizontal flat bars at top, middle and bottom.
Top row, middle: a window security grille made of evenly spaced horizontal flat iron bars between two vertical side frames.
Top row, right: a traditional 1970s Taiwanese decorative iron window grille with a repeating geometric motif of diamonds, sunburst rays and interlocking rings, no characters or symbols.
Bottom row, left: a simple balcony railing infill of thin vertical iron posts evenly spaced with one bottom rail, no top handrail.
Bottom row, middle: a traditional decorative cast-iron balcony railing infill with repeating scroll and leaf patterns inside simple rectangular frames, no top handrail.
Bottom row, right: a light grey-white concrete breeze-block balustrade of repeating pierced tiles with round, four-petal and cross-shaped openings.
Ironwork painted in dark blue-grey and soft graphite tones with subtle paint wear and a few warm rust touches; concrete in pale warm grey. Even, soft, shadowless lighting.
```

**Negative**：共同禁止項，再加上：

```
No wall behind the patterns, no windows or glass behind the grilles, no plants, no cast shadows on a background, no 3D perspective, no thick black outlines, no rust-heavy grunge, no blue color inside the patterns.
```

**驗收**（另加）：
- 去背後每格的 alpha 只有開或關兩種，邊緣柔化 ≤ 2 px；
- 水平週期裁切的接縫誤差需記錄；
- 直條寬度與間距在處理後符合上表 ±20%（腳本會依實際週期設定 UV 尺度）。

**預估效益**：
- 直接效益：欄杆卡片（LOD1）。
- 間接效益：P0-2 的有框鐵窗由本圖合成，不需要另外生成。
- 實測：鐵窗與欄杆改卡片（V2 → V4），最重分區再少 20,656 面、全島每棟再少 507 面。
- 批次：加入共用卡片圖集時 +0，單獨成批時 +1（超標分區 14 → 65）。

## 3. P0-2 有框窗戶 trim `p04-trim-window-framed-v1`

| 欄位 | 規格 |
|---|---|
| 檔名 | `data-src/phase04/images/incoming/p04-trim-window-framed-v1.png` |
| 用途 | LOD1 窗戶（窗框、分格、玻璃、窗簾一張圖）；P0-1 鐵窗由腳本疊加成「有鐵窗」版本；LOD0 僅用於幾何沒有的窗型（木窗、浴室百葉窗） |
| 原圖比例與尺寸 | **2:1 橫式**，長邊 ≥ 1536 px |
| 格式 | PNG |
| 透明 | 不需要（不透明） |
| 視角 | 正面正交，窗戶平貼畫面，無透視、無窗台、無牆 |
| 版面 | 4 欄 × 2 列，8 格，格間留 ≥ 24 px 白邊。每格是**一個窗扇模組**，窗框外緣貼齊格子四邊，讓左右相接時外框變成中間分格 |
| 平鋪 | 水平方向可重複（每格兩側外框寬度相同）；垂直不平鋪 |
| 處理後 | 2048×2048：上半部 8 格為原樣，下半部 8 格疊加 P0-1 的格 1 或格 2（鐵窗），每格 512²，內縮 16 px；far 1024² |
| UV | 一個窗扇模組約 0.75 m 寬（浴室窗 0.6 m、店面 1.2 m），U 依模組數平鋪；V 對應窗洞高 |
| 材質 | 不透明，與現有 `window` 批次共用（取代玻璃圖集，批次不增加） |

| 格 | 內容 | 建議實際尺寸 |
|---|---|---|
| 1 | 銀色鋁框雙扇橫拉窗，淡色窗簾 | 0.75×1.4 m／扇 |
| 2 | 銀色鋁框橫拉窗，上方固定氣窗 | 0.75×1.6 m |
| 3 | 古銅色鋁框四分格窗，玻璃映天空 | 0.75×1.4 m |
| 4 | 老式木框窗，淡綠漆木框、四分格，略有褪色 | 0.7×1.2 m |
| 5 | 浴室小窗：磨砂玻璃與水平玻璃百葉 | 0.6×0.6 m |
| 6 | 街屋高窗：細鋁框，室內柔和暖光與直簾 | 0.75×1.8 m |
| 7 | 封閉式陽台鋁窗牆：連續窄鋁窗、下半部白色鋁板 | 0.75×2.2 m |
| 8 | 玻璃店面：鋁框大片玻璃，室內貨架模糊色塊，**無任何文字或商品標誌** | 1.2×2.4 m |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
A clean reference sheet of eight separate window modules arranged in a 4-by-2 grid with thin white gaps between them, each window seen perfectly straight-on as a flat orthographic elevation with no perspective, no wall, no sill and no surroundings; the outer window frame touches all four edges of its panel.
Top row from left: a silver aluminium two-pane sliding window with pale curtains; a silver aluminium sliding window with a fixed transom light above; a bronze-colored aluminium window with four panes reflecting a soft blue sky; an old wooden window with a faded pale green painted frame and four panes.
Bottom row from left: a small bathroom window with frosted glass and horizontal glass louvres; a tall narrow townhouse window with a slim aluminium frame, soft warm interior light and a straight curtain; an enclosed balcony made of continuous narrow aluminium windows above a white aluminium panel; a shop front of large aluminium-framed glass panes with blurred, softly colored shelves inside.
Glass painted with soft sky reflections and gentle interior hints, frames with subtle wear. Even, soft lighting with no cast shadows.
```

**Negative**：共同禁止項，再加上：

```
No window grilles or security bars, no brick or plaster wall, no window sill, no plants, no air conditioners, no readable products or labels inside the shop, no night scene, no reflections of people.
```

**驗收**（另加）：
- 每格四邊外框寬度相差 ≤ 15%，以保證水平重複時分格寬度一致；
- 鐵窗疊加版本由腳本產生，紀錄中記錄 `derivedFrom: [p04-trim-window-framed-v1, p04-trim-ironwork-v1]`。

**預估效益**（實測 V5，LOD1）：
- 全島每棟 3,784 → 1,045 面；
- 最重分區 109,924 → 25,472 面；
- 頂點 13.84 → 3.21 MiB；
- 建立時間 237 → 95 ms（Node）；
- 25 m 像素差異 4.4%、60 m 為 1.0%。

## 4. P1-1 手繪店面 `p04-atlas-storefront-v1`

| 欄位 | 規格 |
|---|---|
| 檔名 | `…/incoming/p04-atlas-storefront-v1.png` |
| 用途 | 鐵捲門、店門、住宅門、無字招牌（LOD0 門面嵌入幾何門框；LOD1 整面） |
| 原圖 | 2:1 橫式，長邊 ≥ 1536 px，PNG，不透明 |
| 版面 | 4×2，8 格，格間 ≥ 24 px 白邊；每格只畫門本身，**門框外緣貼齊格邊** |
| 平鋪 | 不平鋪（Clamp）；鐵捲門可選垂直重複 |
| 處理後 | 2048×1024，每格 512²（內縮 16 px）；far 1024×512 |
| 建議實際尺寸 | 鐵捲門 3.0×2.6 m；雙開門 1.8×2.2 m；單門 0.95×2.1 m；招牌 3×0.6 m |
| LOD | LOD0、LOD1 |

| 格 | 內容 |
|---|---|
| 1 | 藍灰色鐵捲門（關閉），捲門箱 |
| 2 | 銀灰色鐵捲門（關閉），通風孔一排 |
| 3 | 半開鐵捲門，下方露出鋁框玻璃拉門 |
| 4 | 鋁框玻璃店門加側邊展示窗，室內只有模糊色塊 |
| 5 | 木質雙開門 |
| 6 | 單扇金屬住宅門，上方小氣窗 |
| 7 | 折疊式鐵柵拉門（收起一半） |
| 8 | 無字招牌底板兩塊（上下各一，奶油白、淡青綠），**完全空白** |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
A clean reference sheet of eight separate Taiwanese storefront and door elements in a 4-by-2 grid with thin white gaps, each shown perfectly straight-on as a flat orthographic elevation with no perspective and nothing around it; each element's outer frame touches the edges of its panel.
Top row from left: a closed blue-grey roller shutter with its roller box; a closed silver-grey roller shutter with a row of small vents; a half-open roller shutter revealing an aluminium-framed glass sliding door below; an aluminium-framed glass shop door beside a display window with only soft blurred colors inside.
Bottom row from left: a wooden double door with simple panels; a single painted steel house door with a small transom window above; a folding iron lattice gate half drawn; two completely blank signboards, one cream white and one pale sea-green, stacked with a gap.
Soft, even lighting, gentle paint wear, no cast shadows.
```

**Negative**：共同禁止項，再加上：

```
No walls, tiles, plants, pots, electric meters, mailboxes or pipes around the doors, no text or symbols on the signboards, no products with labels, no strong side shadow.
```

**驗收**（另加）：
- 招牌格必須完全空白；
- 與現有 `door-storefront-atlas` 比較時，不能出現烘入的環境物件。

**效益**：
- 畫質為主；
- 鐵捲門橫條幾何（全島每棟約 54 面、最重分區 2,006 面）在 LOD0 可以由門面取代（估算）；
- 批次 +1，除非併入 `window` 批次（建議與 P0-2 合為同一張 4096×2048 圖集，**需與 Codex 決定**）。

## 5. P1-2 廟宇 trim `p04-trim-temple-v1`

| 欄位 | 規格 |
|---|---|
| 檔名 | `…/incoming/p04-trim-temple-v1.png` |
| 用途 | 紅柱（柱身）、柱珠石雕帶、剪黏脊帶、綠釉瓦當簷口 |
| 原圖 | 1:1，長邊 ≥ 1254 px，PNG，不透明 |
| 版面 | 4 條橫向帶，由上到下，帶間 ≥ 24 px 白邊；每條帶左右兩端可無縫相接 |
| 平鋪 | U 方向重複；V 方向 Clamp |
| 處理後 | 2048×1024，4 條帶各 256 px（內縮 16 px）；far 1024×512 |
| 建議實際尺寸 | 紅柱帶週期 1.0 m（包覆柱周）；柱珠帶高 0.45 m；剪黏帶高 0.35 m、週期 1.2 m；瓦當帶高 0.18 m、週期 0.6 m |
| LOD | LOD0、LOD1（廟宇是地標） |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
A clean trim sheet of four horizontal seamless bands for a generic southern Fujian style temple, stacked from top to bottom with thin white gaps, each band repeating seamlessly from its left edge to its right edge, flat orthographic view with no perspective.
Band 1: deep vermilion red lacquered wooden column surface with soft brush texture and slight wear.
Band 2: a carved grey stone column base band with simple lotus petal and cloud relief.
Band 3: a colorful cut-porcelain mosaic ridge band (jian nian style) of flowers, leaves and clouds only.
Band 4: a row of green glazed roof tile ends with round decorated end caps along an eave edge.
Soft, even lighting, no cast shadows.
```

**Negative**：共同禁止項，再加上：

```
No dragons, no phoenixes, no human or deity figures, no inscriptions, no temple name, no specific real temple, no gold foil glare.
```

**驗收**（另加）：
- 不得出現任何可辨識特定廟宇或神祇的圖案；
- 剪黏帶與現有脊飾卡片（雙龍）不重複。

**效益**：畫質；三角形不變。批次 +1，或併入 `tile-roof`／`ornament` 的圖集，需要 Codex 決定。

## 6. P2（可延後）

| Asset ID | 內容 | 原圖 | 透明 | 處理後 | LOD | 預估效益 |
|---|---|---|---|---|---|---|
| `p04-card-temple-props-v1` | 石獅（正面、左右各一）、天公爐香爐、紅燈籠一對，正面正交、各自分格 | 2:1，PNG | 需要 | 2048×1024 卡片圖集 | LOD1 替身 | 廟宇裝飾 1,934 面／座可降為十幾面（**未驗證**） |
| `p04-trim-rooftop-v1` | 不鏽鋼水塔展開帶、屋頂通風球側面、冷氣外機正面 | 2:1，PNG | 通風球需要 | 2048×1024 | LOD0、LOD1 | 水塔先用幾何簡化（V2 已實測：172 → 約 104 面／座）；本圖以畫質為主 |

提示詞沿用 §1.4 前綴，內容依上表。石獅請註明「a generic simplified guardian lion statue, not modeled on any specific temple」；提示詞全文在 P0 驗收後再定稿，避免一次要求太多。

## 7. 在使用者生成之前可以先做的事

- P0-1 的直條鐵窗、橫條鐵窗、直條欄杆，可以用 LOD0 幾何離線烘出「程序烘焙」版本。原型已證明 UV 與 mip 行為（[成本驗證](phase-04c-g-cost-validation.md) §3）。
- 這種烘焙圖是由專案幾何產生的，不是 AI 生成。可以作為過渡素材過閘門，但需要先在 schema 新增來源類型 `procedural-bake`（目前沒有這個類型，屬於 Claude 的 schema 範圍，尚未修改）。
- 窗花、花欄、花格、木窗、浴室窗等需要手繪的內容，仍然要等使用者生成。
- **這個過渡方案需要使用者同意才會發佈**；目前只存在於實驗頁。
