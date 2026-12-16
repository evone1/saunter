# Phase 04C-B SceneChunk 串流契約

日期 2026-12-16。作者 Claude Code。**狀態：提案，等待 Codex 在 HANDOFF 回覆「確認」後才開始 04C-F。**

本文件取代 `phase-04b-streaming-design.md` 的草案（250 m 單層格），改為以實測為依據的兩層格。
本階段**沒有**修改 `SceneCanvas.vue`、`islandScene.ts` 或任何渲染端模組。本次只交付以下內容：

| 交付項目 | 檔案 |
|---|---|
| 資料格式 | `SceneChunkIndex` schema |
| 匯出腳本 | `scripts/phase04c/export-chunks.mjs` |
| 11 個圖幅的分區索引 | `data-src/phase04/chunks/*.json` |
| 閘門規則 | `validate.mjs` 的 `gateChunkIndex` |
| 可執行的參考策略 | `scripts/phase04c/chunk-policy.mjs` |
| 介面測試 | `scripts/phase04c/test-chunks.mjs`（78 項） |

## 1. 現況與瓶頸（實測）

量測環境：白沙港埠 `3826-E186000-N2472000`（537 棟，最密的圖幅），暖快取，HeadlessChrome，ANGLE D3D11，1440×900。每種情境 2 輪。
- 腳本：`scripts/phase04c/probe-load-stages.mjs`
- 原始資料：`artifacts/phase04c/04c-b/load-stages.json`
- 量測時沒有修改任何程式，只讀取 app 本身的 `performance.measure('saunter:*')`。

### 1.1 進入圖幅的時間線（正式版，第 2 輪，ms）

| 步驟（`islandScene.ts`） | 開始 | 耗時 | 內容 | 探索前必要？ |
|---|---|---|---|---|
| data | 5 | 191 | 圖幅 JSON 與 manifest | 是 |
| structure | 211 | 206 | 道路帶、建物足跡、**碰撞輪廓** | 是 |
| appearances | 474 | 69 | 立面描述 | 是（輕量） |
| materials-models | 616 | 658 | 材質、貼圖、GLB | 部分 |
| terrain-ocean | 1274 | 1293 | 地形網格加上色、海面、礁岸 | 地形是；細部上色可延後 |
| architecture | 2571 | 457 | 全圖幅建築（區域立面） | 量體是；高細節否 |
| living-ground-bvh | 3037 | 2527 | 生活地表、門檻（碰撞）、BVH | 門檻與 BVH 是；視覺部分可延後 |
| （未量測） | — | 約 1900 | VRM 解碼、GC、等待下一幀 | — |
| coreWorldReady | 7310 | | | |
| traveler、compile | 7310 | 約 370＋190 | 角色就位、shader 預編譯 | 是 |
| 首幀 | 8818 | 約 1000 | 第一次完整繪製 | 是 |
| **timeToExplore** | **9842** | | 兩輪分別為 9.8／11.1 s | |
| 背景細節 | 9842 | 約 11400 | meadow 6.7 s、nearby-planting 4.1 s、road-details 0.3 s（已切片） | 否（已延後） |

### 1.2 04B 高細節建築整圖幅開啟（`?phase04b=tile`）

| 指標 | 正式版 | 04B pilot（35 棟） | 04B tile（537 棟） |
|---|---|---|---|
| 可探索時間 | 9.8–11.1 s | 10.1–10.4 s | **13.3–13.5 s** |
| architecture 步驟 | 0.46–0.53 s | 0.82–0.89 s | **3.47–3.61 s** |
| 04B 近景三角形 | — | 127,946 | **1,616,163** |
| 畫面三角形（renderer.info） | 375k | 367k | **3.46 M** |
| JS heap | 209–453 MB | 228–232 MB | **1.16–1.35 GB** |

### 1.3 結論

1. 現在 10–13 s 的載入時間，主要**不是**建築造成。正式版的建築只占 0.5 s；地表、BVH、地形上色、VRM、首幀合計約 7 s。
2. 但只要把高細節建築開到整圖幅，就會多 3 s 的建立時間、10 倍的三角形和 1 GB 的 heap。因此**高細節建築一定要串流**，而且串流單位要夠小，讓單次建立不會造成卡頓。
3. 碰撞只依賴 `structure`（0.2 s，整圖幅 2D 足跡），和建築幾何無關。所以串流建築外觀**不會**產生「走進沒有碰撞的區域」的問題，前提是碰撞仍然在探索前整格建立（本契約的不變條件）。
4. 本契約之外、但影響最大的優化建議（Codex 範圍，見 §11）：living-ground-bvh 的視覺部分延後；地形上色分兩段；`inRing`／`segmentDistance`／`coastDistance` 加空間索引（這些是 CPU 熱點的候選，需要 Codex 先 profile 確認）。

