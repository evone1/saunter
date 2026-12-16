# 建築外觀與共用模型

這套外觀流程由原有 `islandScene.ts` 呼叫。GIS 足印、地形底高、道路、POI 與行走碰撞由原有 Layer 01／02 提供。Layer 03 的高度覆寫、屋頂、立面洞口、附屬模型和整棟 GLB 只影響畫面。騎樓目前是立面視覺凹入，開辟可走的騎樓需要另有足夠可信的 GIS 或量測資料及碰撞設計。

## 逐棟與逐立面 JSON

- [外觀輸入 JSON Schema](building-appearance.schema.json) 與 [逐立面例檔](../public/assets/environment/appearances/example-529085445.json)。例檔以真實 OSM ID 示範推估欄位，沒有啟用於正式 Manifest。執行期的 `BuildingAppearance` 還會保存由 GIS 讀得的 `footprint`，匯入 JSON 不覆寫足印。
- 除顯示用的整體 `evidence` 外，各欄位有 `{value,evidence}`，屋頂亦可附 `fieldEvidence`，每個開口和配件可附獨立佐證。證據分類為 `gis`、`photo-checked`、`measured`、`data-inferred`、`regional-template`、`unknown`。照片核對與實測必須填可追溯的 `reference`。
- 外觀沿用經方向校正的 GIS 足印環，`edge` 從 0 起算，`along` 是從起點沿邊的公尺距離，`bottom` 從建築地面基準算，`outward` 沿立面外法向量。實際位置由足印邊推導，`heading` 是可附佐證的方向欄位。屋頂附件的 `position` 為相對建築中心的東、北與相對屋面高程。`size` 是寬、高、深。未覆寫的立面及欄位沿用模板。
- 可在 `buildingOverrides["osm:way:<id>"]` 設 `appearancePath`、`reference` 與 `license`。立面照片路徑寫入該立面的 `texture` Claim，並附來源。混合圖集應預先校正透視並與足印邊和開口一致。模型另以 `assetId`、`headingDegrees`、`offsetMeters`、`scale` 登錄；近景顯示匯入模型，俯瞰與較遠處回到簡化殼體。照片不足時可只使用有佐證的欄位。

## 模板和建築細節

| 模板 | 選擇方式與預設外觀 |
| --- | --- |
| 平房 | 一層住宅類推估，暖白牆、雙坡及住宅尺度窗門 |
| 透天住宅 | 多層住宅類推估，抹灰或小磁磚、女兒牆與部分上層陽台 |
| 海島民宿 | 住宿用途標籤或足印內住宿 POI，較開敞立面、陽台及遮棚 |
| 街邊商店 | 商業用途或足印內店家、餐飲 POI，寬開口、鐵捲門、遮棚及無字招牌 |
| 廟宇 | 宗教用途或足印內宗教 POI，磚色與四坡模板；廟宇雕飾待有參考與正式模型 |
| 港口及鐵皮建築 | 倉儲、工業、棚屋等標籤，單坡金屬屋頂及較寬開口；無標籤的港區建築保留其他適用模板 |

四坡使用四個斜面，以足印主方向建立脊線，對原足印三角形裁切後生成屋面。轉折複雜的足印仍以主軸近似，凹角屋脊、屋谷與地方裝飾可用逐棟模型完善。

## 資產掛載

附件透過 `assetId` 讀取註冊 GLB，使用立面法向量、局部尺寸與底部中心定位，按 64 m 分區實例化並作近景裁切。正式模型能掛上時，該錨點只放正式模型；不可用時使用原程序配件。現階段附件及街道裝飾的政策為 `collision: none`，既有建築碰撞獨立保留。

街道與環境物件可經圖幅 `placements` 或環境 Manifest 的 `regionPlacements[圖幅 ID]` 登錄。每筆有 `sourceId`、`assetId`、`provenance`、`position`、`heading`（弧度）、`height` 與可選 `referenceId`。預設用圖幅本地東、北、高，`coordinates: projected` 使用該區投影東、北。地面物件省略高程即可沿地形落地。街道物件須通過道路和建築淨空；漁船只接受海側、有岸線淨空的錨點。有來源的實際點位使用 `gis` 並附 `referenceId`，推估擺設使用 `inferred` 或 `decoration`。

## Blender 產製

七件正式模型已用 Blender 5.3.1 的背景模式與 glTF 2.0 匯出器產製。從專案根目錄執行。

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
& $blender --background --factory-startup --python-exit-code 2 --python scripts/build-coastal-props.py '--' --output public/assets/environment/models --overwrite
```

省略 `--asset` 會製作水塔、外機、電線桿、路牌、長椅、圍牆和繫船柱七類。單件可加 `--size WIDTH DEPTH HEIGHT`。預設輸出 `public/assets/environment/models/<assetId>.glb`，可用 `--output` 指向審稿區。只有加 `--overwrite` 才會覆蓋既有 GLB。圍牆可加 `--asset garden-wall --wall-finish brick` 或 `--wall-finish rock` 匯出變體，請設定各自的審稿輸出資料夾。

模型以公尺、Y 向上、+Z 正面及底部中心輸出，材質與 WebP 貼圖隨 GLB 內嵌。尺寸、面數、檔案大小、材質來源與可見距離登錄於 Manifest。電線桿提供 `WireAnchor_A` 至 `WireAnchor_D`，場景的 `placementAnchors` 按實例保留其世界座標，供後續接線。

街道擺設優先驗證落日海岬與白沙港埠。另有一筆 OSM 長椅實際位置；白沙港埠兩座繫船柱根據港區範圍及淨空選址，位置標示為 `decoration`。詳細點位與來源見 [掛載盤點](../artifacts/saunter-coastal-placement-audit.json)。

### 第二批街道與海岸模型

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
& $blender --background --factory-startup --python-exit-code 2 --python scripts/build-island-props.py '--' --output public/assets/environment/models --overwrite
```

第二批腳本只寫入自己的七個主模型及四個變體。主模型取用 Manifest 建議尺寸；可用 `--asset scooter` 單獨生成。棕櫚近景由 GPU 頂點動畫驅動，約 56 m 後使用 `palm-distance`。礁岩依固定地理種子選擇基本款、岩柱或寬岩塊；三者共用同一手繪礁岩底色與法線貼圖。

小型漁船吃水線在模型底部上方 0.54 m，場景以海面高度扣除按比例換算的吃水線。白沙港盆地在目前地形陸地遮罩內，因此展示船配置在港口外側的安全水面，沿用 OSM 港區作為參考，點位標記為裝飾性配置。未經位置核對的郵筒、交易場所外觀及電線也以裝飾方式登錄。

電線取用已掛載電線桿的四個接點。候選跨度為 12–65 m，每段檢查道路淨高、地形、建築及高植栽後才合批繪製。每桿最多兩個方向，約 120 m 後裁切。

高品質地方路燈、樹木與低植栽仍可沿用 [模型盤點規格](../artifacts/saunter-model-inventory.md) 準備。正式模型須保留可追溯的授權與出處；各種建模工具均使用相同 GLB 格式。
