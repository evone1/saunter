# 04C-G3 美術品質判斷、剩餘素材規格與視覺差距盤點

- 範圍：
  - §1–§2：美術驗收與幾何退化驗收拆開（G3-3）。**新驗收規格只是提案，等雙方確認。**
  - §3：三張剩餘素材的生成規格（G3-4）。**本次沒有收到新圖，沒有做實際驗收。**
  - §4：真實地理與日系手繪世界之間的視覺差距盤點（G3-5）。**只做盤點與離線設計，不改正式場景。**
- 不進 Phase 04D；騎樓 v2 仍是實驗狀態，等碰撞代理設計與 Codex 達成共識。

## 1. 原本的判定（保留，不重新解釋）

- G2 的 LOD1 驗收只有一條：V0 與 LOD1 的窗戶區像素差 > 24 的比例要 ≤ **1.5%**。
- G2 實測（`docs/phase-04c-g2-lod-evaluation.md`）：40 m 為 4.2–4.5%，60 m 為 1.94–2.04%，**不合格**。
- 本次 G3 重拍（v2 遮罩，`g3-render.json` 的 `pop`），同一指標的全畫面值：
  - 透天 4.39%（40 m）／2.23%（60 m）；
  - 分區 4.71%／2.32%；
  - 大樓 1.39%／0.74%。
- 透天與分區**仍不合格**。這個結果與 1.5% 門檻都保留在文件裡，不刪除，也不因使用者接受新的窗戶美術就改寫成「已通過」。
- 這一條把兩件不同的事混在一起量：
  - **美術差異**：新窗戶 trim 的玻璃畫成明亮天空反射，舊幾何窗戶是暗色玻璃。整片玻璃亮度不同，像素差當然大。使用者在本輪確認接受這個美術方向。
  - **幾何退化**：窗框、鐵件從真實幾何換成貼圖後，輪廓有沒有變形、消失、閃動。這才是 LOD 應該管的。

## 2. 新驗收規格（提案，等使用者與 Codex 確認）

把一條改成兩組。**兩組都必須通過**，任何一組不通過都不能宣稱 LOD1 合格。門檻沒有因為拆開而放寬：幾何組的門檻是由「LOD0 對 V0 幾乎為 0」與「v2 對 v1」的實測推出，比 1.5% 更直接約束輪廓。

### 2.1 美術組（只在素材更換時審一次，不是每次切換都量）

| 項目 | 指標 | 門檻（提案） | 本次 |
|---|---|---|---|
| 顏色與反射 | 人工審查＋全畫面平均亮度偏移 | 使用者確認；\|L\| ≤ 3 | 使用者已接受；L −0.88～+0.60 |
| painted-coast-v1 一致 | 平均飽和度 | ≤ 0.42 | 窗戶 trim G2 已通過 |
| 窗框輪廓 | 人工審查 | 框寬一致、無斷框 | G2 已通過 |

### 2.2 幾何退化組（每次 LOD 或圖集變更都要量）

| 項目 | 指標 | 門檻（提案） | 本次（v2） | 判定 |
|---|---|---|---|---|
| 輪廓保留 | LOD1 對 LOD0 的邊緣召回（框內） | ≥ 0.90 | 透天 0.937–0.954；分區 **0.894**–0.913；大樓 0.933–0.967 | **分區 60 m 不合格** |
| 圖集替換 | v2 對 v1 框內 ΔE／>24 像素 | ≤ 1.0／≤ 3% | ≤ 0.59／≤ 2.29% | 合格 |
| 鐵件可讀 | v2 對 v1 邊緣召回 | ≥ 0.97 | ≥ 0.98 | 合格 |
| 透明邊緣 | 10 m 放大人工審查 | 無黑邊、白邊、斷線 | 三種欄杆、燕尾脊無 | 合格（hbar、floral 鐵窗未拍） |
| 遠景閃動 | 亮度變異係數（16 個子像素位移） | ≤ 3%，且不比現行幾何差 | 卡片 ≤ 2.71%；幾何 120 m 4.07% | 合格（v2 80 m 比 v1 略差，已記錄）。**需重新量測**：卡片數據用的是累乘 mip 鏈與 0.5 倍率（2026-12-17 補註，見 `phase-04c-final-assets.md` §5） |
| LOD 切換 | LOD0 對 V0 | >24 像素 ≤ 0.1% | ≤ 0.03% | 合格 |
| LOD 切換 | LOD1 對 LOD0 的亮度跳動 \|L\| | ≤ 1.0 | ≤ 0.88 | 合格 |

