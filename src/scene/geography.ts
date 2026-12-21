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
    const start=performance.now()
    request=fetch(url).then(async response=>{
      if(!response.ok)throw new Error(`Scene data unavailable (${response.status}): ${url}`)
      const data=await response.text()
      const parse=performance.now()
      const value=JSON.parse(data) as T
      const file=url.split('/').pop()
      performance.measure('saunter:download:'+file,{start,end:parse})
      performance.measure('saunter:parse:'+file,{start:parse})
      return value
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

// Phase 04A: long rings (coastline, clipped land) get a horizontal-band edge
// index. Only edges whose vertical span can contain the query row are tested;
// the parity test per edge is unchanged, so results are identical.
type RingIndex={length:number;first:Point;y0:number;band:number;buckets:number[][]}
const ringIndexes=new WeakMap<Ring,RingIndex>()
function indexRing(ring:Ring):RingIndex{
  let y0=Infinity,y1=-Infinity
  for(const p of ring){if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1]}
  const count=Math.max(1,Math.min(256,Math.ceil(ring.length/6)))
  const band=Math.max((y1-y0)/count,1e-9)
  const buckets:number[][]=Array.from({length:count},()=>[])
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i][1],b=ring[j][1]
    const from=Math.max(0,Math.floor((Math.min(a,b)-y0)/band)),to=Math.min(count-1,Math.floor((Math.max(a,b)-y0)/band))
    for(let k=from;k<=to;k++)buckets[k].push(i)
  }
  return {length:ring.length,first:ring[0],y0,band,buckets}
}
export function inRing(point: Point, ring: Ring) {
  if(ring.length>=48){
    let index=ringIndexes.get(ring)
    if(!index||index.length!==ring.length||index.first!==ring[0]){index=indexRing(ring);ringIndexes.set(ring,index)}
    const k=Math.floor((point[1]-index.y0)/index.band)
    if(k<0||k>=index.buckets.length)return false
    let inside=false
    for(const i of index.buckets[k]){
      const j=i===0?ring.length-1:i-1
      const [x,y]=ring[i], [px,py]=ring[j]
      if ((y>point[1]) !== (py>point[1]) && point[0]<(px-x)*(point[1]-y)/(py-y)+x) inside=!inside
    }
    return inside
  }
  let inside = false
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x,y]=ring[i], [px,py]=ring[j]
    if ((y>point[1]) !== (py>point[1]) && point[0]<(px-x)*(point[1]-y)/(py-y)+x) inside=!inside
  }
  return inside
}

/** Exact nearest-segment distance backed by a uniform grid. Returns the same
 *  value as `min(segmentDistance(point,a,b))` over every segment: segments are
 *  only skipped once a proven lower bound (empty grid rings) exceeds the best
 *  distance found so far. */
