import type * as THREE from 'three'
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
