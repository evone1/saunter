# Phase 05A 白沙港埠自由騎乘

2026-12-20，codex/phase05a-scooter，基於 04F 候選 6c8a7fd。執行期 b7e9186，合批 012c774。僅開發環境、圖幅 11、phase05a=on。待人工驗收，未合併，未切換預設。

## 進入與操作

[客運站起點](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal&phase05a=on) · [關閉車輛](http://127.0.0.1:5184/?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&visit=harbour-terminal)

小琉球 → 白沙港埠 → 第三人稱探索。客運站起點距第一輛車約 1.85 m。若場景正在載入請等候上車提示。使用桌面鍵盤，中文輸入法組字時請先結束組字。

|操作|功能|
|---|---|
|R|2.65 m 內上車，完全停妥後再按下車。兩側無安全空間會拒絕|
|W / S|加速 / 減速，放開滑行減速|
|A / D|轉向，隨速度調整轉向量|
|空白鍵|煞車，回到步行後恢復跳躍|
|X|低速倒車，受相同碰撞限制|
|滑鼠拖曳、滾輪|看四周及調整跟車距離|
|E|沿用原 POI 互動|

車輛停放位置只在當次圖幅生命週期有效，重入重新生成。不含導航箭頭、自動駕駛、跨幅騎乘、手機觸控騎乘或道路違規判定。使用者確認前維持獨立旗標。

## 模型與執行期

- 已讀使用者提供的 ChatGPT Dot README。[模型檢查](../artifacts/phase05a/model-check.json) 兩級 9942 / 2472 面，201600 / 66452 B，+Y 上、+Z 車頭。以車輛 yaw 直接計算移動方向。原點為輪間地面中央，保留 13° 轉向軸及輪轂局部 X 軸。兩版轉向 0.35 rad 時前輪中心移動 8.44 mm，符合解析軸旋轉，後輪不受影響。早期以位移大於 1 cm 判定的假設有誤，已改驗實際旋轉矩陣與非零位移。
- 由座墊、腳踏和把手錨點驅動 VRM 骨盆與四肢雙節 IK。手指握把、衣物穿插及上下車過場仍待美術驗收，目前姿勢直接切換。上車收起步行輸入，鏡頭沿用避障與平滑追蹤。
- [候選操作紀錄](../artifacts/phase05a/candidate/audit.json) 本次有 15 個停放點，含客運站、兩段港區道路、三個既有 OSM 停車場及九個路旁位置。停放點按資料和可通行性推估，不代表真實租車站或劃線車格。部分入口仍為草面。初測因港區出生點附近沒有近景車逾時，已增加客運站安全候選。位置依入口決定，其他入口不保證身旁有車。
- 前後輪取既有場景射線地高，車身依縱坡校正，橫向傾斜隨車速及轉向。每步最多 0.13 m，前中後採樣沿用地形坡度、水域、建物與地標碰撞，另檢查停車車體。近牆測試停在可通行位置，前方點探針沒有回報建築，無法將該次停車歸因於單一牆體。此為近似碰撞，未逐一測試所有狹縫或落差。
- 以既有 125 m SceneChunk 狀態及距離控制車輛群組。近景進入 23 m、離開 29 m，最遠 100 m，遠於 55 m 的 idle 區停用。兩種 GLB 各載入一次，於圖幅內共用，車輛離區移除實例，退出才中止請求並釋放共用幾何與材質。騎乘時保留近景。俯瞰隱藏車群。三個停車場和客運站切換驗證 LOD0 / LOD1 / 移除，切出後 fleet 清除、群組移除，renderer 剩 30 Geometry、59 Texture，未證明長時間無洩漏。
- [合批驗證](../artifacts/phase05a/batch-check.json) 近景按剛體及材質 36 → 30，中景停放模型 30 → 13，原面數不變。轉向、輪轉後同材質頂點最大位置誤差低於 0.000001 m。

## 實際畫面

[出生點](../artifacts/phase05a/candidate/start.jpg) · [騎乘側面](../artifacts/phase05a/candidate/side.jpg) · [正面](../artifacts/phase05a/candidate/front.jpg) · [跟車](../artifacts/phase05a/candidate/ride.jpg) · [下車](../artifacts/phase05a/candidate/off.jpg) · [停車場](../artifacts/phase05a/candidate/parking.jpg)

## 驗收

Radeon 880M / ANGLE D3D11，1440×900，沿用預設 Balanced。客運站局部直線以鍵盤事件前後往返，各一次 60 秒。腳本使用車輛方向投影距離控制 W 與 X，另以 CDP 按鍵測試轉彎、煞車、禁止行進中下車、恢復步行及再上車。跨區巡檢使用除錯定位。兩次皆有其他 Vite、Chrome 與 SwiftShader 背景負載，未中止其他程序。沒有同時建置。

|版本|FPS|1% Low|平均 ms|P95|P99|最大 ms|平均 calls|平均面數|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|[合批前](../artifacts/phase05a/speed/audit.json)|59.37|28.25|16.84|21.5|25.5|110.7|219.91|451903|
|[合批後](../artifacts/phase05a/speed-batch/audit.json)|59.58|25.97|16.78|19.8|24.4|71.4|189.11|451826|

逐幀位於各自 frames.json，欄位依序為幀時間、起點投影距離、帶方向速度、繪製次數、三角面。1% Low 以最慢 1% 平均幀時間換算。繪製量下降，平均距 60 FPS 尚差 0.42，低幀距 30 FPS 尚差 4.03。P99 達 33.33 ms 目標，仍有長幀。兩組背景狀況不完全相同，不能由此推論整體效能通過。

- 候選按鍵腳本無瀏覽器錯誤，實測加速至 4.32 m/s，轉彎時 5.72 m/s、傾角約 15.7°，煞停 0，倒車 −1.35 m/s。
- [旅行冊](../artifacts/phase05a/qa/journal.json) 收藏、造訪、筆記、行程及道路進度重載一致。照片與帳號 API 52/52。未以真人帳號進行跨裝置測試。
- [11 圖幅](../artifacts/phase05a/qa/regression-stream/browser-qa.json) 13 次轉場、VRM、俯瞰與探索、礁岸港區及 42/42 海面接縫。原測試 resourcePass 仍為 false，候船棚兩差異未移除，1,577 探針與 04F [前版](../artifacts/phase04f-t11-final/qa/regression-stream/collision-on.json) 完全相同，海洋資源 leaks 空。跨幅與旅行冊於合批前驗證，合批只改車模繪製，已重跑操作及離場測試。
- [驗證摘要](../artifacts/phase05a/verification.txt) 正式建置 18.53 秒，有既有大型分包提醒。Asset Gate 92/92、05A 來源紀錄、scene:check、既有模型、Override、地標分類、SceneChunk 78/78、串流及 LOD 通過。型別仍有 9 個基準錯誤。初版來源紀錄的 model 類別不符 schema，已依生成來源改為 model-output。模型僅本機驗證，不以此宣告可公開散布。
- [導航契約 N1–N5](phase-05-navigation.md) 與 [狀態回放](../artifacts/phase05a/navigation.json)。不涉及 05B 模組合併。

## 重啟與回退

在 C:\dev\saunter-worktrees\codex-04f 沿用 [04F 前後端指令](phase-04f-tile11-runtime.md)，前端 5184、後端 5194，隔離資料庫 .data/f04。另需執行 node scripts/prepare-scooter.mjs，來源預設 C:/dev/saunter-assets/scooter。此命令只複製驗證過的兩級 GLB 至本機 .data/scooter，原始 Blender、GLB 及未授權 VRM 均不提交。無車模時仍可步行。

本機測試設定 SAUNTER_CDP_PORT=9254、SAUNTER_DEV_URL=http://127.0.0.1:5184/，使用獨立 Chrome。node scripts/check-scooter.mjs 新目錄名、node scripts/bench-scooter.mjs 另一新目錄名、node scripts/check-scooter-batches.mjs、node scripts/check-scooter-navigation.mjs。移除 phase05a 並重新整理即可關閉。要完全回退可另開 6c8a7fd 工作樹。
