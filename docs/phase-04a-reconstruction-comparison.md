# Phase 04A-4：重建方法比較

查證日期：2026-12-16。證據標記：**【官方】【實測】【推估】【未驗證】**。

## 1. 四條路線

| 路線 | 代表工具 | 輸入需求 | 產出 | 授權（官方） | 硬體（官方） | 本機分類 |
| --- | --- | --- | --- | --- | --- | --- |
| **A. 攝影測量** | COLMAP（SfM＋MVS）、OpenMVG＋OpenMVS、Meshroom | 同一物件 30–150 張、重疊 60–80% 的多視角照片 | 帶相機姿態的點雲 → 網格 → 貼圖 | COLMAP：BSD；OpenMVG：MPL-2.0；**OpenMVS：AGPL-3.0**；Meshroom：MPL-2.0【官方】 | COLMAP 提供 Windows 執行檔，AMD 可經 HIP 從原始碼編譯；OpenMVS 有 Windows 建置【官方】 | 稀疏 SfM：**CPU 可行**；稠密 MVS：CPU 慢速可行（OpenMVS CPU 版）；COLMAP 稠密需 CUDA 或自行編譯 HIP【推估】 |
| **B. 3D Gaussian Splatting** | 訓練：Inria 原版、gsplat、OpenSplat；顯示：Spark、GaussianSplats3D | 與 A 相同的照片＋COLMAP 相機 | 高斯點雲（.ply／.spz） | **Inria 原版：非商用**；gsplat：Apache-2.0；OpenSplat：AGPL-3.0；**Spark：MIT**；GaussianSplats3D：MIT（已停止開發，作者推薦 Spark）【官方】 | 原版要 CUDA CC 7.0+，24 GB 才能達論文品質；gsplat 只有 CUDA；OpenSplat 支援 CUDA、ROCm、Metal、**CPU（約慢 100 倍）**，每百萬高斯約 2 GB【官方】 | 訓練：**外部 GPU**（OpenSplat CPU 小場景理論可行但數小時以上）；顯示：本機 WebGL2 可行【推估】 |
| **C. AI 單圖或少圖轉 3D** | TRELLIS／TRELLIS.2、TripoSR、Hunyuan3D-2／2.1、Meshy、Tripo | 1–4 張照片或文字 | 帶貼圖的網格（背面與側面為 AI 推測） | TRELLIS(.2)：MIT；TripoSR：MIT；**Hunyuan3D-2／2.1：騰訊社群授權，不適用歐盟、英國、南韓；月活躍使用者 >100 萬需申請；不得用輸出改進其他 AI**；Meshy 免費方案：輸出 **CC BY 4.0**，付費方案輸出歸使用者；Tripo 價格頁 403【官方】 | TRELLIS 需 16 GB NVIDIA、TRELLIS.2 需 24 GB，只在 Linux 測試；TripoSR 約 6 GB VRAM、CUDA 為選用；Hunyuan3D-2 形狀 6 GB、含貼圖 16 GB；2.1 版含貼圖 29 GB【官方】 | TripoSR：**CPU 慢速可行**【推估】；其餘需**外部 GPU**；Meshy、Tripo 為**付費 API**（Meshy 免費額度每月 100 credits、最多 10 件）【官方】 |
| **D. 語意程序重建** | 本專案既有 `architecture.ts`＋擴充；Blender 背景模式 | GIS 足印＋每棟幾個「屬性」（樓層、屋頂、開口、配件、色彩），由人工、單張 AI 或照片判讀得到 | 程序網格（與現有美術一致） | 自有程式 | 本機 Node＋Blender【實測】 | **本機可行（已在運作）**【實測】 |

## 2. 評估矩陣（1＝差、5＝佳）

