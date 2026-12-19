import type { SaunterState } from '../types'
import gridIndex from '../data/geography/liuqiu-grid-index.json'

// Exploration record (足跡、拼圖進度、收藏、筆記、旅程).
// - Guests: this browser tab only (sessionStorage). Survives a reload, not
//   closing the tab, and is never sent anywhere.
// - Signed-in travellers: stored on the server per account (stores/travelState.ts).
// The pre-account record under localStorage "saunter.v1" is neither read,
// changed nor deleted here; see docs/feature-poi-photo-memories.md §15.
export const GUEST_STATE_KEY='saunter.guest.state.v1'
/** Legacy device-wide key, kept untouched. Exported only so docs/tests can name it. */
export const LEGACY_STATE_KEY='saunter.v1'

const initial:SaunterState={schemaVersion:3,visited:[],visitedSegments:[],poiVisits:[],poiDiscovered:{},poiViewed:{},poiMarkers:true,completed:[],completedGridIds:[],gridCompletedAt:{},gridRoadVisits:{},favorites:[],notes:[],itineraries:[],activeTab:'足跡'}
export const emptyState=():SaunterState=>structuredClone(initial)

/** Fills missing fields and folds legacy grid ids into the current grid. Never throws. */
export function normalizeState(data:unknown):SaunterState{
  if(!data||typeof data!=='object'||Array.isArray(data))return emptyState()
  try{
    const raw=data as Partial<SaunterState>
    const state:SaunterState={...emptyState(),...structuredClone(raw),schemaVersion:3,visitedSegments:raw.visitedSegments||[],poiVisits:raw.poiVisits||[],completedGridIds:raw.completedGridIds||[],gridCompletedAt:raw.gridCompletedAt||{},gridRoadVisits:raw.gridRoadVisits||{}}
    migrateGridProgress(state)
    if(!state.lastDestinationId&&(state.visited.length||state.poiVisits.length||state.completedGridIds.length))state.lastDestinationId='xiaoliuqiu'
    return state
  }catch{return emptyState()}
}

export function loadGuestState():SaunterState{
  try{const raw=sessionStorage.getItem(GUEST_STATE_KEY);return raw?normalizeState(JSON.parse(raw)):emptyState()}
  catch{return emptyState()}
}
export function saveGuestState(state:SaunterState){
  try{sessionStorage.setItem(GUEST_STATE_KEY,JSON.stringify(state))}catch(error){console.warn('[Saunter] guest record not saved',error)}
}

function migrateGridProgress(state:SaunterState){const cells=(gridIndex as {cells:{id:string;properties:{sourceGridIds?:string[]}}[]}).cells,aliases=new Map<string,string>();for(const cell of cells)for(const sourceId of cell.properties.sourceGridIds||[cell.id])aliases.set(sourceId,cell.id);const canonical=(id:string)=>aliases.get(id)||id;state.completedGridIds=[...new Set(state.completedGridIds.map(canonical).filter(id=>cells.some(cell=>cell.id===id)))];const dates:Record<string,string>={};for(const [id,date] of Object.entries(state.gridCompletedAt)){const target=canonical(id);if(!dates[target]||date<dates[target])dates[target]=date}state.gridCompletedAt=dates;const roads:SaunterState['gridRoadVisits']={};for(const [id,segments] of Object.entries(state.gridRoadVisits)){const target=canonical(id);roads[target]||={};for(const [segment,length] of Object.entries(segments))roads[target][segment]=(roads[target][segment]||0)+length}state.gridRoadVisits=roads}

// --- Merging two tabs of one account ----------------------------------------
// When another tab or device saved first, the server answers 409. The tab then
// merges three versions: `base` (what it last synced), `local` (its own
// edits) and `remote` (the newer server copy). Progress only ever grows, so it
// is unioned; editable lists keep both sides' additions, changes and removals.
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const union=(a:string[]=[],b:string[]=[])=>[...new Set([...b,...a])]
function keyed<T>(base:T[]=[],local:T[]=[],remote:T[]=[],id:(item:T)=>string):T[]{
  const before=new Map(base.map(item=>[id(item),item])),mine=new Map(local.map(item=>[id(item),item])),out=new Map(remote.map(item=>[id(item),item]))
  for(const [key,item] of mine)if(!before.has(key)||!same(before.get(key),item))out.set(key,item)
  for(const key of before.keys())if(!mine.has(key))out.delete(key)
  return [...out.values()]
}
function dates(a:Record<string,string>={},b:Record<string,string>={},pick:(x:string,y:string)=>string){const out={...b};for(const [key,value] of Object.entries(a))out[key]=out[key]?pick(out[key],value):value;return out}
const earlier=(x:string,y:string)=>x<y?x:y,later=(x:string,y:string)=>x>y?x:y

export function mergeStates(base:SaunterState,local:SaunterState,remote:SaunterState):SaunterState{
  const out:SaunterState={...remote}
  for(const key of Object.keys(local) as (keyof SaunterState)[]){
    if(!(key in remote)||!same(local[key],base[key]))(out as Record<string,unknown>)[key]=local[key]
  }
  out.visited=union(local.visited,remote.visited)
  out.visitedSegments=union(local.visitedSegments,remote.visitedSegments)
  out.completed=union(local.completed,remote.completed)
  out.completedGridIds=union(local.completedGridIds,remote.completedGridIds)
  out.gridCompletedAt=dates(local.gridCompletedAt,remote.gridCompletedAt,earlier)
  out.poiDiscovered=dates(local.poiDiscovered,remote.poiDiscovered,earlier)
  out.poiViewed=dates(local.poiViewed,remote.poiViewed,later)
  const visits=new Map(remote.poiVisits.map(visit=>[visit.poiId,visit]))
  for(const visit of local.poiVisits){const old=visits.get(visit.poiId);if(!old||visit.visitedAt<old.visitedAt)visits.set(visit.poiId,visit)}
  out.poiVisits=[...visits.values()]
  const roads:SaunterState['gridRoadVisits']=structuredClone(remote.gridRoadVisits)
  for(const [grid,segments] of Object.entries(local.gridRoadVisits)){roads[grid]||={};for(const [segment,length] of Object.entries(segments))roads[grid][segment]=Math.max(roads[grid][segment]||0,length)}
  out.gridRoadVisits=roads
  out.favorites=keyed(base.favorites,local.favorites,remote.favorites,id=>id)
  out.notes=keyed(base.notes,local.notes,remote.notes,note=>note.poiId)
  out.itineraries=keyed(base.itineraries,local.itineraries,remote.itineraries,trip=>trip.id)
  return out
}
