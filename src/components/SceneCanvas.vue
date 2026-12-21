<script setup lang="ts">
import {capeId} from '../scene/capeSun'
import {useTimeOfDay} from '../stores/timeOfDay'
import RideGuidePanel from './RideGuidePanel.vue'
import {createRideGuide,type RideGuide} from '../scene/rideGuide'
import {createScooters} from '../scene/scooters'
let fleet:ReturnType<typeof createScooters>|undefined
import {clearIdleImages,imageResidency} from '../scene/materials'
import {uploadMips} from '../scene/streaming/mipUpload'
import { nextTick,onMounted,onBeforeUnmount,reactive,ref,shallowRef,watch } from 'vue'
import * as THREE from 'three'
const guide=shallowRef<RideGuide>()
import {feature} from '../scene/streaming/prepare'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { VRMUtils } from '@pixiv/three-vrm'
// @ts-expect-error Three.js ships this ESM decoder without a declaration file.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { createHomeGlobe } from '../scene/homeGlobe'
import type { SceneMode } from '../types'
import { pieces,pois,legacyPois } from '../data/places'
import PoiIcon from './PoiIcon.vue'
import PoiMarkers from './PoiMarkers.vue'
import { createPoiInteraction,type PoiMarker } from '../scene/poiInteraction'
import gridGeoJSON from '../data/geography/liuqiu-grid.json'
import gridDisplaySource from '../data/geography/liuqiu-grid-display.json'
import gridIndex from '../data/geography/liuqiu-grid-index.json'
import { transformTwd97Geometry } from '../data/geography/liuqiu-projection'
import { travelerAsset } from '../data/characters/traveler'
import { TravelerInput } from '../data/characters/travelerInput'
import { loadTraveler, type Traveler } from '../data/characters/vrmTraveler'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

import { inLand as inGridLand, inRing as inPolygon, segmentDistance as distanceToGridRoad, type GridSceneCell } from '../scene/geography'
import { createModelLoader } from '../scene/landscape'
import { loadIslandScene,SceneLoadCancelled,type SceneStage } from '../scene/islandScene'
import { yieldFrame } from '../scene/timeSlice'
import { paintedCoast } from '../scene/artProfile'

const props=defineProps<{mode:SceneMode;gridView:'overview'|'walk'; explored:string[]; favorites:string[]; focus?:{lat:number;lon:number}; globeLabel:string; globeRevision:number; guided:boolean; visitedSegments:string[]; completed:string[]; selectedGridId:string;visitedGridRoads:Record<string,Record<string,number>>;completedGridIds:string[]; showPois:boolean; poiPaused:boolean; selectedPoi:string; poiVisited:string[]; poiRoute:ReadonlyMap<string,number>}>()
const emit=defineEmits<{(e:'enter'):void;(e:'globe-select',location:{lat:number;lon:number;country?:string;marker?:string}):void;(e:'poi',id:string,distance?:number):void;(e:'poi-discovered',id:string):void;(e:'toggle-pois'):void;(e:'nearby',id:string):void;(e:'progress',id:string):void;(e:'piece',id:string):void;(e:'segment',id:string):void;(e:'chapter-complete'):void;(e:'poi-visited',id:string):void;(e:'grid-select',id:string):void;(e:'grid-enter',id:string):void;(e:'grid-hover',id:string):void;(e:'grid-segment',gridId:string,segmentId:string,length:number):void;(e:'grid-complete',gridId:string):void}>()
const host=ref<HTMLDivElement>(),mapHost=ref<HTMLDivElement>()
const gridDisplayById=new Map(gridDisplaySource.cells.map(item=>[item.id,item])),gridMetricsById=new Map((gridIndex as {cells:{id:string;roadLengthM:number;properties:{landAreaKm2:number}}[]}).cells.map(item=>[item.id,item]))
const gridDisplayGeoJSON={...(gridGeoJSON as any),features:(gridGeoJSON as any).features.map((feature:any)=>({ ...feature,geometry:transformTwd97Geometry(feature.geometry),properties:{...feature.properties,...gridDisplayById.get(feature.id)} }))}
const gridBoundaryData={type:'FeatureCollection',features:gridDisplayGeoJSON.features.map((feature:any)=>{const geometry=feature.geometry,lines=geometry.type==='Polygon'?geometry.coordinates:geometry.type==='MultiPolygon'?geometry.coordinates.flat():[];return{type:'Feature',id:feature.id,properties:feature.properties,geometry:{type:'MultiLineString',coordinates:lines}}})}
// Two fixed rows: 「09・標題　副標題」 / 「面積　進度條　百分比」. Built with
// textContent only (no HTML strings).
function gridTooltip(id:string,areaKm2:number){
  const meta=gridDisplayById.get(id),progress=gridExplorationPercent(id),complete=props.completedGridIds.includes(id)
  const el=(tag:string,className:string,text?:string)=>{const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=text;return node}
  const root=el('div','grid-tip'+(complete?' is-complete':'')),head=el('div','grid-tip-head'),meter=el('div','grid-tip-meter')
  head.append(el('b','grid-tip-no',meta?.displayNumber||''),el('span','grid-tip-dot','・'),el('strong','grid-tip-title',meta?.displayName||id),el('small','grid-tip-sub',meta?.subtitle||''))
  const bar=el('i','grid-tip-bar'),fill=el('b','grid-tip-fill ui-charge');fill.style.width=`${progress}%`;bar.append(fill)
  meter.append(el('span','grid-tip-area',`${areaKm2.toFixed(2)} km²`),bar,el('span','grid-tip-pct',`${progress}%`))
  meter.setAttribute('role','img');meter.setAttribute('aria-label',`${complete?'已完成':progress?'探索中':'尚未探索'} ${progress}%`)
  root.append(head,meter)
  return root
}
function gridExplorationPercent(id:string){if(props.completedGridIds.includes(id))return 100;const roadLength=gridMetricsById.get(id)?.roadLengthM||0,visited=Object.values(props.visitedGridRoads[id]||{}).reduce((sum,length)=>sum+length,0);return Math.min(100,Math.round(visited/Math.max(1,roadLength)*100))}
const gridError=ref(''),debugGIS=ref(import.meta.env.DEV&&new URLSearchParams(window.location.search).get('debugGIS')==='1'),gridAvatarStatus=ref('待載入'),gridDiagnostics=ref<{gridId:string;source:string;terrainVertices:number;roadWays:number;roadMeshes:number;buildingInput:number;buildingMeshes:number;buildingFailures:number;terrainSamples:number;terrainNull:number;terrainFallback:number|null;terrainTriangles:number;landRange:string;roadRange:string;buildingRange:string;sceneBounds:string;spawn:string;camera:string;drawCalls:number;geometries:number;triangles:number}|null>(null)
const movementDiagnostic=ref({reason:'READY',candidate:'—',grade:'—',roadDistance:'—'});let gridAttemptMarker:THREE.Mesh|undefined,gridPlayerCollider:THREE.LineSegments|undefined,previousFrameTime=0
let renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.PerspectiveCamera,frame=0,root:THREE.Group,world:THREE.Group, island:THREE.Group,street:THREE.Group,player:THREE.Group
let drag=false,lastX=0,lastY=0,lastProgress=0,activePoi='',cameraYaw=0,cameraPitch=.32,cameraDistance=10,targetPlayerYaw=0,playerMixer:THREE.AnimationMixer|undefined,activeTraveler:Traveler|undefined, followYaw=0
let homeGlobe:ReturnType<typeof createHomeGlobe>|undefined
let globePressed=false,globeDragged=false,pressX=0,pressY=0,lastHover=0
function layoutHomeGlobe(){
  if(host.value&&homeGlobe)homeGlobe.layout(camera,host.value.clientWidth,host.value.clientHeight)
}
function focusHomeGlobe(animate=true){
  const focus=props.focus??{lat:22.34,lon:120.37}
  homeGlobe?.orient(focus.lat,focus.lon,camera,props.globeLabel,animate)
}
let geographicMap:import('maplibre-gl').Map|undefined,mapMarkers:import('maplibre-gl').Marker[]=[],pendingIslandFocus:{lat:number;lon:number}|undefined
const colors={water:'#7fc5d2',deep:'#337eaa',sand:'#e9dfca',road:'#bfc6c3',leaf:'#69966d',mint:'#81b6a6',roof:'#b97663',ink:'#334947',cloud:'#f6f3e9'}
const harborSegments=[{id:'harbor-gate',a:[0,8],b:[0,2]},{id:'tea-corner',a:[0,2],b:[0,-3]},{id:'village-alley',a:[0,-3],b:[1,-11]},{id:'harbor-slope',a:[1,-11],b:[4,-22]}] as const
let chapterCompleteEmitted=false
function pointSegmentDistance(x:number,z:number,a:readonly number[],b:readonly number[]){const dx=b[0]-a[0],dz=b[1]-a[1],t=THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);return Math.hypot(x-(a[0]+t*dx),z-(a[1]+t*dz))}
function markRouteSegments(){if(!player)return;for(const segment of harborSegments)if(!props.visitedSegments.includes(segment.id)&&pointSegmentDistance(player.position.x,player.position.z,segment.a,segment.b)<1.8)emit('segment',segment.id);if(!chapterCompleteEmitted&&harborSegments.every(s=>props.visitedSegments.includes(s.id))) {chapterCompleteEmitted=true;emit('chapter-complete')}}
const materialCache=new Map<string,THREE.MeshStandardMaterial>()
const mat=(color:string,roughness=.88)=>{const key=`${color}:${roughness}`;let material=materialCache.get(key);if(!material){material=new THREE.MeshStandardMaterial({color,roughness});materialCache.set(key,material)}return material}
const gltfLoader=new GLTFLoader()
gltfLoader.setMeshoptDecoder({ready:MeshoptDecoder.ready,get supported(){return MeshoptDecoder.supported},decodeGltfBuffer:MeshoptDecoder.decodeGltfBuffer})
const sceneModels=createModelLoader(gltfLoader)
let travelerPromise:Promise<Traveler>|undefined
let islandGeneration:Awaited<ReturnType<typeof loadIslandScene>>|undefined

