# Phase 04C-F 串流與首次探索

## 2026-12-16｜契約確認與執行期

- 基準 b7ccffb。f7680b8 在 HANDOFF 確認 04C-B，登記共用模組鎖。Claude 的契約、匯出器、測試、配方與原始 GIS 均未改動。執行 export-chunks.mjs --publish，11 個索引與 data-src 一致。契約與 TypeScript 策略各 78/78。
- 新增 src/scene/streaming，包含分區排程、量體、快取、建築產生器、Worker。建築歸屬沿用完整足印面積質心，跨格鄰牆查詢仍用整格。先整格建立碰撞、門檻、地形、道路及量體。每格共用圖幅 Kit 材質，幾何資料用 transferable 傳回；切換時同步隱藏量體，離開範圍先還原量體再延遲釋放。
- 開發模式 phase04b=tile&phase04c-stream=on，另加 phase04e=on 才開白沙港全格手繪。索引缺失回一次建立。chunk-failure=on 僅供故障測試。關閉用 phase04c-stream=off，移除參數回正式版。04B pilot 與 04C-E 原型仍獨立。
- 首輪 CPU 側錄見 artifacts/phase04c/04c-f/profile-*.json，熱點有紋理上傳、岸距查詢、地表裁切、角色蒙皮。將地表視覺網格和細部上色分幀延後，整格碰撞保持同步。地表邊界用完整含洞線段索引，只有整個包圍圓在陸地內才略過土地裁切。
- 測試使用 5183 和 9253，SAUNTER_DEV_URL=http://127.0.0.1:5183/、SAUNTER_CDP_PORT=9253。node scripts/phase04c/benchmark-f.mjs 按輪、設定與測項即時落盤，完成標記 complete=true 的檔不重跑。probe-* 為短測，不進入驗收。正式建置通過，vue-tsc 暫為 11 項。尚待三輪量測、快速取消與卸載、跨圖幅、碰撞、UI、最終結論。
## 2026-12-16｜跨幅相依修正

- 在 1ba65c6 完成三輪九組的 perf、白沙港 52 區覆蓋、故障注入與正式版回歸。比較 04B 整格與串流冷載 17.19 → 9.99 秒，P99 與長幀未過。初次跨幅測試發現兩幅退回一次建立，保留 lifecycle-before-fragments.json 和 resources-before-fragments.json。
- src/scene/streaming/buildings.ts、islandScene.ts 新增只讀執行期篩選，與 buildStructure 對 <0.05 m² 碎片的規則相同，白沙港不經篩選。reefShelf.ts 僅補裁切型別。相同 vue-tsc 基準 14，現在 9。npm run build 通過。原索引與來源未改。
- 重跑 lifecycle-f、regress-f stream。UI 初次 26/27，轉場時搜尋輸入未送達，留檔 ui-before-wait.json，下一步重測 UI、確認卸載及更新驗收結論。

## 2026-12-16｜同步重試契約

- 825068c 已修正兩張圖幅，回歸 11/11 實際啟用串流。2dadd6c 整合 cfea16f，policy.ts、streamer.ts 的 retryDelayS 改用第 1 次失敗起算，重試間隔維持 1 秒、4 秒，第 3 次放棄。手繪街區正常路徑未改排程。
- 78/78 契約及 TS 策略、27/27 地區、66/66 Gate、32 筆零阻擋。故障注入 7 區共 21 次失敗，保留量體。scene:check、build 通過，vue-tsc 9 項。待彙總硬性門檻與釋放鎖定。

## 2026-12-16｜驗收交接

- 95986db，新增 scripts/phase04c 的覆蓋、生命週期、卸載、跨幅、UI、彙總與驗收腳本，見 [報告](phase-04c-f-report.md) 及 artifacts/phase04c/04c-f。UI 27/27、碰撞 1577 筆無差異、5 次快速取消通過，三輪實走數據保留在 perf。
- audit-f.mjs 回傳 1。冷載 9.99 秒、行走 P99 38.9 ms、1% Low 20.24 FPS、單切片 21.7 ms、退出後未回冷基準。未合併功能。續作前重新登記共用檔鎖，先追蹤生活地表、首幀、GC、長幀與資源保留，再重新量測新版本。不要覆寫本輪樣本。

