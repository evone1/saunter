# Phase 04B SceneChunk 串流設計（僅設計）

依規定，本階段**不重構** SceneCanvas，也不改登機證式的載入流程。本文件只定義介面，以及未來接入的位置。

## 1. 為什麼需要

- 目前每次只載入一個圖塊（2 km 格），整格建築在 `buildArchitecture` 內一次建立。
- Phase 04B 的模組化建築在試作區 35 棟約 12.8 萬個三角形。整格（數百棟）全開會遠超 Radeon 880M 的預算，見 final-report 的效能數據。
- 所以需要按距離分塊載入：近處細節、中距離量體、遠處合併輪廓。

## 2. SceneChunk（schema 已存在，`$defs.SceneChunk`）

```ts
type SceneChunk = {
  chunkId: string            // `${tileId}/c${i}_${j}`，圖塊內 250 m 方格
  tileId: string
  boundsLocal: [minE, minN, maxE, maxN]     // EPSG:3826 圖塊公尺
  assets: { kind: 'recipe-set'|'glb'|'card-atlas'; path: string; lod: 0|1|2 }[]
  loadRadiusM: number        // 例：近細節 190（=StyleProfile.lod.nearDetailM）
  unloadRadiusM: number      // 例：260，與載入半徑的差距作為遲滯，避免來回切換
  budget: { triangles: number; drawCalls: number; textureMB: number }
}
```

## 3. 執行期介面（未來新增，不改既有呼叫端）

```ts
interface ChunkStreamer {
  /** 每幀由 islandScene.update 呼叫；只排程，不阻塞主執行緒 */
  update(camera: THREE.Camera, overview: boolean): void
  /** 已載入 chunk 的統計，接到既有 GIS 診斷面板（F3） */
  stats(): { loaded: number; triangles: number; pending: number }
  dispose(): void
}
```

- **建立**：沿用 `runSliced(steps, budgetMs, stop)` 分片機制，也就是現有 deferred details 的作法。每片產生數棟建築，每幀不超過約 6 ms。
- **合批單位**：每個 chunk 自己一組 Kit，每材質一個 Mesh，所以 chunk 數 × 15 就是 draw call 上限。
- **卸載**：dispose chunk 的 geometry。材質由 Kit 共用，在圖塊 dispose 時才釋放，現行 `islandScene.dispose` 已經涵蓋。
- **碰撞**：不受串流影響。角色碰撞仍是整格 GIS 足跡，在圖塊載入時一次建立（BVH 不變）。
- **LOD**：
  - near：完整模組。
  - mid：Phase 04B 的量體 Kit，約 13 tris／棟，加上屋頂色。
  - far：既有 regional 建築，或合併輪廓。
- **確定性**：recipe 由 seed 決定，同一個 chunk 重新載入時外觀完全相同，不會閃變。

## 4. 接入點（下一階段）

1. `islandScene.ts`：把現在的 `createPhase04b(... {mode:'tile'})` 改成 `createChunkStreamer(geo, structure, materials, chunks)`。
2. `architecture.ts`：既有的 `phase04b.handles(id)` 改為「該棟屬於任何 chunk」。既有 regional 外觀只在 far 帶顯示，或在 chunk 尚未載入前暫代。
3. 資料：`data-src/phase04/chunks/<tileId>.json` 由匯出腳本依 250 m 格切分 recipe set 產生，並交由 validate 檢查預算。

## 5. 驗收條件（下一階段）

- 第三人稱以 1.4 m/s 行走，不出現 > 50 ms 的單幀尖峰，也就是不能有建立時的卡頓。
- 載入或卸載 3 次後，`renderer.info.memory.geometries` 回到基準。
- 在 1440×900、Balanced 設定下，任何位置都維持 60 FPS 以上（Radeon 880M）。