function releaseResidency(){
  if(activeTraveler||islandGeneration)return
  clearIdleImages()
  sceneModels.dispose()
  const old=travelerPromise
  travelerPromise=undefined
  // GLTFLoader has no per-request cancellation. Never attach a late result.
  void old?.then(({vrm})=>VRMUtils.deepDispose(vrm.scene),()=>{})
  renderer.renderLists.dispose()
}
function debugResidency(purge=false){
  if(!import.meta.env.DEV)return
  if(purge&&props.mode!=='grid')releaseResidency()
  return {...imageResidency(),avatar:Number(!!travelerPromise),models:sceneModels.size()}
}
function loadTravelerAsset(){
  if(travelerPromise)return travelerPromise
  const request=loadTraveler(gltfLoader).catch(error=>{
    if(travelerPromise===request)travelerPromise=undefined
    throw new Error(`旅人角色載入失敗：${error instanceof Error?error.message:String(error)}`)
  })
  travelerPromise=request
  return request
}
const box=(g:THREE.Group,x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material,rz=0)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y+h/2,z);o.rotation.y=rz;o.castShadow=true;o.receiveShadow=true;g.add(o);return o}
function buildWorld(){
  homeGlobe=createHomeGlobe()
  world=homeGlobe.root
  scene.add(world)
  layoutHomeGlobe()
  focusHomeGlobe(false)
}
function buildIsland(){
 // One avatar per canvas. Do not begin a new load while leaving the puzzle.
 if(feature('f5')&&props.mode==='island'&&props.selectedGridId){
   const token=gridLoad
   requestAnimationFrame(()=>{
     if(token===gridLoad&&props.mode==='island')void loadTravelerAsset().catch(()=>{})
   })
 }
 if(props.mode!=='island'||!mapHost.value)return
 const focus=props.focus||{lat:22.342,lon:120.368}
 geographicMap=new maplibregl.Map({container:mapHost.value,style:'https://tiles.openfreemap.org/styles/liberty',center:[focus.lon,focus.lat],zoom:14.05,pitch:48,bearing:-18,minZoom:12.5,maxZoom:19,maxBounds:[[120.33,22.30],[120.41,22.38]],attributionControl:false,dragPan:true,scrollZoom:true,dragRotate:true,touchPitch:true})
 let usingFallbackStyle=false
 const run=++islandRun,current=()=>run===islandRun&&props.mode==='island'
 setIslandStage(1)
 const islandTimeout=window.setTimeout(()=>{if(current()&&islandLoad.status==='loading'&&islandLoad.stage<3)failIsland('地圖底圖在 20 秒內沒有回應。')},20000)
 geographicMap.once('styledata',()=>{if(current()&&islandLoad.stage<2)setIslandStage(2)})
 const styleFallbackTimer=window.setTimeout(()=>{if(geographicMap&&!geographicMap.isStyleLoaded()){usingFallbackStyle=true;geographicMap.setStyle({version:8,sources:{},layers:[{id:'saunter-fallback-water',type:'background',paint:{'background-color':'#dce9e5'}}]})}},6500)
 geographicMap.on('load',()=>{
  try{
   if(!geographicMap)return
   window.clearTimeout(styleFallbackTimer)
   window.clearTimeout(islandTimeout)
   if(current())setIslandStage(3)
   geographicMap.resize()
   let firstSymbol:string|undefined
   if(!usingFallbackStyle){
     if(!geographicMap.getSource('terrain-dem'))geographicMap.addSource('terrain-dem',{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],tileSize:256,encoding:'terrarium',maxzoom:15,attribution:'Elevation data: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles / Mapzen</a>'} as maplibregl.RasterDemSourceSpecification)
     geographicMap.setTerrain({source:'terrain-dem',exaggeration:2})
     firstSymbol=geographicMap.getStyle().layers?.find(layer=>layer.type==='symbol')?.id
     geographicMap.addLayer({id:'saunter-terrain-shade',type:'hillshade',source:'terrain-dem',paint:{'hillshade-exaggeration':.24}},firstSymbol)
   }
   geographicMap.addSource('liuqiu-grid-cells',{type:'geojson',data:gridDisplayGeoJSON as any,promoteId:'gridId'})
   geographicMap.addSource('liuqiu-grid-boundaries',{type:'geojson',data:gridBoundaryData as any,promoteId:'gridId'})
   geographicMap.addLayer({id:'saunter-grid-fill',type:'fill',source:'liuqiu-grid-cells',paint:{'fill-color':['case',['boolean',['feature-state','selected'],false],'#c5886e',['boolean',['feature-state','hover'],false],'#93b6a4',['boolean',['feature-state','completed'],false],'#91aa98','#b5cfc4'],'fill-opacity':['case',['boolean',['feature-state','selected'],false],.34,['boolean',['feature-state','hover'],false],.32,['boolean',['feature-state','completed'],false],.30,.12]}},firstSymbol)
   geographicMap.addLayer({id:'saunter-grid-lines',type:'line',source:'liuqiu-grid-boundaries',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['case',['boolean',['feature-state','selected'],false],'#a96f58',['boolean',['feature-state','hover'],false],'#587567',['boolean',['feature-state','completed'],false],'#688674','#667c70'],'line-width':['case',['boolean',['feature-state','selected'],false],3,['boolean',['feature-state','hover'],false],2.4,['boolean',['feature-state','completed'],false],1.9,1.8],'line-opacity':.98}})
   geographicMap.addLayer({id:'saunter-grid-labels',type:'symbol',source:'liuqiu-grid-cells',minzoom:13.2,layout:{'text-field':['get','displayNumber'],'text-font':['Noto Sans Regular'],'text-size':['interpolate',['linear'],['zoom'],13.2,10,16,13],'text-max-width':4,'text-allow-overlap':true},paint:{'text-color':'#40584d','text-halo-color':'#f8f6ed','text-halo-width':1.8}})
   for(const id of props.completedGridIds){geographicMap.setFeatureState({source:'liuqiu-grid-cells',id},{completed:true});geographicMap.setFeatureState({source:'liuqiu-grid-boundaries',id},{completed:true})}
   let hoveredGrid=''
   let gridPopup:maplibregl.Popup|undefined,gridPopupTile=''
   geographicMap.on('mousemove','saunter-grid-fill',event=>{const feature=event.features?.[0],next=String(feature?.properties?.gridId||'');if(next!==hoveredGrid){if(hoveredGrid){geographicMap?.setFeatureState({source:'liuqiu-grid-cells',id:hoveredGrid},{hover:false});geographicMap?.setFeatureState({source:'liuqiu-grid-boundaries',id:hoveredGrid},{hover:false})}hoveredGrid=next;if(next){geographicMap?.setFeatureState({source:'liuqiu-grid-cells',id:next},{hover:true});geographicMap?.setFeatureState({source:'liuqiu-grid-boundaries',id:next},{hover:true})}emit('grid-hover',next)}if(feature&&geographicMap){
     // Phase 04A: the tooltip is built once per tile (so its progress bar
     // charges once) and only follows the pointer while the tile is the same.
     if(!gridPopup||gridPopupTile!==next||!gridPopup.isOpen()){gridPopup?.remove();gridPopupTile=next;gridPopup=new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:12,maxWidth:'none',className:'saunter-grid-popup'}).setLngLat(event.lngLat).setDOMContent(gridTooltip(next,Number(feature.properties?.landAreaKm2)||0)).addTo(geographicMap)}
     else gridPopup.setLngLat(event.lngLat)
     geographicMap.getCanvas().style.cursor='pointer'}})
   geographicMap.on('mouseleave','saunter-grid-fill',()=>{if(hoveredGrid){geographicMap?.setFeatureState({source:'liuqiu-grid-cells',id:hoveredGrid},{hover:false});geographicMap?.setFeatureState({source:'liuqiu-grid-boundaries',id:hoveredGrid},{hover:false})}hoveredGrid='';gridPopup?.remove();emit('grid-hover','');if(geographicMap)geographicMap.getCanvas().style.cursor=''})
   geographicMap.on('click','saunter-grid-fill',event=>{event.preventDefault();const id=String(event.features?.[0]?.properties?.gridId||'');if(id)emit('grid-select',id)})
   geographicMap.on('dblclick','saunter-grid-fill',event=>{event.preventDefault();const id=String(event.features?.[0]?.properties?.gridId||'');if(id){emit('grid-select',id);emit('grid-enter',id)}})
   geographicMap.on('click',event=>{if(!geographicMap)return;geographicMap.easeTo({center:event.lngLat,duration:420,essential:true})})
   if(props.selectedGridId){geographicMap.setFeatureState({source:'liuqiu-grid-cells',id:props.selectedGridId},{selected:true});geographicMap.setFeatureState({source:'liuqiu-grid-boundaries',id:props.selectedGridId},{selected:true})}
   if(pendingIslandFocus){const point=pendingIslandFocus;pendingIslandFocus=undefined;geographicMap.flyTo({center:[point.lon,point.lat],zoom:15.4,pitch:58,duration:900})}
   // Arrive once the puzzle layers have drawn their first settled frame. A
   // slow terrain tile must not hold the traveller at the gate: the map is
   // already usable, so after 5 s the ticket lets go anyway.
   if(current()){
     setIslandStage(4)
     const arrive=()=>{if(current()&&islandLoad.status==='loading'){islandLoad.status='ready';islandLoad.fraction=1}}
     geographicMap.once('idle',arrive)
     window.setTimeout(arrive,5000)
   }
  }catch(error){console.error('Liqiu map layer initialization failed',error);if(current())failIsland(error instanceof Error?error.message:String(error))}
 })
}
function addTree(g:THREE.Group,x:number,z:number,s=1){box(g,x,0,z,.22,2*s,.22,mat('#8a745d'));const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.45*s,1),mat('#668c66'));crown.position.set(x,2*s,z);crown.castShadow=true;g.add(crown);const light=new THREE.Mesh(new THREE.IcosahedronGeometry(.8*s,1),mat('#90ae74'));light.position.set(x-.36*s,2.18*s,z-.25*s);g.add(light)}
let activeGridScene:GridSceneCell|undefined,gridRoadSegments:{id:string;a:number[];b:number[];length:number}[]=[],gridBuildingPolygons:number[][][]=[],gridDebugHelpers:THREE.Object3D[]=[],visitedGridRoadIds=new Set<string>(),gridCompleteSent=false,gridOverviewTarget=new THREE.Vector3(500,0,-500),gridSpawn=new THREE.Vector3(),gridSpawnYaw=0,gridSceneBounds=new THREE.Box3(),gridSpawnMarker:THREE.Object3D|undefined,gridCameraHelper:THREE.CameraHelper|undefined,gridStatsTimer=0
function gridLandRings(polygons:number[][][][]){return polygons.flatMap(polygon=>polygon)}
function gridLandOutline(polygons:number[][][][]){return polygons.map(polygon=>polygon[0]).filter((ring):ring is number[][]=>!!ring)}
function extentText(points:number[][]){const valid=points.filter(p=>p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1]));if(!valid.length)return 'no-data';const xs=valid.map(p=>p[0]),ys=valid.map(p=>p[1]);return `E ${Math.min(...xs).toFixed(1)}–${Math.max(...xs).toFixed(1)} · N ${Math.min(...ys).toFixed(1)}–${Math.max(...ys).toFixed(1)}`}
function fitCameraToScene(bounds:THREE.Box3){const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),radius=Math.max(size.length()*.5,40),vFov=THREE.MathUtils.degToRad(camera.fov),distance=radius/Math.sin(vFov/2)*1.12;gridOverviewTarget.copy(center);cameraDistance=THREE.MathUtils.clamp(distance,120,3600);cameraYaw=.72;cameraPitch=.55;camera.near=1;camera.far=6000;camera.updateProjectionMatrix()}
function cellIntroDistance(){return travelerAsset.camera.distanceMeters}
function dampAngle(current:number,target:number,rate:number,dt:number){
  const delta=THREE.MathUtils.euclideanModulo(target-current+Math.PI,Math.PI*2)-Math.PI
  return current+delta*(1-Math.exp(-rate*dt))
}

const cameraObstacles:THREE.Mesh[]=[]
let poiInteraction:ReturnType<typeof createPoiInteraction>|undefined
const poiMarkers=shallowRef<PoiMarker[]>([])
// The POI panel is non-blocking: while it is open, clicking another marker
// switches the panel to that place (previously poiPaused dropped the click).
function openScenePoi(id:string,distance?:number){
  resetMovement()
  emit('poi',id,distance)
}

const followRay=new THREE.Raycaster()
const followOrigin=new THREE.Vector3(),followOffset=new THREE.Vector3()
const followHits:THREE.Intersection[]=[]
let followDistance=0

function clearCameraDistance(){
  followRay.ray.origin.copy(followOrigin)
  followRay.far=followOffset.length()
  followRay.ray.direction.copy(followOffset).normalize()
  followHits.length=0
  followRay.intersectObjects(cameraObstacles,false,followHits)
  return Math.max(.12,Math.min(followRay.far,(followHits[0]?.distance??Infinity)-.22))
}

function updateFollowCamera(dt:number){
  followYaw=dampAngle(followYaw,cameraYaw,12,dt)
  const {distanceMeters,targetHeightMeters,verticalOffsetMeters}=travelerAsset.camera
  const targetHeight=airborne?THREE.MathUtils.lerp(groundHeight,player.position.y,jumpSettings.cameraLift):player.position.y
  followHeight=dt>0?THREE.MathUtils.damp(followHeight,targetHeight,jumpSettings.cameraResponse,dt):targetHeight

  followOrigin.set(player.position.x,Math.max(followHeight,airborne?groundHeight:player.position.y)+1,player.position.z)
  followOffset.set(Math.sin(followYaw)*cameraDistance,followHeight+verticalOffsetMeters+(fleet?.riding ? .36 : 0)+cameraPitch*cameraDistance-followOrigin.y,Math.cos(followYaw)*cameraDistance)
  let clearDistance=clearCameraDistance()
  if(clearDistance<2.9){
    // Pivot above the traveler when there is insufficient room behind them.
    followOffset.set(Math.sin(followYaw)*.55,4.5,Math.cos(followYaw)*.55)
    clearDistance=clearCameraDistance()
  }
  followDistance=dt>0?Math.min(clearDistance,THREE.MathUtils.damp(followDistance,clearDistance,10,dt)):clearDistance
  camera.position.copy(followOrigin).addScaledVector(followRay.ray.direction,followDistance)
  const framing=Math.min(1,followDistance/followOffset.length())
  const closeFraming=.12*THREE.MathUtils.clamp((distanceMeters-cameraDistance)/(distanceMeters-travelerAsset.camera.minDistanceMeters),0,1)
  const jumpLift=airborne||landingTimer>0?Math.max(0,followHeight-(airborne?groundHeight:player.position.y)):0
  const aimHeight=(fleet?.riding ? .58 : .83)+(targetHeightMeters-.83)*cameraDistance/distanceMeters*framing-closeFraming-jumpLift
  camera.lookAt(player.position.x,followHeight+aimHeight,player.position.z)
}

