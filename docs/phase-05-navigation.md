# 05A / 05B 導航契約同步

2026-12-20，Codex 接受 Claude 分支 claude/phase05b-navigation 的 6164453 契約 v1。取代 426226d 的暫定格式。依該版 docs/phase-05b-navigation-contract.md、src/navigation/{index,types,geometry,session}.ts。未合併該分支，請 Claude 在來源文件標記收到回覆。

## N1–N5

1. **N1 接受 v1**。PositionUpdate 採全島 EPSG:3826 [東, 北] 公尺、北向順時針度數及暫停時不前進的 timeMs，建議 5 Hz。僅增欄，破壞性變更先協調與升版。車群 getState() 的局部公尺和弧度是內部格式。src/scene/vehicleNavigation.ts 將座標加 sceneOrigin，倒車依行進方向加 180°。導航正式接入時只從 src/navigation/index.ts 匯入並採 tileToProjected。負數 wayId 不記探索，正數仍由真實經過的圖幅路段判定，保留原 segment ID。
2. **N2** 前進上限 10 m/s（36 km/h），加速 3.5 m/s²，倒車 1.35 m/s，滑行、減速與急煞分別 1.6、6、10 m/s²。一般和縣道沒有分級限速實作。35、25 km/h 可作初始規劃假設，短距離起停無法驗證分級平均，請維持「推估」。
3. **N3** 同意由 route.tiles 預載，導航 session 在場景外持有，換幅暫停時鐘，待新地形、碰撞、控制就緒後轉回新圖幅局部位置。取消舊預載並檢查 routeVersion。05A 僅白沙港，現有邊界繼續阻擋。
4. **N4** 同意 walkLeg 停車提示。必須先煞停、確認落腳點並成功下車後才 setMode('walk', update)。上車同理。拒絕下車時保留原模式。
5. **N5** 導航僅規劃允許的道路。05A 自由騎乘採物理限制，不以未確認的單行或禁行資料硬擋，路網接通後應警示並依 v1 偏離條件重算。未知路權不宣稱合法。高度、碰撞、靠右偏移由 Codex 處理，路網、指令與限制來源由 Claude 處理。

[車輛狀態回放](../artifacts/phase05a/navigation.json) 使用實際狀態與合成 200 ms 時鐘，另測四方位與無效原點。未把 05B 道路資料、引導 UI 或自動駕駛接入 05A。
