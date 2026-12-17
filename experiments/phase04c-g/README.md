# experiments/phase04c-g

Phase 04C-G 構件 LOD 原型。**實驗用，不進入 build，不發佈到 `public/`，不修改建造器或串流程式。**

- `variants.ts`：在實驗執行時包裝 `Kit.prototype.add`，把真實建造器的輸出轉成 V0–V6 七種做法。
- `bench-build.mjs`：Node 端量測三角形、頂點、批次、貼圖、頂點資料與建立時間（最重分區；`--all` 為全島）。
- `bench/`：dev-only 預覽頁，產生視覺比較、片段數與覆蓋率。
- `bench-capture.mjs`：透過 Chrome CDP 擷取單幀。原始截圖寫到暫存資料夾，不提交。
- `bench_sheet.py`：產生比較圖。

鐵件 trim sheet 與有框窗戶圖集是在預覽頁當場繪製的**合成測試圖**，不會寫入檔案。

報告見 `docs/phase-04c-g-cost-validation.md`。