- 照這套提案，v2 遮罩圖集本身合格。**但 LOD1 整體仍不合格**：分區在 60 m 的邊緣召回 0.894 < 0.90。
- 邊緣召回低的原因推測是：遠處窗戶 trim 的細框、窗簾邊比原幾何多出或少掉一些邊緣。要再拆開窗戶與鐵件的區域分別量，才能確定；這需要再做一次 GPU 測試，本次沒有做。
- 0.90、ΔE 1.0 等門檻是我依本次與 G2 數據提出的，**不是已協議的規格**。使用者與 Codex 確認前，LOD1 的正式驗收仍以 §1 的 1.5% 為準，也就是仍不合格。

## 3. 剩餘素材生成規格（G3-4）

三張都可以獨立生成，**不需要重做已通過的窗戶或鐵件**。收到圖之後，我才會執行實際驗收（`scripts/phase04c/` 的確定性處理＋Asset Gate）。目前不假設這些圖存在。

### 3.0 三張共通

- **交付位置**：`data-src/phase04/images/incoming/<檔名>.png`。不覆蓋任何既有檔案；重新生成時把版本號加一。
- **紀錄**：請在同一資料夾放同名 `.txt`，內容包括：
  - 實際送出的提示詞原文；
  - 生成日期；
  - 生成服務；
  - 有沒有上傳參考圖。
  
  沒有紀錄的項目會如實標為 missing，不會補寫（`provenance.prompt-claimed`）。
- **只用文字生成**：不上傳照片，也不使用 Google 街景或任何網路圖片當參考。
- **風格前綴**：與 `docs/phase-04c-g-texture-generation.md` §1.4 相同，每個提示詞開頭都用這段：

  ```
  Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
  ```

- **共同禁止項**：§1.5，三張都要附上：

  ```
  No text, no letters, no numbers, no logos, no signage lettering, no people, no deities, no animals, no photographs, no photorealistic textures, no strong black cartoon outlines, no harsh directional cast shadows, no dramatic lighting, no perspective, no vanishing point, no lens distortion, no vignette, no watermark, no frame or border around the image.
  ```

- **共同 Asset Gate**：§1.6 全部項目。
  - 紀錄：`styleProfileId: painted-coast-v1`、`depicts: generic-regional-motif`。
  - 證據標 `ai-estimated`，不得描述為照片或任何真實廟宇、店家的紀錄外觀。
  - sha256 與 incoming 檔一致；`alphaMode` 與 wrap 必須和紀錄一致。
  - 只有 `status: ready` 才會發佈到 `public/`。
- **色票**：對應 `painted-coast-v1`：
  - 最大飽和度 0.42，陰影偏冷藍灰；
  - 下表的 hex 是目標中心值，不是硬性像素值。

### 3.1 `p04-card-temple-door-v3`：純傳統紅色木門

取代被退件的 door-god-panel-v1 與 temple-door-v2（兩筆紀錄都保留，不覆蓋）。