export function segmentIndex(segments:ReadonlyArray<readonly [Point,Point]>,_cellSize=24){
  // Static bounding-volume hierarchy over segment boxes; nodes are visited
  // nearest-box-first and pruned when their box distance cannot beat the best.
  const n=segments.length
  const order=Array.from({length:n},(_,i)=>i)
  const sx0=new Float64Array(n),sx1=new Float64Array(n),sy0=new Float64Array(n),sy1=new Float64Array(n)
  for(let i=0;i<n;i++){const [a,b]=segments[i];sx0[i]=Math.min(a[0],b[0]);sx1[i]=Math.max(a[0],b[0]);sy0[i]=Math.min(a[1],b[1]);sy1[i]=Math.max(a[1],b[1])}
  const nx0:number[]=[],nx1:number[]=[],ny0:number[]=[],ny1:number[]=[],left:number[]=[],right:number[]=[],start:number[]=[],end:number[]=[]
  const LEAF=6
  const build=(from:number,to:number):number=>{
    const id=nx0.length
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
    for(let k=from;k<to;k++){const i=order[k];if(sx0[i]<x0)x0=sx0[i];if(sx1[i]>x1)x1=sx1[i];if(sy0[i]<y0)y0=sy0[i];if(sy1[i]>y1)y1=sy1[i]}
    nx0.push(x0);nx1.push(x1);ny0.push(y0);ny1.push(y1);left.push(-1);right.push(-1);start.push(from);end.push(to)
    if(to-from>LEAF){
      const byX=x1-x0>=y1-y0
      const slice=order.slice(from,to).sort((a,b)=>byX?(sx0[a]+sx1[a])-(sx0[b]+sx1[b]):(sy0[a]+sy1[a])-(sy0[b]+sy1[b]))
      for(let k=0;k<slice.length;k++)order[from+k]=slice[k]
      const mid=(from+to)>>1
      left[id]=build(from,mid);right[id]=build(mid,to)
    }
    return id
  }
  if(n)build(0,n)
  const boxDistance=(id:number,x:number,y:number)=>{const dx=Math.max(nx0[id]-x,0,x-nx1[id]),dy=Math.max(ny0[id]-y,0,y-ny1[id]);return dx*dx+dy*dy}
  const stack:number[]=[]
  return (point:Point)=>{
    if(!n)return Infinity
    const x=point[0],y=point[1]
    let best=Infinity,bx=0,by=0
    stack.length=0;stack.push(0)
    while(stack.length){
      const id=stack.pop()!
      if(boxDistance(id,x,y)>best)continue
      if(left[id]<0){
        for(let k=start[id];k<end[id];k++){
          const edge=segments[order[k]],a=edge[0],b=edge[1]
          const dx=b[0]-a[0],dy=b[1]-a[1],px=x-a[0],py=y-a[1]
          const t=Math.min(1,Math.max(0,(px*dx+py*dy)/(dx*dx+dy*dy||1)))
          const ex=px-t*dx,ey=py-t*dy,d=ex*ex+ey*ey
          if(d<best){best=d;bx=ex;by=ey}
        }
        continue
      }
      const a=left[id],b=right[id],da=boxDistance(a,x,y),db=boxDistance(b,x,y)
      // push the farther child first so the nearer one is explored first
      if(da<db){if(db<=best)stack.push(b);if(da<=best)stack.push(a)}
      else{if(da<=best)stack.push(a);if(db<=best)stack.push(b)}
    }
    return Math.hypot(bx,by)
  }
}

/** Exact equivalent of: 0 when inside any ring, otherwise the minimum distance
 *  to any ring edge (closing edge included). */
export function ringClearanceIndex(rings:ReadonlyArray<Ring>,cellSize=24){
  const edges:[Point,Point][]=[]
  const boxes:{ring:Ring;x0:number;x1:number;y0:number;y1:number}[]=[]
  for(const ring of rings){
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
    for(let i=0;i<ring.length;i++){
      const p=ring[i];edges.push([p,ring[(i+1)%ring.length]])
      if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1]
    }
    boxes.push({ring,x0,x1,y0,y1})
  }
  const distance=segmentIndex(edges,cellSize)
  // Buildings containing the point must have a bounding box containing it.
  const cells=new Map<number,number[]>()
  const key=(x:number,y:number)=>(x+32768)*65536+(y+32768)
  boxes.forEach((b,i)=>{for(let x=Math.floor(b.x0/cellSize);x<=Math.floor(b.x1/cellSize);x++)for(let y=Math.floor(b.y0/cellSize);y<=Math.floor(b.y1/cellSize);y++){const k=key(x,y);let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(i)}})
  return (point:Point)=>{
    for(const i of cells.get(key(Math.floor(point[0]/cellSize),Math.floor(point[1]/cellSize)))??[]){
      const b=boxes[i]
      if(point[0]<b.x0||point[0]>b.x1||point[1]<b.y0||point[1]>b.y1)continue
      if(inRing(point,b.ring))return 0
    }
    return distance(point)
  }
}

export function inLand(point: Point, polygons: Polygon[]) {
  // Avoid constructing a holes array for every wheel and shoreline probe.
  polygon: for(const polygon of polygons){
    const outer=polygon[0]
    if(!outer||outer.length<3||!inRing(point,outer))continue
    for(let i=1;i<polygon.length;i++)if(inRing(point,polygon[i]))continue polygon
    return true
  }
  return false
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