## 2026-12-17｜F1 中斷點
- 8f101df，鎖 15cbc23 仍有效。trace-f.mjs 的 baseline、optimized 保存在 artifacts/phase04c/04c-f-next，首次位移 9024.5／7927.9 ms，單次帶追蹤，非正式樣本。geography、structure、islandScene、materials、portQuay、vrmTraveler 加入分段量測、查詢優化與平行載入。
- 已讀 0c05e7e 的 C1–C3、G、G2。下一步整合遠端後追蹤長幀及切片，驗證資源與實走。不更動資料契約。

## 2026-12-17｜F2
- 83f7024 已整合 0c05e7e。街樹計算使用最寬半路幅作排除下界，串流的角色使用既有足印及道路索引，拜訪維持原本 2.5 m 判定。SceneCanvas 將材質編譯與上傳分幀並記錄同步呼叫；streamer 統計納入 prepare 耗時。相鄰地形分幅、工作輸入及幾何切片。移除手繪配方重複請求、並行載入材質，手繪圖片先 decode。
- 04c-f-next/slices.json 中間版追蹤首次移動 7.40 s，單次 texSubImage2D 150.5 ms。含 profiler 成本。實跑使用 walk-next-f.mjs，輸出保留在 04c-f-next/perf，完成項目自動跳過。未移除細節或變更可視距離。

## 2026-12-17｜F3 同頁卸載
- 96a3309。retained-f.mjs 同頁完整暖機一趟加十五趟，逐次兩次要求 GC。retained.json 退出均 21 geometries、59 textures、16 programs，弱引用追蹤的舊 root、generation、registry、mesh、material、geometry、buffer、BVH 全數回收。頁面 Worker 計數 4 不增加，尚待分類。heap 24.53 → 28.11 MiB，上升趨緩，不能保證完全無洩漏。
- 容量為單一圖幅的 kit，取消時中止工作，場景切換清除舊 User Timing 量測。正式實走進行中，下一步快速切換和分區實測。scene:check、Build、83/83 Gate、39 筆零阻擋、78/78 策略、27/27 Region、12/12 Override、verify-e、快取單測通過，vue-tsc 仍 9。

## 2026-12-17｜F1/F2 三輪實走

- 96a3309 實作，c8e6228 增加測試。walk-next-f.mjs 三輪交錯共 15 個 60 秒樣本，白沙／厚石冷暖各三輪。資料在 04c-f-next/perf，analysis-next-f.mjs 重建彙總與圖。樣本均有效，無重複表示。
- 白沙港冷載 7746.73 ms、暖載 6810.17 ms，行走 75.28 FPS、P99 36.2 ms、1% Low 21.67，未過。下一步完成 F3 快速切換、F4 分區掃描及功能回歸，GPU 計時與正式樣本分開。

## 2026-12-17｜F4
- 765813f 後完成 cost-next-f.mjs，analysis-next-f.mjs 匯出 chunk-index.json 與 cost/。309 個有效分區，1 個空格，1919 筆建築，0 失敗，3 區超過 16 批。詳見報告。未套用 Claude 的成本或契約變更。
- 下一步完成瀏覽器回歸及額外 Worker 在途取消、GPU 測試，交接給 Claude。

## 2026-12-17｜F3 與整體驗收
- 63f4af5 之後完成 15 次快速跨幅與 5 次已送出 Worker 工作中止、11 圖幅兩模式、UI、旅行冊、碰撞與 GPU。gpu.json 1297 筆有效、P99 11.29 ms。長幀中一張圖片解碼 39.04 ms。測試與檔案見報告末節，完整輸出 04c-f-next。
- audit-next-f.mjs 回傳 1，保留 Codex 分支，不合併功能。下一步重新鎖定後，針對圖片首次使用記錄材質、分區、解碼與 GPU 上傳，並核對 M1 前後材質等價性。保留原本 04C-B 預算。

