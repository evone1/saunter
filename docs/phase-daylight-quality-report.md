# 全域時段品質改善驗收

本報告以 `codex/daylight-integration` `fb21221` 為基準，品質分支為 `codex/daylight-quality`。本輪保留 01 落日海岬、11 白沙港埠、摩托車、導航、自動騎乘與全域時段功能，沒有合併 develop 或 main。

## 已完成

- 修正旅遊筆記儲存後的焦點回復，Escape 可關閉編輯狀態。
- 旅行冊顯示目前訪客或帳號名稱。
- UI QA 改用目前 sessionStorage、筆記預覽按鈕與現行個人設定流程。
- Google Maps 分頁檢查改用目前 CDP 連線，不再固定讀取 9310。
- `@types/three`、`vue-tsc`、Vite、Vue、Sharp 與 Rollup WASM 版本固定並移除工作樹絕對型別路徑。
- 摩托車零件節點使用每個 clone 的弱快取，仍保留全部碰撞探測點，並減少遠距停放車的膠囊距離運算。
- 新增 review 模式。`npm run review` 只在開發伺服器自動套用已驗收旗標，正式 build 不會套用實驗旗標。
- Vite 本機資料路徑只允許已列出的模型與圖資，不會把 `.data`、資料庫或帳號檔案當成靜態檔案提供。

## 測試結果

| 項目 | 結果 |
|---|---|
| `vue-tsc` | 0 筆錯誤 |
| Vite build | 通過 |
| scene catalog check | 通過 |
| Asset Gate、Region、Override、Chunk、Streamer、LOD | 通過 |
| 導航圖與 05B 測試 | 通過 |
| 照片 API、production photo tests | 通過，production 6/6 |
| npm audit | 0 vulnerabilities |
| UI refinement | 21/22，唯一失敗為 `poi-switch-walk-mode` 的舊定位腳本未找到兩個可點標記 |
| 日照單元測試 | 通過 |
| 自動騎乘 | 城隍廟與澎坊路線抵達，碰撞結果與基準一致 |

UI 失敗不是場景碰撞或 POI 開啟失敗。測試已進入 walk 模式，當次相機旋轉後沒有找到兩個可點選 marker，需在後續改成以固定合法 POI 座標或明確機位驗證，不能把它標成全數通過。

## 效能與資源

565 組相同 `canPass` 位置與方向在優化前後結果完全一致。九次距離查詢由約 68 ms 降至約 57 ms。未調整碰撞半徑，也保留中心與四個周邊探測點。

四次完整進出後，Geometry 21、Texture 59、Shader Program 16，場景群組、摩托車與導航引用均移除。強制 GC 後 JS heap 約由 27.48 MiB 增至 29.69 MiB，屬仍需追蹤的有界增長，不能宣稱已排除所有記憶體問題。

本輪自動騎乘診斷平均約 52.6 FPS，仍未達原本第三人稱平均 60 FPS 目標。未以降低畫質、縮小碰撞或提高預算宣稱通過。

## 資產發布限制

本機完整場景需要受限制的 `traveler.vrm`，其 metadata 禁止再散布。摩托車 provenance 標示為使用者提供、僅限本機實驗。80 個 Phase 04F 單元目前仍是 `review`，不是全部 `accepted`。因此 release asset gate 仍然阻擋公開部署。production test 的 404 檢查確認容器不會帶出 VRM，但本機 dist 仍會因本機副本存在而看得到。

## 統一測試網址與啟動

```text
http://127.0.0.1:5188/?visit=harbour-terminal&time=15:00
```

```powershell
$env:PORT='5296'
$env:SAUNTER_DATA_DIR='.data/daylight-test'
npm start

$env:SAUNTER_API_PROXY='http://127.0.0.1:5296'
npm run review
```

`1` 至 `4` 切換日出、午後、日落前及日落，`0` 回到現在。加上 `review=off` 可停用 review 預設旗標。

完整產物位於 `artifacts/daylight-quality/`，包括靜態檢查、UI、騎乘、記憶體及資產發布檢查。歷史失敗資料沒有覆蓋。

## develop 合併方案

建議先人工確認福安宮背光、手機時段面板、白沙港埠自動騎乘，以及 UI 唯一失敗的定位測試。確認後以一般 merge 合併 `codex/daylight-quality`，保留 `fb21221`、`4e92231`、`7e222dd`、`368dd37` 歷史。合併前仍需決定受限 VRM、未接受 Phase 04F 單元及 FPS/heap 技術債是否維持實驗旗標。