function applyGridView(){
  if(props.mode!=='grid'||!street||!activeGridScene)return
  for(const helper of gridDebugHelpers)helper.visible=debugGIS.value
  if(props.gridView==='overview'){
    const style=islandGeneration?.profile??paintedCoast
    scene.fog=new THREE.Fog(style.horizon,...style.fog.overview)
    fitCameraToScene(gridSceneBounds)
    return
  }
  const style=islandGeneration?.profile??paintedCoast
  scene.fog=new THREE.Fog(style.horizon,...style.fog.walk)
  camera.near=.1
  camera.far=1800
  cameraDistance=cellIntroDistance()
  cameraPitch=.15
  followYaw=cameraYaw=gridSpawnYaw+Math.PI
  camera.updateProjectionMatrix()
  if(player)updateFollowCamera(0)
}
function updateGridDebugStats(){if(!debugGIS.value||!renderer||props.mode!=='grid'||!street||!camera||!gridDiagnostics.value)return;let geometries=0;street.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments||o instanceof THREE.Line)geometries++});const info=renderer.info.render;gridDiagnostics.value={...gridDiagnostics.value,camera:`pos ${camera.position.toArray().map(n=>n.toFixed(1)).join(', ')} 繚 player ${player?.position.toArray().map(n=>n.toFixed(1)).join(', ')} 繚 yaw ${cameraYaw.toFixed(2)} 繚 pitch ${cameraPitch.toFixed(2)} 繚 dist ${cameraDistance.toFixed(1)}m`,drawCalls:info.calls,geometries,triangles:info.triangles};gridStatsTimer=performance.now()}
function gridHeight(x:number,north:number){return islandGeneration?.landmarks?.walk(x,north)??islandGeneration?.height(x,north)??0}
function gridRoadDistance(point:number[]){if(islandGeneration?.streaming)return islandGeneration.structure.roadDistance(point);if(!gridRoadSegments.length)return 0;return gridRoadSegments.reduce((best,s)=>Math.min(best,distanceToGridRoad(point,s.a,s.b)),Infinity)}
const PLAYER_RADIUS=travelerAsset.collider.radiusMeters,MAX_WALK_GRADE=.78
function buildingCollision(point:number[]){if(islandGeneration?.streaming)return islandGeneration.structure.buildingClearance(point)<PLAYER_RADIUS;for(const ring of gridBuildingPolygons){if(inPolygon(point,ring))return true;for(let i=0;i<ring.length;i++)if(distanceToGridRoad(point,ring[i],ring[(i+1)%ring.length])<PLAYER_RADIUS)return true}return false}
function terrainGrade(point:number[]){const step=Math.max(3,(activeGridScene?.terrain.sampleSpacingMeters||10)/2),east=(gridHeight(point[0]+step,point[1])-gridHeight(point[0]-step,point[1]))/(step*2),north=(gridHeight(point[0],point[1]+step)-gridHeight(point[0],point[1]-step))/(step*2);return Math.hypot(east,north)}
function gridBlockReason(point:number[]){const cell=activeGridScene;if(!cell)return'OUTSIDE_REGION';if(point[0]<0||point[1]<0||point[0]>cell.properties.widthMeters||point[1]>cell.properties.heightMeters)return'OUTSIDE_REGION';if(!inGridLand(point,cell.land))return'WATER_COLLISION';const radius=PLAYER_RADIUS*.82;for(const [dx,dn] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]] as number[][])if(!inGridLand([point[0]+dx,point[1]+dn],cell.land))return'WATER_COLLISION';const lm=islandGeneration?.landmarks;if(buildingCollision(point)||lm?.blocked(point[0],point[1])||islandGeneration?.blockers?.(point[0],point[1]))return'BUILDING_COLLISION';if(lm?.floor(point[0],point[1])!==undefined)return'';const grade=terrainGrade(point);if(!Number.isFinite(grade))return'INVALID_TERRAIN_HEIGHT';if(grade>MAX_WALK_GRADE)return'SLOPE_TOO_STEEP';return''}
function moveOnGrid(dx:number,dz:number){if(!activeGridScene||!player)return;const start=player.position.clone();const sweep=(xStep:number,zStep:number)=>{const p=start.clone(),count=Math.max(1,Math.ceil(Math.hypot(xStep,zStep)/.18)),cx=xStep/count,cz=zStep/count;let reason='';for(let i=0;i<count;i++){const candidate=[p.x+cx,-(p.z+cz)];reason=gridBlockReason(candidate);if(!reason&&fleet?.parkedAt(candidate[0],-candidate[1]))reason='BUILDING_COLLISION';if(reason)break;if(islandGeneration?.landmarks?.clear(candidate)&&Math.abs(gridHeight(candidate[0],candidate[1])-gridHeight(p.x,-p.z))>.42){reason='SLOPE_TOO_STEEP';break}p.x+=cx;p.z+=cz;p.y=gridHeight(candidate[0],candidate[1])}return{p,reason,travel:Math.hypot(p.x-start.x,p.z-start.z)}};const full=sweep(dx,dz);let chosen=full;if(full.reason){const alongX=sweep(dx,0),alongZ=sweep(0,dz);chosen=alongX.travel>=alongZ.travel?alongX:alongZ;const attempted=[start.x+dx,-(start.z+dz)];movementDiagnostic.value={reason:chosen.travel>.005?`SLIDE 繚 ${full.reason}`:full.reason,candidate:`E ${attempted[0].toFixed(1)} 繚 N ${attempted[1].toFixed(1)}`,grade:`${(terrainGrade(attempted)*100).toFixed(0)}%`,roadDistance:`${gridRoadDistance(attempted).toFixed(1)} m`};if(gridAttemptMarker){gridAttemptMarker.position.set(attempted[0],gridHeight(attempted[0],attempted[1])+.22,-attempted[1]);gridAttemptMarker.visible=true}}else{movementDiagnostic.value={reason:'WALKABLE',candidate:'—',grade:`${(terrainGrade([full.p.x,-full.p.z])*100).toFixed(0)}%`,roadDistance:`${gridRoadDistance([full.p.x,-full.p.z]).toFixed(1)} m`};if(gridAttemptMarker)gridAttemptMarker.visible=false}
 if(chosen.travel>.001){if(airborne)chosen.p.y=start.y;player.position.copy(chosen.p);markGridRoads()}}
