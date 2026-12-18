# Phase 04D：地表語意與高品質示範街區（計畫）

日期 2026-12-18。作者 Claude Code。本輪 04D-0 只做診斷、資料規劃與離線原型提案，不改正式執行期與正式場景預設。

## 1. 起點與 Phase 04C 狀態

| 項目 | 版本（2026-12-18 實際 Git） |
|---|---|
| develop | 5e43d8d（Codex：記錄 04C 驗收缺口、解除場景鎖定） |
| Claude 最後交付 | ed33f98（已在 develop） |
| Codex 候選 | 6256dc7（`codex/phase04c`，**未合併**；證據 bff0670、報告 3d40a47） |
| 本分支 | `claude/phase04d`，自 develop 5e43d8d 建立 |

**Phase 04C 沒有全部通過驗收。**
- Codex 報告：309 區批次與 Worker 通過；載入、長幀、切片、退出基準及 LOD 未全過。
- 白沙冷／暖載入 5.894／5.522 秒，最長幀 58.2 ms，切片 19.3 ms，TS 9 個錯誤。
- 素材方面：G2 1.5% 不合格紀錄保留，B3–B5 未全過，人工比較未完整簽核。
- 04C 的所有程式、素材、驗收證據與未通過紀錄都保留不動。
- Codex 的功能分支不由 Claude 合併，等使用者決定是否列為技術債。

04C 留給 Claude 的待辦（不屬於 04D-0，另列）：
- Codex 回報遮罩直條 L5 實測 0.375，與 `checkVector` 0.3646 差 0.0104，超過 0.01，需要對照編碼前後的 alpha。
- 列為 **04C-G5**，下一輪處理。

## 2. 使用者觀察與診斷結論

詳見 `phase-04d-gis-audit.md` §5。

| 觀察 | 主因 |
|---|---|
| 建築與道路之間大片草地 | D 地表 fallback＋A 原始資料缺失；地形 10 m 頂點也畫不出 2.5 m 的交界 |
| 道路與前庭缺乏過渡 | E 生成規則不足 |
| 俯瞰大片綠地 | D＋C（白名單排除墓地、停車場等，占全島 10.8%）＋F（俯瞰隱藏細節）；B 相鄰圖幅只有地形預覽 |
| 港口缺少環境物件 | A（OSM 沒有港口設施）＋E |
| 遠景灰色方塊 | F（串流量體盒／舊版外殼） |

全島 71.2% 陸地在地形分類是「草 fallback」，扣除入口鋪面與路肩的上限估計後仍有 70.1%；建物 10 m 內 86.6–94.6% 顯示為草（白沙港 76.1–85.8%）。

Codex 同時在 `codex/phase04d-0`（基於 develop 5e43d8d，未合併）完成了渲染端診斷：
- 10 個固定機位與重複擷圖比對；
- 所有權探針；
- 混合建築模組方案；
- 04C 技術債清單。

兩邊互補，結論一致：Codex 分析渲染器如何呈現輸入，本輪分析輸入資料本身。04D-1 應合併兩邊的工具：機位用 Codex 的 `review.mjs`，語意與覆蓋用 `gis_audit.py`。

## 3. 階段

| 階段 | 內容 | 擁有者 | 產出 |
|---|---|---|---|
| **04D-0（本輪）** | GIS 診斷、地表語意提案、示範區選定、美術驗收規格、資產規劃 | Claude | 6 份文件、`scripts/phase04d/gis_audit.py`、`artifacts/phase04d/04d-0/` |
| **04D-1 資料層（完成，2026-12-18）** | 資料來源稽核、候選土地利用、示範區語意圖、StreetBlockRecipe、Blender 模組規格、Codex 契約。全部只在 `data-src/phase04d`、`scripts/phase04d`、`experiments/phase04d-1`、`docs`，不動執行期 | Claude | 見 §7 |
| 04D-1 執行期 | 在旗標 `?phase04d=pilot` 後實作，示範區優先 | Codex | 旗標後的示範區畫面 |
| 04D-2 建築 | 下列三項 | Claude（規則）、Codex（kit 與量體） | |
| 04D-3 港口 | 第二示範區立項（需新資料或人工判讀） | 雙方 | |

04D-1 資料層（Claude）原計畫與實際：
- 原計畫的 `SurfaceSemanticsTile` 改為**街區層級**：`StreetBlockSurfaceLayer`，加上 `StreetBlockRecipe`。全島圖幅版本留待示範區驗收後再做。
- `PilotArea` 併入 StreetBlockRecipe 的 `boundsEPSG3826`／`contextMarginM`。
- 相機組維持在 `phase-04d-art-direction.md` C1–C7（C1 已更正），等 Codex 的 `review.mjs` 合併後再轉成 `camera-poses`。
- catalog 白名單改為候選檔，不覆蓋正式 catalog（U-08）。

04D-1 執行期（Codex）：
- 讀取語意遮罩取代逐頂點分類；
- 未知地表改用中性底色；
- 建物與道路交界（路緣、排水溝、台階）。

04D-2 建築：
- 型態規則修正，例如公共設施改為小型模組；
- 屋頂設備；
- 遠景量體色帶；
- 依語意放置生活物件。

各階段都要依 `phase-04d-art-direction.md` §4–§6 提交證據。

## 4. 分工與鎖定

依 `docs/AI_COLLABORATION.md` §2。

