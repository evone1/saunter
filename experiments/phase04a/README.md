# experiments/phase04a（Phase 04A 可行性原型，與正式網站隔離）

這裡的程式不被 `src/` 匯入，也不在 Vite 建置範圍內（Vite 只打包 `src/` 匯入鏈與 `public/`）。

| 路徑 | 用途 | 下載量 |
| --- | --- | --- |
| `coverage/query-coverage.mjs` | 查詢 Commons、KartaView、Panoramax、OpenAerialMap、（選用）Mapillary 覆蓋 | 只有 JSON 中繼資料 |
| `depth-probe/run_depth_probe.py` | Depth Anything V2 Small ONNX 在 DirectML／CPU 的推論測試 | 模型 99 MB、圖 0.5 MB |
| `.venv/` | 獨立 Python 環境（onnxruntime-directml 1.24.4、numpy、pillow），約 240 MB | 可整個刪除 |

清除：直接刪除 `experiments/phase04a/.venv` 與 `experiments/phase04a/depth-probe/models`，不影響網站。
Token：`MAPILLARY_TOKEN` 只放環境變數，不寫入任何檔案。
