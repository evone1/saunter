# Phase 04B-1：資料來源更新與方向修正

更新日期：2026-12-16。證據標記：【官方】官方文件確認、【實測】實際查詢確認、【推估】技術推估、【未驗證】尚未驗證。

## 1. Mapillary（修正 Phase 04A 紀錄）
- 使用者以 Mapillary 網頁目視：小琉球**只有極少數綠色影像序列**，判斷不足以支援全島街景重建。【使用者目視確認】
- 尚未以 API 完整驗證：沒有 Token，`graph.mapillary.com` 回應 error 190。【實測】
- 狀態記為「**目視覆蓋極低，API 未驗證**」，**不是**「沒有資料」。
- 本階段不再要求申請 Token。`experiments/phase04a/coverage/query-coverage.mjs` 保留選用的 `MAPILLARY_TOKEN` 參數，日後若要驗證可直接使用。

## 2. 沿用的 Phase 04A 結果（不重查）
| 來源 | 小琉球覆蓋 | 證據 |
| --- | --- | --- |
| KartaView | 6 個區域 × 4 種半徑皆為 0 | 【實測】2026-12-16 |
| Panoramax | 0 | 【實測】 |
| OpenAerialMap | 0 | 【實測】 |
| Wikimedia Commons | 零星單張，沒有城隍廟本身 | 【實測】 |
| NLSC 正射影像 WMTS | 有覆蓋，約 0.25–0.3 m；網站內容的授權宣告未點名此圖層 | 【實測】＋【官方】 |
| NLSC 三維建物 | 見 `phase-04b-nlsc-3d-building-audit.md`：小琉球覆蓋未確認、授權不適合衍生公開 | 【官方】＋【未驗證】 |
| Google Street View／Maps | 不使用（規則） | — |

## 3. 主線策略（修正後）
**真實 GIS ＋ 可取得的三維地理資料 ＋ AI 輔助語意程序建模 ＋ 模組化美術資產 ＋ 選用的合法影像校正。**

- 街景影像降為**選用的校正資料**，不再是世界生成的前提。
- 位置、足印、道路、POI、碰撞永遠以 GIS 為準（產線 A）。
- 外觀依 RegionProfile（地區建築語彙）＋ StyleProfile（統一的手繪畫風）程序生成（產線 B）。缺少資料時使用區域推估，並逐欄標示 `regional-template` 或 `data-inferred`。
- 有合法照片時，只用來把個別欄位升級為 `photo-checked`，不是必要條件。
