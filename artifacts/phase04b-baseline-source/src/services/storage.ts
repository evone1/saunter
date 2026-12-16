import type { SaunterState } from '../types'
import gridIndex from '../data/geography/liuqiu-grid-index.json'
const KEY='saunter.v1'
const initial:SaunterState={schemaVersion:3,visited:[],visitedSegments:[],poiVisits:[],poiDiscovered:{},poiViewed:{},poiMarkers:true,completed:[],completedGridIds:[],gridCompletedAt:{},gridRoadVisits:{},favorites:[],notes:[],itineraries:[],activeTab:'\u8db3\u8de1'}
export function loadState():SaunterState {
  try { const raw=localStorage.getItem(KEY); if(!raw)return initial; const data=JSON.parse(raw); const state={...initial,...data,schemaVersion:3,visitedSegments:data.visitedSegments||[],poiVisits:data.poiVisits||[],completedGridIds:data.completedGridIds||[],gridCompletedAt:data.gridCompletedAt||{},gridRoadVisits:data.gridRoadVisits||{}}; migrateGridProgress(state); if(!state.lastDestinationId&&(state.visited.length||state.poiVisits.length||state.completedGridIds.length))state.lastDestinationId='xiaoliuqiu'; if((data.schemaVersion||0)<3)localStorage.setItem(KEY,JSON.stringify(state)); return state }
  catch { return initial }
}
export function saveState(state:SaunterState){ localStorage.setItem(KEY,JSON.stringify(state)) }

function migrateGridProgress(state:SaunterState){const cells=(gridIndex as {cells:{id:string;properties:{sourceGridIds?:string[]}}[]}).cells,aliases=new Map<string,string>();for(const cell of cells)for(const sourceId of cell.properties.sourceGridIds||[cell.id])aliases.set(sourceId,cell.id);const canonical=(id:string)=>aliases.get(id)||id;state.completedGridIds=[...new Set(state.completedGridIds.map(canonical).filter(id=>cells.some(cell=>cell.id===id)))];const dates:Record<string,string>={};for(const [id,date] of Object.entries(state.gridCompletedAt)){const target=canonical(id);if(!dates[target]||date<dates[target])dates[target]=date}state.gridCompletedAt=dates;const roads:SaunterState['gridRoadVisits']={};for(const [id,segments] of Object.entries(state.gridRoadVisits)){const target=canonical(id);roads[target]||={};for(const [segment,length] of Object.entries(segments))roads[target][segment]=(roads[target][segment]||0)+length}state.gridRoadVisits=roads}