function findGridWalkablePoints(limit=8){const cell=activeGridScene;if(!cell)return[];const result:{east:number;north:number;roadDistance:number;grade:number}[]=[],step=12;for(let north=step;north<cell.properties.heightMeters-step&&result.length<limit;north+=step)for(let east=step;east<cell.properties.widthMeters-step&&result.length<limit;east+=step){const point=[east,north],roadDistance=gridRoadDistance(point);if(roadDistance<12||gridBlockReason(point))continue;result.push({east,north,roadDistance:Number(roadDistance.toFixed(1)),grade:Number((terrainGrade(point)*100).toFixed(1))})}return result}
function debugPlaceGridPlayer(east:number,north:number){if(!import.meta.env.DEV||!player)return'NOT_AVAILABLE';const reason=gridBlockReason([east,north]);if(reason)return reason;player.position.set(east,gridHeight(east,north),-north);if(activeTraveler){alignTravelerToSurface(activeTraveler.vrm);player.updateWorldMatrix(true,true);activeTraveler.vrm.springBoneManager?.reset()}markGridRoads();return'PLACED'}
function debugWalkGrid(east:number,north:number){if(!import.meta.env.DEV||!player)return'NOT_AVAILABLE';moveOnGrid(east,-north);return gridMovementSnapshot()}
function findMergedBoundaryCrossing(){const cell=activeGridScene;if(!cell)return null;for(const axis of ['east','north'] as const){const max=axis==='east'?cell.properties.widthMeters:cell.properties.heightMeters;for(let cut=1000;cut<max;cut+=1000)for(let other=20;other<(axis==='east'?cell.properties.heightMeters:cell.properties.widthMeters)-20;other+=10){const a=axis==='east'?[cut-1,other]:[other,cut-1],b=axis==='east'?[cut+1,other]:[other,cut+1];if(!gridBlockReason(a)&&!gridBlockReason(b))return{axis,boundary:cut,from:a,to:b}}}return null}
function findBuildingApproachCase(){for(const ring of gridBuildingPolygons)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dn=b[1]-a[1],length=Math.hypot(dx,dn)||1,nx=-dn/length,nn=dx/length,mx=(a[0]+b[0])/2,mn=(a[1]+b[1])/2;for(const sign of [-1,1]){const from=[mx+nx*sign*.75,mn+nn*sign*.75],to=[mx-nx*sign*.75,mn-nn*sign*.75];if(!gridBlockReason(from)&&gridBlockReason(to)==='BUILDING_COLLISION')return{from,to,vector:[to[0]-from[0],to[1]-from[1]]}}}return null}
function findCoastApproachCase(){if(!activeGridScene)return null;for(const ring of gridLandOutline(activeGridScene.land)){let cx=0,cn=0;for(const p of ring){cx+=p[0]/ring.length;cn+=p[1]/ring.length}for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dn=b[1]-a[1],length=Math.hypot(dx,dn)||1,mx=(a[0]+b[0])/2,mn=(a[1]+b[1])/2;for(const sign of [-1,1]){let nx=-dn/length*sign,nn=dx/length*sign;const outward=(mx+nx*2-cx)*(mx+nx*2-cx)+(mn+nn*2-cn)*(mn+nn*2-cn)>(mx-cx)*(mx-cx)+(mn-cn)*(mn-cn);if(!outward)continue;const from=[mx-nx*1.5,mn-nn*1.5],to=[mx+nx*1.5,mn+nn*1.5];if(!gridBlockReason(from)&&gridBlockReason(to)==='WATER_COLLISION')return{from,to,vector:[to[0]-from[0],to[1]-from[1]]}}}}return null}
const travelerGroundSurfaces:THREE.Mesh[]=[]
const travelerGroundRay=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
const travelerGroundHits:THREE.Intersection[]=[]
const sunOffset=new THREE.Vector3(-18,30,12)
const timeOfDay=useTimeOfDay()
let sliceShadowUpdate=0
function configureShadow(size:number,extent:number,far:number,bias:number){
  if(sun.shadow.mapSize.x!==size&&sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
  sun.shadow.mapSize.setScalar(size)
  const volume=sun.shadow.camera
  volume.left=volume.bottom=-extent
  volume.right=volume.top=extent
  volume.near=.5
  volume.far=far
  volume.updateProjectionMatrix()
  sun.shadow.bias=bias
}
let sun:THREE.DirectionalLight, hemisphere:THREE.HemisphereLight

function travelerSurfaceHeight(point:{x:number;z:number}=player.position){
  if(!travelerGroundSurfaces.length)return .08
  const {x,z}=point
  const authored=islandGeneration?.landmarks?.floor(x,-z)
  if(authored!==undefined)return authored
  const approximate=gridHeight(x,-z)
  travelerGroundRay.ray.origin.set(x,approximate+1,z)
  travelerGroundHits.length=0
  travelerGroundRay.intersectObjects(travelerGroundSurfaces,false,travelerGroundHits)
  return travelerGroundHits[0]?.point.y??approximate
}

function alignTravelerToSurface(vrm:Traveler['vrm']){
  vrm.scene.position.y=airborne?0:travelerSurfaceHeight()-player.position.y
}

const movementInput=new TravelerInput()
const animationStates=['idle','walk','run','jump','fall','land'] as const
type LocomotionState=typeof animationStates[number]
let actions:Record<LocomotionState,THREE.AnimationAction>|undefined
let animationState:LocomotionState='idle'
let blendFrom=[1,0,0,0,0,0],blendTime=0,blendDuration=0,moveSpeed=0
const movementSettings=travelerAsset.movement
const jumpSettings=travelerAsset.jump
const airVelocity=new THREE.Vector3()
let airborne=false,verticalVelocity=0,launchTimer=0,landingTimer=0
let spaceHeld=false,jumpRequested=false
let groundHeight=0,followHeight=0

function resetJump(){
  airborne=false
  verticalVelocity=launchTimer=landingTimer=0
  if(player)player.position.y=travelerSurfaceHeight()
}

function updateJump(dt:number){
  if(jumpRequested&&!airborne&&launchTimer<=0&&landingTimer<=0){
    launchTimer=jumpSettings.preparationSeconds
    jumpRequested=false
    return
  }
  jumpRequested=false
  let airTime=dt
  if(launchTimer>0){
    airTime=Math.max(0,dt-launchTimer)
    launchTimer=Math.max(0,launchTimer-dt)
    if(launchTimer>0)return
    player.position.y=travelerSurfaceHeight()
    groundHeight=player.position.y
    airborne=true
    verticalVelocity=jumpSettings.velocity
  }
  if(!airborne){
    landingTimer=Math.max(0,landingTimer-dt)
    return
  }

  const floor=travelerSurfaceHeight()
  const height=player.position.y+verticalVelocity*airTime-.5*jumpSettings.gravity*airTime**2
  verticalVelocity-=jumpSettings.gravity*airTime
  groundHeight=floor
  if(height>floor||airTime===0){
    player.position.y=height
    return
  }

  player.position.y=floor
  airborne=false
  verticalVelocity=0
  landingTimer=jumpSettings.landingSeconds
}

function resetMovement(){
  fleet?.stop()
  movementInput.reset()
  moveSpeed=0
  spaceHeld=jumpRequested=false
  airVelocity.set(0,0,0)
}

function attachTraveler(controller:THREE.Group, traveler:Traveler){
  activeTraveler=traveler
  const { vrm }=traveler
  vrm.scene.position.y=0
  controller.add(vrm.scene)
  alignTravelerToSurface(vrm)
  vrm.humanoid.resetNormalizedPose()
  playerMixer=new THREE.AnimationMixer(vrm.scene)
  const oneShot=(clip:THREE.AnimationClip,duration:number)=>{
    const action=playerMixer!.clipAction(clip).setLoop(THREE.LoopOnce,1)
    action.clampWhenFinished=true
    return action.setEffectiveTimeScale(clip.duration/duration).setEffectiveWeight(0)
  }
  actions={
    idle:playerMixer.clipAction(traveler.idle).play(),
    walk:playerMixer.clipAction(traveler.walk).setEffectiveWeight(0).play(),
    run:playerMixer.clipAction(traveler.run).setEffectiveWeight(0).play(),
    jump:oneShot(traveler.jump,jumpSettings.preparationSeconds+jumpSettings.velocity/jumpSettings.gravity),
    fall:playerMixer.clipAction(traveler.fall).setEffectiveWeight(0).play(),
    land:oneShot(traveler.land,jumpSettings.landingSeconds),
  }
  animationState='idle'
  blendFrom=[1,0,0,0,0,0]
  blendDuration=blendTime=movementSettings.blendSeconds
  followHeight=player.position.y
  followDistance=cameraDistance
  playerMixer.update(0)
  controller.updateWorldMatrix(true,true)
  vrm.update(0)
  vrm.springBoneManager?.reset()
  gridAvatarStatus.value='Saunter Traveler VRM'
}

function updateTraveler(dt:number,speed:number){
  if(!activeTraveler||!playerMixer||!actions)return
  const moving:LocomotionState=speed<.1?'idle':
    movementInput.running&&speed>(movementSettings.walkSpeed+movementSettings.runSpeed)/2?'run':'walk'
  const next:LocomotionState=airborne?(verticalVelocity>0?'jump':'fall'):
    launchTimer>0?'jump':landingTimer>0?'land':moving
  if(next!==animationState){
    blendFrom=animationStates.map(state=>actions![state].getEffectiveWeight())
    const fromAir=animationState==='jump'||animationState==='fall'||animationState==='land'
    const toAir=next==='jump'||next==='fall'||next==='land'
    if(toAir){
      actions[next].reset().play()
    }else if(next!=='idle'&&actions[next].getEffectiveWeight()<.01){
      const previous=actions[animationState]
      actions[next].time=fromAir||animationState==='idle'?0:
        previous.time/previous.getClip().duration*actions[next].getClip().duration
    }
    animationState=next
    blendDuration=fromAir||toAir?jumpSettings.blendSeconds:movementSettings.blendSeconds
    blendTime=0
  }
  blendTime=Math.min(blendTime+dt,blendDuration)
  const alpha=THREE.MathUtils.smoothstep(blendTime,0,blendDuration)
  animationStates.forEach((state,index)=>{
    actions![state].setEffectiveWeight(THREE.MathUtils.lerp(blendFrom[index],state===next?1:0,alpha))
  })
  if(speed>=.1){
    actions.walk.setEffectiveTimeScale(THREE.MathUtils.clamp(speed/activeTraveler.strideSpeed,.15,1.65))
    actions.run.setEffectiveTimeScale(THREE.MathUtils.clamp(speed/activeTraveler.runStrideSpeed,.55,1.55))
  }
  if(airborne||speed>=.1||next==='land')alignTravelerToSurface(activeTraveler.vrm)
  playerMixer.update(dt)
  player.updateWorldMatrix(true,false)
  activeTraveler.vrm.update(dt)
}

function buildGridPlayer(start:number[], traveler:Traveler){
  player=new THREE.Group()
  player.name='Traveler controller'
  player.position.set(start[0],gridHeight(start[0],start[1]),-start[1])
  street.add(player)
  attachTraveler(player,traveler)
}
let gridLoad=0,holdRender=false
// Phase 04A: user-facing load state. Stages advance only when the real work
// reaches them; progress is the share of completed stages (plus counted
// texture uploads inside the 'scenery' stage). No timers drive it.
const LOAD_STAGES:{id:SceneStage;label:string;weight:number}[]=[
  {id:'data',label:'正在準備旅程…',weight:.08},
  {id:'terrain',label:'正在繪製島嶼的輪廓…',weight:.12},
  {id:'roads',label:'正在鋪設旅途中的道路…',weight:.38},
  {id:'traveler',label:'正在準備旅人的行囊…',weight:.2},
  {id:'scenery',label:'正在喚醒沿途的風景…',weight:.17},
  {id:'arrive',label:'即將抵達目的地…',weight:.05},
]
const loadView=reactive({status:'idle' as 'idle'|'loading'|'ready'|'error',stage:0,stageCount:LOAD_STAGES.length,label:'',progress:0,fraction:0,error:'',background:false,tileId:''})
type LoadMarks={start:number;firstSceneFrame?:number;coreWorldReady?:number;playerReady?:number;timeToExplore?:number;nearbyDetailReady?:number;backgroundComplete?:number}
let loadMarks:LoadMarks|undefined
function markLoad(name:keyof LoadMarks){
  if(!loadMarks)return
  loadMarks[name]=performance.now()
  try{performance.mark(`saunter:${name}`)}catch{/* optional */}
  publishLoad()
}
function publishLoad(){(window as any).__saunterLoad={tileId:loadView.tileId,status:loadView.status,marks:{...loadMarks},stages:loadStageLog.slice()}}
const loadStageLog:{id:SceneStage;at:number}[]=[]
function setLoadStage(id:SceneStage,fraction=0){
  const index=LOAD_STAGES.findIndex(item=>item.id===id)
  if(index<0)return
  if(index+1!==loadView.stage){loadStageLog.push({id,at:Math.round(performance.now()-(loadMarks?.start??0))});publishLoad()}
  loadView.stage=index+1
  loadView.label=LOAD_STAGES[index].label
  loadView.fraction=Math.max(0,Math.min(1,fraction))
  const before=LOAD_STAGES.slice(0,index).reduce((sum,item)=>sum+item.weight,0)
  loadView.progress=Math.min(1,before+LOAD_STAGES[index].weight*Math.max(0,Math.min(1,fraction)))
}
const frameDone=()=>yieldFrame(true)
/** Compile shaders without blocking, then upload textures a few per frame. */
async function prepareForDraw(object:THREE.Object3D,progress?:(done:number,total:number)=>void,isCurrent:()=>boolean=()=>true){
  const compileStart=performance.now()
  try{
    if(feature('close-plant')&&object.name.startsWith('Phase 04A ')){
      // Compile actual nodes with the scene lights, without reparenting or
      // copying instanced attributes. The subtree stays detached until ready.
      const draws:THREE.Object3D[]=[]
      const seen=new Set<string>()
      object.traverse(o=>{
        if(!(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Points))return
        const key=[o.type,o instanceof THREE.InstancedMesh,!!(o as THREE.InstancedMesh).instanceColor,
          Object.keys(o.geometry.attributes).sort().join(','),
          ...(Array.isArray(o.material)?o.material:[o.material]).map(m=>m.uuid)].join('/')
        if(!seen.has(key)){seen.add(key);draws.push(o)}
      })
      let i=0,peak=0
      while(i<draws.length){
        await frameDone()
        if(!isCurrent())return
        const batch=new THREE.Group(),start=performance.now()
        for(let n=0;n<4&&i<draws.length;n++)batch.children.push(draws[i++])
        const ready=renderer.compileAsync(batch,camera,scene)
        peak=Math.max(peak,performance.now()-start)
        await ready
      }
      performance.measure('saunter:compile-peak:'+object.name,{start:compileStart,duration:peak})
    }else{
      const ready=renderer.compileAsync(object,camera,scene)
      performance.measure('saunter:compile-submit:'+object.name,{start:compileStart})
      await ready
    }
  }catch(error){console.warn('Shader pre-compilation skipped',error)}
  try{performance.measure(`saunter:prepare-compile:${object.name}`,{start:compileStart,end:performance.now()})}catch{/* optional */}
  const textures=new Set<THREE.Texture>()
  object.traverse(node=>{
    const material=(node as THREE.Mesh).material
    for(const item of Array.isArray(material)?material:material?[material]:[])
      for(const value of Object.values(item))if(value instanceof THREE.Texture)textures.add(value)
  })
  let done=0,start=performance.now()
  for(const texture of textures){
    if(!isCurrent())return
    const uploadStart=performance.now()
    renderer.initTexture(texture)
    if(feature('f5')||performance.now()-uploadStart>40)try{performance.measure(`saunter:prepare-texture:${texture.name||texture.uuid.slice(0,8)}`,{start:uploadStart,end:performance.now()})}catch{/* optional */}
    done++
    if(performance.now()-start>(feature('f5')?4:12)){progress?.(done,textures.size);await frameDone();start=performance.now()}
  }
  performance.measure('saunter:prepare-total:'+object.name,{start:compileStart})
  progress?.(done,textures.size)
}
const streamStatus=ref('')
const lastViewer=new THREE.Vector2()
let lastStreamTick=0
function streamView(timestamp:number){
  if(!islandGeneration?.streaming||!player)return
  const x=player.position.x,n=-player.position.z,ms=timestamp-lastStreamTick
  const velocity:[number,number]=[0,0]
  if(ms>0&&ms<200&&Math.hypot(x-lastViewer.x,n-lastViewer.y)<1){
    velocity[0]=(x-lastViewer.x)*1000/ms;velocity[1]=(n-lastViewer.y)*1000/ms
  }
  lastStreamTick=timestamp;lastViewer.set(x,n)
  return {position:[x,n] as [number,number],velocity,overview:props.gridView==='overview',frameMs:ms}
}
async function buildGeographicGridScene(){
  // User Timing keeps entries indefinitely, including generated texture IDs.
  for(const entry of performance.getEntriesByType('measure')){
    if(entry.name.startsWith('saunter:'))performance.clearMeasures(entry.name)
  }
  for(const mark of performance.getEntriesByType('mark'))if(mark.name.startsWith('saunter:'))performance.clearMarks(mark.name)
  const load=++gridLoad
  gridError.value=''
  loadStageLog.length=0
  loadMarks={start:performance.now()}
  Object.assign(loadView,{status:'loading',stage:0,progress:0,error:'',background:false,tileId:props.selectedGridId})
  setLoadStage('data')
  try{await buildGridSceneData(load)}
  catch(error){
    if(load!==gridLoad||error instanceof SceneLoadCancelled)return
    gridError.value=error instanceof Error?error.message:String(error)
    Object.assign(loadView,{status:'error',error:gridError.value,background:false})
    publishLoad()
    console.error('GIS 3D scene failed',props.selectedGridId,error)
  }
}
function retryGridScene(){if(props.mode==='grid')setMode()}
async function buildGridSceneData(load:number){
 const isCurrent=()=>load===gridLoad&&props.mode==='grid'
 // The traveller downloads/decodes alongside the world; it is awaited only
 // when the spawn needs it.
 const travelerReady=loadTravelerAsset()
 travelerReady.catch(()=>{})
 const compiled=new WeakSet<THREE.Material>()
 const uploaded=new WeakSet<THREE.Texture>()
 let bufferTarget:THREE.WebGLRenderTarget|undefined,bufferMaterial:THREE.MeshBasicMaterial|undefined
 const releaseBuffers=()=>{bufferTarget?.dispose();bufferMaterial?.dispose();bufferTarget=undefined;bufferMaterial=undefined}
 async function prepareChunk(object:THREE.Object3D,signal:AbortSignal){
   if(signal.aborted||!isCurrent())return
   // Compile unseen materials in small batches. The first call discovers shadow
   // programs, so leave the rest for the next animation frame.
   const prep=object.userData.prep={compileCpu:0,compileElapsed:0,textureCpu:0,bufferCpu:0,bufferBytes:0,maxCall:0,slowestBuffer:{ms:0,key:"",pass:"",size:0}}
   const pending=object.children.filter(o=>o instanceof THREE.Mesh&&!compiled.has(o.material))
   for(let i=0;i<pending.length;i++){
     if(signal.aborted||!isCurrent())return
     const part=new THREE.Group()
     for(const o of pending.slice(i,i+1))part.add(o.clone(false))
     const start=performance.now()
     const ready=renderer.compileAsync(part,camera,scene)
     const cost=performance.now()-start
     prep.compileCpu+=cost;prep.maxCall=Math.max(prep.maxCall,cost)
     await ready
     prep.compileElapsed+=performance.now()-start
     for(const m of part.children)if(m instanceof THREE.Mesh)compiled.add(m.material)
     if(i+1<pending.length)await frameDone()
   }
   const textures=new Set<THREE.Texture>()
   object.traverse(node=>{
     if(node instanceof THREE.Mesh)for(const value of Object.values(node.material))
       if(value instanceof THREE.Texture&&!uploaded.has(value))textures.add(value)
   })
   let count=0,bytes=0
   for(const tex of textures){
     const size=(tex.image?.width??0)*(tex.image?.height??0)*4
     if(count>=1||bytes+size>4194304){await frameDone();count=0;bytes=0}
     if(signal.aborted||!isCurrent())return
     const start=performance.now()
     if(tex instanceof THREE.DataTexture&&(tex.userData.maxLevel===6||tex.userData.maxLevel===5)&&feature('g3-stripes')){
       const slices=await uploadMips(renderer,tex,()=>isCurrent()&&!signal.aborted,frameDone)
       if(!slices)return
       uploaded.add(tex);count++
       prep.textureCpu+=slices.reduce((a,b)=>a+b,0)
       prep.maxCall=Math.max(prep.maxCall,...slices)
       tex.userData.uploadSlices=slices
       continue
     }
     renderer.initTexture(tex);uploaded.add(tex);bytes+=size;count++
     const cost=performance.now()-start
     if(tex.name.startsWith('p04-'))performance.measure('saunter:upload:'+tex.name,{start})
     prep.textureCpu+=cost;prep.maxCall=Math.max(prep.maxCall,cost)
   }
   if(new URLSearchParams(location.search).get('f7')==='off')return
   // Three uploads vertex attributes during projection. Submit one triangle
   // to also bind the index, without drawing into the visible framebuffer.
   const scratch=new THREE.Scene()
   const target=bufferTarget??=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false})
   const material=bufferMaterial??=new THREE.MeshBasicMaterial({depthTest:false,depthWrite:false})
   const splitAttributes=new URLSearchParams(location.search).get('close-buffers')==='on'
   {
     let start=0,batchBytes=0
     for(const mesh of object.children){
       if(!(mesh instanceof THREE.Mesh))continue
       const geo:THREE.BufferGeometry=mesh.geometry
       const attrs=geo.attributes,index=geo.index
       const total=Object.values(attrs).reduce((n,a)=>n+a.array.byteLength,index?.array.byteLength??0)
       const split=splitAttributes&&total>1048576
       // Keep the same attribute objects (WebGLAttributes keys). Position is
       // bound on every draw but only transferred on the first one.
       const passes=split?Object.keys(attrs):['all']
       for(const pass of passes){
         const size=split?attrs[pass].array.byteLength+(pass==='position'&&index?index.array.byteLength:0):total
         if(!start||performance.now()-start>=1.5||batchBytes+size>1048576){
           await frameDone()
           if(signal.aborted||!isCurrent())return
           start=performance.now();batchBytes=0
         }
         const before=performance.now(),previous=renderer.getRenderTarget()
         const proxy=new THREE.Mesh(geo,material),range={...geo.drawRange}
         proxy.frustumCulled=false
         scratch.add(proxy)
         try{
           if(split)geo.attributes={position:attrs.position,[pass]:attrs[pass]}
           geo.setDrawRange(0,3)
           renderer.setRenderTarget(target)
           renderer.render(scratch,camera)
         }finally{
           geo.attributes=attrs
           renderer.setRenderTarget(previous)
           geo.setDrawRange(range.start,range.count)
           scratch.remove(proxy)
         }
         const elapsed=performance.now()-before
         batchBytes+=size;prep.bufferBytes+=size
         prep.bufferCpu+=elapsed
         prep.maxCall=Math.max(prep.maxCall,performance.now()-start)
         if(elapsed>prep.slowestBuffer.ms)prep.slowestBuffer={ms:elapsed,key:mesh.name,pass,size}
       }
     }
   }

 }
 const assembled=await loadIslandScene(props.selectedGridId,sceneModels,'liu-qiu',{prepareChunk,releaseBuffers,stage:id=>{if(isCurrent())setLoadStage(id)},alive:isCurrent,deferDetails:true})
 if(!isCurrent()||props.selectedGridId!==assembled.cell.id){assembled.dispose();return}
 markLoad('coreWorldReady')
 setLoadStage('traveler')
 const traveler=await travelerReady
 if(!isCurrent()||props.selectedGridId!==assembled.cell.id){assembled.dispose();return}

 islandGeneration=assembled
 const {cell,structure,spawn}=assembled
 activeGridScene=cell
 gridRoadSegments=structure.segments
 if(assembled.streaming)indexVisitRoads()
 gridBuildingPolygons=assembled.collisionBuildings.map(building=>building.collision)
 visitedGridRoadIds=new Set(Object.keys(props.visitedGridRoads[cell.id]||{}))
 gridCompleteSent=props.completedGridIds.includes(cell.id)
 street=assembled.root
  const style=assembled.profile
 sun.color.set(style.sunlight)
 sun.intensity=style.sunIntensity
 sunOffset.set(...style.sunOffset)
 configureShadow(style.shadowSize,style.shadowExtent,170,style.shadowBias)
 sun.shadow.normalBias=style.shadowNormalBias
 hemisphere.color.set(style.skyLight)
 hemisphere.groundColor.set(style.shade)
 hemisphere.intensity=style.fillIntensity
 renderer.toneMappingExposure=style.exposure
 renderer.toneMapping=style.toneMapping
 renderer.outputColorSpace=style.outputColorSpace
 renderer.shadowMap.type=style.shadowType
 travelerGroundSurfaces.push(...assembled.surfaces)
 cameraObstacles.push(...assembled.cameraObstacles)
 poiInteraction=createPoiInteraction({
   modelMarker:assembled.tile11?.marker,records:pois,regionId:assembled.manifest.regionId,tileId:cell.id,adjacentTiles:assembled.manifest.adjacentTiles,
   origin:assembled.manifest.sceneOrigin,buildings:structure.buildings,blockers:assembled.cameraObstacles,
   height:assembled.height,walkable:point=>!gridBlockReason(point),
   discovered:id=>emit('poi-discovered',id),visited:id=>emit('poi-visited',id),
 })

 const terrain=structure.terrain, roadMeshCount=structure.roads.length
 const buildingMeshCount=structure.buildings.length,buildingFailures=cell.buildings.length-buildingMeshCount
 const start=spawn.point
 buildGridPlayer(start,traveler)
 gridSpawn.set(start[0],player.position.y,-start[1])
 gridSpawnYaw=spawn.yaw
 player.rotation.y=targetPlayerYaw=gridSpawnYaw
 player.updateWorldMatrix(true,true)
 traveler.vrm.springBoneManager?.reset()
 gridSceneBounds.makeEmpty();for(const child of street.children){if(child===player||child.userData.debugOnly||child.userData.environmentOnly||child.userData.proceduralAtmosphere)continue;gridSceneBounds.expandByObject(child)}if(gridSceneBounds.isEmpty())throw new Error(`Grid ${cell.id} generated no terrain, road, or building meshes.`)
 // The traveller stands on the full collision ground (terrain, roads and
 // thresholds) and the full building/water colliders before input is allowed.
 const spawnCheck=gridBlockReason([start[0],start[1]])
 if(spawnCheck)console.warn('Spawn point reports',spawnCheck,cell.id)
 if(import.meta.env.DEV&&cell.id==='3826-E186000-N2472000'&&new URLSearchParams(location.search).get('phase05a')==='on'){
   fleet=createScooters(street,player,traveler.vrm,structure.segments,cell.places,gridBlockReason,gridSpawnYaw,
     (x,z)=>gridHeight(x,-z),id=>assembled.streaming?.stateOf(id),(x,z)=>travelerSurfaceHeight({x,z}))
   if(new URLSearchParams(location.search).get('phase05c')==='on'){
     guide.value=createRideGuide(fleet,cell,assembled.manifest.sceneOrigin,street,(x,z)=>travelerSurfaceHeight({x,z}))
   }
 }
 markLoad('playerReady')
 applyGridView()
 setLoadStage('scenery')
 // Compile against the real scene (lights, fog, shadows) while the loading
 // layer covers the canvas; the render loop is held so no frame compiles
 // programs synchronously.
 holdRender=true
 scene.add(street)
 try{await prepareForDraw(scene,(done,total)=>{if(isCurrent())setLoadStage('scenery',total?done/total:1)},isCurrent)}
 finally{holdRender=false}
 if(!isCurrent()){return}
 setLoadStage('arrive')
 const arriving=performance.now()
 await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
 if(!isCurrent())return
 markLoad('firstSceneFrame')
 performance.measure('saunter:await-render-frame',{start:arriving})
 if(!feature('close-ready'))await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
 if(!isCurrent())return
 markLoad('timeToExplore')
 Object.assign(loadView,{status:'ready',progress:1,background:true})
 publishLoad()
 const readyAt=performance.now()
 void nextTick(()=>{if(isCurrent())performance.measure('saunter:vue-ready',{start:readyAt})})
 const generation=assembled
 streamStatus.value=''
 let backgroundDone=false
 const streaming=assembled.streaming
 if(streaming){
   streaming.onProgress(p=>{
     if(!isCurrent())return
     loadView.background=!backgroundDone||!p.settled
     streamStatus.value='分區 '+p.nearReady+'/'+p.nearWanted+'，失敗 '+p.failed
   })
   streaming.start([start[0],start[1]])
 }
 void assembled.finishDetails({
   prepare:part=>prepareForDraw(part,undefined,()=>isCurrent()&&islandGeneration===generation),
   progress:(done,total,name)=>{if(name==='meadow'&&islandGeneration===generation)markLoad('nearbyDetailReady')},
 }).then(()=>{
   if(!isCurrent()||islandGeneration!==generation)return
   markLoad('backgroundComplete')
   backgroundDone=true
   loadView.background=streaming?!streaming.progress().settled:false
   finishGridDiagnostics()
 }).catch(error=>{console.warn('Background scenery detail failed',error);if(islandGeneration===generation){loadView.background=false;finishGridDiagnostics()}})
 function finishGridDiagnostics(){
 const bounds=gridSceneBounds,roadPoints=cell.roads.flatMap(r=>r.geometry.flat()),buildingPoints=cell.buildings.flatMap(b=>b.geometry[0]||[]),heightSamples=cell.terrain.heightsMeters.flat().filter((n):n is number=>typeof n==='number'&&Number.isFinite(n)),terrainNull=cell.terrain.heightsMeters.flat().filter(n=>n===null||!Number.isFinite(n)).length
  gridDiagnostics.value={gridId:cell.id,source:cell.terrain.source||'AWS Terrain Tiles / Mapzen Terrarium',terrainVertices:terrain.getAttribute('position').count,roadWays:cell.roads.length,roadMeshes:roadMeshCount,buildingInput:cell.buildings.length,buildingMeshes:buildingMeshCount,buildingFailures,terrainSamples:heightSamples.length,terrainNull,terrainFallback:cell.terrain.fallbackElevationMeters??null,terrainTriangles:(terrain.index?.count||0)/3,landRange:extentText(gridLandRings(cell.land).flat()),roadRange:extentText(roadPoints),buildingRange:extentText(buildingPoints),sceneBounds:`X ${bounds.min.x.toFixed(1)}??{bounds.max.x.toFixed(1)} 繚 Y ${bounds.min.y.toFixed(1)}??{bounds.max.y.toFixed(1)} 繚 Z ${bounds.min.z.toFixed(1)}??{bounds.max.z.toFixed(1)}`,spawn:`E ${cell.properties.gridEasting+start[0]} 繚 N ${cell.properties.gridNorthing+start[1]} 繚 Y ${player.position.y.toFixed(2)}m`,camera:'',drawCalls:0,geometries:0,triangles:0}
  if(debugGIS.value){gridSpawnMarker=new THREE.Mesh(new THREE.SphereGeometry(.24,10,8),new THREE.MeshBasicMaterial({color:0xff8c42,depthTest:false}));gridSpawnMarker.position.copy(gridSpawn).add(new THREE.Vector3(0,.5,0));gridSpawnMarker.userData.debugOnly=true;street.add(gridSpawnMarker);const playerSphere=new THREE.SphereGeometry(PLAYER_RADIUS,12,8);gridPlayerCollider=new THREE.LineSegments(new THREE.EdgesGeometry(playerSphere),new THREE.LineBasicMaterial({color:0xe35d58,depthTest:false}));gridPlayerCollider.position.copy(player.position).add(new THREE.Vector3(0,.35,0));gridPlayerCollider.userData.debugOnly=true;street.add(gridPlayerCollider);playerSphere.dispose()}else{gridPlayerCollider=undefined}
  if(debugGIS.value){const addRing=(ring:number[][],color:number,offset:number)=>{if(ring.length<3)return;const vertices=ring.map(([x,north])=>new THREE.Vector3(x,gridHeight(x,north)+offset,-north));const line=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(vertices),new THREE.LineBasicMaterial({color,depthTest:false}));line.userData.debugOnly=true;line.renderOrder=8;street.add(line)};const addSegment=(a:number[],b:number[],color:number,offset=.28)=>{const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0],gridHeight(a[0],a[1])+offset,-a[1]),new THREE.Vector3(b[0],gridHeight(b[0],b[1])+offset,-b[1])]),new THREE.LineBasicMaterial({color,depthTest:false}));line.userData.debugOnly=true;line.renderOrder=8;street.add(line)};for(const polygon of cell.land){for(const ring of polygon){addRing(ring,0x865b9c,.42);addRing(ring,0x4d9eb3,.48)}}for(const ring of gridBuildingPolygons)addRing(ring,0xe35d58,.55);for(const segment of gridRoadSegments)addSegment(segment.a,segment.b,0xe4bd53,.38);gridAttemptMarker=new THREE.Mesh(new THREE.SphereGeometry(.65,12,10),new THREE.MeshBasicMaterial({color:0xd151aa,depthTest:false}));gridAttemptMarker.visible=false;gridAttemptMarker.userData.debugOnly=true;street.add(gridAttemptMarker)}else{gridAttemptMarker=undefined}
  gridDebugHelpers=debugGIS.value?street.children.filter(child=>child.userData.debugOnly):[];if(debugGIS.value){for(const helper of gridDebugHelpers)helper.visible=true;updateGridDebugStats()}
 }
}
// Grid keys cover the old 2.5 m test circle, including segment endpoints.
const visitBins=new Map<string,typeof gridRoadSegments>()
function indexVisitRoads(){
  visitBins.clear()
  for(const seg of gridRoadSegments){
    const {a,b}=seg
    for(let x=Math.floor((Math.min(a[0],b[0])-2.5)/32);x<=Math.floor((Math.max(a[0],b[0])+2.5)/32);x++){
      for(let n=Math.floor((Math.min(a[1],b[1])-2.5)/32);n<=Math.floor((Math.max(a[1],b[1])+2.5)/32);n++){
        const k=x+'/'+n
        if(!visitBins.has(k))visitBins.set(k,[])
        visitBins.get(k)!.push(seg)
      }
    }
  }
}
function markGridRoads(){const cell=activeGridScene;if(!cell||!player)return;const point=[player.position.x,-player.position.z];const nearby=islandGeneration?.streaming?visitBins.get(Math.floor(point[0]/32)+'/'+Math.floor(point[1]/32))??[]:gridRoadSegments;let changed=false;for(const segment of nearby)if(!visitedGridRoadIds.has(segment.id)&&distanceToGridRoad(point,segment.a,segment.b)<2.5){changed=true;visitedGridRoadIds.add(segment.id);emit('grid-segment',cell.id,segment.id,segment.length)}if(!changed&&islandGeneration?.streaming&&gridCompleteSent)return;const total=gridRoadSegments.reduce((n,s)=>n+s.length,0),covered=gridRoadSegments.filter(s=>visitedGridRoadIds.has(s.id)).reduce((n,s)=>n+s.length,0);if(!gridCompleteSent&&total>0&&covered/total>=.65){gridCompleteSent=true;emit('grid-complete',cell.id)}}
function buildStreet(){
 street=new THREE.Group();scene.add(street);const ground=new THREE.Mesh(new THREE.PlaneGeometry(90,90),mat('#e9e5d9'));ground.rotation.x=-Math.PI/2;ground.position.y=-.1;street.add(ground)
 const road=mat('#aeb8b5'),side=mat('#e8deca'),white=mat('#f8f5ed'),wall=mat('#e8e1d4'),window=mat('#87b2b4'),tile=mat('#d78b71'),roadline=mat('#f6f0db')
 // A forked, connected street network with a sloping approach to the harbor.
 box(street,0,.02,4,9,.12,50,road);box(street,0,.02,-10,30,.12,7,road);box(street,-8,.02,-13,10,.12,5,road);box(street,10,.02,12,7,.12,24,road)
 for(let z=-18;z<24;z+=4)box(street,0,.09,z,.13,.018,1.5,roadline)
 // Buildings, varied footprints, awnings and facade windows.
 const buildings=[[-8,-8,5,5,4],[-9,2,4,7,5],[8,-8,5,6,5],[8,1,5,5,4],[16,-6,7,5,6],[-17,9,7,6,4],[16,15,7,8,5],[-8,19,6,6,4],[-18,-14,7,6,4],[17,-18,6,6,4]]
 buildings.forEach(([x,z,w,d,h],i)=>{box(street,x,0,z,w,h,d,wall);box(street,x,h,z,w+.18,.28,d+.18,i%3===0?tile:white);for(let yy=1.4;yy<h-.4;yy+=1.45)for(let xx=-w/2+.7;xx<w/2-.3;xx+=1.35){const win=box(street,x+xx,yy,z-d/2-.04,.65,.76,.1,window);win.rotation.y=0} if(i===2){box(street,x,h*.44,z-d/2-.22,w+.6,.22,.6,mat(colors.mint));box(street,x,h*.67,z-d/2-.18,2,.6,.16,mat('#f0dcaa'))} for(let k=0;k<2;k++)box(street,x+(-1+k*2),h+.22,z,w*.15,.38,w*.15,white)})
 // harbor horizon and piers
 const sea=new THREE.Mesh(new THREE.PlaneGeometry(100,32),mat('#62b6c7'));sea.rotation.x=-Math.PI/2;sea.position.set(0,-.06,-36);street.add(sea);box(street,-2,0,-28,22,.28,1.2,mat('#d8d2c0'));for(let x=-9;x<9;x+=6)box(street,x,.1,-31,.22,.8,.22,mat('#f6f3e9'))
 // Boat silhouettes
 for(const [x,z] of [[-10,-34],[8,-39]]){const hull=new THREE.Mesh(new THREE.ConeGeometry(1.2,4,4),mat('#f8f3e5'));hull.rotation.z=Math.PI/2;hull.position.set(x,.4,z);street.add(hull);box(street,x,.5,z,.55,.7,.65,mat('#e4e5dc'))}
 for(const [x,z,s] of [[-5,8,1.25],[-15,-5,1.5],[4,15,1],[19,4,1.2],[-19,18,1.4],[3,-22,1]])addTree(street,x,z,s)
 // utility poles and overhead wire, restrained geometry
 for(const x of [-15,14]){box(street,x,0,4,.18,7,.18,mat('#8b8b7b'));for(let z=-16;z<18;z+=15){const cable=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,15,5),mat('#747f7c'));cable.rotation.x=Math.PI/2;cable.position.set(x,6,z+7);street.add(cable)}}
 // player with small backpack; origin at safe start beneath tree shade
 player=new THREE.Group()
 player.position.set(0,.08,10)
 street.add(player)
 player.rotation.y=targetPlayerYaw=Math.PI
 followYaw=cameraYaw=0
 const controller=player
 void loadTravelerAsset().then(traveler=>{
   if(player===controller)attachTraveler(controller,traveler)
 }).catch(error=>{if(player===controller)console.error(error)})

 // route as tiny warm trail, not a game marker
 if(props.guided)createGuidedRoute()
}
function createGuidedRoute(){if(!street||street.getObjectByName('guided-route'))return;const pts=[new THREE.Vector3(0,.16,8),new THREE.Vector3(0,.16,2),new THREE.Vector3(0,.16,-3),new THREE.Vector3(1,.16,-11),new THREE.Vector3(4,.16,-22)];const route=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineDashedMaterial({color:'#c68f73',dashSize:.45,gapSize:.48,transparent:true,opacity:.85}));route.name='guided-route';route.computeLineDistances();street.add(route)}
function syncGuidedRoute(){if(!street)return;if(props.guided)createGuidedRoute();else{const route=street.getObjectByName('guided-route') as THREE.Line|undefined;if(route){street.remove(route);route.geometry.dispose();(route.material as THREE.Material).dispose()}}}
// Real load stages of the island puzzle map (MapLibre): construct → style
// fetched → layers being added → first settled frame. Shown by the return /
// outbound ticket in App.vue.
const ISLAND_STAGES=['正在展開島嶼地圖…','正在描繪海岸與街道…','正在拼上地理拼圖…','即將抵達小琉球…']
const islandLoad=reactive({status:'idle' as 'idle'|'loading'|'ready'|'error',stage:0,stageCount:ISLAND_STAGES.length,label:'',fraction:0,error:''})
let islandRun=0
function setIslandStage(stage:number){Object.assign(islandLoad,{status:'loading',stage,label:ISLAND_STAGES[stage-1],fraction:0,error:''})}
function failIsland(message:string){Object.assign(islandLoad,{status:'error',error:message})}
function retryIsland(){if(props.mode==='island')setMode()}
function focusIslandAt(lat:number,lon:number){if(!geographicMap){pendingIslandFocus={lat,lon};return}geographicMap.flyTo({center:[lon,lat],zoom:15.4,pitch:58,duration:900})}
function clear(){guide.value?.dispose();guide.value=undefined;fleet?.dispose();fleet=undefined;if(homeGlobe){scene.remove(homeGlobe.root);homeGlobe.dispose();homeGlobe=undefined;world=undefined as any}if(host.value){host.value.style.cursor='';host.value.removeAttribute('title')}drag=false;globePressed=false;poiInteraction=undefined;poiMarkers.value=[];resetMovement();resetJump();if(sun){sun.color.set('#fff0d4');sun.intensity=2.25;sun.shadow.normalBias=.025;configureShadow(1024,5,500,0);sunOffset.set(-18,30,12)}
if(hemisphere){hemisphere.color.set('#fff7e7');hemisphere.groundColor.set('#647d72');hemisphere.intensity=1.45}
if(renderer){renderer.toneMappingExposure=1;renderer.toneMapping=THREE.ACESFilmicToneMapping}cameraObstacles.length=0;followHits.length=0;followDistance=0;gridLoad++;travelerGroundSurfaces.length=0;travelerGroundHits.length=0;islandRun++;if(islandLoad.status!=='idle')Object.assign(islandLoad,{status:'idle',stage:0,label:'',fraction:0,error:''});geographicMap?.remove();geographicMap=undefined;mapMarkers=[];pendingIslandFocus=undefined;activeGridScene=undefined;gridRoadSegments=[];visitBins.clear();gridBuildingPolygons=[];gridDebugHelpers=[];gridSpawnMarker=undefined;gridAttemptMarker=undefined;gridPlayerCollider=undefined;gridCameraHelper=undefined;playerMixer?.stopAllAction();activeTraveler?.vrm.scene.removeFromParent();activeTraveler=undefined;player=undefined as any;playerMixer=undefined;actions=undefined;gridDiagnostics.value=null;gridError.value='';if(loadView.status!=='idle'){loadView.status='idle';loadView.background=false;publishLoad()}loadMarks=undefined;for(const obj of [world,island,street])if(obj){scene.remove(obj);if(obj===islandGeneration?.root){obj.children.filter(o=>o.userData.debugOnly).forEach(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments||o instanceof THREE.Line)o.geometry.dispose()});islandGeneration.dispose()}else obj.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments||o instanceof THREE.Line)o.geometry.dispose()})}islandGeneration=undefined;world=island=street=undefined as any}
function setMode(){clear()
 if(props.mode==='world'&&feature('close-cache'))releaseResidency()
 scene.background=new THREE.Color('#e9f1ef');if(props.mode==='world'){camera.near=.1;camera.far=200;camera.position.set(0,0,45);camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);scene.fog=null;scene.background=null;buildWorld()}else if(props.mode==='island'){void buildIsland()}else if(props.mode==='grid'){void buildGeographicGridScene()}else{camera.far=200;camera.updateProjectionMatrix();scene.fog=new THREE.Fog('#e9f1ef',45,95);chapterCompleteEmitted=props.completed.includes('harbor');buildStreet();camera.position.set(0,7,19);camera.lookAt(0,1,5)}}
