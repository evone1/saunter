// Shared solar model for every Liuqiu tile. NOAA fractional-year approximation,
// Taiwan standard time (UTC+8). The island is ~4 km across, so one site serves
// all 11 tiles: sunrise and sunset differ by seconds between them.
export const LIUQIU_SITE={lat:22.325,lon:120.35343}
const rad=Math.PI/180

export type SolarPosition={east:number;north:number;up:number;altitude:number;azimuth:number}
export type SolarDay=ReturnType<typeof solarDay>

export function solarDay(now=Date.now(),site=LIUQIU_SITE){
  const local=new Date(now+8*3600000)
  const year=local.getUTCFullYear(),start=Date.UTC(year,0,1)
  const day=Math.floor((+local-start)/86400000)
  const g=2*Math.PI*day/((Date.UTC(year+1,0,1)-start)/86400000)
  const {sin,cos,acos,atan2,asin}=Math
  const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
  const equation=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
  const noon=720-4*(site.lon-120)-equation
  const lat=site.lat*rad,a=sin(lat)*sin(dec),b=cos(lat)*cos(dec)
  const sunset=noon+4*acos((sin(-.833*rad)-a)/b)/rad
  function at(minute:number):SolarPosition{
    const h=(minute-noon)*rad/4
    const east=-cos(dec)*sin(h),north=cos(lat)*sin(dec)-sin(lat)*cos(dec)*cos(h)
    const up=a+b*cos(h)
    return {east,north,up,altitude:asin(up)/rad,azimuth:(atan2(east,north)/rad+360)%360}
  }
  const sunrise=2*noon-sunset
  const first=Math.ceil(sunrise),last=Math.floor(sunset)
  const minute=local.getUTCHours()*60+local.getUTCMinutes()
  const daylight=minute>=first&&minute<=last
  /** Selected minute clamped to daylight; null follows the clock, or 15:00 at night. */
  const display=(selection:number|null)=>Math.max(first,Math.min(last,selection??(daylight?minute:900)))
  /** Fixed presets shared by the panel and the 0–3 keys. */
  const presets=[
    {key:'sunrise',label:'日出',minute:first},
    {key:'afternoon',label:'午後',minute:900},
    {key:'golden',label:'日落前',minute:Math.round(sunset)-24},
    {key:'sunset',label:'日落',minute:last},
  ]
  return {at,sunrise,sunset,first,last,minute,daylight,display,presets,date:local.toISOString().slice(0,10)}
}

const MIN_LIGHT_ALTITUDE=Math.sin(6*rad)
/**
 * Scene-space direction towards the sun (x east, y up, z south). The shadow
 * caster never drops below 6° so low suns do not stretch shadows past the
 * shadow camera; the sky keeps the true position.
 */
export function lightDirection<T extends {set(x:number,y:number,z:number):unknown;normalize():unknown}>(pos:SolarPosition,out:T):T{
  const flat=Math.hypot(pos.east,pos.north)||1
  const up=Math.max(pos.up,MIN_LIGHT_ALTITUDE),scale=Math.sqrt(1-up*up)/flat
  out.set(pos.east*scale,up,-pos.north*scale)
  out.normalize()
  return out
}
