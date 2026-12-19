<script setup lang="ts">
import { computed,nextTick,reactive,ref,watch } from 'vue'
import SceneCanvas from './components/SceneCanvas.vue'
import SceneAssistance from './components/SceneAssistance.vue'
import SceneLoading from './components/SceneLoading.vue'
import CapeMap from './components/CapeMap.vue'
import {capeId} from './scene/capeSun'
import GeoAccordion from './components/GeoAccordion.vue'
import PoiIcon from './components/PoiIcon.vue'
import TripPicker from './components/TripPicker.vue'
import ProfileMenu from './components/ProfileMenu.vue'
import ProfileSettings from './components/ProfileSettings.vue'
import AccountDialog from './features/account/AccountDialog.vue'
import PoiPhotoMemories from './features/poiPhotos/PoiPhotoMemories.vue'
import JournalPhotoAlbum from './features/poiPhotos/JournalPhotoAlbum.vue'
import { useAuthStore } from './stores/auth'
import { useProfileStore } from './stores/profile'
import { poiHashtags,poiMapUrl } from './data/poiCatalog'
import { pieces,pois,getPoi } from './data/places'
import gridIndex from './data/geography/liuqiu-grid-index.json'
import gridDisplaySource from './data/geography/liuqiu-grid-display.json'
import gridGeoJSON from './data/geography/liuqiu-grid.json'
import { transformTwd97Geometry } from './data/geography/liuqiu-projection'
import { destinations, searchDestinations, type Destination } from './data/destinations'
import { useTravelStore } from './stores/travelState'
import { storeToRefs } from 'pinia'
import type { Itinerary,SceneMode } from './types'

const travel=useTravelStore(),{state}=storeToRefs(travel),expandedJournalGroups=reactive<Record<string,string>>({}),mode=ref<SceneMode>('world'),gridViewMode=ref<'overview'|'walk'>('overview'),selected=ref('harbor'),poiOpen=ref(false),journal=ref(false),search=ref(''),suggestions=ref(false),routeOn=ref(false),noteDraft=ref(''),toast=ref(''),selectedDestination=ref<Destination|null>(null),searchMessage=ref(''),nearbyId=ref(''),chapterDone=ref(false),expandedTripId=ref(''),editingTripId=ref(''),creatingTrip=ref(false),sceneCanvas=ref<InstanceType<typeof SceneCanvas>|null>(null)
const geoGrid=gridIndex as {metadata:{boundaryAreaM2:number;gridSizeMeters:number;osmSnapshot:string;mergeThresholdM2:number;mergedFragments:{fragment:string;into:string;areaM2:number;sharedBoundaryM:number}[]};cells:{id:string;properties:{landAreaM2:number;landAreaKm2:number;center:[number,number];bounds4326:number[];gridEasting:number;gridNorthing:number;widthMeters:number;heightMeters:number;sourceGridIds:string[];mergedGridIds:string[]};roads:number;buildings:number;places:number;landcover:number;roadLengthM:number;sceneAvailable:boolean}[]},gridDisplay=gridDisplaySource.cells as {id:string;displayOrder:number;displayNumber:string;displayName:string;subtitle:string;description:string;illustration:string;image:string}[],gridDisplayById=new Map(gridDisplay.map(item=>[item.id,item])),gridOrder=new Map(gridDisplay.map(item=>[item.id,item.displayOrder])),gridCells=[...geoGrid.cells].sort((a,b)=>(gridOrder.get(a.id)||999)-(gridOrder.get(b.id)||999)),gridFeatures=gridGeoJSON.features.map(feature=>({...feature,geometry:transformTwd97Geometry(feature.geometry)})) as {id:string;geometry:{type:string;coordinates:any};properties:{gridId:string}}[],selectedGridId=ref('3826-E186000-N2472000'),hoveredGridId=ref('')
const tripDraft=reactive<Itinerary>({id:'',name:'',poiIds:[],mode:'walking',destinationId:'xiaoliuqiu'}),realPois= computed(()=>pois.filter(p=>!p.isDemo))
const globeRevision=ref(0)
const profile=useProfileStore(),profileOpen=ref(false),auth=useAuthStore()
const place=computed(()=>getPoi(selected.value)!),activePiece=computed(()=>pieces.find(p=>p.id===selected.value)||pieces[0]),selectedGrid=computed(()=>gridCells.find(g=>g.id===selectedGridId.value)||gridCells[0]),completedCount=computed(()=>gridCells.filter(cell=>state.value.completedGridIds.some(id=>id===cell.id||cell.properties.mergedGridIds.includes(id))).length),gridNo=(id:string)=>gridDisplayById.get(id)?.displayNumber||String(gridCells.findIndex(g=>g.id===id)+1).padStart(2,'0'),gridName=(id:string)=>gridDisplayById.get(id)?.displayName||'島嶼拼圖',gridProgress=(grid:{id:string;roadLengthM:number})=>Math.min(100,Math.round(Object.values(state.value.gridRoadVisits[grid.id]||{}).reduce((sum,length)=>sum+length,0)/Math.max(1,grid.roadLengthM)*100))
const poiDistance=ref<number>(),poiCloseButton=ref<HTMLButtonElement>()
const scenePoiVisited=computed(()=>state.value.poiVisits.map(visit=>visit.poiId))
const scenePoiRoute=computed(()=>{
  const trips=state.value.itineraries.filter(trip=>trip.destinationId==='xiaoliuqiu'||(!trip.destinationId&&trip.poiIds.some(id=>destinationIdForPoi(id)==='xiaoliuqiu')))
  const route=trips.find(trip=>trip.id===expandedTripId.value)??trips[0]
  return new Map((route?.poiIds??[]).map((id,index)=>[id,index+1]))
})
const poiTrips=computed(()=>state.value.itineraries.filter(trip=>
  (trip.destinationId??destinationIdForPoi(trip.poiIds[0]??''))===destinationIdForPoi(selected.value)))