| 欄位 | 規格 |
|---|---|
| 檔名 | `data-src/phase04/images/incoming/p04-card-temple-door-v3.png` |
| 內容 | **單扇**傳統紅色木門板：朱紅漆木板、金色圓頭門釘、簡單金屬配件（一個銅門環與底座、上下兩條細金屬包邊）。**不畫門神、人物、神像、武器、文字、對聯、匾額或任何廟名** |
| 尺寸與比例 | **1024×2048（1:2 直式）**為首選。若生成服務只能輸出方形，可改生成**方形、長邊 ≥ 1536 px、兩扇門板左右並排**（中線為門縫，左右鏡像）；處理時從中線切成兩扇 |
| 透明 | **不透明 RGB**，門板**填滿整張畫布**，四邊沒有牆、門框或背景 |
| 視角 | 完全正面正交，無透視、無投影陰影、光線平均 |
| 版面（垂直分 5 段，處理時用） | 由上到下：<br>1. 上緣金屬包邊＋淺浮雕雲紋帶（約 8%）；<br>2. 門釘區 A：門釘 **5 欄**，等距排列，至少 3 列；<br>3. 門環帶：門環在左右置中（約 12%）；<br>4. 門釘區 B：欄數與間距同 A，至少 3 列；<br>5. 下緣金屬包邊＋淺浮雕帶（約 8%）。<br>**門釘的列距要固定**，讓門釘區可以垂直重複 |
| 色票 | 門板朱紅 `#b5392e`（降低飽和，不要螢光紅）、門釘金 `#c9a24a`、金屬包邊與門環古銅 `#8a6a3a`、木紋暗部 `#7a2a24` |
| 執行期尺寸 | 主門雙扇，開口 2.1×3.0 m，單扇 1.05×3.0 m；側門雙扇，開口 1.3×2.5 m，單扇 0.65×2.5 m（`temple.ts` doors）。單扇長寬比 1:2.9／1:3.8 |
| 處理（收到圖後） | 1. 驗證不透明、正交、無人物；<br>2. 量門釘列距，對門釘區 A、B 做垂直週期裁切，記錄誤差（同 `texture.seam-unverified`）；<br>3. 輸出 1024×2048 near／512×1024 far，並在紀錄記下 5 段的 V 範圍；<br>4. 執行期依門高做 **5-slice**：固定帶不拉伸，門釘區重複整數列，所以 1:2.9 與 1:3.8 的門都不會把門釘拉成橢圓 |
| 接入 | `paint.ts` 的 `panel()` 加 `door` 角色，`temple.ts` 門面改用此卡片。這兩個檔都是 Codex 的，只提建議。幾何門釘只保留在門框外 |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
Front orthographic elevation of ONE tall traditional Taiwanese temple door leaf made of red lacquered wood, portrait 1:2. The door leaf fills the entire image edge to edge, with no wall, no door frame and no background.
From top to bottom: a narrow aged-brass edge strip with a shallow carved cloud band; a field of round golden door studs in 5 evenly spaced columns and evenly spaced rows; a plain band at mid height with one simple round bronze knocker ring on a small round base, centred; a second field of golden studs with exactly the same spacing; a narrow brass edge strip with a shallow carved band at the bottom.
Muted vermilion red lacquer with soft hand-painted brush texture and light, believable wear on the edges; studs and fittings softly shaded, no glare. Flat even lighting, no cast shadows, no perspective.
```

**Negative**：共同禁止項，再加上：

```
door god, guardian figure, deity, warrior, face, person, armour, crown, robe, ribbons, animal, dragon, tiger, lion, weapon, sword, text, calligraphy, couplets, plaque, temple name, auspicious characters, painted figure panel, transparent background, margin around the door, wall, door frame, stone threshold, two doors unless square format requested, perspective, cast shadow, glossy plastic look, neon red.
```

**方形雙扇版**（只在服務不能輸出 1:2 時使用）：把第二句改成 `Front orthographic elevation of a PAIR of identical traditional Taiwanese temple door leaves side by side, square image, mirror-symmetric about the central seam; together they fill the entire image edge to edge ...`；門環改成每扇一個、靠中縫。其他內容不變。

**驗收（Asset Gate 加做）**：

| 項目 | 合格條件 | 不合格時 |
|---|---|---|
| 內容 | 無人物、神祇、動物、武器、文字、對聯、匾額 | `review.visual: fail`，退件、不發佈 |
| 尺寸 | 1:2 版短邊 ≥ 1024；方形版長邊 ≥ 1536 | `record.size-mismatch`／退件 |
| 透明 | 不透明（alpha 全為 255 或無 alpha）；門板填滿，四邊各 2% 內沒有背景色 | `texture.alpha-mismatch`／退件 |
| 正交 | 門板左右邊垂直，偏差 ≤ 1%；門釘欄距左右一致，誤差 ≤ 10% | 退件 |
| 週期 | 門釘區 A／B 垂直週期裁切接縫誤差 ≤ 3%（同 G2 鐵件） | `texture.seam-unverified` |
| 色票 | 平均飽和度 ≤ 0.42（HSV，painted-coast-v1） | `styleConsistency: pass-with-notes`，必要時以 colorMultiplier 修正 |

### 3.2 `p04-trim-window-bronze-v1`：古銅色四分格窗

| 欄位 | 規格 |
|---|---|
| 檔名 | `data-src/phase04/images/incoming/p04-trim-window-bronze-v1.png` |
| 內容 | **一扇**古銅色（深咖啡金）鋁框窗，**2×2 四分格**。玻璃映柔和藍天與淡雲，可帶一點淡色窗簾邊。風格與已通過的 `p04-trim-window-framed-v1` 相同：明亮的天空反射。這個美術方向已在本次確認接受，不需要調暗 |
| 尺寸與比例 | **1024×1024（1:1）**，代表約 1.2×1.2 m 的窗 |
| 透明 | 不透明 RGB |
| 視角 | 完全正面正交；**外框外緣貼齊畫布四邊**；無窗台、無牆、無鐵窗 |
| 色票 | 框 `#6b5236`（古銅）、框亮面 `#9a7d55`、玻璃天空 `#a9c7d6`→`#d9e7ec`、窗簾 `#efe6d6` |
| 框寬 | 四邊外框寬度差 ≤ 15%（與 v1 相同；左右重複時分格寬度才一致）；中間十字分格約為外框寬的 0.6–0.8 |
| 處理（收到圖後） | `g2_process.py` 的 `core_rect`／`frame_widths` 同一套量測。<br>產出一格窗與一格鐵窗疊加版（`-vbar`，derivedFrom 鐵件 v1）。<br>**整合**：v1 窗戶圖集 16 格已滿，新窗與玻璃店面一起排入下一版窗戶圖集，不重做已通過的 8 扇窗 |
| 用途 | `selection.windowByTypology`：detached、townhouse、large-block 的選配窗型。權重由 RegionProfile 提案 P-2 決定 |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
One single bronze-colored aluminium window seen perfectly straight-on as a flat orthographic elevation, square image. The window has four equal glass panes in a 2-by-2 grid separated by a slim bronze cross bar. The outer bronze frame touches all four edges of the image; there is no wall, no sill, no lintel and nothing around it.
The glass reflects a soft bright blue summer sky with pale clouds, with a hint of a pale curtain edge behind one pane. Frame with subtle brushed wear and soft highlights. Even, soft lighting with no cast shadows.
```

**Negative**：共同禁止項，再加上：

```
No window grilles or security bars, no brick or plaster wall, no window sill, no plants, no air conditioner, no reflections of people or buildings, no night scene, no tinted black glass, no opened sash, no perspective.
```

**驗收（加做）**：
- 四邊框寬差 ≤ 15%；
- 外框四邊貼齊；`core_rect` 內縮少於 2% 為合格；
- 與 v1 窗並排時，平均亮度差 ≤ 15%：同一組窗的協調度，不是對齊舊玻璃圖集；
- 無鐵窗：鐵窗版本由腳本疊加。

### 3.3 `p04-trim-storefront-glass-v1`：玻璃店面

| 欄位 | 規格 |
|---|---|
| 檔名 | `data-src/phase04/images/incoming/p04-trim-storefront-glass-v1.png` |
| 內容 | **一整面**街屋一樓玻璃店面，**3 個等寬開間**：中間為兩扇鋁框玻璃拉門，左右為固定大玻璃。上方一條窄鋁製橫楣，下方一條低矮踢腳板。室內只有柔和的模糊色塊，像貨架與暖光。**沒有招牌、文字、商品標誌、價格牌或人物** |
| 尺寸與比例 | **1536×1024（3:2 橫式）**，代表約 3.6×2.4 m（每開間 1.2×2.4 m） |
| 透明 | 不透明 RGB |
| 視角 | 完全正面正交；**外框外緣貼齊畫布四邊**；無牆、無騎樓柱、無地坪、無鐵捲門箱 |
| 色票 | 鋁框 `#b9c0c2`、框暗部 `#7f8a8f`、玻璃 `#9fbccb`（映天空，偏亮）、室內暖色塊 `#e8d2b0`／`#c9b79c`、踢腳板 `#8c9496` |
| 處理（收到圖後） | 1. 拆成左、中、右 3 個開間模組；<br>2. 中間開間（拉門）兩側框寬要一致，量測後當作**可水平重複的模組**，店面寬 L 用 n = round(L/1.2 m) 個開間；<br>3. 左右端開間當作端部模組；<br>4. 排入下一版窗戶圖集，或與 P1-1 店面圖集合併。合併前要和 Codex 決定，見 `phase-04c-g-texture-generation.md` §4 |
| 用途 | 店屋一樓，`shophouse` 的 LOD0 門面嵌入與 LOD1 整面。依 RegionProfile 的 `groundFloorUse`，和鐵捲門互補 |

