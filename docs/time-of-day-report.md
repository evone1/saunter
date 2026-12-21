# 全域時段與 01 落日海岬整合：驗收報告

交付分支 `codex/daylight-integration`。Claude 來源分支 `claude/time-of-day`（worktree `C:\dev\saunter-worktrees\claude-tod`），基準 `codex/phase05cd-navigation` c61f80e，已合併 `codex/cape01`（5803abe）。**未合併 develop／main，待人工驗收。**

## 1. 範圍

| 項目 | 結果 |
|---|---|
| 01 美術 | 合併 codex/cape01 三個 commit（朋友原版）。所有 01 專屬程式仍以 `capeId` 判斷，只影響 01 |
| 手繪重畫 | 獨立在 `claude/cape-handpainted`（fa2eacc），未併入本分支，兩版比較見 §4 |
| 時段 | 11 個圖幅共用：太陽計算、Pinia 狀態、氣象快取、面板、光照 |
| 夜間 | 不做，範圍維持日出到日落 |

## 2. 架構

| 模組 | 內容 |
|---|---|
| `src/scene/time/solar.ts` | NOAA 太陽模型（原 capeSun.ts 的 capeDay），`presets`：日出／午後 15:00／日落前（落日前 24 分）／日落；`lightDirection` 讓投影方向不低於 6° |
| `src/stores/timeOfDay.ts` | Pinia。`selected`（null＝跟隨現在）、`minute`（夾在當日日出–日落）、`select`、`preset`。全程存活，切換圖幅、俯瞰／第三人稱都不重設。`?time=HH:MM` 可固定起始時間，供審查截圖 |
| `src/services/weather.ts` | Open-Meteo 逐時資料。同一天最多每小時請求一次（記憶體＋sessionStorage），進行中的請求共用，失敗記住 5 分鐘，6.5 秒逾時。光照與滑桿不等待它 |
| `src/scene/time/daylight.ts` | 共用光照。太陽高於約 26° 時，所有顏色與強度等於該圖幅原本的美術設定；越低越暖越暗。太陽方向與陰影一律跟隨時間。天空與海面用新的 `daySun` uniform，預設關閉 |
| `src/scene/capeLighting.ts` | 01 專屬調色疊加層：保留朋友的配色、廟附近白天的晴空雲層。改為讀共用時間 |
| `src/components/TimeOfDayPanel.vue` | 原 CapeMap.vue，所有圖幅的場景卡片都有。鍵盤 1–4 對應四個預設時段，0 回到現在 |
| `src/scene/capeSolids.ts` | 01 福安宮足印外物件的碰撞（見 §5） |

共用檔案改動（已在 TASK_BOARD／HANDOFF 登記鎖定）：
- `SceneCanvas.vue`：每幀改呼叫 `daylight(…, timeOfDay.minute)`；0–4 快捷鍵；離開圖幅時重設色調映射為 ACES；`gridBlockReason` 多查 `islandGeneration.blockers`；開發用 `debugGridTools.lighting()`。
- `islandScene.ts`：每個圖幅掛 `daylight`（01 用 capeLighting，其他用 createDaylight）；01 掛 `blockers`。

**與朋友原版的差異**：原版在福安宮附近白天會把太陽方向固定在 (.39,.74,-.55)，讓正面受光。為了符合「所有圖幅的太陽位置及陰影隨時間變化」，這個方向覆寫已移除，配色與雲層保留。結果是 15:00 時廟正面背光、偏暗（比較圖 A-front）。若要恢復，需要使用者決定是否允許 01 例外。

## 3. 驗證

2026-12-21 Codex 接手。以下路徑相對於 [驗收資料夾](../artifacts/time-of-day/)。Claude 來源與 Codex 補測分列，未將不同版本的樣本合併。

