# Phase 04C-A 手繪素材稽核與處理報告

日期 2026-12-16。執行者 Claude Code（`claude/phase04c`）。交付規格給 Codex 的版本見 `docs/phase-04c-asset-handoff.md`。

## 1. 結論

| 素材 | 判定 | 處理 | 正式檔案 |
|---|---|---|---|
| `p04-tex-temple-brick-v1` | 通過 | 降彩度 k=0.80、縮放 | `public/assets/phase04/textures/p04-tex-temple-brick-v1/` |
| `p04-tex-temple-roof-tile-v1` | 通過（修正後） | **整數週期裁切修接縫**、降彩度 k=0.78、縮放 | 同上規則 |
| `p04-tex-plaster-warm-v1` | 通過（修正後） | **移除底部汙漬帶**、週期裁切、縮放 | 同上 |
| `p04-tex-mosaic-tile-v1` | 通過 | 只縮放 | 同上 |
| `p04-tex-roof-concrete-v1` | 通過 | 只縮放 | 同上 |
| `p04-card-painted-beam-v1` | 通過（修正後） | **整數週期裁切修水平接縫**，保留原解析度 | 同上 |
| `p04-card-swallowtail-ridge-v1` | 通過（修正後） | **Alpha 清理**、裁到內容、邊緣色外擴、縮放 | 同上 |
| `p04-card-door-god-panel-v1` | **不通過，待重新生成** | 不發佈 | — |

- 7 張通過 Asset Gate（`node scripts/phase04/validate.mjs`：20 筆紀錄、0 BLOCK），發佈到 `public/assets/phase04/textures/`，執行期清單 `public/assets/phase04/textures/manifest.json`。
- 原始 8 張保留在 `data-src/phase04/images/incoming/`，**沒有被修改**：閘門會比對 sha256，原圖一旦變動就會擋下。
- 所有判定都經過**實際檢視圖片**（原圖、3×3 平鋪、1:1 接縫角、多背景透明預覽、縮小辨識度），數值只作為輔助。

## 2. 逐張稽核

共同事項：

- 8 張都是 PNG、8-bit、**沒有 ICC、gAMA 或 sRGB chunk**，依 PNG 網頁慣例視為 sRGB。輸出 WebP 時不嵌入色彩描述檔，執行期以 `SRGBColorSpace` 載入。
- 都沒有文字、浮水印、真實廟名或匾額。
- 尺寸都不是規格值：ChatGPT 輸出 1254×1254 或 2172×724，不是 1024 或 2048。

接縫數值 `wrap` 的定義：邊界兩側像素差，除以圖內相鄰欄（列）平均差。約 1 表示接縫和一般相鄰像素無異。圖案型貼圖若邊界剛好落在灰縫上，數值會偏高，因此**一律以目視為準**。

| 素材 | 原始尺寸／模式 | 規格 | 接縫 X/Y（前→後） | 低頻跳階 Y（前→後） | HSV 飽和度（前→後） | 觀察 |
|---|---|---|---|---|---|---|
| temple-brick | 1254² RGB | 1024² | 3.42/1.15 → 3.40/1.09 | 0.020 → 0.019 | 0.73 → 0.60 | 正投影、無物件陰影，水彩筆觸明顯。3×3 目視連續（X 偏高是因為邊界在灰縫上）。每張 18 皮磚。飽和度遠高於現有磚材（0.31） |
| temple-roof-tile | 1254² RGB | 1024² | 2.29/2.21 → **1.08/0.96** | 0.036 → 0.023 | 0.81 → 0.64 | **寬度不是瓦距（166 px）的整數倍**：接縫處兩條筒瓦直接相鄰，3×3 中可見雙寬瓦列。垂直方向有錯位。近乎螢光橘 |
| plaster-warm | 1254² RGB | 1024² | 1.64/9.01 → 1.57/1.50 | **0.118 → 0.010** | 0.18 → 0.18 | 底部約 20% 有綠褐汙漬帶（提示詞要求 stains near the bottom），垂直平鋪時每個重複出現一道橫紋和一條亮線 |
| mosaic-tile | 1254² RGB | 1024² | 3.85/1.49 → 4.33/1.48 | 0.047 → 0.049 | 0.12 | 灰縫偵測：8 欄、24 列（偶數），邊界都在灰縫、米灰交替連續，**實際無縫**。棋盤式米灰交替在台灣較少見，屬可接受的風格化 |
| roof-concrete | 1254² RGB | 1024² | 1.53/1.48 → 1.65/1.54 | 0.023 → 0.023 | 0.09 | 3×3 連續。有幾處深色水痕，大面積時看得出週期 |
| painted-beam | 2172×724 RGB（3:1） | 2048×256（8:1） | 3.78/— → **1.00/—** | — | 0.52 | **寬度不是紋樣週期（約 777 px）的整數倍**，重複時圓框被切半。比例和規格不符（寬帶而非細帶） |
| swallowtail-ridge | 2172×724 RGBA | 2048×512 | 不平鋪 | — | — | 構圖完整（雙龍、火珠、牡丹、燕尾）。**Alpha**：主體 alpha 只有 250–253（混合時會微透）；脊下方約 7.4 萬個 alpha 1–15 的雜訊；透明區 RGB 為黑色，mipmap 會產生黑邊 |
| door-god-panel | 887×1774 RGB | 1024×2048 | 不平鋪 | — | 0.64 | 繪製品質高、無文字。**門神為長鬚加偃月刀的武將，是伽藍／關聖帝君的標誌性圖像**，違反美術方向「不得出現特定神祇的辨識標誌」，也違反 §4.1 的負面要求。解析度不足 |

