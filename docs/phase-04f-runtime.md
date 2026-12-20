# 04F-3 白沙港埠 V2 執行期實驗

待人工驗收。分支 codex/phase04f-runtime 從 Claude 8b9a579 建立，採 revision 2。沒有合併 develop 或 main。實作位於 src/scene/landmarks04f.ts、islandScene.ts、structure.ts 與 src/components/SceneCanvas.vue。原始資產、GIS、DEM、POI、帳號和相簿資料皆未改動。

## 操作

在 codex-04f 工作樹執行 npm ci，使用既有授權的本機 traveler.vrm，該檔不進 Git。兩個 PowerShell 視窗分別執行下列命令。本輪使用隔離資料目錄，原站帳號和照片不會出現在這套測試資料庫。

```powershell
$env:HOST='127.0.0.1'
$env:PORT='5194'
$env:SAUNTER_DATA_DIR="$PWD/.data/f04"
node server/index.mjs
```

```powershell
$env:SAUNTER_API_PROXY='http://127.0.0.1:5194'
npm run dev -- --host 127.0.0.1 --port 5184 --strictPort
```

[靈山寺](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=v2&visit=temple) · [花瓶岩](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=v2&visit=rock) · [原串流](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on) · [預設](http://127.0.0.1:5184/)

進入小琉球，選白沙港埠，再選第三人稱探索。WASD 移動。visit 控制進入圖幅的出生位置。移除 phase04f 和 visit 後重新載入就會回退。其他圖幅不啟動地標。正式 Build 不含地標載入模組。

## 契約和範圍

- 花瓶岩不需足印，沿用定位點 [220.526,1067.553] 及標高 -0.95 m。靈山寺沿用寺院座標框及 build-lingshan 各自原點。未重製或減面。
- 三筆 701953139、701953140、701953141 從量體與詳細串流清單同步移除，原始建築碰撞保留。前殿供桌、欄杆、側階及塔採局部代理，未逐件建立雕飾碰撞。廟埕依 1211295553 鋪面，4 m 平鋪。局部細分地形，按提案整地，階梯走線只削低。平台高度沿用模型推估。入口及兩段側階間新增的踏步為 regional-inference，非測量資料。植栽候選點按 clearance 排除。
- V2 隨圖幅生命週期一次載入四組雙 LOD 和鋪面，共用同一套擺放與碰撞。原有街區依 SceneChunk 串流。地標本身不逐區卸載，會增加首次載入和常駐成本。花瓶岩 90 m、寺院 120 m，退出近景有 8% 遲滯，俯瞰強制 LOD1。失敗時整組回退。維持 Claude 的 LOD1 面數例外待決。
- 5378a33 的 run-base、run-failure 分別驗證不帶旗標與攔截主殿 LOD1，三筆建築均保留。之前試走發現中央欄杆可穿越與側階端點高差，分別於 5378a33、0fc94d0 修正。較早紀錄保留在本機，同名結果禁止覆蓋。

## 畫面與短程實測

[寺埕第三人稱](../artifacts/phase04f-runtime/v2-temple/arrival.jpg) · [階頂](../artifacts/phase04f-runtime/v2-temple/walk-0.jpg) · [繞行](../artifacts/phase04f-runtime/v2-temple/walk-1.jpg) · [側階](../artifacts/phase04f-runtime/v2-temple/walk-2.jpg) · [上院](../artifacts/phase04f-runtime/v2-temple/walk-4.jpg) · [鳥瞰](../artifacts/phase04f-runtime/v2-temple/temple-air.jpg) · [花瓶岩第三人稱](../artifacts/phase04f-runtime/v2-rock/arrival.jpg) · [岩面](../artifacts/phase04f-runtime/v2-rock/near-rock.jpg)

0fc94d0，Radeon 880M ANGLE D3D11，1440×900，Balanced。用 CDP 分段定位後送出 W 鍵，含被阻擋後靜止的幀。每段 4.2–18 秒。1% Low 為最慢 1% 幀平均耗時換算。以下為完整場景，批次和三角面取平均。

|路線|FPS|1% Low|平均/P95/P99/峰值 ms|calls|三角面|高度 m|
|---|---:|---:|---|---:|---:|---|
|正階至欄杆|116.16|62.67|8.61/10.9/13.6/17.8|108|421629|3.65→8.10|
|正階側通道|117.04|66.86|8.54/10.8/13.3/17.2|109|421500|3.65→8.10|
|下段|110.54|47.65|9.05/13.6/18.6/27.2|115|421628|7.70→19.20|
|銜接|105.39|46.08|9.49/15.5/19.4/28|151|425898|19.20→21.17|
|上段|109.57|45.99|9.13/14/18.8/26.1|119|424273|21.17→26.60|
|岸邊|120.05|72.46|8.33/10/12.3/17.3|40|334494|3.76→4.04|

兩處銜接各 81 點，無阻擋，最大相鄰高度差 0.178 m。各分段分別起步，未驗證一次連續從岸邊走到上院。側階接坡、草坡邊界、岸邊 POI 標籤遮擋與遠景切換仍請人工檢視。

初始串流寺院 3 區、岸邊 2 區，失敗均為 0。最長建立切片分別 12.7、15.9 ms，尚有峰值風險。退場兩次各驗到 35 geometry、35 material、39 texture 的 dispose 事件數與持有數一致，renderer 留存分別 20/59、18/59 geometry/texture。未做長期 heap 定性、獨立 GPU 計時或正式三輪 60 秒效能驗收。

## 回歸及重現

- [瀏覽器](../artifacts/phase04f-runtime/qa/regression-stream/browser-qa.json) 11 圖幅、13 轉場、VRM、俯瞰、第三人稱及海洋資源通過，保留 Vue hydration 編譯旗標警告。737+840 碰撞探點零差異，42/42 接縫一致。[旅行冊](../artifacts/phase04f-runtime/qa/journal.json) 收藏、造訪、筆記、行程、道路紀錄重載一致。照片後端 52/52，未人工上傳個人照片。
- Asset Gate 92/92，04F 六筆及原資產 83 筆均零阻擋。分類 221 POI，覆寫 12 項、SceneChunk 78 項、streamer、LOD 及 scene:check 通過。
- 9018167 修正 TypeScript 參數展開與正式打包隔離，開發模式接地計算等價。npm run build 通過，有大型 chunk 警告。npx --offline vue-tsc --noEmit -p scripts/phase04a/tsconfig.json 仍報既有 9 筆錯誤，未通過。
- [寺院逐幀](../artifacts/phase04f-runtime/v2-temple/audit.json) 和 [岸邊逐幀](../artifacts/phase04f-runtime/v2-rock/audit.json) 由 scripts/check-phase04f.mjs 產生。使用獨立 CDP 9254 設 SAUNTER_CDP_PORT=9254，依序執行 node scripts/check-phase04f.mjs 新標籤 temple 或 rock。node scripts/summarize-phase04f.mjs v2-temple v2-rock 重算上表。舊版回歸使用 scripts/phase04c/regress-f.mjs 的隔離副本，替換輸出目錄並附加 phase04f=v2。
- 9018167 另跑花瓶岩 smoke，實走、俯瞰及釋放檢查成功，未併入前述樣本。
