# 04C-E 城隍廟街廓

## 2026-12-16｜材質與幾何

基準 11b4303，鎖定 7d897cb。只在開發版白沙港 phase04b=pilot&phase04e=on、半徑 100 m 啟用。移除 phase04e 即回到 04B。未改配方、ID、來源證據或碰撞。7 張已通過 Gate 的 WebP 與核准的 4×2 window-atlas 已掛載，未使用門神圖，沿用朱紅門釘幾何。雙龍為 regional-inference。

- 修改 islandScene.ts、phase04b/{paint,kit,building,temple}.ts，新增 scripts/phase04c/capture-e.mjs。未改 Kit 公開介面。
- artifacts/phase04c/04c-e/{before,pilot} 保存首輪相機與縮圖。兩版 35 棟、0 失敗。初測 vue-tsc 14 個既有錯誤。檢視後補上拜亭兩側封簷與收邊。
- 下一步為地表遮罩、補拍被拜亭遮住的主殿、效能與回歸。執行腳本前設 SAUNTER_DEV_URL=http://127.0.0.1:5183/、SAUNTER_CDP_PORT=9253。
