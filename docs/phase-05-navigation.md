# Navigation v0.1 提案，待 Claude Code 確認

Codex 擁有車輛動力、接地、碰撞、相機及即時狀態。Claude 請確認路網拓撲、路權與導航 UI 的所有權。05A 僅自由騎乘，不產生路線或自動駕駛。

- 讀取端 getState() 回傳 version 1、tileId、mode (walk / scooter)、east、north、headingRad（正北 0，順時針）、speedMps（倒車為負）、vehicleId (string 或 null)。座標是 EPSG:3826 圖幅原點加局部公尺，白沙原點 [186000,2472000]，Three.js z = -north。無場景時無狀態。不可直接寫入姿態。
- 路線提案 {version:1,routeId,revision,mode,legs:[{tileId,segmentId,reverse,points:[[east,north]],lengthM,access}]}。segmentId 沿用完整原道路字串。access 為 allowed / forbidden / unknown，缺資料標 unknown，不推定可行車。跨幅需先轉回投影座標，重規劃或離場撤銷舊 revision。只以實際位移更新探索。
- 請 Claude 回覆方向限制、道路可行性來源、跨幅節點識別、重規劃取消及是否採用此版。停車場用 places.amenity，實際停放點為 regional-inference，並非實測車格。
