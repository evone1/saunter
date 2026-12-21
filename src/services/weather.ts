// Hourly Open-Meteo forecast for Liuqiu, shared by every tile.
// One request per day at most every hour; failures are remembered for five
// minutes so a flaky network does not retry on every panel open. The time
// slider and lighting never wait for this.
import { LIUQIU_SITE } from '../scene/time/solar'

export type Hourly = Record<string,(number|null)[]>
export type WeatherEntry = { date:string; at:number; hourly?:Hourly }

const KEY='saunter-weather-v1', FRESH=60*60_000, RETRY=5*60_000, TIMEOUT=6500
const URL=`https://api.open-meteo.com/v1/forecast?latitude=${LIUQIU_SITE.lat}&longitude=${LIUQIU_SITE.lon}`+
  '&timezone=Asia%2FTaipei&forecast_days=1&wind_speed_unit=ms&hourly=cloud_cover,precipitation_probability,wind_direction_10m,wind_speed_10m'

let memo:WeatherEntry|undefined
let inflight:{date:string;promise:Promise<WeatherEntry>}|undefined
let requests=0

const fresh=(entry:WeatherEntry|undefined,date:string,now:number)=>
  !!entry&&entry.date===date&&now-entry.at<(entry.hourly?FRESH:RETRY)

function stored():WeatherEntry|undefined{
  try{return JSON.parse(sessionStorage.getItem(KEY)??'null')??undefined}catch{return undefined}
}

export function hourlyWeather(date:string, now=Date.now()):Promise<WeatherEntry>{
  if(fresh(memo,date,now))return Promise.resolve(memo!)
  const saved=stored()
  if(fresh(saved,date,now))return Promise.resolve(memo=saved!)
  if(inflight?.date===date)return inflight.promise
  const promise=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT)
    let entry:WeatherEntry={date,at:Date.now()}
    try{
      requests++
      const response=await fetch(URL,{signal:controller.signal})
      if(response.ok){
        const {hourly}=await response.json()
        if(hourly?.time?.[0]?.startsWith(date)&&hourly.time.length===24)entry={date,at:Date.now(),hourly}
      }
    }catch{/* offline or blocked: the panel says so, lighting is unaffected */}
    finally{clearTimeout(timer)}
    memo=entry
    try{sessionStorage.setItem(KEY,JSON.stringify(entry))}catch{/* private mode */}
    return entry
  })().finally(()=>{if(inflight?.promise===promise)inflight=undefined})
  inflight={date,promise}
  return promise
}

/** For QA: how many network requests this tab has made. */
export const weatherRequests=()=>requests
