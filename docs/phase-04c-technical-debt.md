# 04C 候選封存與技術債｜2026-12-18

**原始驗收未全過。後續已獲授權以技術債開發基礎整合，見 [PR #1](https://github.com/evone1/saunter/pull/1) 與[整合回歸](phase-04c-integration.md)。** origin/codex/phase04c 停在 [6256dc7](https://github.com/evone1/saunter/tree/6256dc7)，本輪未重跑正式效能樣本。以 SHA 固定版本，不新增會觸發發布的標籤。[完整報告](https://github.com/evone1/saunter/blob/6256dc7/docs/phase-04c-f-report.md)及[證據庫](https://github.com/evone1/saunter/tree/6256dc7/artifacts/phase04c/04c-f-final)分開保留 close 與 release。本機原工作樹保留未納入 Git 的 PNG 和日誌。正式資料來自 30b6f26，證據 bff0670，背景 SwiftShader 的 CPU 差異限制跨版歸因。04D-0 畫面不得補作正式效能樣本。

|項目|既有目標與缺口|需補證據及風險|
|---|---|---|
|首次移動|冷 3–5 s。白沙 5.894，厚石 4.658。白沙超 0.894|模型與材質 2.408 s，VRM 1.279、動畫 0.986 s 有重疊，initial-render 643–848 ms。若拆首幀，需重驗實際鍵盤移動、接地及取消|
|暖載|2–3 s。重開頁白沙 5.522、厚石 4.322。同頁 3.211–3.376。預載命中 4.538 另列|重開頁不沿用場景實例。不能用預載、同頁值代替，跨頁快取涉及容量與失效|
|長幀|原嚴格規格 1% Low ≥45、P99 ≤25 ms、無 >50 ms。港區走跑各一幀 58.2 ms，最低 Low 48.71|獨立 GPU 平均 6.93 ms 不能歸因特定幀，需同幀 CPU/GPU trace 才能定位|
|建立切片|峰值 19.3 ms。舊 audit 判定移動 5、一般 8 ms，均失敗。SceneChunk JSON 實際移動排程 4 ms，維持較嚴值|高水位會跨路線保留。Buffer 準備 3 ms。309 區 Worker ≤212.2 ms，37 區含排隊總耗時 >300 ms，兩者分開|
|LOD|保留 G2 1.5% 與 4.39/4.71% 失敗、0.894 <0.90。直條 L5 偏差 0.0104 >0.01，L6 覆蓋漂移 >0.05，遠景標準差不足，80 m 中景 CV 0.449% 高於近景 0.321%|沿用聯合 A1–A5、B1–B7，補輪廓、開口、跨距離圖樣與 ID 滲色。不能只以色差過關。舊累乘閃動值無效|
|TypeScript|vue-tsc 9 錯，Build 可完成|沿用 scripts/phase04a/tsconfig.json 比對原始錯誤位置和代碼，禁止新增或用抑制指令消音|
|退出|原 lifecycle 初始 15、末次 31，差 16，未過|見下方。現有固定 GC 21 次退出第 5→20 次 27.29→28.62 MiB，有編譯碼增長，仍須保留 native 未決項|

## 有限所有權確認

[跨幅探針](../artifacts/phase04d/probe6256dc7/owners/review.json)在專屬頁攔截 Three.js onGeometryDispose 註冊與 dispose，以 WeakRef、Geometry ID 與最後觀察到的節點路徑比對 renderer.info.memory。不是 heap 的完整強引用圖。頁面關閉即撤銷。每次退出等待 3 秒、CDP GC 後取樣。

|階段|Geometry|對應來源|
|---|---:|---|
|白沙走路開啟後 3.5 秒即返回|15|Traveler controller|
|白沙完整載入、廟區、俯瞰、返回|23|前述 15 + fishing-boat 6 + island-tree-distance 2|
|厚石完整載入再返回|28|再加 coastal-shrub 4、shore-boulder-slab 1|
|非圖幅模式 debugResidency(true) 後|0|解碼閒置池、角色與模型快取清除|

[同幅控制組](../artifacts/phase04d/rc6256dc7/owners/review.json)兩次完整白沙退出均為相同 21 個 ID，含漁船 6。另一次跨幅試探發生外部地圖高程請求錯誤，保留 cross6256dc7 原紀錄，不作合格依據。各變體未重演原 15 次快速切換。此次可重現淨增 13，與舊峰值差 3，不能推論舊樣本其餘物件類型或零洩漏。

SceneCanvas 的 travelerPromise、sceneModels 跨幅存活，landscape.createModelLoader 按 path 共用。場景移除實例時不可提前 dispose 共用幾何。releaseResidency 在無活動角色與島場景時清除快取、深度釋放 VRM 和 renderLists。圖片上限 64 張／96 MiB／單張 16 MiB，未等同模型池上限。若後續授權，應針對原轉場順序記錄每個 cache key、Geometry ID、最後租用者和清除後差集，避免誤釋放。

## 歷史方案（已採方案 1，merge ec2680b）

1. 建議先維持分離。批准後以當日最新 develop 建立暫存整合分支，一般 merge --no-ff 固定 SHA 6256dc7。核對 Claude 素材契約和共享模組鎖，檢查差異，重新跑預設關閉與開啟的 Build、Gate、11 幅、碰撞、資源和 UI 回歸。列出上述例外逐項取得接受，PR 保留 merge commit。若不接受則仍不合併。
2. 另一選項只接收本次文件與 CDP 工具，不帶候選程式。兩個選項均不改 main。預設無 query，測試用 ?phase04b=tile&phase04c-stream=on&phase04e=on，35 棟用 ?phase04b=pilot&phase04e=on。附加 &final-art=off 回舊圖集、&door-v3=off 回幾何門。移除 query 只關實驗路徑，不能撤銷共享快取等底層修改。
3. 若整合後發生回歸，先關實驗旗標，再從 develop 開回退分支，確認 merge 第一父為合併前 develop，git revert -m 1 <merge-sha> 經 PR 回退並重驗預設。不可 reset、覆寫遠端或刪掉原證據。
