# 3D 景點資料與互動

## 更新來源資料

`node scripts/generate-pois.mjs` 讀取既有小琉球 OSM 快照、投影圖幅及圖幅索引，產出 `src/data/geography/liuqiu-pois.json`。`node scripts/generate-pois.mjs --check` 驗證產物與快照一致。生成規則保留公開具名景點、地址與描述等現有欄位。每筆記錄連回單一來源物件，快照日期表示資料下載日期。GeoJSON 圖幅與快照來源的署名沿用 3D 場景的資料來源面板。[OpenStreetMap 署名及授權](https://www.openstreetmap.org/copyright)

| 欄位 | 用途 |
| --- | --- |
| `id` | 既有 Saunter 景點 ID，或 `osm:<element-type>:<id>`。收藏、筆記與旅程使用此鍵。 |
| `regionId`、`tileId` | 所屬地區及地理圖幅。 |
| `name`、`kind`、`description`、`address` | 名稱、分類與可用的來源資訊。 |
| `projected`、`lat`、`lng` | 投影公尺座標及 Google Maps 用的 WGS84 座標。 |
| `image`、`sourceUrl`、`snapshotDate`、`isDemo` | 可選照片、來源及日期、示範標記。現有快照無授權照片的景點使用分類圖示。 |

六筆既有真實景點以明確的 OSM 物件 ID 連到原有收藏 ID。花瓶岩使用快照中的近岸地標座標，白沙觀光港使用白沙尾渡船碼頭的點位。示範茶舖仍只供原本的示範場景使用。風格化建築替換時保留此資料與收藏 ID。

## 3D 位置與互動

`poiInteraction.ts` 由圖幅原點推導 Three.js 的東／高／負北座標，使用場景高程設定標記高度。快照缺少入口節點，室內景點優先找朝道路且可行走的立面外側；找不到安全點時保留地理標記供查看，略過造訪。自然點位若無法通行，可在 10 公尺內尋找可接近點。詳情的地圖連結使用原始景點座標。

第三人稱以 20／80／150 公尺為層級閾值，帶 3 公尺緩衝。E 需在 20 公尺內且接近路線通視；造訪需在 12 公尺內接地並停留約 850ms。標記檢查以 100 公尺分桶，約每 125ms 篩選候選、碰撞代理遮擋及優先級，每個畫面將保留項目投影到 HTML。畫面最多 10 枚標記；俯瞰以縮放後的畫面間距篩選，密集點略過重疊項。可將其他地區的相同格式資料交給同一個互動管理器。

`poiDiscovered` 及 `poiViewed` 各記時間，`poiVisits` 記實際造訪，收藏、筆記、旅程延用原欄位。標記開關 `poiMarkers` 和這些紀錄同存於 `saunter.v1`。道路探索及拼圖完成條件維持原有流程。