**提示詞**：

```
Hand-painted background art for a Japanese-anime-style exploration game, gouache and watercolor brushwork with soft visible strokes, gentle bright summer daylight, natural materials with light, believable wear, muted warm whites, soft blue-grey, brick red and low-saturation green, Taiwanese coastal town architecture.
The complete ground-floor glass shop front of a small Taiwanese townhouse, seen perfectly straight-on as a flat orthographic elevation, landscape 3:2. Three equal bays in slim silver aluminium frames: the middle bay is a pair of glass sliding doors, the left and right bays are large fixed glass panes; a narrow aluminium transom strip runs across the top and a low grey kick plate across the bottom. The outer frame touches all four edges of the image; there is no wall, no column, no pavement and no shutter box.
The glass shows soft sky reflections and, behind it, only blurred warm shapes of shelves and interior light with no readable objects. Even, soft lighting with no cast shadows.
```

**Negative**：共同禁止項，再加上：

```
No signboard, no shop name, no price tags, no posters, no stickers, no product labels, no brand colors, no people or reflections of people, no scooters, no plants or pots, no roller shutter, no iron gate, no arcade columns, no night scene, no perspective.
```

**驗收（加做）**：
- 3 個開間寬度差 ≤ 5%；
- 中間開間左右框寬差 ≤ 15%：可重複；
- 室內色塊不可辨識成任何商品或文字，人工審查；
- 外框四邊貼齊。

