# Phase 04C-A → 04C-E 素材交付規格（給 Codex）

日期 2026-12-16。提供者 Claude Code。稽核過程與判定理由見 `docs/phase-04c-asset-audit.md`。

**範圍**：本文件只交付素材與接入建議。Claude **沒有**修改 `materials.ts`、Shader、`src/scene/phase04b/{kit,building,temple}.ts` 或任何幾何；實際接入由 Codex 在 04C-E 進行。

## 1. 位置與載入

- 執行期清單：`public/assets/phase04/textures/manifest.json`。只列出通過 Asset Gate（`status: ready`）的素材；每筆有 near／far 路徑、尺寸、wrap、alpha、UV 尺度、色彩乘數、sha256。
- 檔案：`public/assets/phase04/textures/<asset-id>/base-color.webp`（near）、`base-color-far.webp`（far，半解析度）。
- 完整紀錄（處理步驟、審核、限制）：`data-src/phase04/texture-assets/<asset-id>.json`。
- 共通設定，與現行 `materials.ts` 的 `createTexturePool` 相同：
  - `colorSpace = SRGBColorSpace`。
  - `minFilter = LinearMipmapLinearFilter`、`magFilter = LinearFilter`、`anisotropy = 4`。
  - 都是 **base color only**：沒有 normal 或 roughness。roughness 沿用現有常數（建議 0.85–0.92）。
  - 尺寸不一定是 2 的次方（例如 1024×992、1556×724）。WebGL2 支援 NPOT 的 repeat 與 mipmap，three r186 只用 WebGL2，可以直接使用。
- UV：以**世界公尺**為單位（與 ART_DIRECTION §3 相同）。`repeat = 1 / uvMetres`；U、V 可以不同。
- 圖片方向：`TextureLoader` 的預設 `flipY = true`，因此圖片上緣對應 v = 1，也就是牆面上方。
- **色彩乘數**：這些貼圖本身已經有顏色，預設乘數一律 `#ffffff`。
  - **不要**再乘 RegionProfile 的 `templeWall`／`templeRoof`／`tileRoof` 色票。04B 的暗紅褐問題就是這樣造成的。
  - 每棟的色差交給既有頂點色 jitter（`StyleProfile.shading.perBuildingJitter` ±3.5%）。
  - 若要用色票做變化，只用 `colorMultiplierRange` 列出的淺色。

## 2. 逐項規格

