# 白沙港固定機位與對照工具｜04D-0

[基準總覽](../artifacts/phase04d/rc6256dc7/sheet.jpg) · [相機與燈光](../artifacts/phase04d/rc6256dc7/views/review.json) · [跨次比較](../artifacts/phase04d/repeat6256dc7/diff/comparison.json)

工具在獨立開發頁運作，不修改 src 或正式 UI。**場景須由候選版工作樹提供**。04D-0 初版工具與候選版後來已共同合併至 develop 的 ec2680b。從候選工作樹執行 npx vite --host 127.0.0.1 --port 5183 --strictPort，使用 Codex 專屬 CDP 9253。先核對 Vite 工作樹 git rev-parse HEAD、未提交變更及程序歸屬。比較時新建標籤，禁止替換舊目錄。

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

## 04D-1 機位對齊｜開發工具 59f761b

沿用上述腳本，在同一工作樹啟動 Vite 與腳本，先確認沒有其他工作樹占用 5183。設定 SAUNTER_CDP_PORT=9253。新模式命令如下，pilot 在這裡是機位組名稱，執行期仍為 04C 白沙港串流。

```powershell
node scripts/phase04d/review.mjs sample01 pilot
python scripts/phase04d/compare.py artifacts/phase04d/pilot02/pilot artifacts/phase04d/sample01/pilot artifacts/phase04d/sample01/diff
```

[實拍紀錄](../artifacts/phase04d/pilot02/pilot/review.json)附 Git、URL、GPU、DPR、光照、時間、投影和實際位置。[對照](../artifacts/phase04d/pilot02/diff/comparison.json)採相同 src 樹，pilot01 是提交工具前的試拍，pilot02 為 59f761b。C2–C7 及分層差 >24 像素占比皆 0，C1 替代圖 0.179%，角色動畫未鎖相。舊 views 的 [15 組比對](../artifacts/phase04d/pilot02/legacy-diff/comparison.json)均為 0。比較結果只代表 JPEG 重現性。

|機位|實際情況與待確認事項|
|---|---|
|[C1 替代](../artifacts/phase04d/pilot02/pilot/C1-reference.jpg)|原站位 (186624,2472580) 落在 osm:way:727901151，觸發 BUILDING_COLLISION。integration01 保存拒絕，integration02 最近可站點觸發貼牆高視角。替代 (186622,2472582) 保留 29°、6.5 m、36°，實為巷道，不能代表廟埕。請 Claude 另選合法站位及朝向|
|[C2](../artifacts/phase04d/pilot02/pilot/C2.jpg)|讀 727901181 配方及正規化邊 6，外推 4.4 m、眼高 1.6 m。畫面為空白牆與牆腳，請確認目標臨街邊與取景高度|
|[C3](../artifacts/phase04d/pilot02/pilot/C3.jpg)、[C4](../artifacts/phase04d/pilot02/pilot/C4.jpg)|依原指定兩點與 45° 方位，眼高 1.6 m。臨時採水平視線與 FOV 36°。固定鏡頭沿用載入群組，不能代替實際跑步觸發串流或 D5 強制 LOD1|
|[C5](../artifacts/phase04d/pilot02/pilot/C5.jpg)|切入預設微縮俯瞰後直接讀 fitCameraToScene 結果|
|[C6](../artifacts/phase04d/pilot02/pilot/C6.jpg)、[分層](../artifacts/phase04d/pilot02/pilot/C6-layers.jpg)|讀 04D-0 recommended.boundsEPSG3826，北朝上，1000² 正射，0.1 m/px。排除建物及植栽以觀察地表。分層依現況網格名上色，並非尚未交付的類別／證據圖。不得用於判定 D1–D4|
|[C7](../artifacts/phase04d/pilot02/pilot/C7.jpg)|依港口中心，暫看向本地 (570,820)，僅參考|

工具端先依文件取值。Claude 正式相機契約交付後再核對取代，不能把這些暫定值當成資料契約。
