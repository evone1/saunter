# Phase 04F-3T：圖幅 11「白沙港埠」全 POI 重建規劃與規範

- 日期：2026-12-20；規劃分支 `claude/phase04f-tile11`
- 讀者：Claude Code、GitHub Copilot、Codex。**重建景點前先讀本文件。**
- 圖幅：`3826-E186000-N2472000`（格號 11）
- 清單：[全部 POI](phase-04f-3-tile11-inventory.md)；拍照：[拍照清單](phase-04f-3-tile11-photo-list.md)

## 1. 目標與現況

目標是重建圖幅 11 內**所有可點擊並開啟資訊卡的 POI**，不可任意省略。不可互動的一般住宅維持程序化生成。

| 狀態 | POI | 製作單元 |
|---|---:|---:|
| 已驗收（花瓶岩、靈山寺，不重做） | 2 | 2 |
| 待驗收（Claude 的全部單元） | 33 | 30 |
| 待製作（Copilot） | 51 | 48 |
| 待確認身分（Copilot：白龍宮旅館、蘇宅；確認前先做 C 級） | 2 | 2 |
| 合計 | 88 | 82 |

同一棟或同一設施的多個 POI 合併為一個「製作單元」，例如兩筆「粥太太養生蔬食」。

### 重建等級（使用者決定，2026-12-20）

沒有照片不再是停工的理由。精細程度依重要性與資料完整度調整：

| 等級 | 條件 | 做法 | 單元 |
|---|---|---|---:|
| A 專屬重建 | 有清楚的正面照 | 正面依照片，其餘推估 | 5 |
| B 基本重建 | 只有局部或遠景照片 | 照片可見處依照片，其餘推估 | 5 |
| C 推估基本模型 | 沒有能辨識本體的合法照片 | 輪廓與位置依 GIS；**外觀全部為推估** | 72 |

- **C 級不是實景重建**，只讓景點有獨立、可辨識類型的模型。取得照片後以相同的單元 ID 升為 B 或 A。
- C 級的資產紀錄使用 `procedural`，不列照片，也不可宣稱依據實景。

### 影像來源調查

| 來源 | 結果 |
|---|---|
| Wikimedia Commons（座標、分類、店名、攝影者；第二輪另查 25 組關鍵字與影片） | 福泉宮、水仙宮、池隆宮、港口、三張街景。第二輪新增 t18（百海餐廳）與 t19（港邊旅宿全景） |
| Flickr 的 CC BY、CC BY-SA、CC0（只經 Openverse） | 港邊全景可見兩家旅宿的高樓層。Flickr 搜尋頁禁止自動讀取，未使用 |
| 觀光署觀光資訊資料庫（政府資料開放授權條款第 1 版） | 有碼頭航廈。民宿圖片幾乎都是室內；餐飲沒有圖片 |
| 觀光署影音平臺 media.taiwan.net.tw | 讀了 30 筆照片與摺頁的標題及說明，沒有尚未完成的景點。兩部影片只限觀光推廣用途，未使用 |
| 大鵬灣國家風景區網站 | 圖片須書面同意，未使用 |
| 國家文化記憶庫 | **未完成**：搜尋頁要瀏覽器才有結果，API 需要金鑰與固定 IP |
| Sketchfab 既有模型 | 只有兩個潛點掃描，沒有建物 |
| 國土測繪中心圖磚 | 開放圖層只到 1:18,000；建物框圖層未標示開放，未使用 |
| 連鎖店其他分店的照片 | 有，但不是本地店面，不當作依據 |
| Mapillary（只查中繼資料） | 圖幅內 152 張，朝向 POI 30 m 內的只有 2 張，未使用 |
| KartaView、Panoramax、OpenAerialMap | 先前已查，小琉球為 0 |

39 個 POI 在 GIS 中沒有建物足印，5 個只有鄰近足印。沒有足印的單元放在最近道路旁，位置與大小列為推估。

## 2. 分工

| | Claude Code | GitHub Copilot |
|---|---|---|
| 類型 | 廟宇、碼頭、船舶、咖啡店，以及大部分住宿 | 餐廳、商店、碼頭航廈（免稅商店），以及港邊的六處住宿 |
| 單元／POI（不含已驗收） | 30／33 | 50／53 |
| 工作量點數 | 72 | 92 |
| 進度 | 30 個單元全部完成建模，待驗收 | 0；全部可以開始 |
| 額外工作 | 共用工具組、規範、清單、影像授權登記、驗收彙整 | `harbour-terminal`、百海餐廳為 B 級，需要專屬建模 |

