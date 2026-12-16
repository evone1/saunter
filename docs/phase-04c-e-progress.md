# 04C-E 城隍廟街廓

## 2026-12-16｜材質與幾何

基準 11b4303，鎖定 7d897cb。只在開發版白沙港 phase04b=pilot&phase04e=on、半徑 100 m 啟用。移除 phase04e 即回到 04B。未改配方、ID、來源證據或碰撞。7 張已通過 Gate 的 WebP 與核准的 4×2 window-atlas 已掛載，未使用門神圖，沿用朱紅門釘幾何。雙龍為 regional-template，地表為 regional-inference。

- 修改 islandScene.ts、phase04b/{paint,kit,building,temple}.ts，新增 scripts/phase04c/capture-e.mjs。未改 Kit 公開介面。
- artifacts/phase04c/04c-e/{before,pilot} 保存首輪相機與縮圖。兩版 35 棟、0 失敗。初測 vue-tsc 14 個既有錯誤。檢視後補上拜亭兩側封簷與收邊。
- 下一步為地表遮罩、補拍被拜亭遮住的主殿、效能與回歸。執行腳本前設 SAUNTER_DEV_URL=http://127.0.0.1:5183/、SAUNTER_CDP_PORT=9253。

## 廟埕與街屋前地坪

- 接續 783c84c，修改 islandScene.ts、phase04b/building.ts，新增 phase04b/forecourt.ts。地形 shader 混入 regional-inference 遮罩，不增加碰撞面。保留明確地表、港水與道路。沿街路緣與排水槽是視覺暗帶。
- 第一輪會把開放式拜亭視為室內，柱腳旁仍殘留草帶。修正後廟埕遮罩 6,405 格，街屋 10,454 格，每格邊長約 0.266 m。以實際瀏覽器確認柱腳旁的草帶已消失。型別初檢 14 個既有錯誤。
- 首輪彩繪卡在主殿脊線旁與原幾何燕尾並列，下一步收掉重複尾端，補拍樑帶與屋脊，交錯量測並跑回歸。

## 脊飾與樑帶修正

接續 6da8df1，在 temple.ts 移除與手繪卡重複的主殿燕尾末段，前殿仍保留立體燕尾。補上樑下緣的截取紋樣。使用 scripts/phase04c/capture-e.mjs 的 before-final 和 final 取得 23 組同機位對照，另外有近景、第三人稱、UV、材質與遠景量體圖。確認主殿卡片底部與實體脊線相接。正側面仍會顯得單薄。

## 最終驗收｜程式 313c961