function discoverPoi(id:string){
  const discovered=state.value.poiDiscovered??(state.value.poiDiscovered={})
  if(!discovered[id])discovered[id]=new Date().toISOString()
}
const tripFeedback=ref('')
let tripFeedbackTimer=0
function addPoiToTrip(trip:Itinerary){
  if(trip.poiIds.includes(selected.value))return
  trip.poiIds.push(selected.value)
  expandedTripId.value=trip.id
  tripFeedback.value=`已加入「${trip.name}」`
  clearTimeout(tripFeedbackTimer)
  tripFeedbackTimer=window.setTimeout(()=>tripFeedback.value='',2200)
}
const poiTripOptions=computed(()=>poiTrips.value.map(trip=>({id:trip.id,name:trip.name,added:trip.poiIds.includes(selected.value)})))
function pickPoiTrip(id:string){const trip=state.value.itineraries.find(item=>item.id===id);if(trip)addPoiToTrip(trip)}
// Unsaved note drafts are kept per POI while the panel switches between places
// (or closes), so moving to another marker never carries or loses text.
const noteDrafts=reactive<Record<string,string>>({}),noteSaved=ref(false),noteEditing=ref(false)
let noteSavedTimer=0
const savedNote=(id:string)=>state.value.notes.find(note=>note.poiId===id)?.content||''
const noteDirty=computed(()=>noteDraft.value!==savedNote(selected.value))
function openNoteEditor(){noteEditing.value=true;noteSaved.value=false;void nextTick(()=>(document.getElementById(`poi-note-${selected.value}`) as HTMLTextAreaElement|null)?.focus({preventScroll:true}))}
function cancelNoteEdit(){noteDraft.value=savedNote(selected.value);delete noteDrafts[selected.value];noteEditing.value=false}
function stashNote(){if(!selected.value)return;if(noteDirty.value)noteDrafts[selected.value]=noteDraft.value;else delete noteDrafts[selected.value]}
watch(poiOpen,open=>{if(!open){stashNote();noteEditing.value=false}})
// A different traveller's record (login, logout, account switch): drop this tab's drafts and open editors.
watch(state,(next,previous)=>{if(next===previous)return;for(const key of Object.keys(noteDrafts))delete noteDrafts[key];noteDraft.value=savedNote(selected.value);noteSaved.value=false;noteEditing.value=false;tripFeedback.value='';cancelTripEdit();expandedTripId.value=''})
function startPoiTrip(){
  const destinationId=destinationIdForPoi(selected.value)||'xiaoliuqiu'
  beginCreateTripFor(destinationId)
  // Open the destination's group so the new-trip form is actually in view.
  expandedJournalGroups['旅程']=destinationId
  tripDraft.poiIds=[selected.value]
  openJournalTab('旅程')
  poiOpen.value=false
}
function openJournalTab(tab:string){state.value.activeTab=tab;journal.value=true}
watch([mode,selectedGridId],()=>{poiOpen.value=false;poiDistance.value=undefined})

