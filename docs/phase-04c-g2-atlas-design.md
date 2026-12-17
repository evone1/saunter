# 04C-G2 共用 LOD 圖集設計與交付契約

- 範圍：設計與實測。**沒有接入正式執行期**，SceneChunk 契約與共用介面只提出提案。
- 量測：
  - `experiments/phase04c-g/bench-build.mjs --all --out artifacts/phase04c/04c-g2/bench/bench-island-atlas.json`：全島 1,919 棟、310 個分區，真實建造器唯讀；
  - `experiments/phase04c-g2/`：瀏覽器畫面與實際 GPU（AMD Radeon 880M，ANGLE D3D11）。

## 1. 三種方案

| | A 各自獨立 | B 單一共用圖集 | C 依渲染狀態分組（**建議**） |
|---|---|---|---|
| 內容 | 鐵件、有框窗戶各自一張圖、一個材質 | 窗戶、鐵件、屋脊、彩繪樑全部放進一張 2048²，一個 alpha-test 材質 | 不透明：有框窗戶 trim，取代玻璃圖集的貼圖、沿用 `window` 批次；alpha-test：鐵件 trim，一個批次 |
| 解析度 | 原尺寸 | 窗戶與鐵件都只剩一半（槽 256） | 原尺寸（槽 512） |
| 對 mip 滲色的保證 | 可做到 | **做不到**：槽 256、留白 32，只能安全到第 5 級；GL 自動產生全部 mip，60 m 以上可以看到黑色滲色點（`bench/compare-detached.jpg` 的 B 列） | 槽 512、留白 64，安全到第 6 級，閘門會檢查 |
| 其他限制 | 批次最多 | 窗戶全部改成 alpha-test，失去 early-z；屋脊 2048×636、彩繪樑的 U 平鋪都放不進去 | 不透明與遮罩分開，窗戶保留 early-z |

### 1.1 批次實測

數字是「超過 16 次 draw call 的分區數」，共 310 個分區。

| 方案 | 合併規則 | V5 圖集（LOD1） | V4 卡片 | 現行幾何 |
|---|---|---|---|---|
| A | 不合併 | 59（最多 19） | 65（19） | 14（18） |
| B | 窗戶、有框窗戶、鐵件、屋脊、彩繪樑合成一批 | **0**（16） | 0（16） | 0（16） |
| C1 | 有框窗戶併入 `window` | 59（19） | 65（19） | 14 |
| C2 | C1＋屋脊併入鐵件 | 56（18） | 60 | 14 |
| C2M | C2＋C3 的金屬屋頂併入金屬牆（M1） | 12（17） | 12（17） | 12 |
| C3 | C2＋彩繪樑併入鐵件遮罩圖集 | 54（17） | 58 | 12 |
| **C3M** | C3＋M1 | **0**（16） | **0**（16） | **0**（16） |

讀法：

- LOD1 已經用有框窗戶取代玻璃圖集，所以 C1 的合併不會減少批次。多出來的那一批是**欄杆卡片**（`ironwork`）。
- 只有 B 和 C3M 能讓所有分區回到 16 次以內。
- **不提高預算**（契約仍是 16 次）：
  - 第一步：C＋M1（C2M），剩 12 個分區各多 1 次；
  - 完整解：C3M。屋脊與彩繪樑要搬進遮罩圖集，需要第二版遮罩圖集（見 §4 提案 P-3）。
- B 雖然批次為 0，但畫質（解析度減半、滲色）與功能（彩繪樑無法平鋪）都不合格，**不建議**。

## 2. 記憶體與下載

### 2.1 本次交付的圖

| 圖 | 尺寸 | WebP 位元組 | GPU（RGBA8＋mip 0–6，×4/3） |
|---|---|---|---|
| 鐵件 near | 2048×1024 | 207,712 | 10.67 MiB |
| 鐵件 far | 1024×512 | 96,508 | 2.67 MiB |
| 有框窗戶 near | 2048×2048 | 276,108 | 21.33 MiB |
| 有框窗戶 far | 1024×1024 | 96,002 | 5.33 MiB |
| 參考：現行玻璃圖集 runtime | 2048×1024 | — | 10.67 MiB |