## 3. 處理方法（`scripts/phase04c/texture_process.py`）

- **整數週期裁切**（筒瓦、灰泥、樑帶）：
  1. 搜尋裁切長度 L 與起點 x0，使裁切區之後緊接的 32 px 帶，和裁切區開頭的 32 px 帶最相似（先在 1/4 解析度粗搜，再以全解析度細搜）。
  2. 裁切 [x0, x0+L)，前 32 px 以 smoothstep 從「接續內容」漸變回原圖。
  3. 效果：接縫處的連續性是精確的。因為兩條帶本來就相似，漸變區不會產生重影或十字接縫。整個過程不鏡像、不模糊，原始筆觸完整保留。
  - 筒瓦：X 1162 px（7 瓦距）、Y 1125 px（7 列）。
  - 灰泥：先保留上方 1000 列，再裁 933×933。
  - 樑帶：1555 px（2 個週期）。
- **降彩度**（磚、筒瓦）：在線性 sRGB 中以每個像素自己的亮度為中心，把色度乘以 k。明度與筆觸不變，只降低螢光感，讓色調接近 `painted-coast-v1` 的克制用色。
- **Alpha 清理**（燕尾脊）：
  - alpha ≥ 240 設為 255；alpha < 16 設為 0。
  - 裁到內容外框，周圍留白 16 px。
  - 透明區 RGB 以最近的邊緣色外擴 24 圈。
  - 存檔時用 WebP `exact`，保留透明區的 RGB。
- **縮放**：Lanczos。平鋪材質長邊 1024（near）、512（far）；燕尾脊 2048／1024；樑帶保留原解析度（1556×724／776×360）。尺寸一律取 4 的倍數，日後可直接轉 KTX2。
- **格式**：WebP q90。不透明素材為 RGB；卡片為 RGB 有損加 alpha 無損。不使用 KTX2，因為現行 `materials.ts` 以 `THREE.TextureLoader` 載入 WebP，專案也沒有 KTX2Loader 與 basis transcoder。改用 KTX2 屬渲染端決策，交由 Codex 評估。

## 4. 驗收產物（`artifacts/phase04c/04c-a/`）

| 檔案 | 內容 |
|---|---|
| `overview-before-after.jpg` | 8 張總覽：原圖、處理後，以及縮到 128 px、48 px 的辨識度 |
| `audit/overview-incoming.jpg` | 原圖總覽 |
| `audit/tile3x3-*.jpg`、`audit/seam-*.jpg` | 原圖 3×3 平鋪、1:1 接縫角（處理前） |
| `audit/cards-p04-card-swallowtail-ridge-v1.jpg` | 原圖在棋盤、天空、紅牆、深色背景上 |
| `process/tile3x3-*.jpg`、`process/seam-*.jpg` | 處理後 3×3 平鋪、接縫角 |
| `process/compare-*.jpg` | 原圖與處理後對照（平鋪材質：2×2 加接縫角；樑帶：2×1；燕尾脊：256／128 px 縮小邊緣） |
| `process/cards-p04-card-swallowtail-ridge-v1.jpg` | 處理後在四種背景上的透明效果 |
| `audit/audit-incoming.json`、`process/process-report.json` | 全部數值、參數、雜湊 |

重產方式：
```
python scripts/phase04c/texture_audit.py
python scripts/phase04c/texture_process.py
python scripts/phase04c/texture_records.py
node scripts/phase04/validate.mjs
```

## 5. AssetProvenance 與 Asset Gate