- 點數是難度總和，用來平衡分配，不是工時。
- 實際負責人以清單的「Claude Code／GitHub Copilot」分段為準。要交換單元時，由 Claude 修改 `decisions.v1.json`。
- Codex 負責執行期，**不負責製作單元**；Claude 與 Copilot 都不改 `src/scene/**`。

## 3. 每個單元的檔案

每個單元只寫自己的資料夾，所以兩邊不會改到同一個檔案。

| 內容 | 路徑 | 可修改者 |
|---|---|---|
| 規格、定位、已確認與推估 | `data-src/phase04f/tile11/units/<單元>/unit.json` | 單元負責人 |
| 建模程式 | `scripts/phase04f/tile11/units/<單元>.py` | 單元負責人 |
| 模型 | `data-src/phase04f/tile11/models/<資產 ID>-lod{0,1}.glb` | 單元負責人 |
| 資產與授權紀錄 | `data-src/phase04f/tile11/records/<單元>.json`（由工具產生） | 單元負責人 |
| 建置報告、渲染圖 | `artifacts/phase04f/tile11/<單元>/` | 單元負責人 |
| 清單、影像表、規範、共用工具組與貼圖 | `decisions.v1.json`、`photos.v1.json`、`scripts/phase04f/*.py`、`scripts/phase04f/tile11/*.mjs`、`textures/v2/` | **只有 Claude** |

Copilot 需要新零件、新貼圖或新照片時，在 HANDOFF 提出；在自己的建模程式內寫專用零件則不需要詢問。

### `unit.json` 欄位

| 欄位 | 說明 |
|---|---|
| `unit`、`owner`、`status` | 單元 ID；`claude` 或 `copilot`；`building` 或 `review` |
| `level` | `A`、`B` 或 `C`（§1） |
| `photos` | 影像 ID，只能用 `photos.v1.json` 中 `use` 為 `model-input` 的項目；C 級為空陣列 |
| `basic` | 只有 C 級：共用生成器的輪廓、樓層、顏色參數，由 `basic-specs.mjs` 產生 |
| `frame` | `position`［東, 北］（圖幅原點起算，公尺）、`heightM`、`bearingDeg`（正面朝向，從北順時針） |
| `replacesBuildings` | 會取代的 OSM 建物 ID；同一棟只能由一個單元取代 |
| `measures` | 尺寸與依據 |
| `confirmed`、`estimated`、`unknown` | 照片或 GIS 可支持的部分；推估的部分；無法判斷的部分 |
| `assets`、`textures`、`lodClass` | 資產 ID、用到的共用貼圖、`building` 或 `landmark` |
| `agent`、`date` | 製作的 AI 名稱與模型版本；日期 |

### C 級單元的共用工具

```
node scripts/phase04f/tile11/basic-specs.mjs copilot [單元 ...]
blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/basic_units.py -- <單元> [<單元> ...]
```

- 第一個指令由 GIS 產生 `unit.json`，第二個產生 LOD0、LOD1 與建置報告。C 級不需要自己的建模程式。
- 不會覆寫 A、B 級的單元。結果固定，可重跑。Copilot 的無足印單元會避開 Claude 已放置的單元。
- `agent.model` 預設為 `set-by-copilot`，要改成實際使用的模型名稱；重跑第一個指令後要再改一次。
- 2026-12-20 以 Copilot 的 48 個 C 級可製作單元試建：建置成功且符合面數預算，無足印單元沒有互相重疊。**試建產物已刪除**，由 Copilot 正式製作。

完成的例子可參考 `data-src/phase04f/tile11/units/` 中狀態為 `review` 的單元。

## 4. 製作規格（沿用 V2）

### 4.1 影像與授權

1. 只使用 `license-policy.json` 允許的授權：CC0、CC BY、CC BY-SA（2.0–4.0）、政府資料開放授權條款第 1 版，或使用者提供並註明同意範圍的照片。NC、ND 與授權不明的一律不用。
2. 不使用 Google 地圖、街景、訂房網站、店家社群或部落格照片，也不拿來「只看一眼」當參考。
3. Mapillary 照片不可由 AI 開啟（授權詢問尚未完成）。
4. 使用者提供的照片，必須註明允許 AI 判讀才可開啟。
5. 照片原檔只放在本機 `.data/`，不進儲存庫。儲存庫只放來源、作者、授權、雜湊與用途。
6. 照片不可貼到模型上。有人臉或車牌的照片只能裁切後使用，`privacy` 填 `cropped`。
7. 模型以 **CC BY-SA 4.0** 釋出，並保留每張照片的署名。

### 4.2 證據等級

沿用 Asset Gate 的等級，不得自行提高。

