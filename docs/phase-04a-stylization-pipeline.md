# Phase 04A-5：風格化管線

查證日期：2026-12-16。證據標記：**【官方】【實測】【推估】【未驗證】**。

## 1. 核心原則

1. **離線 AI 與執行期完全分離。** AI 只在資產製作階段產生貼圖、圖集或模型；網站執行時只讀靜態 GLB、WebP 與 JSON，**不逐幀生成，也不在瀏覽器呼叫生成模型**。
2. **風格由 StyleProfile 決定，不由單張生成圖決定。** 現有 `artProfile.ts`（`painted-coast-v1`）負責執行期的光照、色調、霧與材質序列；新增的離線 StyleProfile 負責貼圖的色票、筆觸與簡化程度。
3. **真實資訊只來自幾何與語意。** 風格化不得改變尺寸、位置或開口數量；生成內容一律標記 `stylized-from:<sourceId>`。

## 2. 方法比較

| 方法 | 作用 | 一致性 | 本機可行性 | 授權 | 適用 |
| --- | --- | --- | --- | --- | --- |
| **既有程序材質＋NPR**（手繪 JPG、色階、輪廓、`facadeFinishes`） | 執行期上色 | **最高**（同一組材質） | 已運作【實測】 | 自有 | 全島預設（精度 C） |
| **照片 → 色票、比例擷取**（K-means 取色、開口比例） | 從照片抽出牆色、磚色、屋瓦色，寫入 appearance JSON | 高（只取參數，不搬像素） | 本機 Python＋Pillow 即可【推估】 | 照片授權只影響參考紀錄，不產生衍生像素 | 精度 B 的主要作法 |
| **img2img＋ControlNet（depth／normal／canny）** | 立面照片 → 手繪風格立面貼圖，結構由深度或邊緣鎖定 | 中（逐張生成，需固定 seed、色票與 LoRA） | SDXL 級模型需**外部 GPU**；本機 iGPU 推估每張數分鐘以上【推估】 | ControlNet 程式碼 Apache-2.0；SDXL 與 controlnet-depth-sdxl 為 **CreativeML OpenRAIL++-M**（使用限制條款；模型卡寫研究用途，商用須讀完整授權）；FLUX.1-dev **非商用**；FLUX.1-schnell Apache-2.0；Stability Community License 年營收 <100 萬美元免費【官方】 | 地標立面貼圖（精度 A、B） |
| **多視角一致生成**（同時生成多個立面、跨圖注意力） | 讓同一棟的四面一致 | 中到高 | 外部 GPU【推估】 | 依模型 | 地標 |
| **3D 貼圖風格化**（在網格 UV 上投影生成後烘焙，例如 Blender 投影繪製＋生成圖） | 網格 → 統一風格貼圖 | 高（單一 UV 空間） | Blender 本機可行【實測：Blender 5.3.1 背景模式可用】；生成部分需 GPU | 依模型 | 精度 A 的地標網格 |
| **3DGS 風格化**（StyleGaussian 等） | 高斯點雲換風格 | 低到中 | 外部 GPU | 多為研究授權【未驗證】 | 不建議 |
| **烘焙**（AO、曲率、手繪陰影烘進貼圖） | 降低執行期成本、統一明暗 | 高 | Blender 本機【實測】 | 自有 | 所有 GLB |

## 3. 推薦管線

```mermaid
flowchart LR
  P["合法照片\n(使用者拍攝／CC 圖)"] --> R["幾何校正\n(透視拉正、立面裁切)"]
  R --> X["參數擷取\n色票、開口比例、材質類別"]
  X --> J["appearance JSON\n(photo-checked / ai-estimated)"]
  R --> G{"地標？"}
  G -- 否 --> J
  G -- 是 --> S["離線生成（外部 GPU，選用）\nControlNet depth＋固定 StyleProfile"]
  S --> H["人工審核\n開口數、比例、文字移除"]
  H --> B["Blender 投影＋烘焙\nWebP 貼圖、LOD"]
  B --> M["GLB + AssetProvenance\n(stylized-from 原照片)"]
  J --> RT["執行期 architecture.ts\n+ artProfile painted-coast-v1"]
  M --> RT
```

- **預設不需生成式 AI**：精度 B 只取參數，貼圖仍用現有手繪材質，因此風格一致，授權也最單純。
- **地標才生成**：用 ControlNet depth 鎖住結構，StyleProfile 固定色票、筆觸與 seed；生成結果必須人工審核，去除招牌文字、人物與車牌。
- **文字與招牌**：廟名匾額等文字不交給 AI 生成，改由人工繪製或以向量重排，避免錯字。

## 4. StyleProfile（離線）與 Art Profile（執行期）的分工

| 欄位 | 離線 StyleProfile | 執行期 `artProfile.ts` |
| --- | --- | --- |
| 色票、飽和度、明度範圍 | ✔ 生成與取色時限制 | ✔ `groundTint`、`walls` 序列 |
| 筆觸、簡化程度 | ✔（LoRA 或提示、邊緣保留強度） | — |
| 光照、霧、曝光 | — | ✔ |
| 參考圖集 | ✔（只用自有或可授權的參考） | — |
| 版本 | `styleProfileId` 寫入每個資產的 provenance | `id: painted-coast-v1` |

兩者以相同的 `id` 系列綁定（例如 `painted-coast-v1`），換季或換風格時產生新版本，不覆蓋舊資產。