| 檔案 | 擁有者 | 04D-0 |
|---|---|---|
| `scripts/phase04d/**`、`artifacts/phase04d/**`、`docs/phase-04d-*.md` | Claude | 新增 |
| `data-src/phase04/**`、`scripts/phase04/**` | Claude | 本輪不改 |
| `src/scene/phase04b/{types,seed,recipe,index}.ts` | Claude | 不改 |
| `surfaces.ts`、`materials.ts`、`groundArt.ts`、`landscape.ts`、`phase04b/forecourt.ts`、`streaming/*` | Codex | 唯讀 |
| `SceneCanvas.vue`、`islandScene.ts` | 共用 | 不改；04D-1 動之前要先在 TASK_BOARD 登記 |
| GIS 原始資料、`public/assets/scenes/**` | 雙方唯讀 | 不改 |

## 5. 需要使用者決定的事項

1. **新的土地利用資料來源。** 例如國土利用調查：授權與覆蓋未查證，本輪沒有下載。若不使用，未知地表約占全島 56%，只能以中性底色呈現，不能填成真實類別。
2. **示範區是否允許人工標註。** 依正射或現場照片判讀，標成 `manual-annotation`，不得標為實測。
3. **示範區範圍。** 建議範圍為 [186591.0, 2472502.8, 186691.0, 2472602.8]，或改用以廟為中心的範圍。
4. **Catalog 白名單擴充。** 加入墓地、停車、公園、運動場、池塘與 grave_yard relation。這需要重產 `liu-qiu.catalog.json`：道路與建物 ID 不變，但屬於 GIS 產物的重產（`AI_COLLABORATION.md` §2）。
5. **Codex 04C 功能分支的去留。**

## 6. 本輪不做（04D-0）

- 不修改 Codex worktree 或功能分支。
- 不修改鎖定中的執行期模組。
- 不修改 main。
- 不變更正式場景預設。
- 不新增素材需求或要求使用者生成圖片。
- 不進行港口建造。
- 不合併 `codex/phase04c`。

## 7. 04D-1 結果（2026-12-18）

使用者決策：U-05、U-06 同意，U-07 採建議範圍，U-08 先做候選，04C-G5 低優先。

| 子任務 | 文件 | 主要結果 |
|---|---|---|
| 資料來源與授權 | [data-sources](phase-04d-data-sources.md) | 只有國土利用調查點查詢 API 通過（政府資料開放授權條款第 1 版，2023 調查）；正射影像、LUIMAP 圖磚授權不明，排除，因此本輪沒有人工判讀 |
| 候選土地利用 | [landuse-candidate](phase-04d-landuse-candidate.md) | 地表面覆蓋 14.1% → 26.7%，無資料 76.2% → 64.2%；執行期 `kind` 判斷零變化；OSM 墓地多為林地，只能當分區 |
| 示範區語意圖 | [pilot-semantics](phase-04d-pilot-semantics.md) | 0.25 m、20 類加 3 種線；未知 24.8% → 16.7%（減少的部分來自調查，不是推估）；區域樣板占 0.3%，信心值 ≤ 0.5；更正 04D-0 的廟朝向（25°） |
| StreetBlockRecipe | [street-block-recipe](phase-04d-street-block-recipe.md) | Schema 草案、實例、Gate B1–B8，自我測試 12/12；第二區域規則證明參數是資料 |
| Blender 模組 | [blender-modules](phase-04d-blender-modules.md) | 清單、Socket／Anchor、MatKey 對應；探針實測窗框 256、屋簷 68／m、斗拱 352 三角形；示範區 LOD0 估計 +25k 三角形、0 新增批次 |
| Codex 契約 | [codex-contract](phase-04d-codex-contract.md) | C1–C6 與 5 個待回覆問題 |

新的待決事項：**U-09**，示範區是否擴充到廟前空間（廟朝北北東，廟前大部分在北緣外）。

## 8. 04D-2 結果（2026-12-18，Claude 資料端）

使用者決策：
- U-09：Core＋Context；
- U-10：正式 catalog 暫不替換；
- U-11：WorldCover 只作輔助證據；
- U-06：不作為開工條件。

Codex 在 896e633 確認 C1–C6 與固定機位，並要求 Claude 提供正式 GLB。

| 工作 | 結果 | 文件 |
|---|---|---|
| 契約同步 | C1–C6 已確認；Context 讀取規則、C7、C8 格式待 Codex | [同步](phase-04d-2-contract-sync.md) |
| Core／Context | Context 140 × 160 m；Core 逐位元組不變；重疊 99.74% 相同 | [語意圖 §6](phase-04d-pilot-semantics.md) |
| WorldCover | v200 2021，CC BY 4.0；一致率 80.7%；只作 unknown 底色提示 | [WorldCover](phase-04d-worldcover.md) |
| SurfaceSemanticsTile | Core、Context 各一份；提示柵格；11 個 loader fixture | [Recipe §6](phase-04d-street-block-recipe.md) |
| Recipe 與模組資料 | Context Recipe；`modulePools`；模組目錄 20＋9 項計畫 | [Recipe §6](phase-04d-street-block-recipe.md) |
| 街區資產 | 20 個正式 GLB，976 面，85 KB；模組 Gate 與 Asset Gate 通過；示範區淨增估計 +0.3k 至 +5.2k 面，0 新增批次 | [模組 §5](phase-04d-blender-modules.md) |

真實、推估、未知三者仍明確分開：
- WorldCover 不改任何類別；
- 模組與生活物件都標 `regional-template`；
- 沒有 Phase 04B recipe 的建物另列，不給模組；
- 沒有人工判讀。
