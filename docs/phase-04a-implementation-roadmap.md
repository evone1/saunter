# Phase 04B–04H 實作路線圖

本文是提案（**技術推估**）。每個階段都可以獨立停下，不影響現有網站。費用欄的「免費」指不需付費服務，但需要使用者的時間。

| 階段 | 目標 | 輸入 | 輸出 | 相依 | 工具 | 驗收 | 費用 | 限制 | 退路 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **04B 資料骨架與上架閘門** | 建立 Phase 04 的離線資料夾、Schema 驗證，擴充 `BuildingOverride`（全部選用欄位）；做出「離島廟宇」區域樣板 | `phase04-schemas.schema.json`、OSM、NLSC 描圖（授權確認後） | `data-src/phase04/`、`scripts/phase04/validate.mjs`、上架閘門、先導區 35 棟 appearance JSON 骨架（全部 `regional-template`） | 04A | Node、現有生成器 | 舊場景截圖逐像素不變（新欄位未啟用時）；scene:check 與 build 通過；閘門能擋下 NC 授權與未模糊影像的測試資料 | 免費 | 不改正式外觀 | 不啟用新欄位即回到現況 |
| **04C 城隍廟資料取得** | 取得先導區影像 | 使用者依拍照規格拍攝（或 Mapillary 驗證後的序列） | 已模糊的 StreetImageRecord 120–200 筆、控制點紀錄 | 04B | 手機、模糊工具（本機 ONNX 人臉與車牌偵測或人工處理） | 100% 有授權聲明與隱私狀態；EXIF GPS 齊全率 ≥ 90% | 免費（交通與時間） | 需要到現場；廟方同意 | 只做精度 B（單張照片），或延後 |
| **04D 姿態與語意** | 相機姿態、物件觀測 | 04C 影像 | CameraPose（COLMAP）、SemanticObservation（Grounding DINO＋SAM 2＋DAv2 Small）、人工審核紀錄 | 04C | COLMAP（BSD，CPU 版）、onnxruntime（CPU／DirectML） | SfM 註冊率 ≥ 80%；與足印對位殘差 ≤ 0.5 m；觀測都經人工接受或拒絕 | 免費；本機 CPU 數小時 | iGPU 加速有限【實測：DirectML 與 CPU 同速】 | 外部 GPU 免費額度（Colab、Kaggle） |
| **04E 精度 B 街屋** | 先導區街屋依照片升級 | 04D 觀測、G5 照片 | appearance JSON（`photo-checked`）、照片色票 | 04D | 既有 `architecture.ts`、取色腳本 | 開口數、樓層、屋頂型式與照片一致；遊戲中截圖對照通過人工審查；效能不退步 | 免費 | 只改外觀參數 | 恢復 `regional-template` |
| **04F 精度 A 地標** | 城隍廟專用 GLB | 04C 多視角影像、04D 姿態 | 稠密網格 → Blender 減面、風格化、烘焙 → GLB（LOD0／1）＋碰撞代理＋AssetProvenance | 04D | OpenMVS（CPU）或外部 GPU 稠密重建、Blender 5.3 | 見 temple pilot plan 第 5 節 | 免費（CPU 慢）；或外部 GPU 數小時租用費 | 剪黏與屋脊細節需人工簡化；風格化可能需要外部 GPU | 改用精度 B 的程序廟宇樣板 |
| **04G 風格化與選用實驗** | 地標貼圖風格化；3DGS 與 AI 轉 3D 比較 | 04F 網格、StyleProfile | 風格化貼圖、比較報告；（選用）Spark 3DGS 原型，只放在 experiments | 04F | ControlNet depth（授權確認後）、Spark（MIT）、TripoSR（MIT） | 生成貼圖經人工審核（無錯字、人物、車牌）；與周邊一致性評分；3DGS 在 880M 上的 FPS 量測 | 外部 GPU 時數；或 Meshy 免費額度（CC BY 署名） | 生成式模型授權各異；3DGS 不進主線 | 只用手繪材質（不生成） |
| **04H 擴張與串流** | 推廣到白沙尾碼頭、三民路、中正街廓 | 04B–04G 流程 | 每區的 appearance JSON、地標 GLB；（若需要）SceneChunk | 04F | 同上＋SceneChunk 載入器 | 每區效能預算通過；載入時間不超過現況的 +15% | 依區域照片量而定 | 每區都需要現場拍攝 | 維持精度 C |

## 依賴關係

```mermaid
flowchart LR
  B[04B 骨架與閘門] --> C[04C 影像取得]
  C --> D[04D 姿態與語意]
  D --> E[04E 精度 B 街屋]
  D --> F[04F 精度 A 地標]
  F --> G[04G 風格化與實驗]
  E --> H[04H 擴張]
  G --> H
```

## 風險與緩解

| 風險 | 影響 | 緩解 |
| --- | --- | --- |
| 公開街景不足（已實測） | 無法只靠公開資料做 A／B | 以使用者照片為主；Mapillary 在取得 Token 後驗證 |
| NLSC 正射影像授權未明 | 描圖成果的授權鏈不確定 | 04B 前以書面詢問國土測繪中心；在此之前只用 OSM |
| iGPU 加速有限 | 學習式多視角模型跑不動 | 主線只用 CPU 可跑的工具；必要時用外部 GPU 免費額度 |
| 模型授權（NC、AGPL、地區限制） | 成果不能上線 | 上架閘門檢查 `tools[].license` |
| AI 推估被誤當實測 | 違反誠實標示 | `ai-estimated` 不可自動升級；署名頁顯示 |
| 風格不一致 | 地標太寫實 | StyleProfile 色票限制、烘焙、人工審核 |
| 宗教場所拍攝爭議 | 社區關係 | 只拍戶外公開區域，殿內需經廟方同意 |