## 2026-12-17｜F5
- 接續 d0d2d64，origin/develop d22d843，鎖定 f05afcc。prepare.ts、materials、paint、SceneCanvas 加入 createImageBitmap 解碼上限 3、已下載 blob 回退、最後引用釋放、圖幅選取時預熱同一角色及準備時間量測。僅 Vite 串流旗標生效，f5=off 回退。沒有可用 KTX2 編碼器。
- trace-f.mjs decode 在 04c-f-final 保存 56 筆初始圖片解碼，單次含 profiler 移動 8118.5 ms、分區峰值 8.8 ms，尚待獨立對照與三輪驗收。下一步 G2 圖集和安全切換。

## 2026-12-17｜F6、F7
- 13ae702 之後，cf86753 接入 G2 manifest、來源檢查、Worker mipmap、Kit 與分區動態索引。使用相機至建築平面邊界距離，40 m 內強制原近景，離開至超過 48 m 才切換。f6-trim、f6-geo、f6-metal 各設 off 可停用。04c-f-final/paint.json、paint.jpg、verified-e.json 為 F6 初測。
- f66e7d9 在 SceneCanvas 和 streamer 分批預上傳頂點與索引，f7=off 回退。retained-f 增設 21 輪雙 GC 與四次 Heap Snapshot 分類彙總，不保存原始頁面字串。Build 通過，vue-tsc 9 筆。第一輪白沙港行走建立峰值 66.5 ms，尚未通過。下一步以 F_FINAL=1、F_NEXT=1 續跑 walk-next-f（跳過已完整的樣本），再依序執行資源與跨幅回歸。

## 2026-12-17｜F8 接續與 G3
- 4b988ce 保留 f66e7d9 全部驗收，0476ad6 合入 ff921b6。cbabab4 修改 manifest、verify-e、串流、paint、building、materials、SceneCanvas 及測試，f90b33d 合批。其後只修正 mipUpload.ts 的 TS 類型，補驗厚石與 LOD。
- artifacts/phase04c/04c-f-final/g3 保存新版本 15 筆實走、6 組冷暖、21 次退出、309 區、GPU、Trace、回歸與圖集讀回。詳見 phase-04c-f-report.md 末節。建置通過，既有 9 筆 TS，綜合驗收失敗。不要重跑舊證據。
- 下次先重新登記共用鎖。優先量測角色就緒至首幀 935 ms 與背景植栽 337 ms 長任務，拆分最重區 12.5 ms Buffer 準備，再追查冷退出幾何與 Int32Array 保留鏈。LOD 需協同核對 0.3 遠景覆蓋率及窗格反射。未合併功能。

## 2026-12-17｜04C 最終集中驗收
- 自 c102b0a 接續，develop 4968c6c，協作鎖 3f9b037。c5b3dc6 將地面陰影、電線避障、樹冠與預編譯分批，補 Vue、rAF 與首次提交診斷。183ea61 移動純視覺樹叢規劃，快取上限 64 張、估算 96 MiB、每張上限 16 MiB，僅實驗旗標。close/before 與 plant 含 Trace；cache、small 是不同快取策略。
- close/whole、split 的最重區峰值同為 5.9 ms，分屬性上傳無顯著收益。改用場景級 1×1 目標與共用預上傳材質，reuse 峰值 1.3 ms。未改幾何或細節預算。索引只重寫變動後綴。
- preload.json 的 cancel 測試誤用 home，該列無效，改以實際 world 及在途 VRM 重測，保留原列。F_FINAL=close、F_NEXT=1、5183、9253，結果僅寫入 artifacts/phase04c/04c-f-final/close。尚待最終實走、快照保留路徑及跨幅回歸。舊測不混合。

## 2026-12-18｜集中收尾停止
b1243df 整合材質、門、Worker、SceneCanvas 與 sampler 釋放，30b6f26 固定測試，bff0670 保存 release 證據和光學探針。舊 close 未覆蓋。正式三輪、21 次退出及 11 幅已完成。見 phase-04c-f-report.md 末節。載入、長幀、切片、冷退出基準、LOD 仍未全過。下一步僅待使用者決定技術債，未合併功能。