function animate(timestamp=performance.now()){
 frame=requestAnimationFrame(animate);const dt=previousFrameTime?Math.min(.1,(timestamp-previousFrameTime)/1000):1/60;previousFrameTime=timestamp
 const walking=props.mode==='street'||(props.mode==='grid'&&props.gridView==='walk')
 const cruise=guide.value?.tick(dt,walking&&!props.poiPaused&&!document.hidden&&!holdRender)
 fleet?.update(dt,walking,movementInput.forward,cruise?.side??movementInput.side,props.poiPaused,cruise?.speed)
 if(walking&&player&&fleet?.riding){
  targetPlayerYaw=fleet.riding.yaw
  groundHeight=player.position.y
  if(!drag&&Math.abs(fleet.getState().speedMps)>.2)cameraYaw=dampAngle(cameraYaw,targetPlayerYaw+Math.PI,4,dt)
  markGridRoads()
  updateFollowCamera(dt)
 }else if(walking&&player){
  const { forward,side,running }=movementInput
  const v=new THREE.Vector3(-Math.sin(cameraYaw)*forward+Math.cos(cameraYaw)*side,0,-Math.cos(cameraYaw)*forward-Math.sin(cameraYaw)*side)
  const oldX=player.position.x,oldZ=player.position.z
  if(v.lengthSq()){
   const speed=running?movementSettings.runSpeed:movementSettings.walkSpeed
   moveSpeed+=THREE.MathUtils.clamp(speed-moveSpeed,-movementSettings.acceleration*dt,movementSettings.acceleration*dt)
   v.normalize().multiplyScalar(moveSpeed)
   if(airborne)airVelocity.lerp(v,1-Math.exp(-jumpSettings.airSteering*dt))
  }else if(!airborne)moveSpeed=0

  if(airborne)v.copy(airVelocity)
  if(v.lengthSq()){
   if(props.mode==='grid'){
    moveOnGrid(v.x*dt,v.z*dt)
   }else{
    const next=player.position.clone().addScaledVector(v,dt)
    if(Math.abs(next.x)<22&&next.z>-25&&next.z<22){
     const onRoad=Math.abs(next.x)<4.2||Math.abs(next.z+10)<3.5||Math.abs(next.x+8)<2.5||Math.abs(next.x-10)<3.3
     if(onRoad){player.position.copy(next);markRouteSegments()}
    }
   }
  }

  const dx=player.position.x-oldX,dz=player.position.z-oldZ
  const speed=dt>0?Math.hypot(dx,dz)/dt:0
  if(dt>0)airVelocity.set(dx/dt,0,dz/dt)
  updateJump(dt)
  if(speed>.06)targetPlayerYaw=Math.atan2(dx,dz)
  player.rotation.y=dampAngle(player.rotation.y,targetPlayerYaw,9,dt)
  updateTraveler(dt,speed)
  if(props.mode==='street'){const now=performance.now();if(now-lastProgress>900){lastProgress=now;emit('progress','harbor')};let near=legacyPois.find(p=>Math.hypot(p.x-player.position.x,p.z-player.position.z)<4);if(near?.id!==activePoi){activePoi=near?.id||'';emit('nearby',activePoi)}}
  updateFollowCamera(dt)
 }
 if(!walking&&activeTraveler&&!fleet?.riding)updateTraveler(dt,0)
 if(walking&&activeTraveler)sun.target.position.copy(player.position)
 else sun.target.position.set(0,0,0)
 if(props.mode==='grid')islandGeneration?.daylight?.(sun,hemisphere,sunOffset,scene.fog,player?.position??camera.position,timeOfDay.minute)
 sun.position.copy(sun.target.position).add(sunOffset)
 if(props.mode==='grid'&&gridPlayerCollider&&player)gridPlayerCollider.position.copy(player.position).add(new THREE.Vector3(0,.35,0))
 if(props.mode==='grid'&&props.gridView==='overview'&&activeGridScene){const horizontal=cameraDistance*Math.cos(cameraPitch),offset=new THREE.Vector3(Math.sin(cameraYaw)*horizontal,cameraDistance*Math.sin(cameraPitch),Math.cos(cameraYaw)*horizontal);camera.position.lerp(gridOverviewTarget.clone().add(offset),.12);camera.lookAt(gridOverviewTarget)}
 if(props.mode==='island'&&island){island.rotation.y+=.0006}
 if(gridCameraHelper&&debugGIS.value)gridCameraHelper.update();islandGeneration?.update(timestamp/1000,camera,props.gridView==='overview',streamView(timestamp));if(poiInteraction&&player&&host.value){
   poiMarkers.value=poiInteraction.update(timestamp,camera,player.position,host.value.clientWidth,host.value.clientHeight,{
     overview:props.gridView==='overview',show:props.showPois,paused:props.poiPaused,grounded:!airborne,
     selected:props.selectedPoi,route:props.poiRoute,
   })
 }
 const shadeInSlice=!!islandGeneration?.slice&&walking
 sun.shadow.autoUpdate=!shadeInSlice
 if(shadeInSlice&&(timestamp-sliceShadowUpdate>=1000/28||!sun.shadow.map)){
   sun.shadow.needsUpdate=true
   sliceShadowUpdate=timestamp
 }
 homeGlobe?.tick(timestamp,dt);if(!holdRender){
   const first=loadView.status==='loading'&&loadMarks?.playerReady&&!loadMarks.firstSceneFrame
   const submitted=performance.now()
   renderer.render(scene,camera)
   if(first)performance.measure('saunter:initial-render',{start:submitted})
 }
 if(debugGIS.value&&props.mode==='grid'&&performance.now()-gridStatsTimer>400)updateGridDebugStats()
}
function resize(){if(!host.value)return;const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();layoutHomeGlobe();geographicMap?.resize()}
function down(e:PointerEvent){
  if(props.mode==='island')return
  if(props.mode==='world'){
    if(e.button!==0)return
    globePressed=homeGlobe?.hit(e,host.value!.getBoundingClientRect(),camera)===true
    globeDragged=false
    if(!globePressed)return
    pressX=e.clientX;pressY=e.clientY
  }
  drag=true;lastX=e.clientX;lastY=e.clientY
  host.value?.setPointerCapture(e.pointerId)
}
function move(e:PointerEvent){
  if(!drag){
    if(props.mode==='world'&&e.timeStamp-lastHover>65&&host.value){
      lastHover=e.timeStamp
      const hit=homeGlobe?.hit(e,host.value.getBoundingClientRect(),camera,true)
      host.value.style.cursor=hit?'grab':''
      host.value.title=hit&&typeof hit==='object'?(hit.marker??hit.country??''):''
    }
    return
  }
  if(props.mode==='world'){
    if(!globeDragged&&Math.hypot(e.clientX-pressX,e.clientY-pressY)<5)return
    globeDragged=true
    homeGlobe?.rotate((e.clientX-lastX)*.007,(e.clientY-lastY)*.007)
    if(host.value)host.value.style.cursor='grabbing'
  }else if(props.mode==='street'||props.mode==='grid'){
    cameraYaw-=(e.clientX-lastX)*.006
    cameraPitch=Math.max(.12,Math.min(props.mode==='grid'&&props.gridView==='overview'?1.25:1.05,cameraPitch+(e.clientY-lastY)*.003))
  }
  lastX=e.clientX;lastY=e.clientY
}
function up(){drag=false;if(props.mode==='world'&&host.value)host.value.style.cursor='grab'}
function cancelPointer(){up();globePressed=false}
function zoomWorld(factor:number){homeGlobe?.zoom(factor);layoutHomeGlobe()}
function wheel(e:WheelEvent){if(props.mode==='island')return;e.preventDefault();if(props.mode==='street'||props.mode==='grid'){const min=props.mode==='grid'&&props.gridView==='overview'?120:props.mode==='grid'?travelerAsset.camera.minDistanceMeters:6,max=props.mode==='grid'&&props.gridView==='overview'?3600:props.mode==='grid'?travelerAsset.camera.maxDistanceMeters:48;cameraDistance=THREE.MathUtils.clamp(cameraDistance*Math.exp(e.deltaY*.001),min,max);return}zoomWorld(Math.exp(-e.deltaY*.001))}
function adjustView(action:'left'|'right'|'in'|'out'|'reset'){if(props.mode==='island'&&geographicMap){if(action==='reset')geographicMap.flyTo({center:[120.368,22.342],zoom:13.45,pitch:48,bearing:-18});else if(action==='in'||action==='out')geographicMap.zoomTo(geographicMap.getZoom()+(action==='in'?1:-1));else geographicMap.rotateTo(geographicMap.getBearing()+(action==='left'?-25:25));return}if(action==='reset'){if(props.mode==='world'){homeGlobe?.reset();layoutHomeGlobe();focusHomeGlobe(false)}else if(props.mode==='grid')applyGridView();else{cameraYaw=0;cameraPitch=.32;cameraDistance=10}return}if(action==='in'||action==='out'){if(props.mode==='world')zoomWorld(action==='in'?1.16:.86);else{const min=props.mode==='grid'&&props.gridView==='overview'?120:props.mode==='grid'?travelerAsset.camera.minDistanceMeters:6,max=props.mode==='grid'&&props.gridView==='overview'?3600:props.mode==='grid'?travelerAsset.camera.maxDistanceMeters:48,factor=action==='in'?.84:1.19;cameraDistance=THREE.MathUtils.clamp(cameraDistance*factor,min,max)}return}const direction=action==='left'?-1:1;if(props.mode==='world')homeGlobe?.rotate(direction*.28,0);else cameraYaw-=direction*.22}
function isEditing(target:EventTarget|null){
  return target instanceof HTMLElement&&(target.isContentEditable||Boolean(target.closest('input,textarea,select,[role="textbox"]')))
}