- 每張素材各有一份紀錄：`data-src/phase04/provenance/prov-p04c-<id>.json`（來源）與 `data-src/phase04/texture-assets/<id>.json`（素材、處理、用法、審核）。
- **如實標示缺少的資料**。下列三項都沒有提供給儲存庫，閘門以 warn 持續提示，**沒有**用規格補寫：
  - 實際輸入的提示詞：`promptStatus: requested-spec-only`。`requestedPrompt` 是 temple-pilot §4.1 的規格，**不是**實際輸入紀錄。
  - 生成日期：`dateStatus: missing`。只記錄 `firstSeen` = commit 2f543d9（2026-12-16 14:52）。
  - 是否上傳參考圖：`referenceImages: not-recorded`。
- 其他欄位：
  - `aiUsed: true`、`aiFields: ["texture"]`、`depicts: generic-regional-motif`。
  - 每份都寫入「不是任何真實廟宇（含玉勅鳳邑琉球城隍廟）的照片或紀錄外觀」的使用限制。
  - 輸出使用權：依 OpenAI 使用條款，輸出歸使用者，由使用者提供給 Saunter。條款版本未記錄，也沒有另行登記其他授權。
- 新增 schema `TextureAsset` 與 `AssetProvenance.generation`（`scripts/phase04/build-schema.mjs`），並新增閘門規則 `gateTexture`（`scripts/phase04/validate.mjs`）：
  - 原圖與輸出的 sha256、尺寸、格式、alpha 必須和紀錄一致。
  - 平鋪材質發佈前必須 `seamless: pass`；透明卡片必須 `alphaEdges: pass`。
  - AI 圖不得宣稱為真實物件（`evidence.ai-as-real`）。
  - 未通過審核的素材不得出現在 `public/`（`texture.unapproved-published`）。
  - 有 `prompt` 卻不是原始紀錄時擋下（`provenance.prompt-claimed`）。
  - 使用了參考圖卻沒有宣告為輸入時擋下。
  - 單檔 ≤ 2048 px、≤ 1 MiB（`license-policy.json` 的 `textures`）。
- 閘門測試 51/51：原 36 項，加上 3 個有效、12 個無效的貼圖 fixture（`scripts/phase04/make-texture-fixtures.mjs`）。

## 6. 待重新生成清單

### `p04-card-door-god-panel-v1` → 建議 `p04-card-temple-door-v2`

- **原因**：
  1. 人物具特定神祇辨識標誌（長鬚、偃月刀，即伽藍／關聖帝君），違反 `ART_DIRECTION.md` §1 與 temple-pilot §4.1 的負面要求。
  2. 887×1774 低於規格 1024×2048。
- **為什麼不修**：去除人物等於重畫整張門板，無法在不破壞原畫的前提下安全修正。門神本身就是特定神祇（神荼鬱壘、秦叔寶尉遲恭、韋馱伽藍），所以「通用門神」很難避免辨識性。新版改為門釘門板，這也是台灣廟宇側門常見的做法。
- **新提示詞**（1024×2048，僅文字輸入，不上傳照片）：
  > Front orthographic view of a single tall red lacquered wooden Taiwanese temple door leaf, portrait 1:2, filling the whole frame. A regular grid of round golden door studs (7 rows by 5 columns), a pair of round bronze door-knocker rings at mid height, a thin carved gold border, and small painted auspicious cloud and peony scroll panels at the top and bottom only. No human or deity figure. Flat even lighting, no cast shadows, no perspective, muted warm vermilion red, soft hand-painted gouache in the style of a Japanese animated film background.
- **負面要求**：people, deity, guardian figure, face, weapon, halberd, guandao, sword, text, calligraphy, couplets, plaque, temple name, perspective, cast shadow, photorealistic, background outside the door
- **產出後**：放到 `data-src/phase04/images/incoming/`，**同時記下當時的完整提示詞、日期，以及是否上傳任何圖片**。閘門可以把 `promptStatus` 升級為 `verbatim-record`。

### 選擇性補件（非阻擋）

| 項目 | 原因 | 建議 |
|---|---|---|
| 細彩繪樑帶 8:1 | 交付的是 3:1 寬帶，細樑只能截取中段 | 原提示詞加上 "very long thin strip, 8:1 aspect, 2048×256, one row of motifs" |
| 灰泥「牆腳風化帶」 | 本次已移除汙漬帶；若需要專用的牆腳貼圖 | 另產 `p04-tex-plaster-base-band-v1`（2048×512，U 平鋪、V clamp） |

## 7. 需要使用者確認

1. 8 張圖生成時，是否只用文字提示，沒有上傳任何照片？若手邊有當時的提示詞或日期紀錄，可提供以升級 provenance。
2. 門神門板改為「門釘門板」的方向，是否同意？或者仍希望保留人物（需要另訂避免特定神祇的描述）。