| 準則 | A 攝影測量 | B 3DGS | C AI 轉 3D | D 語意程序 |
| --- | --- | --- | --- | --- |
| 幾何準確度 | 5（照片充足時） | 4（外觀準，表面不明確） | 2（背面與尺度為猜測） | 3（足印精準，高度與細節為推估） |
| 對小琉球現有資料的可行性 | 1（無多視角公開影像【實測】） | 1（同左） | 2（只有零星單張） | **5（OSM 足印完整）** |
| 需使用者拍照 | 必須 | 必須 | 少量 | 選用（拍照可提升等級） |
| 與現有卡通、手繪風格一致 | 2（寫實網格要重新上色或減面） | 1（照片寫實、風格化困難） | 3（可提示風格，但跨物件不一致） | **5** |
| 與 VRM 角色同框 | 4（一般網格） | 2（排序、深度與陰影要另外處理） | 4 | 5 |
| 碰撞 | 可由網格簡化得到代理 | **無表面**，需另做代理 | 可簡化網格 | **直接使用足印** |
| 網頁效能 | 中（需減面、LOD） | 低到中（百萬級高斯，排序吃 CPU；iGPU 負擔高）【推估】 | 中 | **高（已實例化與分桶）** |
| 檔案大小 | 數 MB 至數十 MB／棟 | 數十至數百 MB／街區 | 數 MB／件 | KB 級 JSON＋共用模型 |
| 可維護與可替換 | 中 | 低 | 中 | **高（JSON 可逐欄改）** |
| 授權風險 | 低（COLMAP BSD） | 中（原版非商用，訓練選 gsplat 或 OpenSplat；顯示用 Spark MIT） | **高（Hunyuan 地區限制，Meshy 免費方案須署名）** | 低 |
| 成本 | 時間（現場拍攝） | 外部 GPU 租用 | GPU 或訂閱 | 時間（人工判讀） |
| 誠實標示 | 「實測（攝影測量）」 | 「實測外觀」 | **必須標「AI 推估」**，背面尤其如此 | 欄位逐一標證據 |

## 3. 3DGS 與 Three.js、VRM 共存的技術細節【推估，依官方功能描述】

- Spark（MIT，World Labs）宣稱可把 splat 與網格融合進 Three.js 管線，並對多個 splat 物件正確排序；格式支援 PLY、SPZ、SPLAT、KSPLAT、SOG，目標是 98% 以上的 WebGL2 裝置【官方】。
- 待驗證：VRM（MToon）與半透明 splat 的深度交錯、陰影（splat 不投射到現有陰影貼圖），以及在 Radeon 880M 上 100 萬以上高斯的排序與填充成本。
- 碰撞：splat 沒有表面，必須保留 OSM 足印或另做簡化代理。
- 結論：3DGS 適合「單一地標的近景展示」，不適合當全島底層，也和現有「painted-coast」風格衝突。列為 Phase 04G 的選用實驗，不列入主線。

## 4. 推薦：混合式（以 D 為主幹）

```
GIS 骨架（OSM 足印、道路、POI、DEM）  ← 不變，永遠是位置與碰撞的真實來源
        │
        ├─ 精度 C：語意程序（全島預設）     ← 規則＋OSM 標籤＋區域樣板
        ├─ 精度 B：照片校正的語意屬性         ← 單張照片＋AI 偵測／分割／深度 → 寫入 appearance JSON（標 photo-checked 或 ai-estimated）
        └─ 精度 A：地標專用網格                ← 使用者多視角照片 → COLMAP → Blender 減面＋風格化 → BuildingOverride GLB（碰撞代理另附）
                                              （AI 轉 3D 只用於小型配件，例如香爐、石獅、燈籠架，並標示 AI 推估）
```

- **主幹（D）**：已在運作，風格一致，效能最佳，授權最乾淨。
- **地標（A）**：只對城隍廟這類 1–3 棟地標做，資料來源是使用者自行拍攝，可得到真實尺寸與輪廓，再手工風格化。
- **配件（C）**：TripoSR（MIT）可在本機以 CPU 慢速生成小物件；正式使用前一律標 `ai-estimated` 並人工檢查。Hunyuan3D 有地區限制，Meshy 免費方案須 CC BY 署名，都不列為預設。
- **3DGS（B）**：只做研究比較，不進主線。
