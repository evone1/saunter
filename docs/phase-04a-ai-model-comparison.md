# Phase 04A-3：影像理解 AI 模型比較

查證日期：2026-12-16。授權、權重與硬體要求來自各官方 GitHub 或 Hugging Face 頁面。本機分類依 `docs/phase-04a-hardware-feasibility.md`。
證據標記：**【官方】【實測】【推估】【未驗證】**。

## 1. 原則

- AI 只負責**離線**的辨識與推估，執行期不跑任何模型。
- 每筆輸出都記錄 `source image`、模型與版本、信心值，以及 `evidenceType`：`single-view-ai`、`multi-view-ai`、`gis`、`manual`、`measured`。
- 單張影像的深度只有**相對深度**，或是**未經場景校正的公制估計**；尺寸與世界座標一律標為 `ai-estimated`，**不得**寫成 `measured` 或 `gis`。

## 2. 模型總表

| 模型 | 用途 | 輸出 | 程式碼授權 | 權重授權 | 商用 | 硬體要求（官方） | 本機分類 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Grounding DINO**（IDEA-Research） | 開放詞彙偵測（「temple roof」「scooter」「lantern」等文字提示） | class（文字）、bbox、confidence | Apache-2.0【官方】 | 未另行說明【官方】 | 未見限制 | 有 CUDA 就編譯 CUDA 版；支援 `--cpu-only`【官方】 | **CPU 慢速可行**【推估：Swin-T 版每張約數秒至十數秒】 |
| **OWLv2**（Google，HF） | 開放詞彙偵測 | class、bbox、confidence | Apache-2.0（HF 標籤）【官方】 | 同左；模型卡註明為研究用途【官方】 | 授權允許，但模型卡定位為研究 | 未載明 | CPU 慢速可行【推估】；transformers 可轉 ONNX【推估】 |
| **YOLO（Ultralytics，YOLO26 等）** | 固定類別即時偵測與分割 | class、bbox、mask、confidence | **AGPL-3.0**；商用需 Enterprise License【官方】 | 同上 | **需商業授權或開放原始碼** | 可匯出 ONNX、OpenVINO；YOLO26n CPU ONNX 38.9 ms【官方】 | 本機可行（CPU／DirectML）【推估】；授權不適合閉源網站 |
| **SAM 2**（Meta） | 提示式分割（點、框）；可接在 Grounding DINO 後面 | instance mask | Apache-2.0【官方】 | Apache-2.0【官方】 | 可 | Python ≥3.10、torch ≥2.5.1；CUDA 擴充為選用；Windows 建議 WSL【官方】 | tiny、small 模型 **CPU 慢速可行**【推估】 |
| **Mask2Former**（Meta） | 全景與語意分割（建築、道路、天空、植栽） | semantic、instance mask | MIT【官方】 | 未說明【官方】 | 可（MIT） | 未載明；倉庫已於 2025-01-01 封存【官方】 | 未驗證（依賴 detectron2，Windows 安裝困難）【推估】 |
| **Depth Anything V2 Small** | 相對深度 | depth map（相對） | Apache-2.0【官方】 | **Small：Apache-2.0；Base、Large：CC BY-NC 4.0**【官方】 | Small 可；Base、Large 不可 | 程式自動選 cuda、mps、cpu【官方】 | **本機可行【實測】**：ONNX 99 MB，518×392 輸入，CPU 中位數 0.974 s，DirectML 0.971 s |
| Depth Anything V2 Metric | 公制深度（室內 Hypersim／室外 VKITTI） | depth（公尺，需相機內參） | Apache-2.0（程式） | 頁面未說明各尺寸授權【官方】 | 未驗證 | 同上 | 推估可行；授權未驗證 |
| **Depth Pro**（Apple） | 單張公制深度＋焦距估計 | metric depth、focal length | Apple 自訂授權（個人、非專屬）【官方】 | 同左 | 未明示商用授權【官方】 | 官方寫「一般 GPU 0.3 s 產生 2.25 MP」【官方】 | CPU 慢速可行【推估】；授權需法律確認 |
| **Metric3D v2** | 單張公制深度＋法線 | metric depth、normal | BSD-2-Clause；商用請洽作者【官方】 | 未另說明 | 需詢問 | 官方提供 ONNX 匯出及 HF onnx-community 權重【官方】 | 本機可行（ONNX）【推估】 |
| **DUSt3R**（NAVER） | 2–N 張影像 → 點雲、相機姿態 | pointmap、相機外參與內參、信心值 | **CC BY-NC-SA 4.0**【官方】 | 同左 | **不可商用** | 預設 CUDA；有 CPU docker 設定【官方】 | 外部 GPU（CPU 理論可行但極慢）【推估】 |
| **MASt3R**（NAVER） | 多視角匹配＋公制點雲 | pointmap（公制）、匹配、相機 | **CC BY-NC-SA 4.0**【官方】 | 同左，部分資料集授權更嚴格 | **不可商用** | 同上 | 外部 GPU【推估】 |
| **VGGT**（Meta） | 一次前向推論得到多視角相機、深度、點雲、追蹤 | 相機、depth、pointmap | VGGT License v1（研究型）【官方】 | 原版 VGGT-1B 非商用；**VGGT-1B-Commercial** 需申請【官方】 | 只有商用版權重可商用 | Ampere 以上用 bf16，否則 fp16；可退回 CPU【官方】 | 外部 GPU（1B 參數）【推估】 |
| **MapAnything**（Meta） | 多視角、多感測器的公制 3D 重建 | 相機、depth、pointmap（公制） | Apache-2.0【官方】 | `map-anything` CC BY-NC 4.0；**`map-anything-apache` Apache-2.0**【官方】 | Apache 版可商用 | 未載明下限【官方】 | 外部 GPU【推估】 |