開發版 [白沙港原型入口](http://127.0.0.1:5183/?phase04b=pilot&phase04e=on) 進入白沙港後檢視。預設場景與整格模式都不啟用。拿掉 phase04e 回到 04B，兩個參數都拿掉回到正式版。程式若需整體撤銷，依序 revert 313c961、6da8df1、783c84c。未變更 Claude 的 index.ts、配方、素材、原始 GIS 或共享元件 SceneCanvas.vue。

### 畫面與限制

- [廟宇與窗戶對照](../artifacts/phase04c/04c-e/architecture.jpg) · [廟埕與街屋對照](../artifacts/phase04c/04c-e/street.jpg)。左 04B，右 04C-E。before-final 與 final 各有獨立圖檔與 meta.json。比對 23 組位置、四元數、FOV、燈光、18 秒時刻、LOD、1440×900 皆一致。兩版 35 棟、同一組 ID、足印與基底高，0 生成失敗。第三人稱為實際放置角色另拍，未納入 23 組。
- [樑帶](../artifacts/phase04c/04c-e/final/beam-detail.jpg) · [屋脊](../artifacts/phase04c/04c-e/final/ridge.jpg) · [紅磚與門釘](../artifacts/phase04c/04c-e/final/sidewall.jpg) · [街屋](../artifacts/phase04c/04c-e/final/facade-close.jpg) · [第三人稱](../artifacts/phase04c/04c-e/final/traveler.jpg) · [UV](../artifacts/phase04c/04c-e/final/debug-uv.jpg) · [材質](../artifacts/phase04c/04c-e/final/debug-material.jpg) · [遠景量體](../artifacts/phase04c/04c-e/final/debug-lod.jpg)。
- 筒瓦由紅色橫條變成沿坡瓦列，灰泥、二丁掛及窗簾能區分街屋，廟埕與前地坪減少草地斷帶。主殿與拜亭仍有遮擋，柱廊偏暗，平直側牆、規律重複的瓦片和磁磚、遠處簡化量體與單面視角的脊飾厚度仍有差距。尚待美術驗收。門神素材未發佈，保持素門門釘。圖集沿用 environment manifest 核准的 4×2 runtime 版，並非新生成。
- 近景由 127,946 增至 133,104 三角面，批次 15 → 18。沿用 04B 以中心距離超過 100＋190 m 切換全組量體，449 三角面，遠景五張半解析度材質，裝飾卡只在詳細組。未改全島 LOD 或串流。
- 硬鋪面屬 regional-inference。以地形材質遮罩處理，無額外平台、實體路緣或排水碰撞。保留已明確分類地表與道路，未推定所有草地為鋪面。資料無法證明鋪面位置或廟宇紋飾與實景一致。

### 效能

[摘要與配對清單](../artifacts/phase04c/04c-e/summary.json) 和 perf/ 下四份逐幀 JSON。Radeon 880M、ANGLE D3D11、1440×900，Balanced。依 B、E、E、B 次序，B 指 04B 原型。每輪暖機 1.5 秒後沿 (655,606) 朝 (639,615) 按 W 步行 15 秒，另有四機位各 6 秒。全程步行幀與位移皆核對。各欄為兩次等權平均，最大幀取兩次極值。

|實走|FPS|1% Low|平均 ms|P95 ms|P99 ms|最大 ms|calls|三角面|幾何|紋理|進入至可探索指標|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|04B|81.69|16.85|12.25|24.50|49.95|91.60|94.86|486590|109|107|12.433 s|
|04C-E|87.82|19.08|11.39|16.85|45.85|74.80|97.52|494898|110|120|13.101 s|

新版廟前固定機位 107.84 FPS（舊版 109.84），街道 112.58、街廓 111.34、屋頂 114.42。平均達標，實走低幀仍明顯，兩輪短測無法認定加速或 GPU 餘裕。進入時間依 04B 口徑從 enterGridById 到旅人與視角切換按鈕就緒，增加約 668 ms，未分冷暖或量首個可操作影格。兩版各次退出後原型均移除，剩 27 geometry、57 texture，無法據此證明長時無洩漏。

### 回歸與再現

- scripts/phase04c/capture-e.mjs 依序帶 before-final、final。check-pilot-e.mjs 補拍樑帶、讀取 Balanced 並用 CDP 阻擋紅磚 near，確認回退為原本的 35 棟及三角面數，沒有新卡或地表，fallback.json 的圖片網路失敗為預期。原效能檔未存海面品質欄，已修正下次擷取。
- scripts/phase04c/benchmark-e.mjs 以完整檔為續跑點，重測請另存舊 perf 目錄。執行 node scripts/phase04c/verify-e.mjs 可離線覆核近景 SHA、來源、相機、逐幀結果與回歸。早期中間圖另留於本機暫存 saunter-04ce-preliminary-6da8df1，after、painted 只保留試拍 JSON。
- npm run scene:check 11，test-gate 51/51，validate 20 筆 0 BLOCK，221 個唯一 POI，正式 build 通過（chunk 提醒），vue-tsc 14 個既有錯誤。scripts/phase04a/regress-phase03e4c.mjs 9253 僅將輸出改到本階段 regression/。正式預設地球、11 圖幅、13 次轉場、VRM、俯瞰與步行、礁岸與港區、資源通過，碰撞 737＋840 點零差異，接縫 42/42。仍有既有 Vue 旗標提醒。未逐一手測所有旅行冊、收藏、行程與跑跳流程。
- 下一步等 04C-B 正式合併，核對契約及測試後再依看板確認與登記。沒有啟動 04C-F。
