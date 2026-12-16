import type { Poi, PoiKind } from '../types'
import { twd97ToWgs84 } from './geography/liuqiu-projection'
import catalog from './geography/liuqiu-pois.json'
import poiTags from './geography/liuqiu-poi-tags.json'
import grid from './geography/liuqiu-grid.json'
import gridIndex from './geography/liuqiu-grid-index.json'
import { projectTwd97 } from '../../scripts/project-twd97.mjs'
import { inLand, type Polygon } from '../scene/geography'

export const poiLabels:Record<PoiKind,string> = {
  food:'餐廳',cafe:'咖啡與茶飲',nature:'自然景觀',viewpoint:'觀景點',heritage:'文化與歷史',
  shop:'特色商店',lodging:'住宿',harbor:'港口',park:'公園',other:'其他景點',
}
type CatalogRecord = Required<Pick<Poi,'id'|'regionId'|'tileId'|'projected'|'kind'|'name'|'sourceUrl'|'snapshotDate'|'address'|'description'>>

export function mergePoiCatalog(existing:Poi[]){
  const entries=new Map(existing.map(poi=>[poi.id,poi]))
  for(const record of catalog as CatalogRecord[]){
    const previous=entries.get(record.id)
    const [lng,lat]=twd97ToWgs84(record.projected)
    entries.set(record.id,{...record,lat,lng,x:previous?.x??0,z:previous?.z??0,
      description:previous?.description||record.description,category:poiLabels[record.kind],
      tags:(poiTags as Record<string,string[]>)[record.id]??[]})
  }
  const curatedKinds:Partial<{[id:string]:PoiKind}>={port:'harbor',rock:'nature',cave:'nature',forest:'nature',reef:'nature',shanfu:'harbor'}
  for(const poi of existing){
    if(poi.isDemo||entries.get(poi.id)?.tileId)continue
    const projected=projectTwd97([poi.lng,poi.lat]) as [number,number]
    const feature=grid.features.find(({geometry})=>inLand(projected,
      (geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates) as Polygon[]))
    const tileId=feature?.id??gridIndex.cells.find(({properties:p})=>
      projected[0]>=p.gridEasting&&projected[0]<p.gridEasting+p.widthMeters&&
      projected[1]>=p.gridNorthing&&projected[1]<p.gridNorthing+p.heightMeters)?.id
    if(tileId)entries.set(poi.id,{...poi,projected,regionId:'liu-qiu',tileId,kind:curatedKinds[poi.id]??'other'})
  }
  return [...entries.values()]
}

/** Hashtag labels: the primary category first, then real OSM-derived extras. */
export function poiHashtags(poi:Poi){return [...new Set([poi.category,...(poi.tags??[])].filter(Boolean))]}

export function poiMapUrl(poi:Poi){
  return `https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query:`${poi.lat.toFixed(6)},${poi.lng.toFixed(6)}`})}`
}