> 授權逐字摘錄與讀取網址記錄在 `artifacts/phase04a/feasibility/license-register-2026-12-16.json`。

## 3. 每類資訊的來源分工

| 欲取得的屬性 | 單張影像（AI） | 多視角影像（AI 或幾何） | GIS 或人工 |
| --- | --- | --- | --- |
| 類別（廟、店面、機車、燈籠） | Grounding DINO、OWLv2、YOLO：可靠度高 | 多張結果投票，可靠度更高 | OSM `amenity`、`shop` 標籤，人工確認 |
| 實例與遮罩 | SAM 2、Mask2Former | 跨視角追蹤（SAM 2 video、VGGT 追蹤） | — |
| bbox | 偵測器直接輸出 | — | — |
| 深度 | 相對深度（DAv2）；公制深度（Depth Pro、Metric3D，誤差大） | 三角測量或 MASt3R、VGGT 公制點雲 | DEM 地面高程 |
| 尺寸（寬、高） | **只能粗估**：要用已知物件比例（門高約 2.1 m、機車約 1.1 m）或足印寬度校正 | 可量（誤差取決於基線與 GPS） | **足印寬度（OSM，可靠）**、樓層數（人工） |
| 方位 | 立面法向量要靠消失點或深度平面擬合，誤差大 | 由相機姿態得到 | **足印邊方向（OSM，可靠）** |
| 世界位置 | 需要相機 GPS＋方向，誤差 5–15 m（手機 GPS）【推估】 | SfM 加 GPS 先驗，可到 1–3 m【推估】 | **OSM 節點、足印（可靠）**；NLSC 正射描圖 |
| 信心值 | 偵測器分數 | 重投影誤差、多視角一致性 | 人工標記「已核對」 |

**實際作法**：位置與方位以 GIS 為主，AI 只負責「是什麼」和「外觀如何」；尺寸由 GIS 錨定、AI 微調。這樣即使 AI 判斷錯誤，物件也不會漂移到錯的地方。

## 4. 推薦組合（全部可商用授權）

| 步驟 | 模型 | 授權 | 本機 |
| --- | --- | --- | --- |
| 開放詞彙偵測 | Grounding DINO（或 OWLv2） | Apache-2.0 | CPU 慢速 |
| 分割 | SAM 2 tiny／small | Apache-2.0 | CPU 慢速 |
| 深度 | Depth Anything V2 **Small** | Apache-2.0 | **本機實測 ~1 s／張** |
| 公制校正 | 以 OSM 足印寬度及已知物件尺寸做比例校正（自寫程式） | — | 本機 |
| 多視角（使用者照片） | COLMAP（BSD）；若需學習式方法用 **MapAnything Apache 版**，或 VGGT-1B-Commercial | BSD／Apache／需申請 | COLMAP 可在本機 CPU 跑稀疏重建；學習式方法需外部 GPU |

**避免**：DAv2 Base／Large、DUSt3R、MASt3R、原版 VGGT、`map-anything` NC 版用於正式資產（非商用授權）；Ultralytics 在閉源產品中使用（AGPL）。研究比對可以用，但產出不可進入正式素材，`AssetProvenance` 必須記錄並由上架閘門阻擋。

## 5. 最小原型結果【實測】

- 位置：`experiments/phase04a/depth-probe/`，輸出在 `artifacts/phase04a/feasibility/depth-probe/`。
- 輸入：Wikimedia Commons「小琉球福泉宮.jpg」（Koala0090，CC BY-SA 4.0），廟宇立面，與城隍廟同類型。
- 模型：Depth Anything V2 Small ONNX（onnx-community，Apache-2.0，99 MB）。
- 環境：獨立 venv，onnxruntime-directml 1.24.4；可用 EP 為 `DmlExecutionProvider`、`CPUExecutionProvider`。
- 速度：DirectML 中位數 0.971 s、CPU 0.974 s，兩者幾乎相同，DirectML 對這個模型沒有加速。原因可能是 iGPU 與 CPU 共用記憶體，或部分運算子退回 CPU【推估】。
- 品質（目視）：廟身、龍柱、前埕機車、左側騎樓與後方住宅層次正確；屋脊剪黏的細碎輪廓被平滑；天空與電線邊緣有雜訊。結論：**單張深度足以拆出前、中、後景層次，產生立面的凹凸貼圖，或做 2.5D 卡片；但不足以建出準確的廟宇幾何。**
- 合成圖保留原圖的路人與車牌，只放在 artifacts 內部，不得放進網站。
