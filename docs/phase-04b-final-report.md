# Phase 04B 最終報告：新一代地理重建與 AI 手繪世界生成產線

日期 2026-12-16。執行者 Claude Code。依指示，**完成 04B 後停止，等待下一階段確認**。

## 1. 結論摘要

- **主路線已經跑通**：GIS 足跡、道路、POI → BuildingRecipe（逐欄位證據）→ RegionProfile／StyleProfile 驅動的模組化程序建築 → 合批渲染。
  - 城隍廟街廓 35 棟已能在真實場景中以 `?phase04b=pilot` 開啟。正式版沒有任何變化。
- **NLSC 3D 建物不採用**。原因：需要憑證登入、依公頃計價、條款僅允許宣傳用途，且小琉球覆蓋與座標系統都未知。詳見 nlsc-3d-building-audit。
- **Mapillary**：記錄為「目視覆蓋極低、API 未完整驗證」，不等於沒有資料。KartaView、Panoramax、OAM 沿用 04A 的結果。本階段沒有使用任何街景或照片。
- **資料架構與上架閘門已實作且有測試**：
  - Schema 共 16 型別。
  - 閘門 36/36 通過，31 個負例都確實被擋下。
  - BuildingOverride 擴充 12/12 通過，未設定新欄位時行為與舊版完全相同。
- **效能**：Radeon 880M／ANGLE D3D11、1440×900，試作版和基準版都維持約 114–119 FPS（受約 120 Hz 刷新率上限限制）。三角形 +7.9 萬，draw call 反而 −5。
- **尚未達到的部分（如實記錄）**：
  - 畫面是乾淨的 3D 程序建築，「日系手繪」質感目前只靠頂點色著色和色票，貼圖仍是既有材質，還沒有加入手繪貼圖。
  - 廟宇細部（剪黏、彩繪、門神）只有幾何概略。
  - 需要的美術資產與 ChatGPT 生成規格見 temple-pilot §4。

## 2. 子階段完成情況

| 子階段 | 狀態 | 主要成果 |
|---|---|---|
| 04B-1 資料來源補充與方向修正 | 完成 | `phase-04b-data-source-update.md`、`phase-04b-nlsc-3d-building-audit.md` |
| 04B-2 資料架構與資產驗證 | 完成 | schema、`validate.mjs`、policy、fixtures（11 個 GLB、35 個 bundle）、override 擴充與解析 |
| 04B-3 區域與美術生成規則 | 完成 | `taiwan-subtropical-island-v1`、`painted-coast-v1` v1.1.0、類型規則、tag 歸屬修正 |
| 04B-4 城隍廟街廓美術原型 | 完成（原型） | recipe.ts、kit.ts、building.ts、temple.ts；35 棟 recipe 已發佈；截圖與除錯圖 |
| 04B-5 驗收與下一階段規劃 | 完成 | 效能、回歸、本報告、下一階段計畫 |

## 3. 視覺驗收（`artifacts/phase04b/`）

| 需求 | 檔案 |
|---|---|
| 改造前後同機位對照 | `compare-baseline-pilot.jpg`（左右對照，10 個機位）、`sheet-baseline-vs-pilot.jpg`；`captures/baseline/`、`captures/pilot/` 各 10 張 |
| 廟宇正面、高角度、側面、街廓 | `temple-front`、`temple-front-high`、`temple-side`、`temple-block` |
| 第三人稱街道視角 | `street-third`、`street-edge`（人眼高度 1.7–2.6 m） |
| 立面近看 | `facade-close` |
| 屋頂線 | `roofline` |
| 同樣板不同建物的變化 | `row-variants`（同一排 street-house 的樓高、鐵捲門、雨遮、封閉陽台、山牆、水塔都不同） |
| 俯瞰 | `overview` |
| 修正過程 | `captures/pilot-v1`～`v3`、`sheet-pilot-v3.jpg` |
| 除錯：類型與正面 | `debug-typology.png` |
| 除錯：證據等級 | `debug-evidence.png` |
| 除錯：碰撞 | `debug-collision.png` |
| 平面 | `pilot-plan.png` |

觀察：
- 基準版的廟是一個紅磚方盒。試作版能辨識出拜亭、門廊、龍柱、燈籠、兩重燕尾曲面屋頂和脊剎，正面朝向拜亭與道路。
- 街屋有窗框、鐵窗、陽台欄杆、鐵捲門、雨遮、招牌框（無字）、女兒牆、水塔和樓梯間，取代原本重複的方盒加窗貼圖。

## 4. 效能（`artifacts/phase04b/perf/benchmark-2026-12-16.json`）

- 環境：ANGLE (AMD Radeon 880M, Direct3D11)，1440×900，pixelRatio 1，Balanced。
- 方法：2 輪 × 2 組，順序交替。每個視角先暖機 1.5 s，再量 6 s 的 rAF 間隔。量測期間沒有執行其他重度工作（build 和回歸都在量測之後才跑）。

| 視角 | 組別 | FPS | 1% low | avg ms | P95 ms | P99 ms | draw calls | 三角形 |
|---|---|---|---|---|---|---|---|---|
| temple-front | baseline | 118.8 | 59.9–79.2 | 8.41 | 8.5 | 16.6 | 130 | 383,760 |
| | pilot | 114.3 | 52.2–59.5 | 8.75 | 16.5* | 16.7 | 125 | 462,780 |
| street-third | baseline | 119.0 | 60.1–78.3 | 8.41 | 8.5 | 16.6 | 86 | 340,009 |
| | pilot | 118.8 | 56.3–113.3 | 8.42 | 8.5 | 16.7 | 83 | 421,081 |
| temple-block | baseline | 118.8 | 56.3–71.9 | 8.42 | 8.5 | 16.6 | 93 | 367,889 |
| | pilot | 117.9 | 52.3–101.3 | 8.48 | 8.6 | 16.7 | 88 | 433,853 |
| roofline | baseline | 118.8 | 50.5–114.0 | 8.41 | 8.5 | 16.6 | 90 | 351,300 |
| | pilot | 118.9 | 56.5–84.2 | 8.41 | 8.5 | 16.6 | 84 | 426,180 |
| 行走路線（約 12 m/s 掃過） | baseline | 118.0 | 52.2–77.7 | 8.48 | 8.5 | 16.7 | 93 | 349,892 |
| | pilot | 115.9 | 49.3–101.0 | 8.63 | 16.6* | 16.7 | 88 | 426,906 |

