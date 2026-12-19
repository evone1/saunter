import {reactive} from 'vue'
﻿export const capeId='3826-E183000-N2469000'
export const preview=reactive({minute:null as number|null})
const rad=Math.PI/180
// NOAA fractional year approximation. Taiwan standard time UTC+8.
export function capeDay(now=Date.now()){
  const local=new Date(now+8*3600000)
  const year=local.getUTCFullYear(),start=Date.UTC(year,0,1)
  const day=Math.floor((+local-start)/86400000)
  const g=2*Math.PI*day/((Date.UTC(year+1,0,1)-start)/86400000)
  const {sin,cos,acos,atan2,asin}=Math
  const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
  const equation=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
  const noon=720-4*(120.35343-120)-equation
  const lat=22.325*rad,a=sin(lat)*sin(dec),b=cos(lat)*cos(dec)
  const sunset=noon+4*acos((sin(-.833*rad)-a)/b)/rad
  function at(minute:number){
    const h=(minute-noon)*rad/4
    const east=-cos(dec)*sin(h),north=cos(lat)*sin(dec)-sin(lat)*cos(dec)*cos(h)
    const up=a+b*cos(h)
    return {east,north,up,altitude:asin(up)/rad,azimuth:(atan2(east,north)/rad+360)%360}
  }
  const sunrise=2*noon-sunset
  const first=Math.ceil(sunrise),last=Math.floor(sunset)
  const minute=local.getUTCHours()*60+local.getUTCMinutes()
  const daylight=minute>=first&&minute<=last
  const display=(selection:number|null)=>Math.max(first,Math.min(last,selection??(daylight?minute:900)))
  return {at,sunrise,sunset,first,last,minute,daylight,display,date:local.toISOString().slice(0,10)}
}
