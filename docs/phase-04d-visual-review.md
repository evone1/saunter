# 白沙港固定機位與對照工具｜04D-0

[基準總覽](../artifacts/phase04d/rc6256dc7/sheet.jpg) · [相機與燈光](../artifacts/phase04d/rc6256dc7/views/review.json) · [跨次比較](../artifacts/phase04d/repeat6256dc7/diff/comparison.json)

工具在獨立開發頁運作，不修改 src 或正式 UI。**場景須由候選版工作樹提供**。本工具分支基於 develop，未攜帶 04C 執行期。從候選工作樹執行 npx vite --host 127.0.0.1 --port 5183 --strictPort，使用 Codex 專屬 CDP 9253。先核對 Vite 工作樹 git rev-parse HEAD、未提交變更及程序歸屬。比較時新建標籤，禁止替換舊目錄。

在有工具的工作樹根目錄執行以下 PowerShell，需支援內建 WebSocket 的 Node、Python 及 Pillow。

```powershell
$env:SAUNTER_CDP_PORT='9253'
node scripts/phase04d/review.mjs demo01 views
python scripts/phase04d/compare.py artifacts/phase04d/rc6256dc7/views artifacts/phase04d/demo01/views artifacts/phase04d/demo01/diff
node scripts/phase04d/review.mjs demo01 owners
```

views 使用候選版完整 query、白沙港、Balanced 1440×900，等待背景完成及串流就緒。玩家錨點 (639,615)，隱藏角色與 UI，固定 g.update(18,...)，讀回 canvas JPEG。固定視角檢查建築與環境，不能代替角色移動與實際串流路線。俯瞰切換正式微縮模式後才指定機位，首次試拍僅切更新參數而沿用步行霧，trial 作失敗樣本封存，不納入比較。

|畫面|用途|
|---|---|
|[front](../artifacts/phase04d/rc6256dc7/views/front.jpg)、[pavilion](../artifacts/phase04d/rc6256dc7/views/pavilion.jpg)、[side](../artifacts/phase04d/rc6256dc7/views/side.jpg)|近殿門、完整拜亭、側面與鄰棟|
|[residential](../artifacts/phase04d/rc6256dc7/views/residential.jpg)、[street](../artifacts/phase04d/rc6256dc7/views/street.jpg)|住宅近景及步行高度街道|
|[row](../artifacts/phase04d/rc6256dc7/views/row.jpg)、[distance](../artifacts/phase04d/rc6256dc7/views/distance.jpg)|連棟立面與街道中遠景|
|[overview](../artifacts/phase04d/rc6256dc7/views/overview.jpg)|白沙港微縮俯瞰|
|[port](../artifacts/phase04d/rc6256dc7/views/port.jpg)、[coast](../artifacts/phase04d/rc6256dc7/views/coast.jpg)|港池與沿岸|

pose 的 cam、tgt 是 (x,北向距離,離地高)，absolute 時使用絕對高。JSON 同時保存世界位置、四元數、FOV、裁切面、霧、光色、強度、陰影、曝光、畫質及材質鍵。模式切換後另存 overviewSettings。光線隨原場景設定產生，工具比對差異而不強制篡改光照。

## 除錯圖例

- [layers](../artifacts/phase04d/rc6256dc7/views/distance-layers.jpg) 以網格名稱分類。淺綠 DEM、橘色道路、紫色生活硬鋪面、黃色推導岸壁／門檻、青綠植栽名稱匹配。這是渲染層指示，不是逐像素 landuse、植株數或真實測繪圖。未標色保留原材質。模型與建築合批後不保證有類型／證據來源，禁止由顏色反推真實度。
- [lod](../artifacts/phase04d/rc6256dc7/views/distance-lod.jpg) 紅色低細節量體、綠色純近、藍色純中、黃色近中混合。分類以 chunk 群組計，不是逐棟。俯瞰另有 overview-layers 和 overview-lod。
- [batches](../artifacts/phase04d/rc6256dc7/views/distance-batches.jpg) 只按細節 mesh 的材質鍵給色，對照 JSON materials。實際批次仍看 renderer.info 與分區統計。診斷替代材質不保留 alpha 細節或風動，不用於美術差值驗收。

兩個獨立頁 rc6256dc7 與 repeat6256dc7 有 10 張實景、5 張除錯圖各一組。compare.py 檢查錄製錯誤、機位、投影、模式、光照、霧與解析度。輸出圖左基準、中新圖、右絕對差放大四倍。兩次 LOD 紀錄一致，最大單通道平均絕對差約 0.000012 個 8-bit 階，任一通道差 >24 的像素占比皆 0。此為重現性檢驗，JPEG 不能替代無損像素及動態 16 位移驗收。若刻意改光照，另立基準，不能混入同光照數列。

owners 只供開發版 Three.js 使用，依賴其內部 onGeometryDispose 事件名稱。先核對每個 checkpoint 的 inventory 數及 renderer.info.memory.geometries，再解讀 ID。若 Three.js 改版或清單不符，該樣本不作歸因。[所有權與限制](phase-04c-technical-debt.md)。
