// Typed port of the 04C-B reference policy, verified by test-chunks.mjs.
import type {ChunkState,SceneChunkIndex,StreamView} from './types'
type Viewer=Pick<StreamView,'position'|'velocity'|'overview'>
type States=Map<string,{state:ChunkState;since:number}>
/** Chunk lifecycle. Every transition not listed here is a contract violation. */
export const TRANSITIONS:Record<ChunkState,Record<string,ChunkState>> = {
  idle: { request: 'queued' },
  queued: { start: 'building', cancel: 'idle' },
  building: { built: 'uploading', fail: 'failed', cancel: 'cancelling' },
  cancelling: { settled: 'idle' }, // the in-flight slice finished; its partial output was disposed
  uploading: { uploaded: 'ready', fail: 'failed', cancel: 'cancelling' },
  ready: { release: 'retiring' },
  retiring: { request: 'ready', expire: 'disposing' }, // hysteresis: coming back before expiry keeps the meshes
  disposing: { disposed: 'idle' },
  failed: { retry: 'queued', abandon: 'idle' },
}
export function transition(state:ChunkState, event:string) {
  const next = TRANSITIONS[state]?.[event]
  if (!next) throw new Error(`illegal chunk transition ${state} --${event}-->`)
  return next
}

/** Distance from point p to an axis-aligned box [minX, minY, maxX, maxY] (0 inside). */
export function boxDistance(p:number[], b:number[]) {
  const dx = Math.max(b[0] - p[0], 0, p[0] - b[2]), dy = Math.max(b[1] - p[1], 0, p[1] - b[3])
  return Math.hypot(dx, dy)
}

/**
 * Priority distance: real distance minus a look-ahead bonus for chunks in the direction of travel.
 * Lower is more urgent. A chunk the traveller will reach in `lookaheadS` seconds ranks like one that close.
 */
export function priorityDistance(p:number[], velocity:number[], box:number[], lookaheadS:number) {
  const d = boxDistance(p, box)
  const speed = Math.hypot(velocity[0], velocity[1])
  if (speed < 0.2 || d === 0) return d
  const cx = (box[0] + box[2]) / 2 - p[0], cy = (box[1] + box[3]) / 2 - p[1]
  const len = Math.hypot(cx, cy) || 1
  const ahead = Math.max(0, (cx * velocity[0] + cy * velocity[1]) / (len * speed))
  return Math.max(0, d - ahead * speed * lookaheadS)
}

/**
 * One scheduling decision. Does not mutate inputs.
 * @param {object} index SceneChunkIndex (chunks[], radii, budgets)
 * @param {{position:number[], velocity:number[], overview?:boolean}} viewer
 * @param {Map<string,{state:string, since:number}>} states current lifecycle states (absent = idle)
 * @param {number} now seconds
 * @returns {{load:string[], cancel:string[], release:string[], expire:string[], keep:string[], deferredByBudget:string[]}}
 */
export function plan(index:SceneChunkIndex, viewer:Viewer, states:States, now:number) {
  const { nearLoadM, nearUnloadM, lookaheadS = 0, minDwellS = 0 } = index.radii
  const cap = index.budgets?.scene?.nearTriangles ?? Infinity
  const st = (id:string) => states.get(id)?.state ?? 'idle'
  const since = (id:string) => states.get(id)?.since ?? now
  const live = (s:string) => ['queued', 'building', 'uploading', 'ready', 'retiring'].includes(s)
  const out:Record<"load"|"cancel"|"release"|"expire"|"keep"|"deferredByBudget",string[]> = { load: [], cancel: [], release: [], expire: [], keep: [], deferredByBudget: [] }
  // Overview (high camera over the whole tile): no near detail at all, massing only.
  const ranked = index.chunks.map(c => ({ c, d: boxDistance(viewer.position, c.visualBoundsLocal),
    pd: priorityDistance(viewer.position, viewer.velocity ?? [0, 0], c.visualBoundsLocal, lookaheadS) }))
    .sort((a, b) => a.pd - b.pd || a.c.chunkId.localeCompare(b.c.chunkId))
  let tris = 0
  for (const { c, d, pd } of ranked) {
    const s = st(c.chunkId)
    const wanted = !viewer.overview && (pd <= nearLoadM || (live(s) && d <= nearUnloadM))
    if (wanted) {
      if (tris + c.estimate.triangles > cap) { // budget: keep the nearest, defer the rest (they stay on massing)
        out.deferredByBudget.push(c.chunkId)
        if (s === 'queued' || s === 'building' || s === 'uploading') out.cancel.push(c.chunkId)
        else if (s === 'ready' && now - since(c.chunkId) >= minDwellS) out.release.push(c.chunkId)
        continue
      }
      tris += c.estimate.triangles
      if (s === 'idle' || s === 'failed' || s === 'retiring') out.load.push(c.chunkId) // retiring -> ready is free
      else out.keep.push(c.chunkId)
    } else if (s === 'queued' || s === 'building' || s === 'uploading') out.cancel.push(c.chunkId)
    else if (s === 'ready') { if (now - since(c.chunkId) >= minDwellS) out.release.push(c.chunkId); else out.keep.push(c.chunkId) }
    else if (s === 'retiring' && now - since(c.chunkId) >= minDwellS) out.expire.push(c.chunkId)
  }
  return out
}

/**
 * Initial-entry order: which chunks to build first after the tile is explorable. Spawn chunk first, then by
 * distance from the spawn. None of these block exploration (massing proxies + collision are already up).
 */
export function spawnOrder(index:SceneChunkIndex, spawn:number[]) {
  return index.chunks.map(c => ({ id: c.chunkId, d: boxDistance(spawn, c.visualBoundsLocal) }))
    .filter(x => x.d <= index.radii.nearLoadM).sort((a, b) => a.d - b.d || a.id.localeCompare(b.id)).map(x => x.id)
}

/** Per-frame work budget (ms) for slicing chunk builds: smaller while moving or after a slow frame. */
export function frameBudget(index:SceneChunkIndex, { moving, lastFrameMs }:{moving:boolean;lastFrameMs:number}) {
  const f = index.budgets.frame
  if (lastFrameMs > 20) return Math.min(2, f.buildMsMoving)
  return moving ? f.buildMsMoving : f.buildMsIdle
}

/** Retry back-off after a failed build: 1 s, 4 s, then abandon (chunk stays on massing). */
export const retryDelayS = (failures:number) => failures >= 3 ? null : 4 ** (failures - 1)