## 2. 分區大小評估

資料：`scripts/phase04c/chunk-density.mjs` → `artifacts/phase04c/04c-b/density.json`。11 個圖幅、1,921 棟、以質心歸屬。

成本模型：以 1.2 的實測換算，每棟約 3,010 個三角形、6.5 ms。

| 格大小 | 有建物的格數 | 每格最多 | P95 | 中位數 | 跨界建物 | 最密格（04B 細節） | 最密格建立時間 |
|---|---|---|---|---|---|---|---|
| 100 m | 355 | 32 | 17 | 3 | 31% | 117k 三角形 | 0.91 s |
| **125 m** | **270** | **42** | **22** | **5** | **24%** | **154k 三角形** | **1.2 s（主執行緒總量）** |
| 200 m | 143 | 88 | 40 | 9 | 17% | 322k 三角形 | 2.5 s |
| 250 m | 103 | 92 | 59 | 14 | 12% | 336k 三角形 | 2.6 s |

**選擇：兩層格**

- **detail chunk 125 m**：高細節建築的串流單位。最密格 42 棟，以 4 ms/幀切片約 70 幀（約 1.2 s）建完。跑步（4.5 m/s）穿越一格需要 28 s，預載時間充足。
- **group 250 m**（= 2×2 detail）：保留給中景合併 LOD、植栽與貼花的分區，以及量體可見性的分組。本階段只在索引中標出 `groupId`。
- **為什麼不用 250 m**：單格最多 92 棟，約 34 萬三角形。進入一格就要吃掉一半的近景預算，建立時間 2.6 s 也太長。
- **為什麼不用 100 m**：格數多 30%，跨界更多；在 150 m 半徑內要同時管理約 12 個 chunk，draw call 與排程成本上升，收益卻很小（最密格只少 25%）。
- **對齊**：圖幅原點都是 1000 m 的倍數，125 可以整除 1000，所以每個圖幅都切到**同一張全域格**，chunk ID 在不同圖幅之間一致。

## 3. 資料格式

Schema：`data-src/phase04/schemas/phase04.schema.json` 的 `$defs.SceneChunkIndex` 與 `$defs.SceneChunk`，由 `scripts/phase04/build-schema.mjs` 產生。它取代 04A 提案中沒有被任何資料或程式使用的 `SceneChunk`。

- 檔案：`data-src/phase04/chunks/<tileId>.json`，由 `node scripts/phase04c/export-chunks.mjs` 產生。
- 執行期路徑：`public/assets/phase04/chunks/<tileId>.json`，加 `--publish` 參數產生。**要等契約確認後再發佈。**

```jsonc
{
  "$type": "SceneChunkIndex", "schemaVersion": 1,
  "tileId": "3826-E186000-N2472000", "crs": "EPSG:3826",
  "tileOrigin": [186000, 2472000], "tileSizeM": [2000, 2000],
  "grid": { "detailSizeM": 125, "groupSizeM": 250, "anchor": [0, 0] },
  "ownership": "footprint-area-centroid, absolute EPSG:3826 rounded to 1 mm, half-open cells",
  "source": { "path": "public/assets/scenes/liu-qiu/3826-E186000-N2472000.json", "buildingsSha256": "…", "buildings": 537,
              "wholeBuildingsPath": "public/assets/scenes/liu-qiu.catalog.json", "fragmentsOwnedByWholeRing": 0 },
  "generator": "scripts/phase04c/export-chunks.mjs@1",
  "cost": { "trianglesPerBuilding": 3010, "buildMsPerBuilding": 6.5, "drawCallsPerChunk": 15 },
  "radii": { "nearLoadM": 150, "nearUnloadM": 200, "midLoadM": 400, "midUnloadM": 480, "lookaheadS": 2.5, "minDwellS": 3 },
  "budgets": {
    "chunk": { "triangles": 160000, "drawCalls": 16, "buildMs": 300 },
    "frame": { "buildMsMoving": 4, "buildMsIdle": 8, "attachPerFrame": 1, "textureUploadsPerFrame": 2, "textureUploadBytesPerFrame": 4194304 },
    "scene": { "nearTriangles": 900000, "drawCalls": 300, "gpuTextureMB": 256 }
  },
  "chunks": [{
    "chunkId": "3826-c125-E186625-N2472500", "level": "detail", "groupId": "3826-c250-E186500-N2472500",
    "cell": [186625, 2472500, 186750, 2472625],          // 絕對 EPSG:3826，半開區間
    "cellLocal": [625, 500, 750, 625],                    // 圖幅區域公尺（x=東, y=北）
    "visualBoundsLocal": [618.4, 497.1, 761.0, 640.2],    // 擁有建物足跡的聯集 + 2 m；可以超出 cell
    "buildings": ["osm:way:…", "…"],                      // 已排序
    "counts": { "buildings": 38 },
    "estimate": { "triangles": 114380, "buildMs": 247, "drawCalls": 15 },
    "assets": []                                          // 選用：之後的 recipe-set、GLB、貼圖
  }]
}
```