function destinationIdForPoi(poiId:string){const poi=getPoi(poiId);if(!poi)return undefined;const nearest=destinations.reduce((best,item)=>{const distance=Math.hypot((item.lat-poi.lat)*111,(item.lon-poi.lng)*102);return !best||distance<best.distance?{item,distance}:best},undefined as {item:Destination;distance:number}|undefined);return nearest&&nearest.distance<30?nearest.item.id:undefined}
function placeTitle(id:string){return destinations.find(item=>item.id===id)?.name||(id==='other'?"\u5176\u4ed6\u5730\u65b9":"\u5c1a\u672a\u5206\u985e")}
function gridForPoiId(poiId:string){const poi=getPoi(poiId);if(!poi)return undefined;const inside=(ring:number[][])=>{let found=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>poi.lat)!==(yj>poi.lat)&&poi.lng<(xj-xi)*(poi.lat-yi)/(yj-yi)+xi)found=!found}return found};const feature=gridFeatures.find(f=>{const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[];return polygons.some((polygon:any[])=>inside(polygon[0])&&!polygon.slice(1).some(inside))});return feature?gridDisplayById.get(feature.id):undefined}
const journalTabTitle=computed(()=>({"\u6536\u85cf":"\u62fe\u8d77\u7684\u98a8\u666f","\u8db3\u8de1":"\u63a2\u7d22\u8db3\u8de1","\u7b46\u8a18":"\u5c0f\u5c0f\u7b46\u8a18","\u65c5\u7a0b":"\u6211\u7684\u65c5\u7a0b"}[state.value.activeTab]||"\u65c5\u884c\u518a"))
function beginCreateTripFor(destinationId:string){resetTripDraft();tripDraft.destinationId=destinationId;creatingTrip.value=true;editingTripId.value=''}
function toggleJournalPlace(id:string){expandedJournalGroups[state.value.activeTab]=expandedJournalGroups[state.value.activeTab]===id?'':id}
const journalPlaceGroups=computed(()=>{type Group={id:string;destination?:Destination;favorites:string[];visits:typeof state.value.poiVisits;notes:typeof state.value.notes;itineraries:typeof state.value.itineraries;count:number;gridIds:string[]};const map=new Map<string,Group>();const group=(id:string)=>{if(!map.has(id))map.set(id,{id,destination:destinations.find(d=>d.id===id),favorites:[],visits:[],notes:[],itineraries:[],count:0,gridIds:[]});return map.get(id)!};if(state.value.activeTab==="\u6536\u85cf"){for(const id of state.value.favorites){const destinationId=destinationIdForPoi(id)||state.value.lastDestinationId||'other';group(destinationId).favorites.push(id)}}else if(state.value.activeTab==="\u8db3\u8de1"){for(const visit of state.value.poiVisits){const destinationId=visit.destinationId||destinationIdForPoi(visit.poiId)||state.value.lastDestinationId||'other';group(destinationId).visits.push(visit)}const gridGroup=group('xiaoliuqiu');gridGroup.gridIds=gridCells.filter(cell=>state.value.completedGridIds.includes(cell.id)||Object.keys(state.value.gridRoadVisits[cell.id]||{}).length>0).map(cell=>cell.id)}else if(state.value.activeTab==="\u7b46\u8a18"){for(const note of state.value.notes){const destinationId=note.destinationId||destinationIdForPoi(note.poiId)||state.value.lastDestinationId||'other';group(destinationId).notes.push(note)}}else{for(const trip of state.value.itineraries){const destinationId=trip.destinationId||destinationIdForPoi(trip.poiIds[0]||'')||state.value.lastDestinationId||'xiaoliuqiu';group(destinationId).itineraries.push(trip)}if(!map.size)group(state.value.lastDestinationId||'xiaoliuqiu')}return [...map.values()].map(item=>({...item,count:state.value.activeTab==="\u6536\u85cf"?item.favorites.length:state.value.activeTab==="\u8db3\u8de1"?item.visits.length+item.gridIds.length:state.value.activeTab==="\u7b46\u8a18"?item.notes.length:item.itineraries.length}))})
// Phase 04A: "22.34° N, 120.37° E"; nothing is shown when a destination has no valid coordinates.
function formatCoordinates(item:{lat?:number;lon?:number},digits=2){const {lat,lon}=item;if(typeof lat!=='number'||typeof lon!=='number'||!Number.isFinite(lat)||!Number.isFinite(lon))return '';return `${Math.abs(lat).toFixed(digits)}° ${lat<0?'S':'N'}, ${Math.abs(lon).toFixed(digits)}° ${lon<0?'W':'E'}`}
const lastDestination=computed(()=>destinations.find(item=>item.id===state.value.lastDestinationId))
const searchChoices=ref<Destination[]>([]),searchFailed=ref(false),justSaved=ref('')
function safeSearch(query:string){try{searchFailed.value=false;return searchDestinations(query)}catch(error){console.error('[Saunter] destination search failed',error);searchFailed.value=true;return []}}
const filtered=computed(()=>searchChoices.value.length?searchChoices.value:safeSearch(search.value).slice(0,6)),sceneReady=computed(()=>mode.value!=='grid'||sceneCanvas.value?.loadView?.status==='ready'),focus=computed(()=>{if(mode.value==='island')return{lat:22.339,lon:120.371};if(mode.value==='grid'&&selectedGrid.value)return{lat:selectedGrid.value.properties.center[1],lon:selectedGrid.value.properties.center[0]};return selectedDestination.value?{lat:selectedDestination.value.lat,lon:selectedDestination.value.lon}:{lat:22.34,lon:120.37}})
// --- Two-way travel ticket --------------------------------------------------
// The ticket mirrors a real loader: the 3D tile (SceneCanvas.loadView) or the
// island puzzle map (SceneCanvas.islandLoad). Direction/route come from where
// the traveller actually came from. On "ready" the plane lands while the
// ticket fades (clicks already pass through); it never holds the scene back.
const islandArrival=ref<'outbound'|'return'>('outbound'),returnFromGrid=ref('')
watch(mode,(next,prev)=>{if(next==='island'){islandArrival.value=prev==='grid'?'return':'outbound';returnFromGrid.value=prev==='grid'?selectedGridId.value:''}},{flush:'sync'})
const ticketLoad=computed(()=>{const canvas=sceneCanvas.value;if(!canvas)return null;return mode.value==='grid'?canvas.loadView:mode.value==='island'?canvas.islandLoad:null})
const ticketPhase=ref<'hidden'|'loading'|'arrived'|'error'>('hidden')
let ticketTimer=0
watch(()=>[mode.value,ticketLoad.value?.status] as const,([currentMode,status],previous)=>{
  window.clearTimeout(ticketTimer)
  if(previous&&previous[0]!==currentMode)ticketPhase.value='hidden'
  if(!status||status==='idle'){ticketPhase.value='hidden';return}
  if(status==='error'){ticketPhase.value='error';return}
  if(status==='loading'){ticketPhase.value='loading';return}
  if(ticketPhase.value==='loading'||ticketPhase.value==='error'){ticketPhase.value='arrived';ticketTimer=window.setTimeout(()=>{ticketPhase.value='hidden'},480)}
  else ticketPhase.value='hidden'
})
const viewModeLabel=computed(()=>gridViewMode.value==='walk'?'第三人稱探索':'微縮俯瞰')
const ticket=computed(()=>{
  if(mode.value==='grid'){const id=selectedGrid.value.id
    return {key:`grid:${id}`,direction:'outbound' as const,from:'小琉球',to:gridName(id),title:`正在前往${gridName(id)}`,subtitle:'下一站，新的風景。',number:gridNo(id),tileId:id,
      image:gridDisplayById.get(id)?.image,artLabel:`NO. ${gridNo(id)}　${gridDisplayById.get(id)?.subtitle||gridName(id)}`,mode:viewModeLabel.value,backLabel:'返回地理拼圖'}}
  if(mode.value==='island'){
    const from=islandArrival.value==='return'?returnFromGrid.value:'',id=from||selectedGrid.value.id
    return {key:`island:${from||'world'}`,direction:from?'return' as const:'outbound' as const,from:from?gridName(from):'世界',to:'小琉球',
      title:from?'正在返回小琉球':'正在前往小琉球',subtitle:from?'帶著剛剛拾起的風景，繼續下一段旅程。':`下一站，${gridCells.length} 片地理拼圖。`,
      number:gridNo(id),tileId:from||undefined,image:gridDisplayById.get(id)?.image,artLabel:`NO. ${gridNo(id)}　${gridName(id)}`,mode:'地理拼圖',backLabel:'返回世界'}}
  return null
})
function ticketRetry(){if(mode.value==='grid')sceneCanvas.value?.retryGridScene();else sceneCanvas.value?.retryIsland()}
function ticketBack(){if(mode.value==='grid')goBack();else enterWorld()}
function enterWorld(){selectedDestination.value=null;mode.value='world'}
function enterIsland(){state.value.lastDestinationId='xiaoliuqiu';selectedDestination.value=searchDestinations('小琉球')[0];mode.value='island';search.value='';suggestions.value=false;searchMessage.value='';selectedGridId.value='3826-E186000-N2472000'}
function enterStreet(){mode.value='street';selected.value='harbor';poiOpen.value=false;nearbyId.value=''}
function goBack(){if(mode.value==='street'||mode.value==='grid'){mode.value='island';nearbyId.value=''}else if(mode.value==='island')mode.value='world';else journal.value=false}
const norm=(text:string)=>text.toLocaleLowerCase().replace(/[\s,，.。_-]/g,'')
function selectDestination(item:Destination){selectedDestination.value=item;search.value=item.name;suggestions.value=false;searchChoices.value=[];searchMessage.value='';mode.value='world';globeRevision.value++}
function selectGlobeLocation(location:{lat:number;lon:number;country?:string;marker?:string}){
  if(location.marker&&selectedDestination.value?.name===location.marker)return
  if(!location.country)return
  const known=destinations.find(item=>item.aliases.includes(location.country!))
  const {lat,lon,country}=location
  selectDestination(known??{id:`globe:${country}`,name:country,aliases:[],country:'世界地圖',lat,lon,
    available:false,description:'此地尚未開放街景探索。'})
}
// Phase 04A search: Enter and the paper-plane button both submit. An exact
// name/alias match or a single result opens the destination card directly;
// several candidates show one compact choice list; nothing found shows an
// empty state. No destination is ever assumed.
function destination(){const q=norm(search.value);if(!q)return;searchChoices.value=[];const matches=safeSearch(search.value);if(searchFailed.value){searchMessage.value='目的地資料暫時無法讀取，請稍後再試一次。';suggestions.value=true;return}const exact=matches.filter(x=>[x.name,...x.aliases].some(a=>norm(a)===q));if(exact.length===1||matches.length===1){selectDestination(exact[0]||matches[0]);return}if(matches.length>1){searchChoices.value=(exact.length?exact:matches).slice(0,6);searchMessage.value='';suggestions.value=true;return}searchMessage.value='尚未發掘此地，或目前地名索引尚未收錄。請確認拼字後再試一次。';suggestions.value=true}
function enterDestination(item:Destination){if(item.id==='xiaoliuqiu')enterIsland()}
function destinationMapUrl(item:Destination){return `https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query:`${item.lat},${item.lon}`})}`}
function openDestinationMap(query:string){if(!query.trim())return;const params=new URLSearchParams({api:'1',query:query.trim()});window.open(`https://www.google.com/maps/search/?${params.toString()}`,'_blank','noopener,noreferrer')}
function choosePiece(id:string){const p=pieces.find(x=>x.id===id);if(!p)return;selected.value=id}
function chooseGrid(id:string){if(!gridCells.some(g=>g.id===id))return;selectedGridId.value=id}
function enterGrid(){enterGridById(selectedGridId.value)}
function enterGridById(id:string){const target=gridCells.find(grid=>grid.id===id);if(!target)return;if(!target.sceneAvailable){notify('此網格目前缺少地理場景資料。');return}selectedGridId.value=id;gridViewMode.value='overview';mode.value='grid'}
function visitGridRoad(gridId:string,segmentId:string,length:number){const visits=state.value.gridRoadVisits[gridId]||(state.value.gridRoadVisits[gridId]={});if(!(segmentId in visits))visits[segmentId]=length}
function completeGrid(gridId:string){if(state.value.completedGridIds.includes(gridId))return;state.value.completedGridIds.push(gridId);state.value.gridCompletedAt[gridId]=new Date().toISOString();notify(`地理拼圖 ${gridNo(gridId)} 已完成探索`)}
function openPoi(id:string,distance?:number){
  if(!getPoi(id))return
  if(poiOpen.value&&selected.value!==id)stashNote()
  if(selected.value!==id){tripFeedback.value='';noteSaved.value=false;noteEditing.value=false}
  selected.value=id
  poiDistance.value=typeof distance==='number'?distance:undefined
  discoverPoi(id)
  const viewed=state.value.poiViewed??(state.value.poiViewed={})
  viewed[id]=new Date().toISOString()
  poiOpen.value=true
  noteDraft.value=noteDrafts[id]??savedNote(id)
  if(mode.value==='grid')void nextTick(()=>poiCloseButton.value?.focus({preventScroll:true}))
}
function setNearby(id:string){nearbyId.value=id;if(id)recordPoiVisit(id)}
function recordPoiVisit(id:string){if(!state.value.poiVisits.some(v=>v.poiId===id))state.value.poiVisits.push({poiId:id,visitedAt:new Date().toISOString(),destinationId:destinationIdForPoi(id)||state.value.lastDestinationId})}
function visitSegment(id:string){if(!state.value.visitedSegments.includes(id))state.value.visitedSegments.push(id)}
function completeHarbor(){if(state.value.completed.includes('harbor'))return;state.value.completed.push('harbor');chapterDone.value=true;notify('港口初遇章節完成！')}
function editNote(id:string){journal.value=false;openPoi(id);openNoteEditor()}
function toggleFavorite(id=selected.value){state.value.favorites=state.value.favorites.includes(id)?state.value.favorites.filter(x=>x!==id):[...state.value.favorites,id];if(state.value.favorites.includes(id)){justSaved.value='';void nextTick(()=>{justSaved.value=id;setTimeout(()=>{if(justSaved.value===id)justSaved.value=''},460)})}notify(state.value.favorites.includes(id)?'已放進旅行冊':'已從收藏移除')}
function visit(id:string){if(!state.value.visited.includes(id))state.value.visited.push(id)}
function saveNote(){const old=state.value.notes.find(n=>n.poiId===selected.value);if(old){old.content=noteDraft.value;old.updatedAt=new Date().toISOString();old.destinationId=old.destinationId||destinationIdForPoi(selected.value)||state.value.lastDestinationId}else state.value.notes.push({poiId:selected.value,content:noteDraft.value,updatedAt:new Date().toISOString(),destinationId:destinationIdForPoi(selected.value)||state.value.lastDestinationId});delete noteDrafts[selected.value];noteSaved.value=true;noteEditing.value=false;clearTimeout(noteSavedTimer);noteSavedTimer=window.setTimeout(()=>noteSaved.value=false,1800)}
function notify(s:string){toast.value=s;setTimeout(()=>toast.value='',2300)}
function resetTripDraft(){Object.assign(tripDraft,{id:'',name:'',poiIds:[],mode:'walking',destinationId:state.value.lastDestinationId||'xiaoliuqiu'})}
function beginCreateTrip(){resetTripDraft();creatingTrip.value=true;editingTripId.value=''}
function beginEditTrip(trip:Itinerary){Object.assign(tripDraft,{...trip,destinationId:trip.destinationId||destinationIdForPoi(trip.poiIds[0]||'')||state.value.lastDestinationId||'xiaoliuqiu',poiIds:[...trip.poiIds]});editingTripId.value=trip.id;creatingTrip.value=false;expandedTripId.value=trip.id}
function cancelTripEdit(){creatingTrip.value=false;editingTripId.value='';resetTripDraft()}
function saveTrip(){const name=tripDraft.name.trim();if(!name){notify('請先為旅程取個名字');return}if(!tripDraft.poiIds.length){notify('請至少加入一個景點');return}const isEditing=!!editingTripId.value,id=editingTripId.value||Date.now().toString(),trip={id,name,poiIds:[...tripDraft.poiIds],mode:tripDraft.mode,destinationId:tripDraft.destinationId||destinationIdForPoi(tripDraft.poiIds[0])||state.value.lastDestinationId||'xiaoliuqiu'};if(isEditing){const index=state.value.itineraries.findIndex(item=>item.id===editingTripId.value);if(index>=0)state.value.itineraries[index]=trip}else state.value.itineraries.push(trip);expandedTripId.value=id;cancelTripEdit();notify(isEditing?'行程已更新':'行程已建立')}
function moveTripStop(index:number,direction:number){const next=index+direction;if(next<0||next>=tripDraft.poiIds.length)return;const ids=tripDraft.poiIds;[ids[index],ids[next]]=[ids[next],ids[index]]}
function toggleTripDetails(id:string){expandedTripId.value=expandedTripId.value===id?'':id}
function requestDeleteTrip(trip:Itinerary){if(!window.confirm(`確定刪除「${trip.name}」這個行程嗎？`))return;state.value.itineraries=state.value.itineraries.filter(item=>item.id!==trip.id);if(expandedTripId.value===trip.id)expandedTripId.value='';if(editingTripId.value===trip.id)cancelTripEdit();notify('行程已刪除')}
function openPlaceMap(id:string){
  const poi=getPoi(id)
  if(poi&&!poi.isDemo)window.open(poiMapUrl(poi),'_blank','noopener,noreferrer')
}
function openMaps(ids:string[],travel='walking'){const list=ids.map(getPoi).filter((p):p is NonNullable<typeof p>=>!!p&&!p.isDemo);if(!list.length){notify('請先加入至少一個真實景點');return}const places=list.map(p=>`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`);if(places.length===1){openPlaceMap(list[0].id);return}const params=new URLSearchParams({api:'1',origin:places[0],destination:places.at(-1)!,travelmode:travel});if(places.length>2)params.set('waypoints',places.slice(1,-1).join('|'));window.open(`https://www.google.com/maps/dir/?${params.toString()}`,'_blank','noopener,noreferrer')}
</script>

