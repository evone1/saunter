# Phase 04F 白沙港埠全區實驗版

狀態為人工驗收候選。codex/phase04f-tile11-runtime 基於 ab9a152，以一般 merge 納入 b99f81a（包含 e0a0cbb）。未合併到 develop、main，未寫入 Claude、Copilot 或 cape01 工作樹。執行期最新版 95be956。正式預設不變。

## 檢視與回退

- [對照頁與 82 個單元選單](http://127.0.0.1:5184/artifacts/phase04f-t11-runtime/compare.html)
- [全區城隍廟](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=chenghuang-temple) · [碼頭](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=ferry-pier)
- [舊 V2](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=v2&visit=temple) · [無旗標](http://127.0.0.1:5184/)
- 進入小琉球 → 白沙港埠 → 第三人稱探索。visit 指定實驗出生點，找不到安全位置則使用原場景起點。移除 phase04f 與 visit 並重載即可關閉。完整回退可另開 ab9a152 工作樹。

在獨立工作樹安裝 npm ci，保留本機授權 VRM，不提交 VRM。新環境或模型更新時須執行 node scripts/pack-tile11.mjs。產物在 .data/tile11，不進 Git；缺 catalog 則保留 V2。測試站用隔離資料庫，原站照片及帳號不會自動顯示。兩個 PowerShell 視窗各執行一段。

```powershell
cd C:\dev\saunter-worktrees\codex-04f
$env:HOST='127.0.0.1'
$env:PORT='5194'
$env:SAUNTER_DATA_DIR="$PWD/.data/f04"
node server/index.mjs
```

```powershell
cd C:\dev\saunter-worktrees\codex-04f
node scripts/pack-tile11.mjs
$env:SAUNTER_API_PROXY='http://127.0.0.1:5194'
npm run dev -- --host 127.0.0.1 --port 5184 --strictPort
```

## 契約與場景

- 82 個單元、88 個 POI。2 個原 V2 已初審，80 個新增單元維持 review。全區 A 5、B 3、C 74。C 級外觀為暫代，店家身分、營業狀態、樓層、構件與招牌不可據此認定。證據、原始圖資與作者紀錄維持原檔，見 [清單](phase-04f-3-tile11-inventory.md)。
- K7 從逐單元 unit.json 和 build.json 取得 frame、bearing、originInFrame、boundsM、模型雜湊與證據等級。公尺原比例，北向對應 Three.js −Z。替換其中一處時按交付規範更新該單元兩層 GLB、資產紀錄與建置報告，驗證、重建快取並重載。不會改寫原創作者檔案。
- K8 新增 80 個單元以 125 m SceneChunk 格網分成 25 個擁有區。採附加管理器與既有 streamer 同步更新，模型距離依包圍尺寸扣除半徑，前進方向提高優先權。A/B 90 m、C 50 m 近景、退出加 10 m，LOD1 進出 155/180 m。更遠或俯瞰採低成本量體，未保留所有遠景細節。每次最多 3 個待處理工作、每幀一次完整替換。舊版花瓶岩、靈山寺仍跟隨整幅生命週期。單元模型失敗保留前一層或量體，15 秒後可重試。
- K9 只把重複嵌圖抽到雜湊 URL，重新排列 bufferView，不改頂點、索引或圖片內容。以共享 promise 和引用計數管理貼圖，失效工作不可掛回已卸載場景。合批只在單一擁有區內依相同貼圖及相容狀態進行，替換前解除合批。
- K10 保留 POI ID、原始資料及發現條件，僅提供實驗版標記和可步行接近點。原 V2 採已驗證岸邊及寺埕。新增 45 筆建物從舊量體及 detail 移除，保留原 footprint 碰撞；另 36 單元不需覆寫，含候船棚及船。候船棚保留柱與椅碰撞，船位為推估，玩家仍受水域阻擋。無足印建物代理跟隨模型輪廓。
- 依門前局部加密和鋪面權重改善銜接，沿用既有道路及水域。四座新廟台階接地按作者建造器尺寸近似，原 GIS 封閉牆仍阻擋。航廈採內縮基座，未外推抬高碼頭。接地、前庭和碰撞代理屬執行期推估，沒有改測量資料。

## 實景檢視及差異

原版 e1e73fb 的 qa-base、合批 083f9bc 的 final-tour，以及 95be956 的 terminal 兩處更新，固定 9 個相機的座標、四元數和 48° FOV。不同時間渲染，水面、光影、背景載入和移動狀態未逐像素鎖定。相簿與 API 使用獨立測試資料。

- [城隍廟之前](../artifacts/phase04f-t11-runtime/qa-base/chenghuang-temple.jpg) → [之後](../artifacts/phase04f-t11-runtime/final-tour/chenghuang-temple.jpg)
- [碼頭之前](../artifacts/phase04f-t11-runtime/qa-base/ferry-pier.jpg) → [之後](../artifacts/phase04f-t11-runtime/terminal/ferry-pier.jpg)
- [藍鯨號之前](../artifacts/phase04f-t11-runtime/qa-base/blue-whale-boat.jpg) → [之後](../artifacts/phase04f-t11-runtime/final-tour/blue-whale-boat.jpg)
- 城隍廟、池隆宮、福泉宮前方可見新鋪面及階梯。航廈前、民宅與斜坡邊仍有草帶和較硬的銜接，水仙宮及部分窄街的視角有鄰棟遮擋，遠景量體較簡化。沒有針對 個別店家人工驗收。
- [平面風險清單](../artifacts/phase04f-t11-runtime/final-tour/bounds.json) 23 筆，採 footprint 或外框和道路寬度投影。含城隍廟不規則後殿外框與鄰屋、候船棚上方跨步道、池隆宮與福泉宮階梯及簷、住宅共壁和既有 GIS 道寬交疊。外框相交無法證明實際三角面相穿。未任意平移 GIS 建物或刪除鄰棟，也未對所有遮擋、共壁及進深逐面驗收。模型範圍頂點相對取樣地形檢查不能排除局部穿模。
## 網路、串流及生命週期

1. 原始 160 個新增 GLB 31,457,420 bytes，其中內嵌圖片 18,872,267 bytes。開發快取為 12,587,120 bytes GLB + 13 張圖片 2,348,977 bytes，合計 14,936,097 bytes，不含約 35 KB catalog，相較原始減少 52.5%。來源的 LOD0 與 LOD1 模型面數保留。
2. 95be956 航廈冷頁進入圖幅後透過 Resource Timing 觀察。新增單元初始 19 請求、1,271,332 bytes transfer，11 個模型、7 張貼圖、1 catalog。原 V2 仍另需約 14.58 MB。數字不含開頁前請求，開發站及本機網路可能影響統計。約 7.28 秒到載入標記及角色存在，沒有當作按鍵後首次位移。
3. [083f9bc 全量巡檢](../artifacts/phase04f-t11-runtime/coverage/audit.json) 關閉 HTTP 快取、跨區反覆轉換，共 554 個新增資源請求、44,829,636 bytes transfer。80 個單元全部至少曾掛入一次 LOD0，32 個穩定狀態，增加的模型每格觀察峰值 8 批，量測不含既有地景、街區或共駐 V2，不能推論整個 SceneChunk 已通過預算。新增模型工作同時最多 3 件。合批峰值 15.7 ms，超過移動 4 / 靜止 8 ms，承認未達標。新舊串流各有預算，未驗證兩者合計上限。final-tour 採用最近 160 筆載入歷程導致早期巡檢被漏計，保留該輪，不用作全量覆蓋證據。coverage 另用單調 seen 集合核對。
4. [083f9bc 資源循環](../artifacts/phase04f-t11-runtime/final-memory/audit.json) 啟用快取後跨區及俯瞰 16 輪，整段新增請求 757 次，transfer 1,492,732 bytes，encodedBodySize 合計 76,220,289 bytes，路線與上一輪不同。最後一次俯瞰已載入與卸載各 416 次、取消 22 次，未觀察到載入失敗，每輪俯瞰新增 GLB 共駐及貼圖池歸零；低模量體和舊 V2 仍留在場景。每次採樣前明確觸發兩次 GC。俯瞰初次 51.4、末次 53.0 MiB JS heap，貼圖 147、program 61，geometry 208–346，最後退出 28 geometry、59 texture、18 program。進出 16 次為區塊與俯瞰切換，未進行 16 次完整冷開頁。尚未證明長期無洩漏。此輪未包含後續航廈基座修正。
5. [95be956 航廈和候船棚](../artifacts/phase04f-t11-runtime/terminal/audit.json) 重測新增基座和碰撞，退出後 23 geometry、59 texture、17 program。不得將不同停留點或版本的餘量直接解讀成洩漏。

## 功能回歸與失敗紀錄

- [原碰撞比較與成因](../artifacts/phase04f-t11-runtime/collision-delta.json) 保留嚴格比對失敗。最初三筆差異，#369 航廈外地面 0.795→3.961 m 已修正。最終礁岸 737/737、港區 838/840 與舊基準相同。#324、#329 由可走變為 BUILDING_COLLISION，離候船棚柱中心 0.317、0.407 m，在柱半徑 0.13 + 角色 0.32 m 內，兩點高度均不變。未將既有探點或門檻改寫。是否接受新碰撞由使用者判定。
- [11 幅回歸](../artifacts/phase04f-t11-runtime/fixed/regression-stream/browser-qa.json) 13 次轉場，VRM 和俯瞰／步行均有，海面 42/42 接縫、海洋釋放錯誤清單空。舊腳本合併判定因上述兩處差異回傳失敗。另有 Vue hydration 編譯旗標提示。
- [旅行冊](../artifacts/phase04f-t11-runtime/qa/journal.json) 初輪遇開發頁重載超時，隔離重跑後收藏、造訪、筆記、旅程、道路進度重載一致。照片 API 52/52（臨時資料庫），未人工上傳個人照片。原始 catalog、帳號與相簿功能未改。
- inventory --check、check-units 80 筆、160 筆新增資產及 6 筆 V2 授權紀錄均零阻擋。既有 83 筆資產通過。Asset Gate 92/92、override 12/12、SceneChunk 78/78、streamer、LOD、scene:check 通過。正式 npm run build 通過，有 chunk 大小警告，未查到實驗模型載入字串。vue-tsc --noEmit -p scripts/phase04a/tsconfig.json 仍有原 9 筆錯誤，非全數通過。


## 有背景負載的實走診斷

95be956，Chrome headless，Radeon 880M / ANGLE D3D11，1440×900，Balanced，鍵盤 W 自動往返，三條路線輪流各跑三次，每段至少 60 秒。場景完成載入且串流初步穩定後採樣。路線用道路 ID 區分；前兩段無道路名稱。此為局部往返，非整條街完整通行。每次載入網路及前後 GPU 資源數見 [逐輪結果](../artifacts/phase04f-t11-runtime/perf-loaded/audit.json)；逐幀依序為 dt、x、y、z、動畫、calls、三角面。1% Low 由最慢 1% 幀時間平均換算。沒有與建置並行，但開測前仍有其他 Chrome GPU 程序、SwiftShader 及 Node 活動，沒有停止來源不明的程序。不可當成無干擾正式成績或推論程式碼造成的增減。

|輪|道路|平均 FPS|1% Low|平均 ms|P95|P99|最大 ms|平均 calls|平均三角面|行走幀/總幀|
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|1|[232294168-11](../artifacts/phase04f-t11-runtime/perf-loaded/232294168-11-0.json)|75.47|27.87|13.25|24.20|29.80|69.90|146.01|433281.53|4529/4529|
|1|[232294171-5](../artifacts/phase04f-t11-runtime/perf-loaded/232294171-5-0.json)|111.34|50.24|8.98|13.40|17.20|45.00|72.92|377055.06|6681/6681|
|1|[232300657-0](../artifacts/phase04f-t11-runtime/perf-loaded/232300657-0-0.json)|81.63|47.74|12.25|15.60|18.30|43.60|94.18|387683.25|4898/4898|
|2|[232294168-11](../artifacts/phase04f-t11-runtime/perf-loaded/232294168-11-1.json)|71.04|31.68|14.08|17.50|20.80|213.50|148.49|437023.80|4263/4263|
|2|[232294171-5](../artifacts/phase04f-t11-runtime/perf-loaded/232294171-5-1.json)|86.07|56.69|11.62|14.80|16.60|22.90|75.42|382272.34|5164/5164|
|2|[232300657-0](../artifacts/phase04f-t11-runtime/perf-loaded/232300657-0-1.json)|85.92|51.73|11.64|14.80|17.10|67.80|93.70|386564.72|5156/5156|
|3|[232294168-11](../artifacts/phase04f-t11-runtime/perf-loaded/232294168-11-2.json)|76.77|42.68|13.03|16.70|19.50|61.40|147.22|434626.49|4606/4606|
|3|[232294171-5](../artifacts/phase04f-t11-runtime/perf-loaded/232294171-5-2.json)|87.64|56.07|11.41|14.60|16.50|26.30|75.42|381920.93|5259/5259|
|3|[232300657-0](../artifacts/phase04f-t11-runtime/perf-loaded/232300657-0-2.json)|77.47|40.31|12.91|16.70|21.20|40.30|95.09|389319.32|4649/4649|

共 45,205 幀。港邊路線 232294168:11 第一輪 1% Low 27.87，低於 30，第二輪有 213.5 ms 長幀；無單幀追蹤可以把長幀歸因於特定模型。整輪新增模型合批最高 9.4 ms，舊串流最長切片 10.8 ms，移動切片最高 2 ms。無法宣稱已符合完整效能標準。走訪計時不代表全圖幅每條道路均經人工通行驗證。

## 重現與待驗收

使用專屬 Chrome 9254（勿指向日常使用者設定檔）及前述 5184/5194。標籤不可重用。資料夾位於 artifacts/phase04f-t11-runtime。舊回歸透過 scripts/phase04c/regress-f.mjs 的獨立副本，將 out 分別改為 qa/ 與 fixed/，在查詢串附加 &phase04f=tile11，保留原斷言。舊回歸的非零退出紀錄見 tests.txt。checks.txt 的型別檢查沿用 scripts/phase04a/tsconfig.json。

```powershell
$env:SAUNTER_CDP_PORT='9254'
$env:SAUNTER_DEV_URL='http://127.0.0.1:5184/'
node scripts/check-tile11.mjs new-base base
node scripts/check-tile11.mjs new-tour tour
node scripts/audit-tile11.mjs new-tour
node scripts/check-tile11.mjs new-memory memory
node scripts/check-tile11.mjs new-bench bench
node scripts/review-tile11.mjs new-review
node scripts/audit-tile11-collision.mjs
```

檢視頁已在 Chrome 確認 9 組圖片均可解碼、82 個起點 URL 不重複，另以航廈測試阻擋 LOD0、保留量體和解除阻擋後自動恢復。這不代表所有 82 個連結都由使用者逐一試走。待確認候船棚兩柱碰撞、道路相交清單、基座與側牆、手繪風格及 C 級替代品。未批准合併，停止於人工驗收。
