export type Point = number[]
export type Ring = Point[]
export type Polygon = Ring[]
export type Bounds = [number, number, number, number]
export type HeightSampler = (east: number, north: number) => number

export type GridSceneCell = {
  id: string
  properties: { gridEasting: number; gridNorthing: number; landAreaM2: number; widthMeters: number; heightMeters: number }
  land: Polygon[]
  roads: { osmId: number; highway: string; name?: string; surface?: string; widthM?: number | null; geometry: Ring[] }[]
  buildings: { osmId: number; heightM: number | null; levels?: number | null; building?: string; geometry: Polygon }[]
  places: { osmId: number; tags: Record<string, string>; center: Point }[]
  landcover: { osmId: number; tags: Record<string, string>; center: Point }[]
  terrain: { source?: string; sampleSpacingMeters: number; width: number; height?: number; heightsMeters: (number | null)[][]; fallbackElevationMeters?: number | null }
}

export type SceneManifest = {
  schemaVersion: 1
  sceneId: string
  regionId: string
  tileId: string
  geographicBounds: Bounds
  coordinateReferenceSystem: string
  sceneOrigin: [number, number]
  elevationDatum: string
  geographyProvider: string
  geographyAsset: string
  poiSource: string
  structureProfile: string
  artStyleProfile: string
  environmentProfile: string
  collisionProfile: string
  adjacentTiles: string[]
  assets: string[]
  spawnHint: { near: Point; lookToward: Point } | null
  sourceProvenance: { map: string; elevation: string; references: string[]; appearance: 'regional-inference' }
  buildings: Record<number, { directHeight: number | null; levels: number | null; roof: string; roofMaterial: string; material: string }>
  roads: Record<number, { lanes: number | null; sidewalk: string; surface: string }>
  placements?: ScenePlacement[]
}
export type ScenePlacement={assetId:string;sourceId:string;position:[number,number,number?];heading:number;height:number;
  referenceId?:string;provenance?:'surveyed'|'gis'|'inferred'|'decoration';coordinates?:'tile'|'projected'}

type SceneCatalog = {
  schemaVersion: 1
  manifests: SceneManifest[]
  coastline: Ring[]
  landUse: { id: string; kind: string; surface?:string; ring: Ring }[]
  harborWater?: {id:string;ring:Ring}[]
  wholeBuildings: Record<number, Ring>
}

export type Geography = {
  manifest: SceneManifest
  cell: GridSceneCell
  adjacent: GridSceneCell[]
  coastline: Ring[]
  landUse: SceneCatalog['landUse']
  harborWater: NonNullable<SceneCatalog['harborWater']>
  wholeBuildings: SceneCatalog['wholeBuildings']
  height: HeightSampler
}

const boundsFor = (cell: GridSceneCell) => cell.properties
function contains(cell: GridSceneCell, e: number, n: number) {
  const { gridEasting, gridNorthing, widthMeters, heightMeters } = boundsFor(cell)
  return e >= gridEasting && e <= gridEasting + widthMeters && n >= gridNorthing && n <= gridNorthing + heightMeters
}

export function sampleCellHeight(cell: GridSceneCell, east: number, north: number,
  sampleNeighbor?: (east: number, north: number) => number | null): number {
  const { heightsMeters: h, sampleSpacingMeters: step, width, fallbackElevationMeters } = cell.terrain
  const x = Math.min(width - 1, Math.max(0, east / step))
  const y = Math.min(h.length - 1, Math.max(0, north / step))
  const i = Math.floor(x), j = Math.floor(y)
  const endX = Math.min(i + 1, width - 1), endY = Math.min(j + 1, h.length - 1)
  const samples = [[i,j],[endX,j],[i,endY],[endX,endY]]
  const values = samples.map(([column,row])=>h[row][column]??sampleNeighbor?.(column*step,row*step)??null)
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const fallback = valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : fallbackElevationMeters ?? 0
  const [a,b,c,d] = values.map(value => value ?? fallback)
  const u = x - i, v = y - j
  // Match the two projected triangles of each underlying DEM square.
  return u + v <= 1 ? a + (b-a)*u + (c-a)*v : d + (c-d)*(1-u) + (b-d)*(1-v)
}