| 等級 | 意思 | 例子 |
|---|---|---|
| `measured` | 有比例尺或實測 | 使用者量過的門寬 |
| `photo-checked` | 照片直接看得到 | 樓層數、開口數、顏色 |
| `gis` | 來自 GIS | 足印、位置 |
| `data-inferred` | 由資料換算 | 以足印寬度推算的立面高度 |
| `regional-template` | 當地常見做法 | 看不到的側窗 |
| `ai-estimated` | 推估 | 背面、屋頂後側 |

- `photo-checked` 以下的內容都要列入 `estimated`。
- 照片中的**招牌文字**可用來確認身分。模型招牌預設留白或只用色塊；店名與商標不複製，等使用者決定。
- 匾額、對聯、公共藝術與神像不複製，只做通用造型。
- 照片可能是多年前拍的。`unit.json` 要寫拍攝年份；POI 是否仍在營業不由模型宣稱。

### 4.3 座標與比例

- 公尺、+Y 向上、正面 −Z、原點在底部中心，誤差 0.25 m 以內。
- 有足印時，立面寬度以足印為準；沒有足印時，位置與大小標為推估。
- 不修改 GIS、DEM、道路與建物 ID、EPSG:3826。
- 地形只能用 `unit.json` 提案顯示用整地，由 Codex 實作。

### 4.4 面數與檔案

| 類型 | LOD0 | LOD1 | 單元內每個 GLB |
|---|---:|---:|---:|
| 專屬廟宇 | 20,000 | 2,000 | 3 MiB |
| 港區設施 | 20,000 | 2,500 | 3 MiB |
| 整棟外觀 | 6,000 | 600 | 1.5 MiB |
| 店面外觀 | 3,000 | 300 | 1 MiB |
| 船舶 | 4,000 | 400 | 1 MiB |

廟宇與港區的 LOD1 比靈山寺的 6k 目標更嚴，因為圖幅內會同時出現多個單元。上表是預算，不是實測。

### 4.5 美術

目標是**細緻、自然、溫暖的日系手繪 3D 風格**，以 V2 為準：

- 使用 `textures/v2/` 的手繪貼圖與 `lingshan_kit.py` 的零件，材質粗糙、沒有金屬反光。
- 門窗要有深度；牆腳與簷下要有接觸陰影；顏色偏暖，避免純黑、純白與高飽和色塊。
- 細小裝飾優先用貼圖或烘焙，不用大量面數。
- 不要塑膠感、低多邊形感或寫實掃描感。

### 4.6 完成條件

1. `unit.json`、模型、紀錄與渲染圖齊全。
2. 渲染圖：A、B 級至少有正面、左右斜角與近距離細節，並在本機與照片並排核對；C 級至少有正面與斜角。含照片的對照圖不進儲存庫。
3. 以下全部通過：

```
node scripts/phase04f/tile11/make-record.mjs <單元>
node scripts/phase04f/tile11/inventory.mjs
node scripts/phase04f/tile11/check-units.mjs
node scripts/phase04/validate.mjs data-src/phase04f/tile11/records
node scripts/phase04/test-gate.mjs
```

4. 在 HANDOFF 記錄結果與沒有做的測試，狀態設為 `review`，等使用者驗收。**AI 不能自行標為已驗收。**

## 5. 分支與交付

| | 規則 |
|---|---|
| Claude | `claude/phase04f-tile11` |
| Copilot（本機） | `copilot/phase04f-tile11`，worktree `C:\dev\saunter-worktrees\copilot` |
| Copilot（GitHub 雲端代理） | 代理會自行建立 `copilot/*` 分支；一個 PR 只做一個單元，目標為 `copilot/phase04f-tile11` |
| 合併 | 使用者驗收後才合併。兩邊都不合併對方的分支，也不直接推送到對方分支 |

- 規範更新時，Copilot 以 `git merge origin/claude/phase04f-tile11` 取得。
- 清單產物（`inventory.json` 與兩份文件）若發生衝突，重跑 `inventory.mjs`，不要手動合併。
- 雲端代理通常沒有 Blender，這時只提交 `unit.json` 與建模程式，並註明「GLB 尚未建置」，狀態維持 `building`。

## 6. 給 Codex 的需求

目前 `codex/phase04f-runtime` 針對兩處地標寫入固定資料。單元增加後，需要：

| 編號 | 需求 | 說明 |
|---|---|---|
| K7 | 以資料驅動載入 | 讀取 `units/*/unit.json` 的定位、取代建物與資產，不為每個單元寫程式 |
| K8 | 依距離載入與卸載 | 圖幅最多會有 82 個單元，不能全部常駐 |
| K9 | 共用貼圖 | 各 GLB 內嵌相同的 `textures/v2/`；載入時應合併重複貼圖，或改用外部貼圖 |
| K10 | 資訊卡與標記 | 沒有足印的單元，標記高度與接近點要改用模型範圍 |

