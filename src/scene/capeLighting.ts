import * as THREE from 'three'
import {templeClouds} from './fuAnPaint'
import {lightDirection,solarDay} from './time/solar'
import type {Daylight} from './time/daylight'

// Tile 01 grade on top of the shared clock: its own palette and, near the
// temple in daytime, the clear afternoon sky. Direction always follows time.
export function capeLighting(sky:THREE.ShaderMaterial,sea:THREE.ShaderMaterial):Daylight{
  const direction=new THREE.Vector3(),shadow=new THREE.Vector3()
  const paintedClouds=templeClouds()
  sky.uniforms.templeClouds.value=paintedClouds
  sky.addEventListener('dispose',()=>paintedClouds.dispose())
  const tint=new THREE.Color()
  let lastZone=-1,lastDate='',lastMinute=-1,previousFog:THREE.Scene['fog']=null
  return (sun,fill,offset,fog,viewer,minute)=>{
    const zone=Math.round((1-THREE.MathUtils.smoothstep(Math.hypot(viewer.x-900,viewer.z+444),28,63))*32)/32
    const day=solarDay()
    if(lastZone===zone&&lastDate===day.date&&lastMinute===minute&&fog===previousFog)return
    lastDate=day.date
    lastZone=zone
    lastMinute=minute
    previousFog=fog
    const pos=day.at(minute)
    const smooth=THREE.MathUtils.smoothstep
    const light=smooth(pos.altitude,-8,12),direct=smooth(pos.altitude,-.833,3)
    const warm=1-smooth(pos.altitude,3,26)
    direction.set(pos.east,pos.up,-pos.north)
    const clear=zone*smooth(pos.altitude,9,20)
    sky.uniforms.templeAfternoon.value=clear
    offset.copy(lightDirection(pos,shadow)).multiplyScalar(80)
    sun.color.set('#fff4de').lerp(tint.set('#ff9c50'),warm)
    sun.intensity=direct*(2.36+warm*.78)
    fill.color.set('#a5b4eb').lerp(tint.set('#e2f2ff'),light)
    fill.groundColor.set('#8596bb')
    fill.intensity=THREE.MathUtils.lerp(.64+.58*light,.86,clear)
    fill.color.lerp(tint.set('#b5cfe9'),clear)
    fill.groundColor.lerp(tint.set('#847d8e'),clear)
    sun.color.lerp(tint.set('#fff0d2'),clear)
    sun.intensity=THREE.MathUtils.lerp(sun.intensity,3.35,clear)
    const horizon=sky.uniforms.horizon.value as THREE.Color
    horizon.set('#7684aa').lerp(tint.set('#bbdff0'),light)
    horizon.lerp(tint.set('#ffb084'),warm*smooth(pos.altitude,-10,0)*.72)
    horizon.lerp(tint.set('#b6ddeb'),clear)
    fog?.color.copy(horizon)
    sky.uniforms.zenith.value.set('#233568').lerp(tint.set('#358bd3'),light).lerp(tint.set('#237ac4'),clear)
    for(const m of [sky,sea])m.uniforms.capeSun.value.set(direction.x,direction.y,direction.z,light)
    sea.uniforms.sunAxis.value.set(-shadow.x,shadow.z).normalize()
  }
}
