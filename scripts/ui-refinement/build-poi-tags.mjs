// Derives extra hashtag labels for each catalogued POI from its real OSM tags
// (liuqiu-osm.json snapshot). Only explicit tag values are translated; nothing is
// inferred from a POI's name. Output: src/data/geography/liuqiu-poi-tags.json
//   { "<poi id>": ["咖啡廳","早午餐"], ... }   (primary category label excluded)
import { readFileSync, writeFileSync } from 'node:fs'

const root=new URL('../../src/data/geography/',import.meta.url)
const osm=JSON.parse(readFileSync(new URL('liuqiu-osm.json',root),'utf8'))
const catalog=JSON.parse(readFileSync(new URL('liuqiu-pois.json',root),'utf8'))

const T={
  amenity:{cafe:'咖啡廳',fast_food:'小吃',ferry_terminal:'渡輪碼頭',shelter:'涼亭'},
  religion:{taoist:'道教廟宇',buddhist:'佛教寺院',chinese_folk:'民間信仰',christian:'基督教會'},
  cuisine:{beef_noodle:'牛肉麵',breakfast:'早餐',bubble_tea:'手搖飲',burger:'漢堡',chinese:'中式料理',coffee_shop:'咖啡',pasta:'義大利麵',
    regional:'在地料理',brunch:'早午餐',grill:'燒烤',seafood:'海鮮',taiwanese:'台式料理',thai:'泰式料理',tea:'茶飲'},
  shop:{bakery:'麵包店',beverages:'飲料',books:'書店',butcher:'肉舖',clothes:'服飾',confectionery:'糖果甜點',convenience:'便利商店',gift:'伴手禮',
    motorcycle:'機車行',outdoor:'戶外用品',pastry:'糕餅',scuba_diving:'潛水',sports:'運動用品',supermarket:'超市',tea:'茶行'},
  tourism:{apartment:'公寓式住宿',camp_site:'露營地',guest_house:'民宿',hostel:'青年旅館',hotel:'旅館',information:'旅遊資訊',attraction:'旅遊景點'},
  natural:{beach:'沙灘',stone:'奇岩'},
}
const flags=[
  ['diet:vegetarian',v=>v==='only'?'素食':v==='yes'?'素食友善':''],
  ['diet:vegan',v=>v==='yes'||v==='only'?'純素':''],
  ['outdoor_seating',v=>v==='yes'?'戶外座位':''],
  ['takeaway',v=>v==='yes'||v==='only'?'可外帶':''],
  ['internet_access',v=>['wlan','yes','wifi'].includes(v)?'Wi-Fi':''],
  ['public_transport',v=>v==='station'?'交通轉運':''],
]
const primary={food:'餐廳',cafe:'咖啡與茶飲',nature:'自然景觀',viewpoint:'觀景點',heritage:'文化與歷史',shop:'特色商店',lodging:'住宿',harbor:'港口',park:'公園',other:'其他景點'}

const byUrl=new Map(osm.elements.map(e=>[`https://www.openstreetmap.org/${e.type}/${e.id}`,e]))
const out={},stats={tagged:0,total:catalog.length}
for(const poi of catalog){
  const tags=byUrl.get(poi.sourceUrl)?.tags
  if(!tags)continue
  const labels=[]
  for(const [key,map] of Object.entries(T))
    for(const value of String(tags[key]??'').split(';').map(s=>s.trim()).filter(Boolean))if(map[value])labels.push(map[value])
  for(const [key,fn] of flags)if(tags[key])labels.push(fn(tags[key]))
  // Near-duplicates: a café that is also tagged coffee_shop keeps only 咖啡廳.
  if(labels.includes('咖啡廳'))labels.splice(0,labels.length,...labels.filter(label=>label!=='咖啡'))
  const unique=[...new Set(labels.filter(Boolean))].filter(label=>label!==primary[poi.kind]).slice(0,3)
  if(unique.length){out[poi.id]=unique;stats.tagged++}
}
writeFileSync(new URL('liuqiu-poi-tags.json',root),JSON.stringify(out,null,0)+'\n')
console.log(`POI tags: ${stats.tagged}/${stats.total} POIs have extra OSM-derived labels`)