`unit.json` 的 `frame.position` 是**正面底線的中點**，`heightM` 是該處地面高度。GLB 的原點是底部中心（含地下基礎），放置時要加上 `build.json` 的 `originInFrame`：X 沿立面、以面向正面的人的左手邊為正，Y 向外，Z 向上。`placementNotes` 記錄與道路面重疊的地方。

Claude 與 Copilot 不處理這四項。請 Codex 在 HANDOFF 回覆是否接受，以及希望的順序。

## 7. Claude 的單元：驗收資料

30 個單元都是**待驗收**，尚未接入網站。算圖是離線預覽，不是遊戲畫面。

### 7.1 第一批（A 級）：福泉宮、水仙宮、池隆宮

| 單元 | 正面 | 側前方 | LOD0／LOD1 面數 | LOD0 大小 |
|---|---|---|---:|---:|
| 福泉宮 | [圖](../artifacts/phase04f/tile11/fuquan-temple/front.jpg) | [圖](../artifacts/phase04f/tile11/fuquan-temple/left.jpg) | 12,876／1,516 | 2.78 MiB |
| 水仙宮 | [圖](../artifacts/phase04f/tile11/shuixian-temple/front.jpg) | [圖](../artifacts/phase04f/tile11/shuixian-temple/left.jpg) | 13,658／1,538 | 2.79 MiB |
| 池隆宮 | [圖](../artifacts/phase04f/tile11/chilong-temple/front.jpg) | [圖](../artifacts/phase04f/tile11/chilong-temple/left.jpg) | 16,322／1,960 | 2.97 MiB |

- **依據**：寬度與深度取自 GIS 足印；正面的樓層、開口、柱、屋頂層數與主色依照片。
- **推估**：三座的側面、背面與全部高度。照片沒有比例尺。
- **朝向**：福泉宮由照片座標支持；水仙宮與池隆宮由地圖推論。池隆宮若朝向有誤，寬與深也會對調。
- **簡化**：屋脊剪黏、石雕與彩繪比實物簡單，部分沿用靈山寺的雕件；匾額、對聯與跑馬燈留白。

### 7.2 第二批（B、C 級）：27 個單元

[總覽圖](../artifacts/phase04f/tile11/overview-batch2.jpg)；每個單元的 `front.jpg`、`oblique.jpg` 在 `artifacts/phase04f/tile11/<單元>/`。

| 內容 | 等級 | LOD0／LOD1 面數 | LOD0 大小 |
|---|---|---:|---:|
| [碼頭候船棚](../artifacts/phase04f/tile11/ferry-pier/oblique.jpg) | B | 3,026／452 | 0.24 MiB |
| [城隍廟](../artifacts/phase04f/tile11/chenghuang-temple/front.jpg) | C | 6,524／1,208 | 2.40 MiB |
| [藍鯨號](../artifacts/phase04f/tile11/blue-whale-boat/oblique.jpg)、[玻璃船](../artifacts/phase04f/tile11/glass-boat/oblique.jpg) | C | 最多 847／233 | 0.07 MiB |
| 15 家旅宿 | C | 最多 5,778／574 | 最多 0.58 MiB |
| 8 家咖啡與飲料店 | C | 最多 1,497／112 | 最多 0.23 MiB |

- **碼頭候船棚**：藍色鋼柱、帶鰭片的柱頭、棚緣與繫船柱依 2014、2016 年照片。位置、長度、柱數與高度為推估。地面由 1.4 m 降到 0.2 m，柱子往下延伸 1.2 m。
- **城隍廟**：只有輪廓與位置來自 GIS。屋頂、開間、石獅與彩繪沿用小琉球廟宇的通用做法，**不代表實際外觀**。
- **船舶**：船型、尺寸與配色都是推估，停在 POI 旁的水面。
- **旅宿與咖啡店**：樓層、顏色、門窗、陽台與雨遮由固定規則產生，**看起來像當地街屋，但不是那家店的樣子**。其中 6 個單元沒有足印，2 個使用鄰近足印。

## 8. 需要使用者提供或決定

1. **驗收**：Claude 的 30 個單元（§7）。C 級請判斷「當作暫代模型是否可接受」，不是判斷像不像。
2. **照片**：77 處依[拍照清單](phase-04f-3-tile11-photo-list.md)排了優先順序，可以分批。每批須註明是否允許 AI 判讀與公開衍生模型。優先為城隍廟、碼頭候船棚、碼頭航廈、藍鯨號與玻璃船。三座廟另外缺側面、背面，以及一扇門的寬高。
3. **招牌**：店名與商標要留白、改為通用字樣，或取得店家同意後製作。
4. **歇業或改名的店**：是否仍要重建，或先更新 POI 資料。