### 3.1 ID 與座標

| 項目 | 規則 |
|---|---|
| chunk ID | `3826-c125-E<minE>-N<minN>`，minE、minN 是 125 的倍數（絕對 EPSG:3826 公尺） |
| group ID | `3826-c250-E<minE>-N<minN>` |
| 建物 ID | `osm:way:<id>`，沿用既有 ID，**不得改動** |
| 座標 | `cell` 用絕對 EPSG:3826；`cellLocal`／`visualBoundsLocal` 用圖幅區域公尺。Three.js 對應為 `x = 東`、`z = −北` |

### 3.2 唯一所有權（跨分區建物）

- 一棟建物**只屬於一個** detail chunk：外框**面積質心**所在的那一格。
- 質心先換成絕對座標，再取到 1 mm；格子是半開區間 `[min, max)`，所以正好落在邊界上的質心屬於東側／北側那一格。這兩點保證結果穩定，不會因浮點誤差在兩格間跳動。
- 被圖幅邊界裁切的建物，在圖幅 JSON 中只是片段；catalog 的 `wholeBuildings` 保有完整外框。**所有權一律用完整外框的質心計算**，所以同一棟建物在兩個圖幅會得到同一個 chunk ID（測試：53 棟共用建物，0 衝突）。
- 跨格的建物由擁有它的 chunk 整棟建立，不切割。chunk 的 `visualBoundsLocal` 會包含整棟，排程與剔除都用它，不用 `cell`。
- 閘門會用 GIS 原檔重算每一棟的歸屬，任何手改或過期的索引都會被擋下（§9）。

## 4. 狀態機

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> queued: request
  queued --> idle: cancel
  queued --> building: start
  building --> uploading: built
  building --> cancelling: cancel
  building --> failed: fail
  cancelling --> idle: settled（丟棄部分結果並 dispose）
  uploading --> ready: uploaded（同一幀：顯示高細節、隱藏該 chunk 的量體）
  uploading --> cancelling: cancel
  uploading --> failed: fail
  ready --> retiring: release（顯示量體、隱藏高細節，暫不釋放）
  retiring --> ready: request（在遲滯時間內回來，不重建）
  retiring --> disposing: expire（minDwellS 之後）
  disposing --> idle: disposed（釋放幾何、release 資源）
  failed --> queued: retry（第 1 次失敗後 1 s、第 2 次後 4 s）
  failed --> idle: abandon（第 3 次失敗；停在量體）
