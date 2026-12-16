# Phase 04A-6：硬體與環境可行性

檢查日期：2026-12-16。證據標記：**【實測】** 本機命令；**【官方】** 官方文件；**【推估】**；**【未驗證】**。
分類：**本機可行**／**CPU 慢速可行**／**其他 GPU 後端（DirectML、ROCm、WinML）**／**外部 GPU**／**付費 API**／**不可行**／**尚未驗證**。

## 1. 本機規格【實測】

| 項目 | 結果 |
| --- | --- |
| CPU | AMD Ryzen AI 9 365 w/ Radeon 880M，10 核 20 緒 |
| RAM | 23.1 GB（查詢時可用約 6.2 GB） |
| GPU | AMD Radeon 880M（RDNA 3.5 內顯，gfx1150）；驅動 32.0.13022.3006，日期 2025-01-23；專用記憶體 512 MB，共享記憶體約為 RAM 的一半（約 11.6 GB）【推估】 |
| CUDA | **無**（沒有 NVIDIA GPU，也沒有 nvidia-smi） |
| NPU | 「NPU Compute Accelerator Device」狀態 OK（XDNA） |
| OS | Windows 11 Home 10.0.26300 |
| 磁碟 | C: 剩餘 98.9 GB |
| Python | 3.12.10（`python`）；`py` 啟動 3.14.4；全域只有 numpy、pillow |
| Node／npm／git | v24.14.1／11.11.0／2.53.0 |
| WSL | 已安裝 Ubuntu-24.04（WSL 2，停止中） |
| Blender | 5.3.1，背景模式可執行，內建 Python 3.13.13，內含 glTF 匯出器 |
| 未安裝 | ffmpeg、COLMAP、Meshroom、torch、opencv、ROCm、HIP SDK、Ryzen AI Software（找不到 `C:\Program Files\AMD`） |
| PyPI 可取得（只查索引，未安裝） | onnxruntime 1.32.0、onnxruntime-directml 1.24.4、torch 2.15.0（CPU wheel）、opencv-python 5.1.0；torch-directml 在 Python 3.12 找不到穩定版（官方只有 2024-09-15 的 pre-release） |

## 2. 後端狀態（官方，2026-12-16 讀取）

| 後端 | 官方說法 | 對本機的意義 |
| --- | --- | --- |
| **ROCm／HIP SDK（Windows）** | 系統需求表列出「AMD Ryzen AI 300 Series｜RDNA3.5｜gfx1150」支援 Runtime 與 HIP SDK；該頁標為舊版文件【官方】 | gfx1150 在支援家族內，但未點名 880M【官方】 |
| **ROCm PyTorch（Windows）** | Ryzen 相容表（ROCm 7.2.1）列出 **Ryzen AI 9 365**、gfx1150、PyTorch 2.9.1、Python 3.12，**只支援 FP16**；註明「整個 ROCm 堆疊尚未在 Windows 上支援」【官方】 | 理論上可在本機跑 PyTorch GPU，但需更新 Adrenalin 驅動並安裝 ROCm 版 PyTorch（數 GB）；本機驅動日期 2025-01，**多半需要更新**【推估】；整體列為**尚未驗證** |
| **ROCm on WSL** | Strix 系列經 ROCDXG 正式支援，需 Adrenalin 26.2.2＋ROCm 7.2.1【官方】 | 需驅動更新；尚未驗證 |
| **DirectML（ONNX Runtime）** | 「sustained engineering」，新功能改到 WinML；需 DirectX 12 裝置【官方】 | **實測可用**：`DmlExecutionProvider` 可建立工作階段；但 DAv2 Small 與 CPU 同速（0.971 s 對 0.974 s）【實測】 |
| **torch-directml** | 最後版本 0.2.5.dev240914（2024-09-15），Alpha、Public Preview【官方】 | 不建議 |
| **Windows ML** | 執行提供者可依需求下載：AMDGPUExecutionProvider（Adrenalin ≥24.12.1）、VitisAIExecutionProvider（Adrenalin ≥25.6.3＋NPU 驅動 ≥32.00.0203.280）；需 Windows 11 24H2（build 26100）以上【官方】 | OS 符合（26300）；GPU EP 可能符合，NPU EP 需更新驅動；**尚未驗證** |
| **Ryzen AI Software（NPU）** | 1.9 版；Strix 類 NPU 支援 CNN INT8、CNN／NLP BF16、LLM（OGA）；需 Windows build ≥26100【官方】 | 適合量化後的 CNN 偵測或分割；ViT 大模型可能不適合；**尚未驗證** |