const catalogs = new Map<string,Promise<SceneCatalog>>()
const cells = new Map<string,Promise<GridSceneCell>>()
function cachedJson<T>(cache:Map<string,Promise<T>>,url:string){
  let request=cache.get(url)
  if(!request){
    request=fetch(url).then(response=>{
      if(!response.ok)throw new Error(`Scene data unavailable (${response.status}): ${url}`)
      return response.json() as Promise<T>
    }).catch(error=>{cache.delete(url);throw error})
    cache.set(url,request)
  }
  return request
}

export async function loadGeography(tileId: string, regionId='liu-qiu'): Promise<Geography> {
  const catalog=await cachedJson(catalogs,`/assets/scenes/${regionId}.catalog.json`)
  const manifest=catalog.manifests.find(item=>item.tileId===tileId)
  if(catalog.schemaVersion!==1||!manifest||manifest.geographyProvider!=='projected-cell-json'){
    throw new Error(`Missing or unsupported scene: ${regionId}/${tileId}`)
  }
  const adjacentManifests=catalog.manifests.filter(item=>manifest.adjacentTiles.includes(item.tileId))
  const [cell,...adjacent]=await Promise.all([manifest,...adjacentManifests].map(item=>cachedJson(cells,item.geographyAsset)))
  if(cell.id!==tileId||!cell.land.length||!cell.terrain?.heightsMeters.length)throw new Error(`Invalid geography: ${tileId}`)
  const samplingOrder = [cell, ...adjacent].sort((a,b) => a.id.localeCompare(b.id))
  const [originE, originN] = manifest.sceneOrigin
  function sharedSample(east:number,north:number,excluded:GridSceneCell){
    for(const tile of samplingOrder){
      if(tile===excluded||!contains(tile,east,north))continue
      const {gridEasting,gridNorthing}=tile.properties
      const {sampleSpacingMeters:step,heightsMeters}=tile.terrain
      const x=(east-gridEasting)/step, y=(north-gridNorthing)/step
      if(!Number.isInteger(x)||!Number.isInteger(y))continue
      const value=heightsMeters[y]?.[x]
      if(value!=null)return value
    }
    return null
  }
  const height: HeightSampler = (east, north) => {
    const e = originE + east, n = originN + north
    const sample = samplingOrder.find(tile => contains(tile,e,n)) ?? cell
    const {gridEasting,gridNorthing}=sample.properties
    return sampleCellHeight(sample,e-gridEasting,n-gridNorthing,
      (x,y)=>sharedSample(gridEasting+x,gridNorthing+y,sample))
  }
  return { manifest, cell, adjacent, coastline: catalog.coastline, landUse: catalog.landUse, harborWater:catalog.harborWater??[], wholeBuildings: catalog.wholeBuildings, height }
}

export function inRing(point: Point, ring: Ring) {
  let inside = false
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x,y]=ring[i], [px,py]=ring[j]
    if ((y>point[1]) !== (py>point[1]) && point[0]<(px-x)*(point[1]-y)/(py-y)+x) inside=!inside
  }
  return inside
}

export function inLand(point: Point, polygons: Polygon[]) {
  return polygons.some(([outer,...holes]) => outer?.length >= 3 && inRing(point,outer) && !holes.some(hole => inRing(point,hole)))
}

export function segmentDistance([x,y]: Point,[ax,ay]: Point,[bx,by]: Point) {
  const dx=bx-ax,dy=by-ay
  const t=Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)))
  return Math.hypot(x-ax-t*dx,y-ay-t*dy)
}

export function stableNoise(seed: number, salt = 0) {
  let x=(Math.imul(seed^salt,0x45d9f3b)+0x9e3779b9)|0
  x=Math.imul(x^(x>>>16),0x45d9f3b)
  return ((x^(x>>>16))>>>0)/4294967295
}
