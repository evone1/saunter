# images

本資料夾依 data-src/phase04/schemas/phase04.schema.json 存放 Phase 04 離線資料。

- `incoming/`：使用者提供的原始圖片（Phase 04C-A 為 8 張 ChatGPT 生成圖）。**保持原樣，不可覆蓋或修改**：`data-src/phase04/texture-assets/*.json` 記錄了每張的 sha256，Asset Gate 會比對。
- 處理後的執行期檔案不放這裡，而是由 `scripts/phase04c/texture_process.py` 輸出到 `public/assets/phase04/textures/<asset-id>/`。
- 新圖片放入 `incoming/` 時，請一併記錄當時的完整提示詞、日期，以及是否上傳任何參考圖。provenance 的 `generation` 欄位會用到，缺少時只能標 missing。
- 稽核與交付：`docs/phase-04c-asset-audit.md`、`docs/phase-04c-asset-handoff.md`。