## 3. 工具逐項分類

| 工具 | 分類 | 依據 |
| --- | --- | --- |
| OSM、NLSC、Commons 查詢與 GIS 處理（Node） | **本機可行** | 【實測】 |
| Depth Anything V2 Small（ONNX） | **本機可行**（約 1 s／張，CPU 或 DirectML） | 【實測】 |
| Metric3D v2 small（ONNX） | 本機可行 | 【推估】（有官方 ONNX） |
| Grounding DINO-T、OWLv2、SAM 2 tiny／small | **CPU 慢速可行**（數秒到數十秒／張） | 【推估】（官方有 CPU 模式） |
| YOLO26n（ONNX） | 本機可行，但 AGPL 授權不適合 | 【官方】 |
| Mask2Former | 尚未驗證（detectron2 在 Windows 難裝） | 【推估】 |
| DUSt3R、MASt3R、VGGT、MapAnything | **外部 GPU**（CPU 理論可跑，實務上太慢；前三者授權也有限制） | 【官方】＋【推估】 |
| COLMAP 稀疏 SfM | **CPU 慢速可行**（官方提供 Windows 執行檔） | 【官方】 |
| COLMAP 稠密 MVS | 其他 GPU 後端（HIP 需自行編譯）或外部 GPU；改用 OpenMVS CPU 可行但慢 | 【官方】＋【推估】 |
| OpenMVS | CPU 慢速可行（AGPL：只當工具使用，輸出網格不受 AGPL 影響【推估，需法律確認】） | 【官方】 |
| Meshroom | 尚未驗證（AliceVision 的 CUDA 依賴未確認） | 【官方】未載明 |
| 3DGS 訓練（gsplat、Inria 原版） | **外部 GPU**（只支援 CUDA） | 【官方】 |
| OpenSplat | CPU 慢速可行（官方稱約慢 100 倍）；ROCm 版尚未驗證 | 【官方】 |
| Spark（瀏覽器顯示 3DGS） | 本機可行（WebGL2）；880M 上的效能尚未驗證 | 【官方】＋【未驗證】 |
| TripoSR | CPU 慢速可行（CUDA 為選用） | 【官方】 |
| TRELLIS／TRELLIS.2、Hunyuan3D 貼圖 | **外部 GPU**（16–29 GB，Linux） | 【官方】 |
| Meshy、Tripo | **付費 API**（Meshy 有免費額度，輸出須 CC BY 署名） | 【官方】 |
| SDXL＋ControlNet 風格化 | 外部 GPU；本機 iGPU 尚未驗證，推估每張數分鐘 | 【推估】 |
| Blender 減面、烘焙、glTF 匯出 | **本機可行** | 【實測】 |

## 4. 若日後需要外部 GPU（只列選項，不要求購買）

| 選項 | 適用 | 成本型態 | 備註 |
| --- | --- | --- | --- |
| Google Colab 免費／付費版 | 單次 DUSt3R、VGGT、SDXL 實驗 | 免費（有時數限制）或月費 | 不保證 GPU 型號 |
| Kaggle Notebooks | 同上 | 免費每週配額 | 需帳號 |
| 按小時租用 GPU 雲端（RunPod、Vast.ai、Lambda 等） | 3DGS 訓練、TRELLIS | 按小時計費 | 價格浮動，需使用前查詢【未驗證】 |
| Hugging Face Spaces 公開示範 | 小量試用 | 免費（排隊） | 不可上傳未授權或含個資的照片 |

**下載前提**：若改用 ROCm PyTorch，需要約 5–10 GB（驅動＋torch-rocm＋相依套件）【推估】；SAM 2、Grounding DINO 權重各約數百 MB【推估】。本次只下載了 99 MB 的 ONNX 模型與約 240 MB 的 venv，皆在 `experiments/phase04a/`，可以整個刪除。