|檢查|結果|
|---|---|
|Claude run3/audit.json|11 圖幅，126/126，Console 錯誤 0。涵蓋時段、切圖、模式、天氣失敗。run2 亦有 126 筆，未重跑。最早一次因 11 載入逾時中斷，當次只完成 1 筆。|
|Claude 照片與帳號|23/23。背景工作 bufsqztve.output 與 photos.json 相符，保留 regress/photos-summary.json 的編號、名稱、狀態。|
|Claude UI refinement|17/22，退出碼 0，非全通過。regress/ui-refinement/ui-refinement-qa.json 保留原結果。POI 單頁元素查找失敗，旅程加入與去重成功但 feedback 為 null，筆記腳本未先開啟現行預覽按鈕，載入錯誤頁逾時，個人設定讀取空物件。待更新腳本與人工核對，未假定全部是舊腳本問題。|
|Claude 騎乘與導航|05a-tod2 退出後車隊及群組移除。05cd-tod2 曾有導航重疊，05cd-tod3 四次版面交疊面積均 0、步行偏航重算一次、接管正常。05cd-guide2 抵達，模式錯誤 0。保留早期失敗資料。|
|Codex 補測|regress/journal.json 收藏、造訪、筆記、旅程及道路紀錄重載成功。regress/retry.json 在新頁攔截 1 次圖幅請求後出現兩個返回及重試選項，重試後 ready。不能取代舊套件五筆失敗。|
|自動騎乘與時段|regress/auto-sun。以 check-ride-guide.mjs 對 5186、CDP 9256 測澎坊，啟動自動後依序送 1 至 4，各隔 450 ms。四次均保持 auto，速度 3.8 m/s，顯示 06:34、15:00、16:55、17:19。抵達速度 0，導航線清空，位置最大落差 1.301 m，零 Console 錯誤。|
|手機修正|6a5e786 只調整 760 px 以下展開樣式。regress/layout1 在 390×844、360×800、1440×900 確認圖表在視窗內、不擋提示或返回鍵、滑桿與收合正常。舊圖保留。桌面時段測試沿用原成果。|
|建置|兩個太陽單測、正式 Build、scene:check 11 圖幅通過。Build 仍有大 bundle 提醒。vue-tsc --noEmit -p scripts/phase04a/tsconfig.json 退出 2，與基準相同 9 筆檔案及錯誤碼。|

### 效能邊界

Claude perf.json 收錄 12 次短測，時段版 01 為 70.7–82.9 FPS，11 為 75.1–84 FPS。Codex 的自動試騎於切換後採集 1,142 幀，21.89 秒平均 52.18 FPS、1% Low 24.28、P95 26.5 ms、P99 32.3 ms、最長 56.9 ms。未達平均 60 及低幀 30 目標。不是受控 A/B，不能推論時段造成退步或效能已通過。

## 4. 人工比對

[開啟 50 張圖的本機圖庫](http://127.0.0.1:5186/artifacts/time-of-day/index.html) · [午後](../artifacts/time-of-day/compare-afternoon.jpg) · [日落前](../artifacts/time-of-day/compare-golden.jpg)

compare 有兩版各 6 機位、2 時段。A 使用整合版日照，不等於原分支固定打光。B 仍在 fa2eacc，未覆蓋 A。run3 收錄 01–11 午後、日落前共 22 張。請確認福安宮背光、日落海色、手機同時使用導航時的空間以及上述五項 UI。

## 5. 福安宮碰撞

scripts/phase04a/check-daylight-cape.mjs 比對 5184 的 05CD 與 5186 整合版。regress/collision-5184.json、collision-5186.json 共 13 個相同座標，原本全開放，新增側壇、兩個停車點、亭柱、兩樹及三個欄杆點共 9 個阻擋。亭中央、廟埕、階梯與巷道維持開放。此為局部抽查，不代表整島碰撞普查。

## 6. 啟動與回退

[本機測試站](http://127.0.0.1:5186/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&phase05a=on&phase05c=on&time=15:00)。1 日出、2 午後、3 日落前、4 日落、0 回到現在。非日照時間跟隨現在會顯示午後。重新整理由網址重新初始化，跨圖幅及切模式保留選擇。白沙港埠網址可再加 &visit=harbour-terminal，上車按 R。

在 C:\dev\saunter-worktrees\codex-daylight 開兩個 PowerShell。已安裝套件，使用獨立測試資料夾。伺服器若已在執行不需再啟動。其他機器需另備本機授權 VRM、.data/scooter 與 .data/tile11。

```powershell
$env:PORT='5296'
$env:SAUNTER_DATA_DIR='.data/daylight-test'
npm start
```

```powershell
$env:SAUNTER_API_PROXY='http://127.0.0.1:5296'
npx vite --host 127.0.0.1 --port 5186 --strictPort
```

本次沒有變更帳號及照片後端、導航引擎或原始 GIS。回退可使用既有 codex-04f 工作樹 c61f80e，或從 4d5fc39 建立另一本機目錄查看 01 原版與 05CD 的合併基底。沒有合併 develop 或 main。