| 素材 ID | 正式檔案（near／far） | 實際尺寸 | 格式 | 建議 UV 尺度（m，U×V） | Wrap S/T | 透明處理 | 建議表面 | 色彩乘數 | Provenance | Gate |
|---|---|---|---|---|---|---|---|---|---|---|
| `p04-tex-temple-brick-v1` | `…/p04-tex-temple-brick-v1/base-color.webp`／`-far` | 1024×1024／512×512 | WebP RGB | 1.5×1.5（可 1.2–1.8） | Repeat/Repeat | 不透明 | 廟牆、山牆、廟埕圍牆；街屋紅磚牆（選用） | `#ffffff`（淺色變化：`#fbf3ee`、`#f6eee8`） | `prov-p04c-p04-tex-temple-brick-v1` | PASS |
| `p04-tex-temple-roof-tile-v1` | `…/p04-tex-temple-roof-tile-v1/…` | 1024×992／512×496 | WebP RGB | 1.9×1.84 | Repeat/Repeat | 不透明 | 廟宇屋面、拜亭屋面；街屋瓦屋頂（選用，尺度 ×0.8） | `#ffffff`（`#fdf1ea`） | `prov-p04c-p04-tex-temple-roof-tile-v1` | PASS |
| `p04-tex-plaster-warm-v1` | `…/p04-tex-plaster-warm-v1/…` | 1024×1024／512×512 | WebP RGB | 3.0×3.0（可 2.5–4） | Repeat/Repeat | 不透明 | 街屋、住宅外牆、廟側牆（灰泥）、女兒牆 | `#ffffff`（`#fff8f0`、`#f4f1ea`、`#fdf3e6`、`#eef1ee`） | `prov-p04c-p04-tex-plaster-warm-v1` | PASS |
| `p04-tex-mosaic-tile-v1` | `…/p04-tex-mosaic-tile-v1/…` | 1024×1024／512×512 | WebP RGB | 1.8×1.6 | Repeat/Repeat | 不透明 | 街屋、住宅外牆（磁磚） | `#ffffff`（`#f7f3ec`、`#eef0f1`） | `prov-p04c-p04-tex-mosaic-tile-v1` | PASS |
| `p04-tex-roof-concrete-v1` | `…/p04-tex-roof-concrete-v1/…` | 1024×1024／512×512 | WebP RGB | 4.0×4.0（可 3–6） | Repeat/Repeat | 不透明 | 平頂屋面、加蓋屋頂、女兒牆頂、水塔基座 | `#ffffff`（`#f2f4ef`、`#f7f2ea`） | `prov-p04c-p04-tex-roof-concrete-v1` | PASS |
| `p04-card-painted-beam-v1` | `…/p04-card-painted-beam-v1/…` | 1556×724／776×360 | WebP RGB | 2.15·h × h（h = 樑可見面高；h = 0.45 時為 0.97×0.45） | Repeat/**Clamp** | 不透明 | 廟簷下樑枋正面、拜亭樑、門楣 | `#ffffff`（遠景太搶眼可用 `#f2f2f2`） | `prov-p04c-p04-card-painted-beam-v1` | PASS |
| `p04-card-swallowtail-ridge-v1` | `…/p04-card-swallowtail-ridge-v1/…` | 2048×636／1024×320 | WebP RGBA | 卡片世界尺寸：寬 ≈ 正脊長 × 1.15，高 = 寬 × 0.31（城隍廟約 8.2×2.55） | Clamp/Clamp | **alphaTest 0.5**，DoubleSide，depthWrite true；MSAA 時可加 alphaToCoverage | 正脊上方的裝飾卡；拜亭脊（縮小） | `#ffffff` | `prov-p04c-p04-card-swallowtail-ridge-v1` | PASS |
| ~~`p04-card-door-god-panel-v1`~~ | **不發佈** | 887×1774 | — | — | — | — | 廟門 | — | `prov-p04c-p04-card-door-god-panel-v1` | needs-regeneration |

Gate PASS 的意思是：`node scripts/phase04/validate.mjs` 不 BLOCK。7 筆都只有 3 個提醒（warn）：原始提示詞、生成日期、是否使用參考圖都未記錄。這些提醒不影響使用。

## 3. 各素材的接入細節

### 廟牆紅磚 `p04-tex-temple-brick-v1`
- 每張 18 皮磚。1.5 m 一個重複等於每皮約 8.3 cm，比實物（約 7 cm）略大，讓遠景看得出磚紋。
- 已降彩度（HSV 0.73 → 0.60），可直接用白色乘數。
- 已知限制：同一磚塊的色斑在大面積牆上會重複，3 m 內可察覺。建議以頂點色 jitter 或每面牆隨機 UV 偏移（0–1.5 m）打散。

### 廟宇筒瓦 `p04-tex-temple-roof-tile-v1`
- 一張 = 7 條筒瓦 × 7 列，瓦距約 27 cm。
- U 沿屋簷方向；V 沿坡面，圖片上緣 = 屋脊側。接入後若疊壓方向看起來相反，翻轉 V 即可（需要實際渲染確認）。
- 曲面屋頂請用沿坡長累計的世界公尺 UV，避免曲率處拉伸。
- 已知限制：每條筒瓦中央的釉面亮帶是畫在貼圖裡的固定光影，背光面會略亮，屬可接受的手繪風格。

### 暖白灰泥 `p04-tex-plaster-warm-v1`
- 原圖底部的綠褐汙漬帶已經移除。牆腳風化交給 `StyleProfile.shading.weatherBand`（頂點色），避免每 3 m 出現一道橫紋。
- 雨痕方向向下，所以**不要貼在水平面**（簷底、天花）。水平面請用 roof-concrete 或純色。

### 二丁掛 `p04-tex-mosaic-tile-v1`
- 一張 = 8 欄 × 24 列。[1.8, 1.6] m 使單片約 22.5×6.7 cm，接近實物 227×60 mm 加灰縫。U、V 不同值是刻意的。
- 已知限制：規則棋盤在 20–40 m 可能有輕微摩爾紋。保持 mipmap 加 anisotropy 4；遠景可用 far 版或改純色。

### 平頂混凝土 `p04-tex-roof-concrete-v1`
- 已知限制：幾處深色水痕在大屋頂上看得出 4 m 週期。可以每棟旋轉 UV 90° 或做偏移。

### 彩繪樑帶 `p04-card-painted-beam-v1`
- V 0→1 對應樑可見面的全高；U 每 2.15·h 公尺重複一次，維持紋樣比例。
- 上下邊是乾淨的深藍邊帶，適合 clamp。
- 原規格是 8:1 細帶，實際交付 3:1。細樑（h < 0.25 m）請只取 V 0.22–0.78（圓框帶），U 依取用高度換算：`2.15 × h / 0.56`。

### 燕尾脊卡 `p04-card-swallowtail-ridge-v1`
- 底部留白 16 px（約 2.5%），屋脊帶底緣對齊脊線頂；卡片左右兩端就是燕尾尖。
- 直立、雙面、沿正脊方向。alphaTest 0.5 不需要透明排序。
- Alpha 已處理：主體 = 255，透明區 RGB 已外擴邊緣色，mipmap 不會出現黑邊。
- 近景若已有 `temple.ts` 的幾何燕尾，建議卡片只在中遠景顯示（例如 > 40 m 淡入）；> 120 m 改用 far 版。
- 已知限制：單張卡片從正側面看是一條線，建議十字雙卡，或只在正面、背面視角顯示。雙龍朝火珠是常見的廟脊語彙，**不代表本廟實際脊飾**。

### 廟門 `p04-card-door-god-panel-v1`（不可用）
- 門神具特定神祇辨識標誌（伽藍／關聖帝君），已列入待重新生成（`docs/phase-04c-asset-audit.md` §6）。
- 04C-E 期間廟門請先用素面朱紅門加門釘，可以用幾何，或沿用既有 door-storefront atlas 的配色。

#### 現行 fallback 與替換驗收規格（2026-12-17 補充，04C 補強）

- **現行狀態**：
  - 紀錄 `status: needs-regeneration`，不在 `public/assets/phase04/textures/manifest.json`。
  - 閘門 `texture.unapproved-published` 會阻擋任何未核准素材進入清單。
- **fallback（目前執行期行為，維持不變）**：
  - `temple.ts` 以幾何產生三扇門、石門框與抽象門釘，牌匾框不生成文字。
  - 在沒有合格素材之前，**不得**用其他下載、生成或購買的圖片替代。
- **替換素材驗收（全部通過才可發佈）**：

  | 項目 | 要求 | 閘門檢查 |
  |---|---|---|
  | 來源 | 使用者重新生成；放到 `data-src/phase04/images/incoming/`，不覆蓋舊檔 | `file.hash-mismatch`（sha256 對應） |
  | 內容 | 門釘門板；無人物、神祇、武器、文字、對聯、牌匾、廟名 | 人工視覺審查 `review.visual: pass`；未審查則 `review.missing` |
  | 尺寸 | 1024×2048（1:2），RGB，不透明 | `record.size-mismatch`、`texture.alpha-mismatch`、`budget.texture-size` |
  | 包覆 | 不平鋪（clamp） | `texture.wrap-mismatch` |
  | 檔案大小 | ≤ 1 MiB（WebP） | `budget.texture-bytes` |
  | Provenance | 完整提示詞原文、生成日期、是否上傳任何圖片；缺項如實標 missing，**不得補寫推測內容** | `provenance.prompt-claimed`、`provenance.reference-images-undeclared` |
  | 證據 | `evidence.kind: ai-estimated`；不得描述為任何真實廟宇的照片 | `evidence.ai-as-real` |
  | 命名 | 新 ID `p04-card-temple-door-v2`；舊紀錄保留 `rejected`／`needs-regeneration`，不覆蓋 | `id.duplicate` |

- **接入（Codex，介面建議）**：素材通過後，在 `paint.ts` 的 `panel()` 角色加入 `'door'`（目前只有 window／beam／ridge），再於 `temple.ts` 門面使用。幾何門釘只保留在 LOD0 的門框外，避免和貼圖重複。

## 4. 近遠景

| 用途 | 檔案 | 條件（建議） |
|---|---|---|
| 近景／預設 | `base-color.webp` | 相機距離 < `StyleProfile.lod.nearDetailM`（190 m），或正常畫質 |
| 遠景／低畫質 | `base-color-far.webp` | 低畫質設定、遠景 LOD、> 190 m 的合併量體、記憶體吃緊時 |

- 全部 near 版合計約 1.4 MB 下載。GPU 以 RGBA8 加 mipmap（×1.33）估算：五張 1024² 各約 5.3 MB、樑帶約 6.0 MB、燕尾脊約 6.9 MB，合計約 39 MB。
- far 版合計約 0.46 MB 下載，GPU 約 10 MB。
- 若 GPU 記憶體吃緊，可評估 KTX2：尺寸都已是 4 的倍數。

## 5. 限制（所有素材）

- 都是 **AI 生成的通用地區語彙**，不是任何真實廟宇（包括玉勅鳳邑琉球城隍廟）的照片或紀錄外觀。使用這些貼圖的外觀欄位只能標 `regional-template`，不得升級為 `photo-checked` 或 `measured`。
- 輸出使用權依 OpenAI 使用條款歸使用者，由使用者提供給 Saunter；未另行登記其他授權。
- 要變更素材時（重新裁切、換尺寸、改格式），請改 `scripts/phase04c/texture_process.py`，然後重跑 `texture_records.py` 和 `validate.mjs`。**不要手動覆蓋 `public/` 的檔案**：sha256 會不符，閘門會擋下。

## 6. 回退

- 素材是新增檔案，沒有改任何執行期程式。
- 回退方式：`git revert <04C-A commit>`。或在 04C-E 中不讀取 `public/assets/phase04/textures/manifest.json`，就會維持現狀。