```

- 轉移表在 `chunk-policy.mjs` 的 `TRANSITIONS`。不在表中的轉移視為違反契約，`transition()` 會拋出錯誤。
- **任何狀態下量體都存在**。高細節只是覆蓋在量體上，兩者在同一幀交換，畫面上每棟建物都只有一種表示（不重複、不空白）。

## 5. 排程

| 參數 | 值 | 依據 |
|---|---|---|
| 近景載入 `nearLoadM` | 150 m（以優先距離計） | 行走霧起點為 160–290 m；`StyleProfile.lod.nearDetailM` = 190 |
| 近景卸載 `nearUnloadM` | 200 m（以實際距離計） | 遲滯 50 m（閘門要求 ≥ 20 m） |
| 最短停留 `minDwellS` | 3 s | 避免在邊界來回走動造成反覆建立 |
| 預看 `lookaheadS` | 2.5 s | 跑步 4.5 m/s 約 11 m；行走 1.8 m/s 約 4.5 m |
| 中景（保留）`midLoadM`／`midUnloadM` | 400／480 m | group 250 m 合併 LOD 的預留欄位 |

- **距離**：玩家位置到 chunk `visualBoundsLocal` 的 2D 最短距離；位於範圍內時為 0。
- **優先距離** = 距離 − (行進方向夾角 cos⁺) × 速度 × `lookaheadS`。前方的 chunk 比後方同距離的 chunk 先建。
- **要求條件**：`優先距離 ≤ nearLoadM`；或 chunk 已存在（queued／building／uploading／ready／retiring）且 `距離 ≤ nearUnloadM`。
- **場景預算**：依優先順序累加 `estimate.triangles`，超過 `budgets.scene.nearTriangles`（900k）的 chunk 延後（`deferredByBudget`），維持量體。已 ready 的會在停留時間過後退役。測試確認白沙港埠在任何 chunk 中心最多約 32 萬三角形，遠低於上限。
- **俯瞰模式**（overview）：不要求任何近景 chunk，全部使用量體。
- **初始出生點**：`spawnOrder()` 先建出生點所在的 chunk，再依距離。**都不阻擋探索**（§7）。
- **每幀預算**：
  - 建立：移動中 4 ms、靜止 8 ms；上一幀超過 20 ms 時降到 2 ms（`frameBudget()`）。
  - 主執行緒同時只建一個 chunk。
  - 每幀最多掛上 1 個 chunk、初始化 2 張貼圖（≤ 4 MB）。
  - 掛上前先 `renderer.compileAsync` 預熱 shader，沿用現有 `prepareForDraw`。

## 6. TypeScript 介面契約

建議由 Codex 新增 `src/scene/streaming/`（04C-F）。Claude 擁有資料型別與索引，Codex 擁有執行期實作。

```ts
// src/scene/streaming/types.ts —— 和 SceneChunkIndex schema 一一對應（資料型別由 Claude 維護）
export type ChunkId = string                                   // '3826-c125-E186625-N2472500'
export type ChunkState = 'idle'|'queued'|'building'|'cancelling'|'uploading'|'ready'|'retiring'|'disposing'|'failed'
export type Box2 = [minX: number, minY: number, maxX: number, maxY: number]
export interface SceneChunk {
  chunkId: ChunkId; level: 'detail'; groupId: string
  cell: Box2; cellLocal: Box2; visualBoundsLocal: Box2
  buildings: string[]                                          // 'osm:way:<id>'
  counts: { buildings: number }; estimate: { triangles: number; buildMs: number; drawCalls: number }
  overBudget?: boolean; assets?: { kind: 'recipe-set'|'glb'|'texture'|'card-atlas'; path: string; lod: 0|1|2; bytes?: number }[]
}
export interface SceneChunkIndex {
  $type: 'SceneChunkIndex'; schemaVersion: 1; tileId: string; crs: 'EPSG:3826'
  tileOrigin: [number, number]; tileSizeM: [number, number]
  grid: { detailSizeM: number; groupSizeM: number; anchor: [0, 0] }
  radii: { nearLoadM: number; nearUnloadM: number; midLoadM?: number; midUnloadM?: number; lookaheadS?: number; minDwellS: number }
  budgets: { chunk: { triangles: number; drawCalls: number; buildMs: number }
             frame: { buildMsMoving: number; buildMsIdle: number; attachPerFrame: number; textureUploadsPerFrame: number; textureUploadBytesPerFrame: number }
             scene: { nearTriangles: number; drawCalls: number; gpuTextureMB: number } }
  chunks: SceneChunk[]
}