<template>
  <main class="app-shell" :class="`mode-${mode}`">
    <SceneCanvas ref="sceneCanvas" :globe-label="selectedDestination?.name||''" :globe-revision="globeRevision" @globe-select="selectGlobeLocation"
      :show-pois="state.poiMarkers!==false" :poi-paused="poiOpen||journal||!!auth.dialog"
      :selected-poi="selected" :poi-visited="scenePoiVisited" :poi-route="scenePoiRoute"
      @poi-discovered="discoverPoi" @poi-visited="recordPoiVisit" @toggle-pois="state.poiMarkers=state.poiMarkers===false"  :mode="mode" :grid-view="gridViewMode" :explored="state.completedGridIds" :favorites="state.favorites" :focus="focus" :guided="routeOn" :visited-segments="state.visitedSegments" :completed="state.completed" :selected-grid-id="selectedGridId" :visited-grid-roads="state.gridRoadVisits" :completed-grid-ids="state.completedGridIds" @enter="enterIsland" @poi="openPoi" @nearby="setNearby" @progress="visit" @piece="choosePiece" @segment="visitSegment" @chapter-complete="completeHarbor" @grid-select="chooseGrid" @grid-enter="enterGridById" @grid-hover="hoveredGridId=$event" @grid-segment="visitGridRoad" @grid-complete="completeGrid" />
    <header class="topbar">
      <button class="brand" @click="enterWorld"><img class="brand-mark" src="/assets/brand/saunter-logo.png" alt="" /><span class="brand-word">Saunter<small>拾境・慢慢走進世界</small></span></button>
      <nav class="crumbs" v-if="mode!=='world'" aria-label="目前位置"><button type="button" class="crumb-link" @click="enterWorld">世界</button><b aria-hidden="true">／</b><button v-if="mode==='street'||mode==='grid'" type="button" class="crumb-link" @click="enterIsland">小琉球</button><span v-else class="crumb-current" aria-current="page">小琉球</span><template v-if="mode==='grid'"><b aria-hidden="true">／</b><span class="crumb-current" aria-current="page">{{gridName(selectedGrid.id)}}</span></template><template v-else-if="mode==='street'"><b aria-hidden="true">／</b><span class="crumb-current" aria-current="page">港口初遇</span></template></nav>
      <div class="top-actions"><button class="quiet-button" @click="journal=true"><svg class="journal-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5.5c3.1-1.3 5.9-.8 8.5 1.2v13.8c-2.6-1.9-5.4-2.4-8.5-1.2z"/><path d="M20.5 5.5c-3.1-1.3-5.9-.8-8.5 1.2v13.8c2.6-1.9 5.4-2.4 8.5-1.2z"/><path d="M6 9c1.5-.4 3-.2 4.2.4M18 9c-1.5-.4-3-.2-4.2.4"/></svg><span class="action-label">旅行冊</span></button><ProfileMenu @settings="profileOpen=true" @journal="journal=true"/></div>
    </header>

    <template v-if="mode==='world'">
      <section class="hero-copy"><div class="eyebrow"><span class="eyebrow-line"></span> A WORLD TO WANDER</div><h1>你好奇的那個地方，<br><em>走進去看看吧！</em></h1><p>拾起一片風景，拼出自己的世界。</p>
        <div class="search-wrap"><span class="search-icon">⌕</span><input v-model="search" placeholder="搜尋一個想去的地方"  @input="selectedDestination=null;searchMessage='';searchChoices=[];suggestions=true" @focus="suggestions=!selectedDestination" @keydown.enter="destination"/><button type="button" class="search-submit" aria-label="搜尋目的地" title="搜尋" :disabled="!search.trim()" @click="destination"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button><div v-if="suggestions&&search" class="suggestions"><p v-if="searchChoices.length" class="suggestions-heading">找到 {{searchChoices.length}} 個可能的地點，選一個看看</p><template v-if="!searchMessage"><button v-for="item in filtered" :key="item.id" type="button" @click="selectDestination(item)"><span>⌖</span><span>{{item.name}}<small>{{item.country}} · {{item.available?'已開放探索':'尚未開放'}}</small></span><b>↗</b></button></template><div v-if="searchMessage" class="search-empty" role="status"><strong>{{searchFailed?'暫時無法搜尋':'沒有找到這個地方'}}</strong><p>{{searchMessage}}</p></div><p v-else-if="!filtered.length">沒有找到相符的地名，按 Enter 查看提示。</p><button v-if="searchMessage&&!searchFailed" type="button" class="maps-search-fallback" @click="openDestinationMap(search)">直接用 Google Maps 搜尋「{{search}}」 <b>↗</b></button></div>
        <Transition name="search-result">
          <section v-if="selectedDestination" class="destination-result" :class="{'is-enterable':selectedDestination.available}" aria-label="搜尋結果">
            <!-- Stretched sibling button: the whole card enters the puzzle map
                 without nesting the close button or the external link inside it. -->
            <button v-if="selectedDestination.available" type="button" class="destination-hit" :aria-label="`進入${selectedDestination.name}地理拼圖`" @click="enterDestination(selectedDestination)"></button>
            <div class="eyebrow">DESTINATION · {{selectedDestination.country}}</div>
            <button type="button" class="destination-close" aria-label="關閉搜尋結果" @click.stop="selectedDestination=null"><span class="destination-close-icon" aria-hidden="true">×</span></button>
            <h2><span class="destination-name">{{selectedDestination.name}}</span><i v-if="selectedDestination.available" class="destination-arrow" aria-hidden="true">↗</i></h2>
            <a class="destination-map" :href="destinationMapUrl(selectedDestination)" target="_blank" rel="noopener noreferrer" @click.stop>在 Google Maps 查看 <span aria-hidden="true">↗</span></a>
            <p>{{selectedDestination.description}}</p>
            <span v-if="selectedDestination.available" class="destination-enter" aria-hidden="true"></span>
            <span v-else class="destination-status-chip">尚未開放探索</span>
          </section>
        </Transition>
        </div>
        <section v-if="lastDestination && !selectedDestination" class="last-visit-card" aria-label="上次造訪"><span class="last-visit-label">上次造訪</span><button type="button" class="last-visit-place" @click="lastDestination.available ? enterDestination(lastDestination) : selectDestination(lastDestination)">{{lastDestination.name}}<i aria-hidden="true">↗</i></button><span v-if="formatCoordinates(lastDestination)" class="last-visit-coords">{{formatCoordinates(lastDestination)}}</span><div v-if="lastDestination.id==='xiaoliuqiu'" class="last-visit-progress" role="img" :aria-label="`${lastDestination.name}已探索 ${completedCount} / ${gridCells.length} 片拼圖`"><span>{{completedCount}} / {{gridCells.length}} 片</span><i><b class="ui-charge" :style="{width:`${completedCount/gridCells.length*100}%`}"></b></i></div></section>
      </section>

    </template>

    <template v-else-if="mode==='island'">
      <aside class="island-side-column" aria-label="小琉球探索資訊">
      <button type="button" class="back-fab island-back" @click="goBack"><span class="back-arrow" aria-hidden="true">←</span> <span>返回世界</span></button>
      <section class="island-title"><h1>小琉球<small> / Liuqiu</small></h1><p>依真實島界切分為 {{gridCells.length}} 片地理拼圖，每片以 1,000 公尺網格為基準。</p><div class="progress-line"><span><i class="ui-charge" :style="{width:`${completedCount/gridCells.length*100}%`}"></i></span><b class="arabic-numeral">{{String(completedCount)}} <small>/ {{String(gridCells.length)}} 格已完成</small></b></div></section>
      <article class="postcard-shell" :class="{'is-complete':state.completedGridIds.includes(selectedGrid.id)}"><div class="postcard-paper">
        <div class="postcard-art-wrap"><img class="postcard-art" :src="gridDisplayById.get(selectedGrid.id)?.image" :alt="`${gridName(selectedGrid.id)}風景插畫`" decoding="async" fetchpriority="high"><div class="postmark" :class="{'postmark-complete':state.completedGridIds.includes(selectedGrid.id)}" aria-label="旅行郵戳"><i>{{state.completedGridIds.includes(selectedGrid.id)?'已走過':'LIUQIU'}}</i><b>拾境</b><small>{{state.completedGridIds.includes(selectedGrid.id)?'POSTED':'POSTCARD'}}</small></div></div>
        <div class="postcard-copy"><div class="postcard-edition"><span>POSTCARD FROM LIUQIU</span><b>NO. {{gridNo(selectedGrid.id)}}</b></div><button class="postcard-title" :disabled="!selectedGrid.sceneAvailable" :title="selectedGrid.sceneAvailable?'點一下，進入此區域的 3D 探索':'此區域暫無 3D 場景'" @click="enterGridById(selectedGrid.id)"><span>{{gridName(selectedGrid.id)}}</span><i aria-hidden="true">↗</i></button><p class="postcard-description">{{gridDisplayById.get(selectedGrid.id)?.description}}</p><div class="postcard-facts"><span>探索進度</span></div><div class="postcard-progress"><i><b :key="selectedGrid.id" class="ui-charge" :class="{'is-complete':state.completedGridIds.includes(selectedGrid.id)}" :style="{width:`${state.completedGridIds.includes(selectedGrid.id)?100:gridProgress(selectedGrid)}%`}"></b></i><span>{{state.completedGridIds.includes(selectedGrid.id)?100:gridProgress(selectedGrid)}}%</span></div><GeoAccordion class="postcard-geo" :tile-id="selectedGrid.id" :roads="selectedGrid.roads" :buildings="selectedGrid.buildings" :area-km2="selectedGrid.properties.landAreaKm2"/></div>
       </div></article>
      </aside>
      <div class="piece-index grid-index"><button v-for="grid in gridCells" :key="grid.id" type="button" class="grid-card" :class="{active:grid.id===selectedGridId,done:state.completedGridIds.includes(grid.id)}" :aria-pressed="grid.id===selectedGridId" @click="chooseGrid(grid.id)"><span class="grid-badge"><i class="arabic-numeral">{{gridNo(grid.id)}}</i><span v-if="state.completedGridIds.includes(grid.id)" class="chapter-stamp" :aria-label="`${gridName(grid.id)}已完成`"><svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="18"/><circle cx="21" cy="21" r="14"/><path d="M3 23c5-4 9-4 14 0s9 4 14 0 7-4 9-2M3 28c5-4 9-4 14 0s9 4 14 0 7-4 9-2"/></svg><b>拾境</b><small>COMPLETE</small></span></span><span class="grid-cell-copy"><strong>{{gridName(grid.id)}}</strong><em class="grid-status" :class="{'is-complete':state.completedGridIds.includes(grid.id),'is-progress':!state.completedGridIds.includes(grid.id)&&gridProgress(grid)>0}">{{state.completedGridIds.includes(grid.id)?'已完成':gridProgress(grid)?`探索中 ${gridProgress(grid)}%`:'尚未探索'}}</em><small>{{gridDisplayById.get(grid.id)?.subtitle}} · {{grid.properties.landAreaKm2.toFixed(2)}} km²</small></span></button></div>

    </template>

    <template v-else-if="mode==='grid'">
      <CapeMap v-if="selectedGrid.id===capeId" :ready="sceneReady" @back="goBack">
        <GeoAccordion :tile-id="selectedGrid.id" :roads="selectedGrid.roads" :buildings="selectedGrid.buildings" :area-km2="selectedGrid.properties.landAreaKm2"/>
        <template #modes><div class="grid-view-switch"><button type="button" :class="{active:gridViewMode==='overview'}" :aria-pressed="gridViewMode==='overview'" @click="gridViewMode='overview'">微縮俯瞰</button><button type="button" :class="{active:gridViewMode==='walk'}" :aria-pressed="gridViewMode==='walk'" @click="gridViewMode='walk'">第三人稱探索</button></div></template>
      </CapeMap>
      <div v-else class="grid-scene-info-stack"><button class="back-fab grid-scene-back" type="button" @click="goBack"><span class="grid-scene-back-arrow" aria-hidden="true">←</span><span>返回地理拼圖</span></button><Transition name="grid-scene-card"><section v-if="sceneReady" class="grid-scene-card"><span class="eyebrow"><span class="arabic-numeral">{{gridNo(selectedGrid.id)}}</span> · 小琉球地理拼圖</span><h2>{{gridName(selectedGrid.id)}}</h2><p>{{gridDisplayById.get(selectedGrid.id)?.subtitle}}</p><GeoAccordion :tile-id="selectedGrid.id" :roads="selectedGrid.roads" :buildings="selectedGrid.buildings" :area-km2="selectedGrid.properties.landAreaKm2"/><div class="grid-view-switch"><button type="button" :class="{active:gridViewMode==='overview'}" :aria-pressed="gridViewMode==='overview'" @click="gridViewMode='overview'">微縮俯瞰</button><button type="button" :class="{active:gridViewMode==='walk'}" :aria-pressed="gridViewMode==='walk'" @click="gridViewMode='walk'">第三人稱探索</button></div></section></Transition></div>
      <Transition name="scene-detail-pill"><p v-if="sceneReady&&sceneCanvas?.loadView?.background" class="scene-detail-pill" role="status"><i aria-hidden="true"></i>正在補齊沿途風景</p></Transition>

    </template>

    <template v-else>
      <div class="street-top"><div class="street-place"><span class="live-dot"></span><span><b>港口初遇</b><small>白沙觀光港・港邊聚落</small></span></div><button class="route-toggle" :class="{on:routeOn}" @click="routeOn=!routeOn"><span>⌁</span>{{routeOn?'散步引導中':'跟著海風走'}}<i>↗</i></button></div>
      <div v-if="routeOn" class="route-progress">沿著淡珊瑚色路線走訪　{{state.visitedSegments.filter(id=>id.startsWith('harbor-')||id==='tea-corner'||id==='village-alley').length}} / 4 段</div>
      <div class="street-subtitle"><span>01 / 06</span><i></i> 港邊的第一陣風</div>
      <div class="street-legend"><span class="legend-mark">⌖</span><span>往前走，去看看海</span><small>W A S D 移動　·　E 探索</small></div>
      <button type="button" class="back-fab" @click="goBack"><span class="back-arrow" aria-hidden="true">←</span> <span>回到島嶼</span></button>
      <div class="nearby-pill" v-if="nearbyId&&getPoi(nearbyId)"><span>附近有一處風景・{{getPoi(nearbyId)?.name}}</span><button @click="openPoi(nearbyId)">查看詳情 →</button><button class="nearby-dismiss" title="略過" @click="nearbyId=''">×</button></div>
    </template>

    <Transition><div v-if="chapterDone" class="chapter-backdrop" @click.self="chapterDone=false"><section class="chapter-card"><button class="close" @click="chapterDone=false">×</button><span class="eyebrow">CHAPTER COMPLETE</span><h2>港口初遇，慢慢走完了。</h2><p>已完成的網格已蓋上探索郵戳。你也可以從島嶼地圖選擇其他網格繼續探索。</p><button class="solid-button" @click="chapterDone=false;goBack()">回到島嶼地圖</button></section></div></Transition>

    <SceneAssistance :mode="mode" :grid-view="gridViewMode" @engage="sceneCanvas?.resetMovement()" />

    <Transition name="scene-loading"><SceneLoading v-if="ticket&&ticketLoad&&ticketPhase!=='hidden'" :key="ticket.key"
      :status="ticketPhase==='error'?'error':ticketPhase==='arrived'?'arrived':'loading'" :stage="ticketLoad.stage" :stage-count="ticketLoad.stageCount" :stage-fraction="ticketLoad.fraction" :label="ticketLoad.label" :error="ticketLoad.error"
      :direction="ticket.direction" :from="ticket.from" :to="ticket.to" :title="ticket.title" :subtitle="ticket.subtitle" :number="ticket.number" :tile-id="ticket.tileId" :image="ticket.image" :art-label="ticket.artLabel"
      :traveler="profile.displayName" :mode="ticket.mode" :back-label="ticket.backLabel" @retry="ticketRetry" @back="ticketBack"/></Transition>

    <Transition><div class="veil" :class="{'scene-poi-veil':mode==='grid'}" v-if="poiOpen" @keydown.esc.stop="poiOpen=false" @click.self="poiOpen=false"><article class="poi-card" aria-labelledby="poi-heading">
        <img v-if="place.image" class="poi-photo" :src="place.image" :alt="place.name"/>
        <div v-else-if="mode!=='grid'" class="poi-photo" :class="{'demo-photo':place.isDemo}"><span>{{place.isDemo?'場景創作・示範店家':'小琉球・地方手記'}}</span><i>{{place.isDemo?'✳':'⌁'}}</i></div>
        <div :key="place.id" class="poi-body">
          <header class="poi-head">
            <span class="poi-kind-icon" aria-hidden="true"><PoiIcon :kind="place.kind"/></span>
            <ul class="poi-tags" aria-label="景點分類"><li v-for="tag in poiHashtags(place)" :key="tag">#{{tag}}</li><li v-if="place.isDemo" class="demo-tag">示範地點</li></ul>
            <button ref="poiCloseButton" type="button" class="close poi-close" aria-label="關閉景點" @click="poiOpen=false">×</button>
          </header>
          <h2 id="poi-heading">{{place.name}}</h2>
          <div class="poi-meta">
            <p v-if="place.address" class="poi-address">{{place.address}}</p>
            <p v-if="!place.isDemo" class="poi-coord">{{formatCoordinates({lat:place.lat,lon:place.lng},5)}}</p>
            <p v-if="poiDistance!==undefined" class="poi-distance">距離 {{poiDistance}} m</p>
          </div>
          <p v-if="place.description" class="poi-description">{{place.description}}</p>
          <div class="poi-actions"><button type="button" class="solid-button poi-fav" :class="{'is-saved':state.favorites.includes(place.id),'just-saved':justSaved===place.id}" :aria-pressed="state.favorites.includes(place.id)" @click="toggleFavorite()"><span class="poi-fav-icon" aria-hidden="true">{{state.favorites.includes(place.id)?'♥':'♡'}}</span>{{state.favorites.includes(place.id)?'已收藏':'收進旅行冊'}}</button><a v-if="!place.isDemo" class="outline-button scene-poi-map" :href="poiMapUrl(place)" target="_blank" rel="noopener noreferrer">Google Maps <span aria-hidden="true">↗</span></a></div>
          <section v-if="!place.isDemo" class="poi-section poi-trip poi-inline-row">
            <h3 class="poi-section-label">加入旅程</h3>
            <TripPicker :trips="poiTripOptions" :placeholder="tripFeedback||'選擇旅程'" :status="!!tripFeedback" @pick="pickPoiTrip" @create="startPoiTrip"/>
          </section>
          <PoiPhotoMemories v-if="!place.isDemo" :poi="place"/>
          <section class="poi-section poi-note" :class="{'is-editing':noteEditing}">
            <div v-if="!noteEditing" class="poi-inline-row">
              <h3 class="poi-section-label">旅行筆記<small v-if="noteDirty" class="poi-note-dirty">尚未保存</small><small v-else-if="noteSaved" class="poi-note-saved" role="status">已保存</small></h3>
              <button type="button" class="poi-note-preview" :class="{'is-empty':!noteDraft.trim()}" :aria-label="noteDraft.trim()?`編輯旅行筆記：${noteDraft}`:'寫一段旅行筆記'" @click="openNoteEditor">
                <span>{{noteDraft.trim()||'也許有一天，我會真的來到這裡……'}}</span>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.6 2.9l2.5 2.5-7.4 7.4-3 .5.5-3z"/></svg>
              </button>
            </div>
            <template v-else>
              <label class="poi-section-label" :for="`poi-note-${place.id}`">留一段旅行筆記<small v-if="noteDirty" class="poi-note-dirty">尚未保存</small></label>
              <textarea :id="`poi-note-${place.id}`" v-model="noteDraft" rows="2" placeholder="也許有一天，我會真的來到這裡……" @keydown.esc.stop="cancelNoteEdit"></textarea>
              <div class="poi-note-actions"><button type="button" class="poi-note-cancel" @click="cancelNoteEdit">取消</button><button type="button" class="poi-save" @click="saveNote">保存筆記</button></div>
            </template>
          </section>
        </div></article></div></Transition>

    <Transition><div class="drawer-backdrop" v-if="journal" @click.self="journal=false"><aside class="journal-drawer"><header><div><span class="eyebrow">YOUR LITTLE ATLAS</span><h2>旅行冊</h2></div><button class="close" @click="journal=false">×</button></header><nav class="journal-tabs"><button :class="{selected:state.activeTab==='收藏'}" @click="state.activeTab='收藏'">拾起的風景 <i>{{state.favorites.length}}</i></button><button :class="{selected:state.activeTab==='足跡'}" @click="state.activeTab='足跡'">探索足跡</button><button :class="{selected:state.activeTab==='筆記'}" @click="state.activeTab='筆記'">小小筆記</button><button :class="{selected:state.activeTab==='旅程'}" @click="state.activeTab='旅程'">我的旅程</button><button :class="{selected:state.activeTab==='照片'}" @click="state.activeTab='照片'">旅行照片</button></nav>
      <section v-if="state.activeTab!=='照片'" class="journal-content"><div class="section-heading"><span>{{journalTabTitle}}</span><i>{{journalPlaceGroups.length}} PLACES</i></div>
        <div v-if="journalPlaceGroups.length" class="journal-place-groups"><section v-for="group in journalPlaceGroups" :key="group.id" class="favorite-place-group"><button class="place-group-toggle" :aria-expanded="expandedJournalGroups[state.activeTab]===group.id" @click="toggleJournalPlace(group.id)"><span>{{placeTitle(group.id)}}</span><small>{{group.count}} 項內容</small><b>{{expandedJournalGroups[state.activeTab]===group.id?'-':'+'}}</b></button><div v-show="expandedJournalGroups[state.activeTab]===group.id" class="journal-place-body">
          <template v-if="state.activeTab==='收藏'"><div v-if="group.favorites.length" class="saved-list"><article v-for="id in group.favorites" :key="id" class="saved-item"><span class="saved-symbol">&#8961;</span><div><b>{{getPoi(id)?.name}}</b><small>{{getPoi(id)?.category}} · {{gridForPoiId(id)?.displayName||'小琉球'}}</small></div><button @click="openPoi(id);journal=false">&#8599;</button></article></div><div v-else class="empty-state"><p>遇見喜歡的風景時，把它收進旅行冊吧。</p></div></template>
          <template v-else-if="state.activeTab==='足跡'"><div class="journal-progress"><div class="journal-progress-head"><span>正在拼起的島</span><b>{{String(completedCount)}} / {{String(gridCells.length)}}</b></div><div class="mini-pieces" :style="{gridTemplateColumns:`repeat(${gridCells.length},minmax(0,1fr))`}"><i v-for="grid in gridCells" :key="grid.id" :class="{colored:state.completedGridIds.includes(grid.id),current:group.gridIds.includes(grid.id)&&!state.completedGridIds.includes(grid.id)}" :title="`${gridNo(grid.id)}｜${gridName(grid.id)}`"></i></div><p>{{completedCount ? `已完成 ${completedCount} 片地理拼圖。` : '島上的地理拼圖，等你慢慢探索。'}}</p></div><div v-if="group.gridIds.length" class="saved-list grid-visit-list"><button v-for="id in group.gridIds" :key="id" class="saved-item grid-visit-item" @click="enterIsland();chooseGrid(id);journal=false"><span class="saved-symbol">{{state.completedGridIds.includes(id)?'✓':'⌖'}}</span><div><b>{{gridNo(id)}}｜{{gridName(id)}}</b><small>{{gridDisplayById.get(id)?.subtitle}} · {{gridCells.find(cell=>cell.id===id)?.properties.landAreaKm2.toFixed(2)}} km² · {{state.completedGridIds.includes(id)?'已完成探索':'探索中'}}</small></div><span class="saved-arrow">↗</span></button></div><div v-else class="empty-state compact-empty"><p>還沒有已完成或進行中的拼圖。</p></div><h3 class="journal-subheading">走過的景點 <small>{{group.visits.length}}</small></h3><div v-if="group.visits.length" class="saved-list"><article v-for="visit in [...group.visits].reverse()" :key="visit.poiId" class="saved-item"><span class="saved-symbol">⌖</span><div><b>{{getPoi(visit.poiId)?.name}}</b><small>{{getPoi(visit.poiId)?.category}} · {{gridForPoiId(visit.poiId)?.displayName||'小琉球'}} · {{new Date(visit.visitedAt).toLocaleDateString('zh-TW')}}</small></div><button @click="openPoi(visit.poiId);journal=false">↗</button></article></div><div v-else class="empty-state compact-empty"><p>還沒有走訪景點。</p></div></template>
          <template v-else-if="state.activeTab==='筆記'"><div v-if="group.notes.length" class="notes-list"><article v-for="note in [...group.notes].reverse()" :key="note.poiId" class="note-entry"><button class="note-open" @click="editNote(note.poiId)"><b>{{getPoi(note.poiId)?.name||'旅行筆記'}}</b><small>{{gridForPoiId(note.poiId)?.displayName||'小琉球'}} · {{new Date(note.updatedAt).toLocaleDateString('zh-TW')}}</small><p>{{note.content}}</p></button></article></div><div v-else class="empty-state"><p>在景點詳情裡寫下的文字，會收在這裡。</p></div></template>
          <template v-else><button v-if="!creatingTrip&&!editingTripId" class="trip-new-button" @click="beginCreateTripFor(group.id)">＋ 新增行程</button>
            <form v-if="creatingTrip&&tripDraft.destinationId===group.id" class="trip-editor" @submit.prevent="saveTrip"><label>旅程名稱<input v-model="tripDraft.name" placeholder="例如：慢慢走，一起看海"/></label><label>移動方式<select v-model="tripDraft.mode"><option value="walking">步行</option><option value="driving">開車</option><option value="bicycling">自行車</option></select></label><fieldset><legend>選擇景點</legend><label v-for="poi in realPois" :key="poi.id" class="trip-poi-option"><input v-model="tripDraft.poiIds" type="checkbox" :value="poi.id"/><span>{{poi.name}}<small>{{poi.category}}</small></span></label></fieldset><div v-if="tripDraft.poiIds.length" class="trip-order"><b>行程順序</b><ol><li v-for="(id,index) in tripDraft.poiIds" :key="id"><span>{{getPoi(id)?.name}}</span><button type="button" :disabled="index===0" aria-label="往前移" @click="moveTripStop(index,-1)">↑</button><button type="button" :disabled="index===tripDraft.poiIds.length-1" aria-label="往後移" @click="moveTripStop(index,1)">↓</button></li></ol></div><div class="trip-editor-actions"><button type="button" @click="cancelTripEdit">取消</button><button type="submit">建立行程</button></div></form>
            <article v-for="trip in group.itineraries" :key="trip.id" class="trip-card"><div class="trip-item"><button class="trip-expand" :aria-expanded="expandedTripId===trip.id" @click="toggleTripDetails(trip.id)"><span><b>{{trip.name}}</b><small>{{trip.poiIds.length}} 個景點 · {{trip.mode==='driving'?'開車':trip.mode==='bicycling'?'自行車':'步行'}}</small></span><i>{{expandedTripId===trip.id?'收合細節':'展開細節'}}　{{expandedTripId===trip.id?'⌃':'⌄'}}</i></button><div class="trip-actions"><button @click="beginEditTrip(trip)">編輯</button><button class="trip-delete" @click="requestDeleteTrip(trip)">刪除</button></div></div>
              <form v-if="editingTripId===trip.id" class="trip-editor" @submit.prevent="saveTrip"><label>旅程名稱<input v-model="tripDraft.name"/></label><label>移動方式<select v-model="tripDraft.mode"><option value="walking">步行</option><option value="driving">開車</option><option value="bicycling">自行車</option></select></label><fieldset><legend>選擇景點</legend><label v-for="poi in realPois" :key="poi.id" class="trip-poi-option"><input v-model="tripDraft.poiIds" type="checkbox" :value="poi.id"/><span>{{poi.name}}<small>{{poi.category}}</small></span></label></fieldset><div v-if="tripDraft.poiIds.length" class="trip-order"><b>行程順序</b><ol><li v-for="(id,index) in tripDraft.poiIds" :key="id"><span>{{getPoi(id)?.name}}</span><button type="button" :disabled="index===0" aria-label="往前移" @click="moveTripStop(index,-1)">↑</button><button type="button" :disabled="index===tripDraft.poiIds.length-1" aria-label="往後移" @click="moveTripStop(index,1)">↓</button></li></ol></div><div class="trip-editor-actions"><button type="button" @click="cancelTripEdit">取消</button><button type="submit">儲存修改</button></div></form>
              <div v-else-if="expandedTripId===trip.id" class="trip-details"><ol><li v-for="(id,index) in trip.poiIds" :key="`${index}-${id}`"><span class="trip-stop-number">{{String(index+1).padStart(2,'0')}}</span><span>{{getPoi(id)?.name||'已移除的景點'}}</span><small>{{getPoi(id)?.category||'景點'}}</small></li></ol><p v-if="!trip.poiIds.length" class="trip-empty">這趟旅程還沒有景點，按「編輯」來新增。</p><button class="trip-maps-button" :disabled="!trip.poiIds.length" @click="openMaps(trip.poiIds,trip.mode)">在 Google Maps 開啟路線 ↗</button></div></article><p v-if="!group.itineraries.length&&!creatingTrip" class="trip-empty">這裡還沒有旅程，按「新增行程」開始規劃。</p>
          </template>
        </div></section></div><div v-else class="empty-state"><p>{{state.activeTab==='筆記'?'在景點詳情裡寫下的文字會收在這裡。':'目前還沒有內容，探索後會依地點收錄在這裡。'}}</p></div></section>
      <JournalPhotoAlbum v-else @open-poi="id=>{journal=false;openPoi(id)}"/>
      </aside></div></Transition>
    <Transition name="profile-dialog"><AccountDialog v-if="auth.dialog"/></Transition>
    <Transition name="profile-dialog"><ProfileSettings v-if="profileOpen" @close="profileOpen=false" @saved="notify('個人設定已保存')"/></Transition>
    <Transition><div v-if="toast" class="toast">{{toast}}</div></Transition>
  </main>
</template>
