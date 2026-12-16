export type Destination = {
  id:string; name:string; aliases:string[]; country:string; lat:number; lon:number
  available:boolean; description:string
}

// Curated offline gazetteer. Only Liuqiu currently has a 3D exploration scene.
export const destinations:Destination[]=[
  {id:'xiaoliuqiu',name:'小琉球',aliases:['Xiaoliuqiu','Liuqiu Island','Liuqiu'],country:'屏東縣・台灣',lat:22.34,lon:120.37,available:true,description:'珊瑚礁島上的港邊街區已開放探索。'},
  {id:'taiwan',name:'台灣',aliases:['臺灣','Taiwan','Formosa'],country:'東亞',lat:23.7,lon:121,available:false,description:'地球已定位至台灣；更多地區場景尚未開放。'},
  {id:'pingtung',name:'屏東縣',aliases:['屏東','Pingtung','Pingtung County'],country:'台灣',lat:22.65,lon:120.48,available:false,description:'屏東縣的地理位置已定位，探索場景尚未開放。'},
  {id:'taipei',name:'台北',aliases:['臺北','Taipei','Taipei City'],country:'台灣',lat:25.04,lon:121.56,available:false,description:'台北已定位；目前尚未開放街景探索。'},
  {id:'kaohsiung',name:'高雄',aliases:['Kaohsiung'],country:'台灣',lat:22.63,lon:120.3,available:false,description:'高雄已定位；目前尚未開放街景探索。'},
  {id:'tokyo',name:'東京',aliases:['Tokyo','Tōkyō'],country:'日本',lat:35.68,lon:139.69,available:false,description:'東京已定位；目前尚未開放街景探索。'},
  {id:'japan',name:'日本',aliases:['Japan'],country:'東亞',lat:36.20,lon:138.25,available:false,description:'日本已定位；目前尚未開放街景探索。'},
  {id:'kyoto',name:'京都',aliases:['Kyoto'],country:'日本',lat:35.01,lon:135.77,available:false,description:'京都已定位；目前尚未開放街景探索。'},
  {id:'okinawa',name:'沖繩',aliases:['Okinawa','Okinawa Island'],country:'日本',lat:26.21,lon:127.68,available:false,description:'沖繩已定位；目前尚未開放街景探索。'},
  {id:'jeju',name:'濟州島',aliases:['濟州','Jeju','Jeju Island','Jeju-do','Jejudo'],country:'韓國',lat:33.38,lon:126.53,available:false,description:'濟州島已定位；目前尚未開放街景探索。'},
  {id:'seoul',name:'首爾',aliases:['Seoul'],country:'韓國',lat:37.57,lon:126.98,available:false,description:'首爾已定位；目前尚未開放街景探索。'},
  {id:'hongkong',name:'香港',aliases:['Hong Kong'],country:'香港',lat:22.32,lon:114.17,available:false,description:'香港已定位；目前尚未開放街景探索。'},
  {id:'singapore',name:'新加坡',aliases:['Singapore'],country:'新加坡',lat:1.35,lon:103.82,available:false,description:'新加坡已定位；目前尚未開放街景探索。'},
  {id:'paris',name:'巴黎',aliases:['Paris'],country:'法國',lat:48.86,lon:2.35,available:false,description:'巴黎已定位；目前尚未開放街景探索。'},
  {id:'london',name:'倫敦',aliases:['London'],country:'英國',lat:51.51,lon:-.13,available:false,description:'倫敦已定位；目前尚未開放街景探索。'},
  {id:'newyork',name:'紐約',aliases:['New York','New York City','NYC'],country:'美國',lat:40.71,lon:-74.01,available:false,description:'紐約已定位；目前尚未開放街景探索。'},
  {id:'bali',name:'峇里島',aliases:['Bali'],country:'印尼',lat:-8.34,lon:115.09,available:false,description:'峇里島已定位；目前尚未開放街景探索。'},
]

const normalize=(value:string)=>value.toLocaleLowerCase().replace(/[\s,，.。_-]/g,'')
export function searchDestinations(query:string){
  const q=normalize(query)
  if(!q)return []
  return destinations.filter(item=>[item.name,...item.aliases].some(name=>normalize(name).includes(q)||q.includes(normalize(name))))
}