### 2.2 各方案增量

| 方案 | GPU 增量（相對於現行玻璃圖集） | 下載增量 |
|---|---|---|
| A／C，near | 鐵件 ＋10.67；窗戶取代玻璃圖集 ＋10.67 → **＋21.3 MiB** | ＋484 KB |
| A／C，只用 far（LOD1 ≥ 40 m 足夠） | ＋2.67 −5.33 → **−2.7 MiB** | ＋193 KB |
| B | 一張 2048² 共 21.33，取代玻璃圖集 → ＋10.7 MiB | 約 ＋300 KB（估算） |

- G 的實測：最重分區的貼圖預算為 49.5 MiB（V0）、62.9 MiB（V5 合成圖集）。
- 本次 far 版本比 G 的合成圖集小，因為 G 用 2048² 存放 4×4 格合成圖。
- **建議**：LOD1 載入 far；只有 LOD0 用到木窗、浴室窗等幾何沒有的窗型時，才載入窗戶 near。
- KTX2／Basis 壓縮：本機沒有工具，**未驗證**。WebP 解碼後在 GPU 上仍是 RGBA8。

## 3. 版面規則

這些規則寫在 TextureAsset 的 `atlasLayout`，由閘門檢查。

- **槽**：
  - 512 px 正方形，對齊自身尺寸；
  - 內容在 384 px 內保持比例置中；
  - 四周至少留 64 px。
  - 效果：box mip 第 L 級時，每個槽仍各自獨立；留白 64/2^L 在第 6 級仍有 1 texel，所以雙線性濾波不會讀到隔壁格。
- **mip 上限**：`maxMipLevel = 6`。執行期只能上傳第 0–6 級：
  - 用 `texture.mipmaps` 加 `generateMipmaps = false`，three 會以 `texStorage2D(levels = 7)` 配置；
  - 本次 bench 實測沒有 GL 錯誤（`glErrors: 0`）。
  - 若讓 GL 自動產生全部 mip，第 7 級以後就會混入隔壁格，B 方案的滲色點就是這樣來的。
- **留白填法**：
  - 鐵件：U 方向 wrap（模組會重複）；V 方向依格子設定：橫條鐵窗 wrap，其他透明。
  - 窗戶：clamp。
  - 早期版本把欄杆上扶手 clamp 到 V 留白，遠景 mip 會把扶手變粗，已改正，見 `validation/ironwork-mip-coverage.jpg`。
- **UV**：
  - 一個模組一個 quad（2 面），UV 對應 `cells[].uv`；
  - 不可用 RepeatWrapping，因為圖集內不能平鋪；
  - 長度 L 的欄杆用 `n = max(1, round(L / moduleM[0]))` 個模組，每個寬 L/n；
  - 寬窗洞依比例重複整數個窗模組。
- **不重疊**：閘門檢查 `atlas.cell-overlap`。

## 4. 交付契約（給 Codex）

### 4.1 檔案

| 類別 | 路徑 |
|---|---|
| 合約 JSON | `data-src/phase04/textures/lod-trim-contract-v1.json`（由 `g2_process.py` 從紀錄產生；網站不載入） |
| TS 型別草案＋使用範例 | `experiments/phase04c-g2/lod-trims.contract.ts`（已通過 `tsc --noEmit`） |
| 紀錄 | `data-src/phase04/texture-assets/p04-trim-{ironwork,window-framed}-v1.json`、`data-src/phase04/provenance/prov-p04c-p04-trim-*.json` |
| 貼圖 | `public/assets/phase04/textures/p04-trim-*/base-color{,-far}.webp` |

### 4.2 合約欄位