### 3.4 收到新圖之後的流程

1. 不移動、不覆蓋 incoming 原圖，記錄 sha256 與 C2PA（若有，標 `c2pa-unverified`）。
2. 用確定性腳本處理，產出驗收圖與 metrics。
3. 通過後才寫 `status: ready` 並發佈；不通過時寫 `needs-regeneration`、退件理由與新提示詞，不發佈。
4. 窗與店面排入下一版窗戶圖集時，先在 TASK_BOARD 登記，並與 Codex 確認批次與 manifest。

## 4. 視覺差距盤點（G3-5）

依據 04C-E 正式截圖（`artifacts/phase04c/04c-e/final/`，白沙港埠 35 棟手繪原型）、04C-G2 bench 比較圖，以及 Codex F4 的串流畫面。只做盤點與離線設計，**沒有修改正式場景，也沒有生成新素材**。

### 4.1 差距與優先順序

優先順序依「玩家第三人稱最常看到的面積 × 與 painted-coast-v1 的落差 × 修正成本」排定。

| 優先 | 區域 | 目前看到的問題（截圖） | 目標（painted-coast-v1） | 需要的資產 | 離線設計（不改正式場景） | 擁有者 |
|---|---|---|---|---|---|---|
| **A1** | 街屋立面與店面（一樓） | 一樓幾乎都是灰色鐵捲門盒子，沒有店面、招牌底板、貨物或室內光（`street-third.jpg`、`roofline.jpg`）；整排街屋缺少「有人在使用」的層次 | 店面、住家門、鐵捲門依用途交錯；無字招牌底板、雨遮與室內暖光帶出生活感 | §3.3 玻璃店面；P1-1 店面圖集 `p04-atlas-storefront-v1`（已有規格） | RegionProfile 的 `groundFloorUse` 權重：店面／住家／車庫，依道路等級與轉角。招牌底板只用無字色塊 | Claude（規則、素材）／Codex（幾何嵌入） |
| **A2** | 建築側牆（共同壁外露） | 大面積同一種灰泥、沒有分段，近看像量體（`street-edge.jpg`、`lane.jpg` 右側大樓） | 側牆要有樓層線、雨漬垂流、補土色塊、外露管線與水塔支架，讓牆面「被畫過」 | 側牆風化 decal 一張：雨漬、補土、樓層線，可用 `tileable` 2:1；管線與冷氣用既有幾何 | StyleProfile `shading` 加「側牆垂直雨漬帶」參數（頂點色，不加批次）；party wall 判斷已有（`partyEdges`） | Claude（StyleProfile、素材）／Codex（著色） |
| **A3** | 道路與硬鋪面 | 道路與廟埕是大片無變化的淺灰，沒有標線、補丁、接縫或伸縮縫；草地與道路的交界是一條硬線（`lane.jpg`、`street-third.jpg`、`temple-front.jpg`） | 柏油帶微妙色差與補丁，水泥路有切割縫，廟埕石板有分格；邊緣有磨損與積塵 | 手繪柏油與水泥鋪面各一張（可平鋪）；廟埕石板 trim。現有 ground-gravel／grass 不換 | 以道路 ID 決定材質與標線，不改 ID 與幾何；路面接縫與補丁用 decal 分布規則（seed 固定） | Claude（規則、素材）／Codex（地表） |
| **A4** | 路緣、排水溝、街道配件 | 幾乎沒有路緣與 U 型排水溝；沒有電線桿、反光鏡、機車、盆栽（`street-edge.jpg`） | 台灣離島街道的典型層次：U 型溝＋格柵蓋、矮路緣、電線桿與變壓器、反光鏡、停放機車 | 排水溝格柵 trim；街道配件卡片或低模（P2，`phase-04c-g-texture-generation.md` §6 已列水塔、冷氣） | 依道路邊線產生路緣與水溝帶，只是視覺，不進碰撞；配件密度由 RegionProfile 控制 | Claude（規則）／Codex（幾何、碰撞確認） |
| **B1** | 植栽與建築的過渡 | 草地直接接牆，牆腳沒有灌木、盆栽或雜草；草地黃綠偏高（`street-edge.jpg`） | 牆腳一條「髒邊」：碎石、雜草、盆栽、九重葛；草地飽和度收斂 | 牆腳植栽卡片：盆栽、九重葛、雜草叢。可沿用 03E-3 植栽卡片管線 | 牆腳帶 0.4–0.8 m 的分布規則（不擋門、不進騎樓）；草地色交給 Codex 的 groundArt 參數 | Codex（植栽）／Claude（規則、規格） |
| **B2** | 廟宇拜亭與柱廊陰影 | 拜亭頂下地坪亮度接近戶外，讀起來像候車亭；頂棚底面平塗；龍柱是灰色（`temple-front.jpg`、`sidewall.jpg`） | 拜亭內明顯較暗的冷藍灰陰影；頂棚底面有彩繪或木構；龍柱是石雕色＋淡彩 | P1-2 廟宇 trim `p04-trim-temple-v1`（已有規格）；頂棚彩繪可用 v2 遮罩圖集的彩繪樑 | 拜亭頂下的地坪頂點色 AO（StyleProfile `soffitDarkening` 延伸到地坪），不加光源；龍柱改用廟宇 trim | Claude（StyleProfile、規格）／Codex（幾何、著色） |
| **B3** | 屋頂與街廓輪廓 | 平屋頂整齊、天際線單調；水塔、樓梯間有，但缺少鐵皮加蓋、曬衣架、太陽能熱水器（`roofline.jpg`） | 離島街廓的天際線有高低錯落的鐵皮加蓋與水塔 | P2-2 屋頂 trim（水塔、通風球、冷氣，已有規格）；鐵皮加蓋沿用浪板貼圖 | RegionProfile `roofAdditions` 比例與分布（seed 固定），只在 LOD0／LOD1 出現 | Claude（規則）／Codex（幾何） |
| **B4** | 手繪材質與光照一致性 | 手繪貼圖（紅磚、彩繪樑、燕尾脊）與較寫實的舊貼圖（灰泥噪點、草地、鋪面）混用；貼圖密度不一（磚很細、灰泥很粗） | 所有可見表面都來自 painted-coast-v1 的同一套筆觸與密度 | 逐步替換：鋪面（A3）、側牆 decal（A2）。不一次大量生成 | 貼圖密度表（每公尺 texel）與色票稽核表，`scripts/phase04c/texture_audit.py` 延伸 | Claude |

### 4.2 建議順序

1. **先做不需要新素材的**：
   - B2 拜亭地坪 AO；
   - A2 側牆雨漬帶（頂點色）；
   - B1 牆腳分布規則；
   - A4 路緣與水溝帶規則。
   
   這些都是 StyleProfile／RegionProfile 的參數與規則，可在 `data-src` 試做與截圖，不碰正式預設。
2. **再生成最少的素材**：
   - §3 三張（使用者已同意）；
   - 之後依序是手繪鋪面 2 張（A3）與側牆 decal 1 張（A2）。
   
   每張都要先寫規格，經使用者確認後才生成。
3. **最後**：P1-1 店面圖集、P1-2 廟宇 trim、P2 屋頂與街道配件。

**不做**：
- 大量生成尚未確認需要的素材；
- 進入 Phase 04D；
- 把騎樓 v2 接入正式場景。
