import fs from 'node:fs/promises'
import path from 'node:path'
import polygonClipping from 'polygon-clipping'
import { projectTwd97 } from './project-twd97.mjs'

const read = async file => JSON.parse(await fs.readFile(file,'utf8'))
const dataDir='src/data/geography'
const output='public/assets/scenes'
const [data,index,osm,coast]=await Promise.all([
  read(path.join(dataDir,'liuqiu-grid-scenes.json')),
  read(path.join(dataDir,'liuqiu-grid-index.json')),
  read(path.join(dataDir,'liuqiu-osm.json')),
  read(path.join(dataDir,'liuqiu-nominatim.json')),
])
const publishedIds=new Set(index.cells.map(cell=>cell.id))
const tagsById=new Map(osm.elements.filter(item=>item.type==='way').map(item=>[item.id,item.tags??{}]))
const coastline=coast.flatMap(item=>item.geojson.type==='Polygon'?[item.geojson.coordinates[0]]:
  item.geojson.type==='MultiPolygon'?item.geojson.coordinates.map(polygon=>polygon[0]):[])
  .map(ring=>ring.map(point=>projectTwd97(point).map(value=>Math.round(value*100)/100)))
if(!coastline.length)throw new Error('Missing projected island coastline.')

function closedWay(item){
  const points=item.geometry
  const a=points?.[0],b=points?.at(-1)
  if(!points||points.length<4||a.lat!==b.lat||a.lon!==b.lon)return null
  return points.map(p=>projectTwd97([p.lon,p.lat]).map(value=>Math.round(value*100)/100))
}
const harborWater=osm.elements.filter(({type,tags})=>type==='way'&&tags?.natural==='water'&&
  (tags.leisure==='marina'||tags.landuse==='harbour')).flatMap(item=>{
  const ring=closedWay(item)
  return ring?[{id:`osm:way:${item.id}`,ring}]:[]
})

