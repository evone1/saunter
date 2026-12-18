# 04C 開發基礎整合紀錄

基底 origin/develop 98c5bfb。暫存分支 codex/phase04c-integration 以 c66e973 合併 6256dc7，再以 592daff 合併 e59c039。無衝突，兩者保留完整歷史。Claude 新增的是 04D-0 地理診斷、機位和提案，未交付 SurfaceSemanticsTile。src、public、data-src、package.json 和鎖檔與 6256dc7 相同。保留手繪圖集、幾何門及程序化回退。未變更正式預設或原始資料。

[獨立證據](../artifacts/phase04d/integration/)採 INTEGRATION_04C=1，SAUNTER_CDP_PORT=9253、SAUNTER_DEV_URL=http://127.0.0.1:5183/。regress-f.mjs 分別跑 official、stream、journal、ui，兩模式各 11 幅 13 次轉場，實際 stream 分別全關與全開，資源回歸通過。碰撞樣本相同、BVH 無差異、海面 42 條、地球儀、VRM、港礁阻擋、微縮切換、收藏、旅行冊、行程與道路進度、UI 27 項通過。兩模式均保留既有 Vue 編譯旗標警告。static.txt 記錄資料契約、Asset Gate、verify-e、scene:check、Build 結果。vue-tsc 非零，九筆檔名、位置和錯誤碼逐筆符合原 release 基準，見 audit.json。

整合只接受既有缺口作為開發基礎。[技術債](phase-04c-technical-debt.md)與[原報告](phase-04c-f-report.md)繼續有效，未重測效能，未豁免門檻。共享快取與角色取樣影響共用程式路徑，無 query 僅關閉實驗，不保證與 04C 前逐位元相同。若新增退化，先關旗標，再從 develop 分支針對該 PR merge commit 以第一父回退，驗證後另開 PR。