// —— 執行期（Codex 實作）——
export interface ResourceHandle<T> { readonly value: T; release(): void }   // release 可重複呼叫，只生效一次
export interface ResourceCache {
  /** 同一個 key 共用同一份資源；最後一個 release 之後，經 graceS 才 dispose（LRU） */
  acquire<T>(key: string, create: () => T | Promise<T>, dispose: (value: T) => void): Promise<ResourceHandle<T>>
  stats(): { entries: number; refs: number; bytesEstimate: number }
  dispose(): void                                              // 圖幅拆除：不論引用數，全部釋放
}
export interface ChunkBuildContext {
  signal: AbortSignal                                          // 圖幅或 chunk 取消
  frameBudgetMs(): number                                      // 本幀可用的毫秒數（policy.frameBudget）
  resources: ResourceCache                                     // 材質、貼圖、共用幾何
}
export interface ChunkBuildResult {
  object: THREE.Object3D                                       // 尚未掛上場景
  buildings: string[]; triangles: number; drawCalls: number
  dispose(): void                                              // 只釋放本 chunk 擁有的幾何；release 自己的 handle
}
export interface ChunkBuilder {                                // 先做 04B 建築；之後可加 vegetation／decals
  readonly kind: 'buildings'|'vegetation'|'decals'|'props'
  /** 產生器，在迴圈邊界 yield（沿用 timeSlice.ts 的 Steps<T>）；看到 signal.aborted 必須 return */
  steps(chunk: SceneChunk, ctx: ChunkBuildContext): Generator<void, ChunkBuildResult, void>
}
export interface MassingLayer {                                // 整圖幅量體：探索前建好
  setChunkHidden(id: ChunkId, hidden: boolean): void           // 和高細節的顯示在同一幀切換
  readonly triangles: number
}
export interface StreamView { position: [number, number]; velocity: [number, number]; overview: boolean; frameMs: number }
export interface StreamProgress { nearWanted: number; nearReady: number; pending: number; failed: number; settled: boolean }
export interface StreamStats {
  loaded: number; queued: number; building: number; retiring: number; failed: number; cancelled: number
  nearTriangles: number; drawCalls: number; longestSliceMs: number; lastChunkBuildMs: number
}
export interface ChunkStreamer {
  readonly index: SceneChunkIndex
  start(spawn: [number, number]): void                         // 可探索之後才呼叫
  update(view: StreamView, nowS: number): void                 // 每幀由 islandScene.update 呼叫，只排程與推進切片
  stateOf(id: ChunkId): ChunkState
  visibleRepresentation(buildingId: string): 'massing'|'near'  // 測試用：每棟只會有一種
  progress(): StreamProgress
  onProgress(cb: (p: StreamProgress) => void): () => void
  stats(): StreamStats
  dispose(): void                                              // 冪等：中止全部工作、dispose 全部 chunk、不再掛上任何東西
}
export function createChunkStreamer(input: {
  index: SceneChunkIndex; root: THREE.Object3D; massing: MassingLayer
  builders: ChunkBuilder[]; resources: ResourceCache; signal: AbortSignal
  prepare?: (object: THREE.Object3D) => Promise<void>         // = SceneCanvas.prepareForDraw
}): ChunkStreamer
```

`islandScene` 回傳的 scene 物件新增一個**選用**欄位 `streaming?: ChunkStreamer`。未啟用時為 `undefined`，所有既有行為不變。

## 7. 初始探索策略

### 7.1 進入前必要（「已可探索」之前必須完成）

| 項目 | 來源 | 理由 |
|---|---|---|
| 地形網格（可先用基本上色） | `structure.terrain` | 角色站立、相機避障 |
| 道路網格 | `structure.roads` | 地面碰撞與道路探索進度 |
| **全圖幅建物碰撞足跡** | `structure.buildings[].collision` | 角色不能走進沒有碰撞的區域：碰撞永遠整格建立，**不參與串流** |
| 門檻、水域碰撞、BVH | `living.thresholds`、`gridBlockReason` | 同上 |
| **全圖幅建築量體** | 正式版：現有 `buildArchitecture`；04B：low Kit（537 棟約 6.6k 三角形） | 每個碰撞足跡都有看得見的體積，不會出現隱形牆 |
| 出生點與角色 | `spawnFor`、VRM | |
| 基本海面與天空 | `buildEnvironment` | |
| shader 預編譯與首幀 | `prepareForDraw` | 避免一開始就卡頓 |

### 7.2 探索中逐步載入

| 項目 | 方式 |
|---|---|
| 高細節建築立面（04B near Kit） | 本契約的 detail chunk 串流 |
| 遠處植栽、草甸、貼花 | 沿用 `finishDetails`（已切片）；之後可改為 group 250 m 串流 |
| 裝飾物件、高細節 GLB | `SceneChunk.assets[]`，由 ChunkBuilder 載入 |
| 局部高解析貼圖 | `ResourceCache`；先用 far 版，近時換 near 版（04C-A 交付了兩種） |
| 非必要視覺附件（招牌、冷氣、水塔細節） | 跟著所屬建物的 chunk |

- **不得因為等待非必要美術資產而延長 loading**。出生點 chunk 可以在 `scenery` 階段先開始建，但只能是「有上限的提前開始」：
  - 最多 600 ms，超過就交給串流繼續，不等待。
  - 預設關閉，量測證實有幫助後再開。
- **「已可探索」訊號**：沿用 `__saunterLoad.marks.timeToExplore` 與 `loadView.status = 'ready'`，條件不變（§7.1 全部完成，加上首幀）。

### 7.3 Loading UI

- 保留登機證式 loading 與 6 個真實階段（`SceneStage` 不變）。
- 可探索後，底部的「正在補齊沿途風景」（`loadView.background`）改為依真實狀態顯示：條件為 `finishDetails` 未完成，**或** `streaming.progress().settled === false`。
- `settled` 的定義：出生點 150 m 內的 chunk 都已 ready 或已放棄（abandoned）。
- 不用計時器，也不用假進度；可以選擇顯示 `nearReady / nearWanted`。
- UI 文字與樣式由 Claude 在 Codex 完成 04C-F 之後接上（SceneCanvas 的 UI 層，屆時登記鎖定）。

## 8. 資源、取消、失敗與防漏

### 8.1 資源共用與引用計數

| 資源 | 擁有者 | 生命週期 |
|---|---|---|
| 貼圖 | 既有 `createTexturePool`（已計數） | 圖幅 |
| Kit 材質（`createKitMaterials`） | 圖幅；經 `ResourceCache` 取得 | 圖幅 dispose 時釋放，**chunk 不得 dispose 共用材質** |
| chunk 幾何（Kit.build 的合併 Mesh） | chunk | `disposing` 時 dispose |
| 共用幾何（例如 instanced 附件原型） | `ResourceCache`，key = 原型 ID | 引用數 0 之後經 grace 釋放 |
| RegionProfile／StyleProfile／recipe-set | `ResourceCache`，key = 路徑 | 圖幅 |

- Mesh 設定 `userData.sharedGeometry` 或 `userData.sharedMaterial` 的，沿用 `islandScene.dispose` 的既有慣例：不會被重複釋放。

### 8.2 非同步取消與快速切換圖幅

- `loadIslandScene` 建立一個 `AbortController`，傳給 streamer。SceneCanvas 現有的 `gridLoad` token 與 `isCurrent()` 不變。
- `scene.dispose()` **最先**呼叫 `streaming.dispose()`，依序：
  1. abort 中止所有工作。
  2. 正在執行的產生器 `return()`，部分結果的 Kit 立刻 dispose。
  3. ready 與 retiring 的 chunk dispose。
  4. `ResourceCache.dispose()`。
- 每次掛上場景之前都要檢查 `signal.aborted`。被取消的工作**永遠不會**掛到任何場景上，也不會在舊場景上 resolve。
- 單一 chunk 離開範圍時：building／uploading → `cancelling`，等當前切片結束，丟棄結果後回到 `idle`。

### 8.3 載入失敗與 fallback

- 單棟失敗：沿用 04B 的 try/catch，計入 `failed`。該棟在 chunk 內保留量體，chunk 本身不算失敗。
- chunk 失敗（例外、資源 404）：進入 `failed`，量體保持可見，第 1 次失敗後 1 s、第 2 次失敗後 4 s 重試；**第 3 次失敗即放棄**，停在量體（共最多 3 次建立；2026-12-16 依 Codex 確認時提出的歧義修正，與驗收 #11 一致）。記錄在 `stats()` 與 F3 診斷面板。
- 索引缺少或格式錯誤時：**不啟用串流**，退回現有行為（正式版建築，或 04B 一次建立），並顯示 console 警告。
- 總開關：`?phase04c-stream=off` 強制關閉。串流在驗收前只會在 `?phase04b=tile` 底下啟用。

### 8.4 防止重複、接縫與洩漏

| 風險 | 機制 | 驗證 |
|---|---|---|
| 重複建物 | 唯一所有權（§3.2）；量體與高細節同幀互斥 | 閘門 `chunk.duplicate-owner`；執行期 `visibleRepresentation()` 抽查 |
| chunk 接縫 | 建物整棟屬於一個 chunk，不切割；地形與道路整圖幅，不分塊 | 不需要接縫處理 |
| 跨圖幅重複 | 一次只載入一個圖幅；ID 全域一致，未來快取可共用 | 測試：53 棟共用，0 衝突 |
| 洩漏 | chunk 只擁有自己的幾何；共用資源走 `ResourceCache` 計數 | 驗收 §10 的記憶體項目 |

## 9. 模組責任與資料流

```mermaid
flowchart LR
  GIS["GIS 圖幅 JSON（唯讀）\n+ catalog.wholeBuildings"] --> EXP["export-chunks.mjs（Claude）"]
  EXP --> IDX["data-src/phase04/chunks/*.json\nSceneChunkIndex"]
  IDX --> GATE["validate.mjs gateChunkIndex（Claude）\n重算所有權、hash、預算、遲滯"]
  GATE -->|--publish| PUB["public/assets/phase04/chunks/"]
  PUB --> IS["islandScene.ts（共用，Codex 鎖定）\n建立 streamer、量體、AbortController"]
  IS --> ST["src/scene/streaming/*（Codex）\nChunkStreamer、ResourceCache、MassingLayer"]
  POL["chunk-policy.mjs（Claude 參考實作）\nplan／transition／frameBudget"] -.移植或對照.-> ST
  ST --> B["ChunkBuilder: 04B buildings（Codex）\n使用 recipe.ts（Claude）+ kit/building/temple（Codex）"]
  ST --> SC["SceneCanvas.vue\n渲染迴圈呼叫 update（Codex）\nloading 提示文字（Claude）"]