function resetOnEditorFocus(event:FocusEvent){
  if(isEditing(event.target))resetMovement()
}

function keydown(event:KeyboardEvent){
  if(isEditing(event.target)||event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return
  // Time of day on every tile: 1-4 presets, 0 back to the clock.
  if(props.mode==='grid'&&!props.poiPaused&&!event.shiftKey&&/^[0-4]$/.test(event.key)){
    if(event.key==='0')timeOfDay.select(null)
    else timeOfDay.preset(Number(event.key)-1)
    event.preventDefault()
    return
  }
  if(event.key==='F3'&&import.meta.env.DEV&&props.mode==='grid'){
    event.preventDefault()
    if(!event.repeat){debugGIS.value=!debugGIS.value;setMode()}
    return
  }
  const walking=props.mode==='street'||(props.mode==='grid'&&props.gridView==='walk')
  if(!walking||props.poiPaused)return
  if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyX','Space','KeyR'].includes(event.code))guide.value?.takeover()
  if(fleet&&event.code==='KeyR'){
    event.preventDefault()
    if(!event.repeat&&!airborne&&launchTimer<=0&&landingTimer<=0&&fleet.toggle()){
      resetMovement()
      targetPlayerYaw=fleet.riding?.yaw??player.rotation.y
      if(fleet.riding)followYaw=cameraYaw=targetPlayerYaw+Math.PI
      else {groundHeight=player.position.y;if(activeTraveler)alignTravelerToSurface(activeTraveler.vrm)}
    }
    return
  }
  if(fleet?.riding&&event.code==='KeyX'){event.preventDefault();fleet.reverse(true);return}
  if(fleet?.riding&&event.code==='Space'){event.preventDefault();fleet.brake(true);return}
  if(event.code==='Space'||event.key===' '){
    event.preventDefault()
    if(!event.repeat&&!spaceHeld&&player&&!airborne&&launchTimer<=0&&landingTimer<=0)jumpRequested=true
    spaceHeld=true
    return
  }
  const key=event.key.toLowerCase()
  if(movementInput.press(key,event.repeat,performance.now()))event.preventDefault()
  if(key==='e'&&!event.repeat){
    const id=props.mode==='grid'?poiInteraction?.nearby():activePoi
    if(id){event.preventDefault();openScenePoi(id,poiInteraction?.distanceTo(id,player.position))}
  }
}

function keyup(event:KeyboardEvent){
  if(event.code==='KeyX')fleet?.reverse(false)
  if(event.code==='Space')fleet?.brake(false)
  if(event.code==='Space'||event.key===' ')spaceHeld=false
  movementInput.release(event.key.toLowerCase())
}

function click(e:PointerEvent){
  if(props.mode!=='world'||!globePressed||globeDragged||!host.value)return
  globePressed=false
  const location=homeGlobe?.hit(e,host.value.getBoundingClientRect(),camera,true)
  if(location&&typeof location==='object'&&(location.country||location.marker))emit('globe-select',location)
}
let observer:ResizeObserver, ktx2Loader:KTX2Loader|undefined
onMounted(()=>{try{scene=new THREE.Scene();scene.background=new THREE.Color('#e9f1ef');scene.fog=new THREE.Fog('#e9f1ef',45,95);camera=new THREE.PerspectiveCamera(36,1,.1,200);renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;ktx2Loader=new KTX2Loader().setTranscoderPath('/assets/basis/').detectSupport(renderer);gltfLoader.setKTX2Loader(ktx2Loader);host.value!.appendChild(renderer.domElement);hemisphere=new THREE.HemisphereLight('#fff7e7','#647d72',1.45);scene.add(hemisphere);sun=new THREE.DirectionalLight('#fff0d4',2.25);sun.position.copy(sunOffset);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.025;scene.add(sun,sun.target);setMode();resize();observer=new ResizeObserver(resize);observer.observe(host.value!);host.value!.addEventListener('pointerdown',down);host.value!.addEventListener('pointermove',move);host.value!.addEventListener('pointerup',up);host.value!.addEventListener('pointercancel',cancelPointer);host.value!.addEventListener('wheel',wheel,{passive:false});host.value!.addEventListener('click',click);window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',resetMovement);window.addEventListener('focusin',resetOnEditorFocus);document.addEventListener('visibilitychange',resetMovement);animate()}catch(err){console.warn('3D scene unavailable',err)}})
watch(()=>props.mode,()=>{if(scene){activePoi='';cameraYaw=0;cameraPitch=.32;cameraDistance=10;setMode()}},{flush:'post'})
watch(()=>props.gridView,()=>{resetMovement();resetJump();applyGridView()})
watch(()=>props.poiPaused,()=>resetMovement())
watch(()=>props.guided,syncGuidedRoute)
watch(()=>props.visitedSegments,markRouteSegments,{deep:true})
watch(()=>props.selectedGridId,(value,previous)=>{if(props.mode==='grid'){if(activeGridScene?.id!==value)setMode();return}if(props.mode!=='island'||!geographicMap||!geographicMap.getSource('liuqiu-grid-cells'))return;if(previous){geographicMap.setFeatureState({source:'liuqiu-grid-cells',id:previous},{selected:false});geographicMap.setFeatureState({source:'liuqiu-grid-boundaries',id:previous},{selected:false})}if(value){geographicMap.setFeatureState({source:'liuqiu-grid-cells',id:value},{selected:true});geographicMap.setFeatureState({source:'liuqiu-grid-boundaries',id:value},{selected:true});const cell=(gridIndex as any).cells.find((item:any)=>item.id===value);if(cell)geographicMap.flyTo({center:cell.properties.center,zoom:14.2,pitch:55,duration:750})}})
watch(()=>props.completedGridIds,ids=>{if(props.mode!=='island'||!geographicMap||!geographicMap.getSource('liuqiu-grid-cells'))return;for(const feature of (gridGeoJSON as any).features){const done=ids.includes(feature.id);geographicMap.setFeatureState({source:'liuqiu-grid-cells',id:feature.id},{completed:done});geographicMap.setFeatureState({source:'liuqiu-grid-boundaries',id:feature.id},{completed:done})}},{deep:true})
watch(()=>props.visitedGridRoads,(value)=>{if(activeGridScene&&props.mode==='grid')visitedGridRoadIds=new Set(Object.keys(value[activeGridScene.id]||{}))},{deep:true})
watch([()=>props.focus,()=>props.globeRevision],([value])=>{
  if(!value)return
  if(props.mode==='world'){
    if(props.globeLabel)focusHomeGlobe()
    else homeGlobe?.hideMarker()
  }
  else if(props.mode==='island'&&geographicMap)geographicMap.flyTo({center:[value.lon,value.lat],zoom:15.8,pitch:62,duration:850})
},{deep:true})
onBeforeUnmount(()=>{cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',resetMovement);window.removeEventListener('focusin',resetOnEditorFocus);document.removeEventListener('visibilitychange',resetMovement);clear();clearIdleImages();void travelerPromise?.then(({vrm})=>VRMUtils.deepDispose(vrm.scene),()=>{});sceneModels.dispose();ktx2Loader?.dispose();renderer?.dispose()})
function gridMovementSnapshot(){return{gridId:activeGridScene?.id||'',position:player?.position.toArray()||[],localEastNorth:player?[player.position.x,-player.position.z]:[],roadDistance:player?gridRoadDistance([player.position.x,-player.position.z]):null,reason:movementDiagnostic.value.reason,grade:player?terrainGrade([player.position.x,-player.position.z]):null}}
const debugGridTools=import.meta.env.DEV?{lighting:()=>({minute:timeOfDay.minute,offset:sunOffset.toArray().map(v=>+v.toFixed(2)),sun:+sun.intensity.toFixed(3),sunColor:sun.color.getHexString(),fill:+hemisphere.intensity.toFixed(3),fillColor:hemisphere.color.getHexString(),fog:(scene.fog as THREE.Fog|null)?.color.getHexString()??null,toneMapping:renderer.toneMapping,exposure:renderer.toneMappingExposure,tile:activeGridScene?.id??null}),findWalkablePoints:findGridWalkablePoints,placePlayer:debugPlaceGridPlayer,walk:debugWalkGrid,findMergedBoundaryCrossing,findBuildingApproachCase,findCoastApproachCase,probe:(east:number,north:number)=>gridBlockReason([east,north])}:undefined
defineExpose({loadView,islandLoad,retryIsland,retryGridScene,resetMovement,focusIslandAt,gridError,gridDiagnostics,debugGIS,movementDiagnostic,gridMovementSnapshot,debugGridTools,gridAvatarStatus})
</script>
<template>
  <RideGuidePanel v-if="guide&&mode==='grid'&&gridView==='walk'&&!poiPaused&&loadView.status==='ready'" :guide="guide" />
  <div ref="host" class="scene-canvas">     <div ref="mapHost" class="geographic-map" v-show="mode === 'island'"></div>     <Teleport to="body">       <div v-if="mode === 'grid' && debugGIS && gridDiagnostics" class="gis-debug-panel"><small v-if="streamStatus">{{ streamStatus }}</small>         <b>GIS 移動診斷 · {{ gridDiagnostics.gridId }}（F3 切換）</b>         <small>地形：{{ gridDiagnostics.terrainVertices }} 頂點 / {{ gridDiagnostics.terrainTriangles }} 三角形；高程樣本 {{ gridDiagnostics.terrainSamples }}，缺值 {{ gridDiagnostics.terrainNull }}，回退高度 {{ gridDiagnostics.terrainFallback === null ? '無' : gridDiagnostics.terrainFallback.toFixed(2) + 'm' }}</small>         <small>道路：{{ gridDiagnostics.roadWays }} 條 / {{ gridDiagnostics.roadMeshes }} 個網格；建物：{{ gridDiagnostics.buildingInput }} 棟 / {{ gridDiagnostics.buildingMeshes }} 個網格；失敗 {{ gridDiagnostics.buildingFailures }} 棟</small>         <small>陸地範圍 {{ gridDiagnostics.landRange }} · 場景範圍 {{ gridDiagnostics.sceneBounds }}</small>         <small>出生位置 {{ gridDiagnostics.spawn }} · {{ gridDiagnostics.camera }}</small>         <small>移動判定：<strong>{{ movementDiagnostic.reason }}</strong> · 預計位置 {{ movementDiagnostic.candidate }} · 坡度 {{ movementDiagnostic.grade }} · 道路距離 {{ movementDiagnostic.roadDistance }}</small>         <small>WASD / 方向鍵移動；F3 顯示診斷；可行走陸地不受道路資料限制</small>         <small>Render {{ gridDiagnostics.drawCalls }} calls · {{ gridDiagnostics.geometries }} geometries · {{ gridDiagnostics.triangles }} triangles</small>         <small v-if="gridError" class="grid-scene-error">{{ gridError }}</small>       </div>     </Teleport>     <PoiMarkers :class="{'cape-pins':selectedGridId===capeId}" v-if="mode==='grid' && showPois" :markers="poiMarkers" :favorites="favorites" :visited="poiVisited" :route="poiRoute" :selected="poiPaused?selectedPoi:''" @open="openScenePoi" />
    <div class="view-controls" :class="{'is-waiting':mode==='grid'&&loadView.status!=='ready'}" :aria-hidden="mode==='grid'&&loadView.status!=='ready'" @pointerdown.stop @click.stop>
      <button v-if="mode==='grid'" class="poi-toggle" type="button" :aria-pressed="showPois"
        :title="showPois?'隱藏景點':'顯示景點'" :aria-label="showPois?'隱藏景點':'顯示景點'" @click="emit('toggle-pois')"><PoiIcon/></button>       <button title="放大" @click="adjustView('in')">＋</button>       <button title="縮小" @click="adjustView('out')">−</button>       <i></i>       <button title="向左旋轉" @click="adjustView('left')">↶</button>       <button title="向右旋轉" @click="adjustView('right')">↷</button>       <button title="重設視角" @click="adjustView('reset')"><svg class="view-reset-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r="1.25"/></svg></button>     </div>   </div> </template>

