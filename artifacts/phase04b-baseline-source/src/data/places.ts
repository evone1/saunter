import type { Poi } from '../types'
import { mergePoiCatalog } from './poiCatalog'

export const pieces = [
  {id:'harbor',no:'01',name:'港口初遇',landmark:'白沙觀光港',poiId:'port',summary:'從船鳴聲與島上的第一道風開始。',open:true,progress:0.46},
  {id:'daily',no:'02',name:'海島日常',landmark:'花瓶岩',poiId:'rock',summary:'沿著聚落慢慢走，遇見海島日常。',open:true,progress:0},
  {id:'coast',no:'03',name:'海岸漫步',landmark:'美人洞',poiId:'cave',summary:'聽潮汐在珊瑚礁岸邊留下回聲。',open:true,progress:0},
  {id:'green',no:'04',name:'綠意秘境',landmark:'山豬溝',poiId:'forest',summary:'走入珊瑚礁森林，尋一片陰涼。',open:true,progress:0},
  {id:'fishing',no:'05',name:'漁村時光',landmark:'杉福漁港',poiId:'shanfu',summary:'看看漁村沿著海岸留下的生活痕跡。',open:true,progress:0},
  {id:'south',no:'06',name:'島嶼之南',landmark:'厚石群礁',poiId:'reef',summary:'在島的南端，與海風多待一會。',open:true,progress:0},
]

export const legacyPois: Poi[] = [
  {id:'port',name:'白沙觀光港',category:'港口',description:'小琉球主要的登島門戶。靠港的時候，海風和島上的日常一起迎面而來。',lat:22.35348,lng:120.38013,x:-1,z:5},
  {id:'rock',name:'花瓶岩',category:'自然景觀',description:'小琉球最具代表性的珊瑚礁地形，潮間帶與海蝕作用刻畫出獨特輪廓。',lat:22.3439,lng:120.3669,x:10,z:-8},
  {id:'cave',name:'美人洞',category:'自然景觀',description:'沿著海岸步道探索珊瑚礁岩洞與海景。入園資訊請以現場公告為準。',lat:22.3529,lng:120.3656,x:14,z:-13},
  {id:'forest',name:'山豬溝',category:'步道',description:'穿行珊瑚礁森林與步道，看看氣根與林蔭交織的島嶼風景。',lat:22.3373,lng:120.3689,x:-13,z:7},
  {id:'reef',name:'厚石群礁',category:'海岸',description:'沿著環島道路欣賞海岸珊瑚礁岩景觀，留意潮汐與步道安全。',lat:22.3289,lng:120.3779,x:16,z:12},
  {id:'shanfu',name:'杉福漁港',category:'漁港',description:'位於小琉球西側的漁港。座標參考政府公開資料，海岸與港區實際狀況以現場公告為準。',lat:22.339233,lng:120.362221,x:-10,z:-5},
  {id:'tea',name:'海風茶屋',category:'茶飲・示範',description:'這是一間為街景創作的示範店家，不是真實營業資訊，也不會加入 Google Maps 行程。',lat:22.3536,lng:120.3804,x:3,z:1,isDemo:true},
]

export const pois = mergePoiCatalog(legacyPois)
const byId = new Map(pois.map(poi=>[poi.id,poi]))
export const getPoi = (id:string) => byId.get(id)