\* 有一輪出現約 5% 的漏掉一次 vsync 的幀（16.7 ms），基準版的 P99 也有同樣情況。兩組的 1% low 範圍重疊，屬於 vsync 抖動，無法歸因於試作。

| 其他 | baseline | pilot |
|---|---|---|
| 進入圖塊到可探索 | 10.7／11.4 s | 11.5／11.7 s（約 +0.6 s） |
| Phase 04B 建立時間（35 棟，含 profile fetch） | — | 0.99–1.10 s |
| geometries／textures | 132–182／108 | 135–180／108（貼圖不增加） |
| JS heap（強制 GC 後） | 169 MB | 194 MB（+25 MB）。量測中發現 Kit 保留建立緩衝，已修正（原本 +85 MB） |
| 離開圖塊後卸載 | geometries 182→32 | 180→30，04B 群組已移除 |

- **結論**：試作規模（35 棟）在目標硬體上遠高於 60 FPS。
- **風險**：整格全開時（數百棟），三角形與建立時間會線性增加，必須先完成 SceneChunk 串流（streaming-design）才能擴大，所以本階段**沒有**把生成器換進正式場景。
- **限制**：FPS 受刷新率上限遮蔽。GPU 實際餘裕要用 timer query 另測，可沿用 03E-4C 的方法。

## 5. 回歸（未開 flag 的正式行為）

| 項目 | 結果 |
|---|---|
| `npm run scene:check` | 通過：11 個 scenes、68 個土地使用多邊形、50 個共用建物 ID |
| `vite build` | 通過（23.9 s；只有既有的 chunk 大小提示） |
| UI QA `qa-ui.mjs` | 27/27。3 筆錯誤是測試刻意製造的離線失敗，與 04A 相同 |
| 03E-4C 回歸 `regress-phase03e4c.mjs` | 地球、11 個圖塊、13 次轉場、VRM、俯瞰／行走、礁岸與港區、資源檢查全部通過；碰撞探針 737＋840 個，0 不一致；接縫 42/42。輸出與 04A 的結果**位元組完全相同** |
| POI | 221 筆，`liuqiu-pois.json` 未變動 |
| GIS／DEM／道路／建物資料 | 今天沒有任何檔案被修改（已用 find 確認） |
| 型別檢查 | vue-tsc 維持基準的 14 個既有錯誤，沒有新增 |
| 原始碼變動 | 只有 `architecture.ts`、`environmentAssets.ts`、`islandScene.ts`，以及新增的 `buildingOverrides.ts`、`phase04b/`；修改前的備份在 `artifacts/phase04b-baseline-source/` |

回歸結果另存於 `artifacts/phase04b/regress/`；04A 的原始產物已還原，未被覆蓋。

## 6. 授權與安全

- 沒有使用 Google Maps 或街景，沒有使用截圖，沒有使用或上傳任何照片，也沒有呼叫外部 AI 服務。
- 沒有下載模型，沒有修改驅動，沒有購買任何東西。
- 試作資產的出處為 OSM ODbL 加上 project-owned 程序生成，閘門已驗證通過。
- 不需要任何 API Token。之後若要使用 Mapillary API，token 只放在環境變數 `MAPILLARY_TOKEN`（例如 `.env.local`，不納入版本控制），不寫進程式。

## 7. 交付清單

- **文件（11 份）**：
  - progress、data-source-update、nlsc-3d-building-audit、pipeline-architecture、data-schema、asset-validation
  - region-profile、procedural-architecture、temple-pilot（含所需資產與 ChatGPT 規格）、streaming-design、final-report
- **程式**：`src/scene/phase04b/*`、`src/scene/buildingOverrides.ts`
- **腳本**：`scripts/phase04/{build-schema,validate,make-fixtures,test-gate,test-overrides}.mjs`、`scripts/phase04b/{capture,poses,benchmark,export-recipes}.mjs`、`sheet.py`、`debug-maps.py`
- **資料**：`data-src/phase04/**`（schema、policy、profiles、recipe set、provenance、fixtures）、`public/assets/phase04/**`

## 8. 下一階段建議（Phase 04C，待確認）

1. **美術質感**：依 temple-pilot §4.1 取得 8 張手繪貼圖或裝飾卡（ChatGPT 生成，規格已列），過閘門後接入。
   - 窗戶改用 04A 的 window atlas。
   - 廟埕和街屋前改為硬鋪面。
   - 這一項最能拉近和「日系手繪」目標的差距。
2. **SceneChunk 串流**：250 m 分塊、分片建立、遲滯卸載。完成後才能把 `?phase04b=tile` 擴大到整格，並且在驗收後才換入正式場景。
3. **合法影像校正（選用）**：若使用者願意提供自攝照片，經同意與隱私處理後，可以把城隍廟的柱數、門數、屋頂層數升級為 photo-checked。
4. **第二地區樣板**：用另一份 RegionProfile 驗證程式碼確實與地名解耦，例如本島漁村。
5. GPU timer query 精確量測，以及整格規模的效能預估。
