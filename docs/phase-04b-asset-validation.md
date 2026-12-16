# Phase 04B 資產驗證與上架閘門（Asset Gate）

- 工具：`scripts/phase04/validate.mjs`，沒有第三方相依套件。
- 規則：`data-src/phase04/policy/license-policy.json`。
- 測試：`node scripts/phase04/test-gate.mjs`。

```
node scripts/phase04/validate.mjs                # 驗證 data-src/phase04（排除 fixtures），任一 BLOCK 則 exit 1
node scripts/phase04/validate.mjs <檔案或資料夾>  # 指定目標；--json 輸出機器可讀報告
node scripts/phase04/make-fixtures.mjs           # 重建測試 GLB 與正負例
node scripts/phase04/test-gate.mjs               # 正例必須 PASS、負例必須以指定代碼 BLOCK
```

`export-recipes.mjs` 在發佈前會先跑 validate。實際發生過一次：fixtures 被誤掃入，驗證 BLOCK，於是拒絕發佈。修正掃描範圍後才發佈。

## 1. 檢查項目與代碼

| 類別 | 代碼 | 規則 |
|---|---|---|
| Schema | `schema` | 型別、必填、enum、pattern、範圍、`additionalProperties:false`（BuildingOverride） |
| 輸入授權 | `license.input-blocked` | NC、ND（以 token 比對）、unknown、proprietary、Google、street-view、screenshot |
| | `license.input-unlisted` | 不在允許清單 |
| | `license.chain-incomplete` | `licenseChain` 沒有列出每個輸入的授權 |
| 姓名標示 | `license.attribution-missing` | CC-BY、CC-BY-SA、ODbL、OGDL 需要 attribution |
| 相同方式分享 | `license.sharealike` | CC-BY-SA 輸入不能變成封閉授權。ODbL 只約束衍生**資料庫**（`assetKind: database`）；產出的作品（幾何、渲染）只需標示來源 |
| 輸出授權 | `license.output-invalid` | 不在輸出清單 |
| 工具與輸出分開 | `license.tool-output-terms` | 工具程式碼授權（如 MIT）**不能**放行輸出；權重或輸出條款若有 non-commercial、research-only 就擋 |
| | `license.tool-output-terms-missing` | AI 工具只寫程式碼授權、沒有寫 `outputTerms`／`weightsLicense` |
| AI 處理許可 | `license.ai-processing` | `aiUsed` 時，影像輸入的 `allowsAIProcessing` 必須是 `yes` |
| 隱私 | `privacy.unchecked` | 影像輸入必須是 `blurred`、`cropped` 或 `not-applicable`；`raw`、`rejected` 一律擋 |
| 證據 | `evidence.unreferenced` | measured／photo-checked 沒有 reference |
| | `evidence.ai-promoted` | AI 產生的欄位沒有標 ai-estimated |
| | `evidence.auto-promoted` | 與前一版比較，證據等級在沒有新 reference 的情況下被提升 |
| | `evidence.ai-fields-missing` | `aiUsed` 但 `aiFields` 為空 |
| | `evidence.ai-regions-missing` | AI 影像轉 3D 資產沒有列出 `aiEstimatedRegions` |
| 預算 | `budget.triangles` | landmark LOD0 ≤ 60k、LOD1 ≤ 10k；building 20k／4k；prop 5k／1.2k |
| | `budget.bytes` | landmark GLB ≤ 8 MiB；building 3 MiB；prop 1 MiB |
| GLB | `glb.invalid` | magic、版本、長度、JSON chunk、POSITION min/max |
| | `geometry.normals` | 缺 NORMAL |
| | `geometry.uv` | 有貼圖卻缺 TEXCOORD_0 |
| | `texture.missing` | 貼圖指向不存在的 image、沒有資料，或引用外部檔（GLB 必須自足） |
| | `geometry.units` | 最大邊 > 120 m（多半是公分輸出）或 < 5 cm |
| | `geometry.pivot` | 必須是底部中心：minY 和水平中心的容差 0.25 m 或 5% |
| | `geometry.orientation` | 實際尺寸和記錄相比 X/Z 對調，代表 forward 不是 −Z |
| | `geometry.pivot-declared`、`geometry.forward-declared` | 記錄宣告必須是 `bottom-center`、`-Z` |
| | `record.triangles-mismatch`、`record.bounds-mismatch` | 記錄與 GLB 實測不符 |
| 檔案 | `file.missing` | |
| 出處 | `provenance.missing`、`provenance.unknown` | |
| ID | `id.duplicate`、`id.mismatch` | 同型別 ID 重複、recipe key 與內容不一致 |
| 審查 | `review.missing` | `status: ready` 的資產，其 provenance 必須有 `reviewedBy` |
| 警告 | `glb.duplicate-node-names` | 只警告 |

## 2. 測試結果（2026-12-16）

`node scripts/phase04/test-gate.mjs`：**36/36 通過**，包括：

- 4 個正例全部 PASS：
  - 程序建模，含內嵌貼圖和 LOD1。
  - CC-BY-SA 照片校正，輸出維持 CC-BY-SA。
  - AI 推估欄位正確標示。
  - 純區域樣板 recipe。
- 31 個負例全部以預期代碼 BLOCK：
  - NC、unknown、Google 街景截圖。
  - SA 被改成封閉授權。
  - 缺姓名標示。
  - MIT 程式碼搭 NC 權重、AI 工具缺輸出條款。
  - raw 隱私、AI 處理許可不明。
  - AI 結果被標成 measured、自動升級、measured 缺 reference。
  - 地標超過 60k 三角形、LOD1 超過 10k、檔案過大。
  - 缺法線、缺 UV、外部貼圖、懸空貼圖。
  - 公分單位、pivot 偏移、旋轉 90°、宣告 forward 錯誤、壞檔、缺檔。
  - 缺出處、ID 重複、未審查即 ready、三角形數不符、BuildingOverride 與 RegionProfile schema 錯誤。
- 真實資料樹 `data-src/phase04`：4 筆紀錄全部 PASS。

另有 `node scripts/phase04/test-overrides.mjs`：12/12。

## 3. 已知限制

- 這是 JSON Schema 子集，不支援 `oneOf`、`allOf`、`if/then`，目前的 schema 也沒有用到。
- GLB 檢查只讀 JSON chunk 與 accessor 的 min/max，不解碼頂點；Draco／meshopt 壓縮不在檢查範圍，日後需要時再擴充。
- 「隱私」只檢查宣告狀態，不偵測人臉或車牌。實際模糊處理要在影像入庫流程中由人工確認，並記錄 `checkedBy`。
