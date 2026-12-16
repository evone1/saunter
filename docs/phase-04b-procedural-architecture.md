# Phase 04B 模組化程序建築

## 1. 流程

```
足跡 ring（CCW）＋ Structure（base、foundation、front、roadDistance）＋ 地點 POI ＋ 鄰棟
   │
   ▼ recipe.ts  buildRecipe()   純函式，可在 Node 測試；seed = mulberry32(FNV-1a("osm:way:ID"))
BuildingRecipe（每欄位 Claim）
   │      ┌ townhouse 模組 → building.ts buildTownhouse()   street-house / shophouse / guesthouse / detached / bungalow / large-block
   ├─────►├ shelter  模組 → building.ts buildShelter()     open-shelter（一般／廟埕拜亭）
   │      └ temple   模組 → temple.ts  buildTemple()       閩南廟宇樣板
   ▼
Kit（kit.ts）：每材質一個合批 Mesh（near / massing 兩組），頂點色手繪著色，世界公尺 UV
```

## 2. 推定依據（每項都標示證據）

| 決策 | 來源 | 證據 |
|---|---|---|
| 類型 | OSM 建物自身 tag → 足跡內 POI → 面積／臨路／連棟 | data-inferred；只靠面積的兜底是 regional-template |
| 樓層 | OSM `building:levels`（有就用）；否則用類型的加權分布，極小足跡封頂 | gis／regional-template |
| 正面邊 | 最近道路的邊（Structure `front`）；廟宇改選短邊，取外推 8 m 後離道路最近的一端 | data-inferred |
| 連棟牆 | 鄰棟邊距 < 0.9 m 的邊不開窗 | data-inferred |
| 騎樓 | **同一臨街線共用一次抽樣**，讓整排街屋一致；臨路寬度不足不做 | regional-template |
| 斜屋頂 | 足跡面積佔 OBB 82% 以上才允許，否則改女兒牆平頂 | regional-template |
| 色票、開口、鐵窗、冷氣、水塔、雨遮、招牌框 | RegionProfile 機率＋seed | regional-template |

同一棟、同一份 profile，每次都產生完全相同的結果。recipe 匯出後若再發佈，執行期會直接讀取發佈檔，人工修改的值會保留。

## 3. 模組

**街屋（buildTownhouse）**
- 各樓層：樓板線、勒腳、窗洞（窗台、內縮、窗框、中梃、玻璃）、鐵窗、門（門板、踏階）、鐵捲門（半開，帶內部暗面）。
- 騎樓：柱、天花、鋪面、樑。
- 陽台：磚砌欄杆、金屬欄杆或封閉陽台。
- 雨遮和招牌框，招牌框不放任何文字。
- 屋頂：女兒牆平頂（壓頂、樓梯間、鐵皮加蓋、水塔架）；另有山牆、四坡、單斜三種斜屋頂，含出簷、簷下、屋脊和瓦行。
- 冷氣室外機、排水管、量體 LOD。

**棚架（buildShelter）**
- 柱（石墩）、樑、地坪、雙坡屋頂。
- 開放式棚架用淺色斜天花，不再用一整片黑色平面。
- 廟埕拜亭改成紅柱、紅瓦，山牆填紅色灰泥。

**廟宇（buildTemple）**：全部為**區域樣板**，不是這座廟的實測外觀。
- 台基與三階石階。
- 後牆和側牆為紅磚，配石質牆裙和石雕窗框。
- 內凹前牆：三門、門釘、石框、空白匾框。
- 門廊四柱，內側兩柱做盤龍柱。
- 彩繪樑、墀頭牆、斗栱帶、門廊天花。
- 前殿較低、正殿較高的兩重曲面屋頂：起翹、垂曲、簷底、綠色簷邊、山牆、燕尾脊（含色帶）。
- 脊剎、脊龍、燈籠、香爐、石獅，各自依機率出現。
- 量體 LOD。

## 4. 合批與著色（kit.ts）

- 材質鍵共 15 種：plaster、tile、brick、concrete、metal-wall、tile-roof、metal-roof、wood、metal、glass、dark、trim、awning、stone、ornament。
- 所有建物的同材質幾何合併成一個 Mesh，`vertexColors`、DoubleSide，材質從既有材質管理器 clone。
- 試作區 35 棟只有 **15 個 near Mesh＋6 個量體 Mesh**。
- 手繪著色寫入頂點色（StyleProfile.shading）：地面暗角、簷下暗角、內縮暗化、頂部提亮、每棟微色差、底部風化帶。不使用後製濾鏡。
- UV 取面法線方向的世界公尺座標，所以貼圖密度和既有場景一致。

## 5. 數據（試作區 35 棟，半徑 100 m）

| 項目 | 值 |
|---|---|
| 類型分布 | street-house 20、shophouse 6、detached-house 4、large-block 2、guesthouse 1、open-shelter 1、temple 1 |
| near 三角形 | 127,946 |
| 量體三角形 | 449 |
| Mesh | near 15、量體 6 |
| 建立時間 | 約 1.4 s（從載入 profile 到 finish，含 fetch；純幾何時間更短） |
| 失敗 | 0 |

## 6. 已知限制與下一步

- 窗戶目前是幾何框加玻璃；尚未使用 04A 的 window atlas 卡片做細部。
- 招牌框留白，依規定不生成真實店名。
- 屋頂瓦行用幾何做，遠景可以改用貼圖法線來省三角形。
- 地面仍是既有草地鋪面；廟埕和街屋前的硬鋪面要由 StreetSegment／地表系統處理，04C 再做。