```

| 模組 | 擁有者 | 04C-F 期間 |
|---|---|---|
| `SceneChunkIndex` schema、`export-chunks.mjs`、`gateChunkIndex`、`chunk-policy.mjs`、`test-chunks.mjs` | Claude | 需要欄位或規則調整時，Codex 在 HANDOFF 提出，由 Claude 修改 |
| `src/scene/streaming/*`（新增） | Codex | 新模組，Codex 擁有 |
| `islandScene.ts` 接入 | Codex（**需在 TASK_BOARD 鎖定**） | Claude 不修改 |
| `architecture.ts` 的 `phase04b.handles()` | Codex（改動通知 Claude） | |
| `src/scene/phase04b/index.ts` | 規則層屬 Claude；拆出「每個 chunk 一組 Kit」需要協調 | 建議 Codex 在 index.ts 新增 `createPhase04bChunkBuilder()`，Claude 審查資料介面 |
| `SceneCanvas.vue` 的 update 呼叫 | Codex | |
| `SceneCanvas.vue` 的 loading 提示 | Claude | 04C-F 合併後再改 |

## 10. 效能預算與驗收標準（04C-F）

環境：Radeon 880M、ANGLE D3D11、1440×900、Balanced。比較對象為同 commit 的正式版和 `?phase04b=tile` 一次建立版本，交替量測 ≥ 2 輪。

| # | 項目 | 合格 |
|---|---|---|
| 1 | `?phase04b=tile` 加串流的可探索時間 | ≤ 正式版 + 0.5 s（白沙港埠暖快取：目前正式版 9.8–11.1 s；一次建立版 13.3–13.5 s） |
| 2 | 行走 1.8 m/s 與跑步 4.5 m/s，各 60 s 穿越 ≥ 6 個 chunk 邊界 | 平均 ≥ 60 FPS；無 > 50 ms 單幀；P99 ≤ 25 ms；1% low ≥ 45 FPS |
| 3 | 單一切片 | `longestSliceMs` ≤ 8 ms（靜止）／≤ 5 ms（移動） |
| 4 | 近景三角形與 draw call | 任何位置 `nearTriangles` ≤ 900k；draw call ≤ 300 |
| 5 | 重複 | 每幀抽查 100 棟，`visibleRepresentation` 只會是一種；畫面無 z-fighting |
| 6 | 記憶體 | 在圖幅內來回 3 趟後，`renderer.info.memory.geometries` 回到基準 ±5；強制 GC 後 heap ≤ 正式版 + 60 MB（一次建立版目前為 +0.9 GB） |
| 7 | 卸載 | 離開圖幅後 geometries 回到進入前的基準；streaming 群組已移除 |
| 8 | 取消 | 建立中快速切換圖幅 5 次：無 console error；舊圖幅沒有任何掛上的物件；geometries 回到基準 |
| 9 | 碰撞 | 串流開與關的碰撞探針結果完全一致（0 差異）；BVH 射線誤差 0 |
| 10 | 確定性 | 同一 chunk 卸載後重載，幾何 hash 相同 |
| 11 | 失敗 | 模擬 recipe 404 或 builder 例外：量體維持可見、可繼續探索、3 次後放棄、F3 顯示 |
| 12 | 回歸 | 未開 flag 的正式版：03E-4C 回歸、UI QA 27/27、scene:check、build、vue-tsc ≤ 14 全部不變 |

## 11. 給 Codex 的實作指引

1. **先移植排程，再接渲染**：把 `scripts/phase04c/chunk-policy.mjs` 移植到 `src/scene/streaming/policy.ts`（或直接比照），並讓 `test-chunks.mjs` 的行為測試對 TS 版本也成立。之後才接 Three.js。
2. **量體層**：建議整圖幅一個合併的量體 Mesh，加上每頂點 `chunkIndex` 屬性，再用一張 1D 可見性 DataTexture 在 vertex shader 收合被隱藏 chunk 的頂點，達到 1 個 draw call 並可逐 chunk 隱藏。若不想動 shader，fallback 是每個 chunk 一組量體 Mesh（約 52 個 chunk × 1–2 材質）。
3. **04B 建築拆 chunk**：
   - 現在的 `createPhase04b` 是一個圖幅一組 near／low Kit，`finish()` 一次合併。
   - 改為每個 chunk 一組 near Kit。`add()` 只處理該 chunk 的 `buildings`，然後 `build(kitMaterials)` 產生該 chunk 的 Mesh。
   - `kitMaterials` 圖幅共用，經 `ResourceCache` 取得。
   - `recipe` 由 seed 決定，重載結果相同。
   - `neighbours`（派對牆判定）使用整圖幅的足跡索引，不受 chunk 邊界影響。
4. **把 `add()` 改成產生器**：每棟 yield 一次（最密 chunk 38–42 棟，每棟約 6.5 ms → 一棟就超過 4 ms 時，下一幀再繼續）。一棟本身超過 8 ms 的情況（廟宇約 20–30 ms）要再拆成子步驟（主體、屋頂、裝飾）。
5. **掛上**：`Kit.build` 完成 → `prepare(object)`（compileAsync 與貼圖上傳）→ 同一幀 `root.add(object)` 並 `massing.setChunkHidden(id, true)`。
6. **重用既有機制**：`timeSlice.runSliced` 的切片、`prepareForDraw` 的預熱、`islandScene.dispose` 的 `sharedGeometry` 慣例。
7. **載入時間（本契約之外，但效益最大）**：
   - `living-ground-bvh`（2.5 s）：把視覺部分移到 `finishDetails`，探索前只保留門檻與碰撞。
   - `terrain-ocean`（1.3 s）：細部地表上色（`paintTerrainDetail`）延後。
   - 先 profile；若 `inRing`／`segmentDistance`／`coastDistance` 確認是熱點，再加空間索引（未經量測，屬建議）。
   - 檢查約 1.9 s 未量測的空檔（推測是 VRM 解碼）。
8. **鎖定**：開工前在 TASK_BOARD 登記 `islandScene.ts`；若要改 `src/scene/phase04b/index.ts` 的公開介面，在 HANDOFF 通知 Claude。

## 12. 回退

- 本次只新增資料、閘門與測試，沒有執行期變更：`git revert <04C-B commit>`。
- 04C-F 上線後的回退：
  - `?phase04c-stream=off` 關閉串流。
  - 串流只在 `?phase04b=tile` 下啟用；正式版預設不受影響。
  - 量體與碰撞獨立於串流，所以串流出錯時場景仍可探索。

## 13. 重產與測試

```
node scripts/phase04c/chunk-density.mjs         # 分區密度評估 → artifacts/phase04c/04c-b/density.json
node scripts/phase04c/export-chunks.mjs         # 11 個 SceneChunkIndex → data-src/phase04/chunks/
node scripts/phase04c/test-chunks.mjs           # 78 項介面與策略測試
node scripts/phase04/test-gate.mjs              # 59 項（含 8 項分區閘門）
node scripts/phase04c/probe-load-stages.mjs 2   # 載入階段實測（需要 dev server 5190 與 CDP 9310）
```
