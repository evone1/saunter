import fs from 'node:fs/promises'
import {projectTwd97} from './project-twd97.mjs'

const directory='src/data/geography/'
const read=async name=>JSON.parse(await fs.readFile(directory+name,'utf8'))
const [{cells},{elements},{metadata}]=await Promise.all([
  read('liuqiu-grid-scenes.json'),read('liuqiu-osm.json'),read('liuqiu-grid-index.json'),
])
const sources=new Map(elements.map(item=>[item.id,item]))
const aliases=new Map([[2406541583,'port'],[2973001540,'rock'],[2406735953,'cave'],
  [2406833105,'forest'],[11028044463,'shanfu'],[2406822529,'reef']])
const canonical=new Map()
const records=[]
function category(tags){
  if(tags.ferry||tags.amenity==='ferry_terminal'||tags.landuse==='harbour')return 'harbor'
  if(tags.tourism==='viewpoint')return 'viewpoint'
  if(tags.historic||tags.amenity==='place_of_worship'||tags.tourism==='museum')return 'heritage'
  if(tags.leisure==='park')return 'park'
  if(['cafe','ice_cream'].includes(tags.amenity)||['tea','coffee'].includes(tags.shop))return 'cafe'
  if(['restaurant','fast_food','food_court'].includes(tags.amenity))return 'food'
  if(['hotel','guest_house','hostel','motel','chalet','apartment','camp_site'].includes(tags.tourism))return 'lodging'
  if(tags.shop&&tags.shop!=='no')return 'shop'
  if(tags.natural||tags.tourism==='attraction')return 'nature'
  if(['artwork','gallery'].includes(tags.tourism))return 'other'
}

for(const cell of cells){
  const {gridEasting,gridNorthing}=cell.properties
  for(const item of cell.places){
    const {tags,osmId,center}=item, source=sources.get(osmId)
    const name=tags['name:zh-Hant']||tags.name
    const alias=aliases.get(osmId)
    const kind=alias==='shanfu'?'harbor':category(tags)
    if(!source||!name||!kind||['no','private'].includes(tags.access))continue
    if(osmId===5287564556)continue // same terminal complex as the canonical port
    const record={id:`osm:${source.type}:${osmId}`,regionId:'liu-qiu',tileId:cell.id,name,kind,
      projected:[gridEasting+center[0],gridNorthing+center[1]],
      sourceUrl:`https://www.openstreetmap.org/${source.type}/${osmId}`,snapshotDate:metadata.source.match(/\d{4}-\d{2}-\d{2}/)?.[0]??'',
      description:tags.description||'',address:tags['addr:full']||[tags['addr:city'],tags['addr:district'],tags['addr:street'],tags['addr:housenumber']].filter(Boolean).join(''),
    }
    if(alias){
      if(!canonical.has(alias))canonical.set(alias,[])
      canonical.get(alias).push(record)
    }else records.push(record)
  }
}

if(!canonical.has('rock')){
  const source=sources.get(2973001540)
  if(source?.type==='node')records.push({id:'rock',regionId:'liu-qiu',tileId:'3826-E186000-N2472000',
    name:'花瓶岩',kind:'nature',projected:projectTwd97([source.lon,source.lat]),
    sourceUrl:'https://www.openstreetmap.org/node/2973001540',snapshotDate:metadata.source.match(/\d{4}-\d{2}-\d{2}/)?.[0]??'',
    description:'',address:''})
}
for(const [alias,list] of canonical){
  const record=list.find(item=>item.kind==='viewpoint'||item.kind==='harbor')??list[0]
  records.push({...record,id:alias})
}

// These existing hand-curated coordinates remain available when the snapshot
// has no matching named OSM feature. The browser assigns the owning tile.
const file=directory+'liuqiu-pois.json'
const result=JSON.stringify(records.sort((a,b)=>a.id.localeCompare(b.id)))+'\n'
if(process.argv.includes('--check')){
  if(await fs.readFile(file,'utf8')!==result)throw Error('POI catalog is stale')
}else await fs.writeFile(file,result)
console.log(`${records.length} named POIs, ${records.filter(record=>!record.id.startsWith('osm:')).length} linked legacy identities`)
