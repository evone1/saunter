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