const areas=osm.elements.filter(item=>{
  const tags=item.tags??{}
  return ['grass','farmland','orchard','forest','meadow','harbour','residential','commercial','industrial'].includes(tags.landuse) ||
    ['scrub','wood','grassland','sand','beach','bare_rock','shingle'].includes(tags.natural)||
    (tags.area==='yes'&&/paving_stones|concrete|asphalt|gravel|compacted|rock|sand/.test(tags.surface??''))
}).flatMap(item=>{
  const ring=closedWay(item)
  if(!ring||item.tags.natural==='water')return []
  return [{id:`osm:way:${item.id}`,kind:item.tags.natural||item.tags.landuse||'paved',surface:item.tags.surface??'',ring}]
})
const adjacent=(a,b)=>{
  const [x,y,w,h]=a, [bx,by,bw,bh]=b
  return x<=bx+bw&&x+w>=bx&&y<=by+bh&&y+h>=by
}
const rectangle=cell=>[cell.properties.gridEasting,cell.properties.gridNorthing,cell.properties.widthMeters,cell.properties.heightMeters]
const manifests=[]
const owners=new Map()
const assetIds=['coastal-shrub','island-tree','sorrel','shore-boulder','street-lamp']
for (const cell of data.cells){
  if(!publishedIds.has(cell.id)||!cell.land.length)throw new Error(`Unknown or empty cell ${cell.id}`)
  const {terrain}=cell
  if(!terrain?.heightsMeters?.length||terrain.heightsMeters.some(row=>row.length!==terrain.width))throw new Error(`Invalid DEM ${cell.id}`)
  const buildings=Object.fromEntries(cell.buildings.map(({osmId})=>{
    const tags=tagsById.get(osmId)??{}
    const number=key=>/^\s*\d+(?:\.\d+)?(?:\s*m)?\s*$/.test(tags[key]??'')?parseFloat(tags[key]):null
    const directHeight=number('height'), levels=number('building:levels')
    const fragments=owners.get(osmId)??[]
    fragments.push(cell.id)
    owners.set(osmId,fragments)
    return [osmId,{directHeight,levels,roof:tags['roof:shape']??'',roofMaterial:tags['roof:material']??'',material:tags['building:material']??''}]
  }))
  const roads=Object.fromEntries(cell.roads.map(({osmId})=>{
    const tags=tagsById.get(osmId)??{}
    return [osmId,{lanes:Number(tags.lanes)||null,sidewalk:tags.sidewalk??'',surface:tags.surface??''}]
  }))
  const bounds=rectangle(cell)
  manifests.push({
    schemaVersion:1,sceneId:`liu-qiu:${cell.id}`,regionId:'liu-qiu',tileId:cell.id,geographicBounds:cell.properties.bounds4326,
    coordinateReferenceSystem:'EPSG:3826',sceneOrigin:bounds.slice(0,2),elevationDatum:'Terrain Tiles source elevations, local sea plane used as visual zero',
    geographyProvider:'projected-cell-json',geographyAsset:`/assets/scenes/liu-qiu/${cell.id}.json`,structureProfile:'gis-metre-v1',artStyleProfile:'painted-coast-v1',environmentProfile:'subtropical-summer',
    adjacentTiles:data.cells.filter(other=>other!==cell&&adjacent(bounds,rectangle(other))).map(other=>other.id),
    assets:assetIds,poiSource:'cell.places',collisionProfile:'terrain-and-osm-footprints',
    spawnHint:cell.id==='3826-E183000-N2469000'?{near:[820,591],lookToward:[817,440]}:null,
    sourceProvenance:{map:'osm-2026-12-09',elevation:'aws-mapzen-terrarium',references:cell.id==='3826-E183000-N2469000'?['west-coast-context']:[],appearance:'regional-inference'},
    buildings,roads,
  })
}
if(manifests.length!==publishedIds.size)throw new Error('Scene catalog and published tiles differ.')
const fragments=Object.fromEntries([...owners].filter(([,ids])=>ids.length>1))
const wholeBuildings=Object.fromEntries(osm.elements.filter(item=>fragments[item.id]&&item.tags?.building&&item.geometry?.length>=4).map(item=>[item.id,item.geometry.map(p=>projectTwd97([p.lon,p.lat]).map(value=>Math.round(value*100)/100))]))
const catalog={
  schemaVersion:1,regionId:'liu-qiu',manifests,coastline,harborWater,landUse:areas,buildingFragments:fragments,wholeBuildings,
  references:{
    'west-coast-context':{kind:'regional-context',author:'Dapeng Bay National Scenic Area Administration',
      url:'https://www.dbnsa.gov.tw/Experience/Articles?a=329',use:'Published location and landscape description only; no photo imported or building matched'},
  },
  sources:{
    'osm-2026-12-09':{name:'OpenStreetMap contributors (Overpass / Nominatim)',license:'ODbL 1.0',url:'https://www.openstreetmap.org/copyright'},
    'aws-mapzen-terrarium':{name:'AWS Terrain Tiles / Mapzen',license:'Source-specific elevation attribution',url:'https://registry.opendata.aws/terrain-tiles/'},
  },
}
const generated=[
  [path.join(output,'liu-qiu.catalog.json'),catalog],
  ...data.cells.map(cell=>{
    const [e,n,w,h]=rectangle(cell)
    const cuts=harborWater.filter(({ring})=>Math.max(...ring.map(p=>p[0]))>e&&Math.min(...ring.map(p=>p[0]))<e+w&&
      Math.max(...ring.map(p=>p[1]))>n&&Math.min(...ring.map(p=>p[1]))<n+h)
    const land=cuts.length?polygonClipping.difference(cell.land,...cuts.map(({ring})=>[ring.map(([x,y])=>[x-e,y-n])])):cell.land
    return [path.join(output,'liu-qiu',cell.id+'.json'),{...cell,land}]
  }),
]
for(const [target,content] of generated){
  const serialized=JSON.stringify(content)+'\n'
  if(process.argv.includes('--check')){
    if(await fs.readFile(target,'utf8')!==serialized)throw new Error(`${target} is stale; run npm run scene:generate.`)
  }else{
    await fs.mkdir(path.dirname(target),{recursive:true})
    await fs.writeFile(target,serialized)
  }
}
console.log(`${manifests.length} scenes, ${areas.length} mapped land-use polygons, ${Object.keys(fragments).length} shared building IDs`)
