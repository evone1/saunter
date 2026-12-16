# experiments/phase04b

Phase 04B 的原型程式碼放在 `src/scene/phase04b/`，原因是它要在真實場景中以 feature flag 執行（`?phase04b=pilot`）。正式建置時 flag 無效，不影響正式版。

本資料夾保留給**離線**實驗，例如 AI 語意辨識或貼圖草稿。規則：
- 不放模型權重，也不下載 GB 級檔案。需要時先在 docs 記錄權重授權與輸出條款。
- 輸入影像必須先通過 `scripts/phase04/validate.mjs` 的隱私與授權檢查。
- 產出一律標 `ai-estimated`，不可直接進入 `public/`。

測試與工具位置：
- `scripts/phase04/test-overrides.mjs`：BuildingOverride 解析測試（12 項）
- `scripts/phase04/test-gate.mjs`：Asset Gate 正負例測試（36 項）
- `scripts/phase04b/capture.mjs`、`benchmark.mjs`、`debug-maps.py`、`export-recipes.mjs`、`sheet.py`
