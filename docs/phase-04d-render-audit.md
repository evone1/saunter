# 白沙港渲染診斷｜04D-0

範圍固定在 [6256dc7](https://github.com/evone1/saunter/tree/6256dc7/src/scene) 的開發旗標。以下路徑以候選版 src/scene 為基準。只分析輸入進入渲染器後的效果，未判定 GIS 是否缺漏，也未修改資料或材質。地區規則標為 regional-inference，原 ai-estimated 不升級。

![候選機位總覽](../artifacts/phase04d/rc6256dc7/sheet.jpg)

## 地表與植栽

- [街面](../artifacts/phase04d/rc6256dc7/views/street.jpg)和[分層圖](../artifacts/phase04d/rc6256dc7/views/distance-layers.jpg)可見道路間大片連續草面。surfaces.ts 先取明確 surface，再按港邊低地、產業區、農地、海岸等規則推導，未命中回 regional grass。分類回傳值和最後像素不同。materials.ts 以 grass 為 land，地形 shader 加岩土砂及 terrainDetail，近處用 7 m meadow 取樣與色乘數混合。這次 terrain audit 有 12,817 個 meadow、1,364 個 verge 頂點，mappedGravel 為零，這些是頂點統計，不能據此宣稱實地無碎石。
- islandScene.ts 依道路 surface 合併網格，groundArt.ts 另疊磨耗。livingSurfaces.ts 由入口深寬、地塊切割和阻擋排除生成門檻與局部硬鋪面。道路材質分批不自動產生連續前庭。[街屋](../artifacts/phase04d/rc6256dc7/views/row.jpg)門前仍有草帶和直角斷口。優先比對道路邊、門檻和既有鋪面裁切後的剩餘帶。精確地籍和用途由 GIS 診斷另判。
- landscape.ts 的一條候選採樣路徑排除已鋪面、距港 <7 m、建築 <2.8 m、道路 <4.7 m，樹木另有數量、淨空和 stableNoise 條件。草叢、群落及遠樹走不同路徑，零散植株在連續草底上尤其突出。先確認鋪面邊界，再評估沿牆、路肩、荒地群落，不能直接增加全域密度。

## 量體與立面

- phase04b/building.ts 的 buildTownhouse 由足印、層高、主立面和屋頂配方組裝。planOpenings 排除 party 和短於 1.6 m 的邊，側牆另有隨機略過，陽台集中主面。重複層距、相近窗列和長無開口面使[住宅](../artifacts/phase04d/rc6256dc7/views/residential.jpg)缺少進深。先確認角色可見側牆與共壁分類，不能一律補窗。可比較雨遮厚度、收邊、管線及局部簷下陰影。
- [拜亭](../artifacts/phase04d/rc6256dc7/views/pavilion.jpg)和[側向](../artifacts/phase04d/rc6256dc7/views/side.jpg)可見雙列細柱、平直屋脊、缺乏柱頭過渡。building.ts 的 buildShelter 對 temple-canopy 仍按長向約 4.2 m 分柱，與 temple.ts 主殿的龍柱、彩繪梁及曲脊建法不同。門 v3 已可見，改門色不會補出亭架。優先檢查簷口截面、柱梁交接和支撐比例。實際構造樣式尚待參考確認。
- streaming/levels.ts 由觀察點到足印包圍盒的水平距離決定近中景，40 m 進、48 m 出。共用幾何及不同 index 範圍選擇可見構件。中景圖卡改變窗框與反射。streaming/massing.ts 使用四種灰米色頂點色、粗糙度 .96，細節尚未完整或退出時保留量體。policy.ts 俯瞰只顯示量體。[LOD 分層](../artifacts/phase04d/rc6256dc7/views/overview-lod.jpg)確認遠景灰塊並非單憑顏色就能判定的貼圖下載失敗。

## 港池、天空與光照

- [港池](../artifacts/phase04d/rc6256dc7/views/port.jpg)與[外海](../artifacts/phase04d/rc6256dc7/views/coast.jpg)同一水面時間。artProfile.ts 的 natural 路徑深水 #215c86、淺水 #78c6b6。oceanDetail.ts 混合推估水深、底色、焦散、視角與霧，港池波動係數降到 .35，反射混合再乘 .45，遠處轉向地平色。內港低對比、偏灰綠有程式原因，不能把推估海床當測深，亦未證明是色彩空間錯誤。
- 岸壁和門檻屬 livingSurfaces，物件另由 placements、landscape 及共用模型產生。探針見 fishing-boat 六個幾何資源，並非六艘船。港池機位仍有大段裸露岸線。後續可比較繫纜柱、防舷材、岸邊器具的小群組，先檢查水陸高差及行走淨空，不能宣稱實地有相同設備。
- 實測 ACES Filmic、曝光 .95、sRGB 輸出，圖集為 sRGB。半球光 #edf5ff／地色 #8296b6、1.17，方向光 #fff8ec、2.06，陰影 1536²，步行霧 160–890 m。以 [review.json](../artifacts/phase04d/rc6256dc7/views/review.json) 為準。投影集中在玩家周圍，玻璃等批次不投影。局部接觸陰影與材質暗部不等同全畫面 AO。遠景、簷下、空白牆面的明暗線索不均，未證實漏貼 AO。
- [既有角色畫面](https://github.com/evone1/saunter/blob/6256dc7/artifacts/phase04c/04c-f-final/release/lod/move5.jpg)中角色與背景的明暗簡化程度不同。VRM 自有材質、天空影像、建築粗糙表面及植栽圖卡並未共用同一明暗模型。這是視覺觀察，未逐材質量測反射曲線。建議以同日照的膚色、白牆、樹冠及水面作基準，先看灰階層次與比例再談調色。

## 待確認的示範順序

先選定廟前到街屋的一段，保留視線通往港池。依序確認前庭與植栽邊界、拜亭結構與街屋側牆、遠量體輪廓、港邊物件，再做光色對照。每次只替換一組對象，同時檢查第三人稱淨空、LOD 及分區成本。以上是提案，尚無實作授權。