| 欄位 | 鐵件 | 窗戶 |
|---|---|---|
| assetId／provenanceId | `p04-trim-ironwork-v1`／`prov-p04c-p04-trim-ironwork-v1` | `p04-trim-window-framed-v1`／`prov-p04c-p04-trim-window-framed-v1` |
| 圖集尺寸 | 2048×1024（far 1024×512） | 2048×2048（far 1024×1024） |
| 圖樣 ID | `grille-vbar`、`grille-hbar`、`grille-floral`、`rail-vbar`、`rail-castiron`、`rail-breezeblock` | 7 種窗、7 種 `-vbar`、2 種 `-hbar`（共 16 格） |
| UV 範圍 | `cells[].uv`（v 向上）、`uvNoTopRail` | `cells[].uv` |
| 公尺尺寸 | `moduleM`（直條依規格間距，裝飾依高度與畫面比例） | `moduleM`（設計高度 × 畫面比例） |
| 類型規則 | `selection.railing`（metal／decorative／concrete）、`grilleDecorative` | `selection.windowByTypology`、`grilleShare` |
| 材質 | alphaTest **0.3**（加覆蓋率 mip，見 LOD 評估）、DoubleSide、寫深度、不排序 | 不透明、沿用 `window` 批次 |
| alpha 設定 | `mipAlphaScale`（第 1–6 級，每格） | — |
| LOD 距離 | LOD0 進 40 m、出 48 m；LOD1 到霧外（95 m）、俯瞰到 190 m | 同左 |
| mip | box、上限第 6 級，再乘上每格覆蓋率比例 | box、上限第 6 級 |
| 共用與釋放 | 全場景共用一張圖、一個材質；以引用計數釋放，不隨單一分區卸載 | 同左 |
| 成本 | 見 §1、§2 | 同左 |
| 退回方案 | 缺圖時保留 V2 幾何，不顯示無貼圖的卡片；低畫質只載 far；沒有 MSAA 時不用 alpha-to-coverage | 同左 |

### 4.3 使用範例

摘自 `lod-trims.contract.ts`：

```ts
const c: LodTrimContract = await (await fetch(contractUrl)).json()
const img = await loader.loadAsync('/assets/phase04/textures/p04-trim-ironwork-v1/base-color.webp')
const iron = ironworkMaterial(trimTexture(img.image, trimMips(imageDataOf(img.image), c.atlases.ironwork)))
const rail = c.atlases.ironwork.cells.find(x => x.id === c.selection.railing.metal)!
for (const q of moduleQuads(rail, runLengthM)) addQuad(run, q.s0, q.s1, y0, y1, q.uv)       // 2 面／模組
const w = pickWindow(c, 'townhouse', openingW, openingH, hasGrille ? 'vbar' : 'none', seedOf(buildingId))
```

### 4.4 RegionProfile／StyleProfile 支援（資料提案，未修改 schema）

| 提案 | 內容 |
|---|---|
| P-1 | `StyleProfile.lodTrims = { contract: 'lod-trim-contract-v1', windowWeights?, colorMultiplier? }`：換風格時換整組 trim |
| P-2 | `RegionProfile.typologies[].lodTrims = { windows: {id: weight}, railing: 'metal' \| 'decorative' \| 'concrete', grilleShare }`：地區決定窗型與欄杆比例。例如西岸漁村可以提高水泥花格比例 |
| P-3 | 第二版遮罩圖集 `p04-atlas-lod-mask-v2`（`kind: atlas`，`derivedFrom` 鐵件、屋脊、彩繪樑）。需要允許非正方形的屋脊帶（例如 2048×512 槽），並讓彩繪樑改為逐模組 quad。這是 C3M 的前提 |

目前選擇規則都寫在合約的 `selection`（資料驅動），不寫死在程式裡。

### 4.5 SceneChunk（只提案，**未修改**契約或執行期）

- **S-1**：`SceneChunkIndex` 的分區估算加上 `trims: ['p04-trim-ironwork-v1', 'p04-trim-window-framed-v1']` 與 LOD1 批次數，讓閘門可以用 C2M／C3M 的規則檢查 16 次上限。
- **S-2**：共用資源的引用計數由 streaming 層持有，trim 不隨分區釋放（與 04C-B 契約 §資源所有權一致）。需 Codex 確認。
