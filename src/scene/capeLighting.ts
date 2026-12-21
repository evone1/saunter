import * as THREE from 'three'
import {templeClouds} from './fuAnPaint'
import {capeDay,preview} from './capeSun'

// ACES greys the orange glaze and grass. Neutral keeps the pigment hue.
export const capeProfile=<T extends {toneMapping:THREE.ToneMapping;exposure:number}>(profile:T):T=>
  ({...profile,toneMapping:THREE.NeutralToneMapping,exposure:.92})

export function capeLighting(sky:THREE.ShaderMaterial,sea:THREE.ShaderMaterial){
  const direction=new THREE.Vector3()
  const templeSun=new THREE.Vector3(-.44,.72,-.54).normalize()
  const paintedClouds=templeClouds()
  sky.uniforms.templeClouds.value=paintedClouds
  sky.addEventListener('dispose',()=>paintedClouds.dispose())
  const tint=new THREE.Color()
  let last=-1,lastPreview:number|null=null,previousFog:THREE.Scene['fog']=null
  return (sun:THREE.DirectionalLight,fill:THREE.HemisphereLight,offset:THREE.Vector3,fog:THREE.Scene['fog'])=>{
    const tick=Math.floor(Date.now()/60000)
    if(last===tick&&lastPreview===preview.minute&&fog===previousFog)return
    last=tick
    lastPreview=preview.minute
    previousFog=fog
    const day=capeDay(),pos=day.at(day.display(preview.minute))
    const smooth=THREE.MathUtils.smoothstep
    const light=smooth(pos.altitude,-8,12),direct=smooth(pos.altitude,-.833,3)
    const warm=1-smooth(pos.altitude,3,26)
    direction.set(pos.east,pos.up,-pos.north)
    const clear=smooth(pos.altitude,5,16)
    sky.uniforms.templeAfternoon.value=clear
    direction.lerp(templeSun,clear).normalize()
    offset.copy(direction).multiplyScalar(80)
    sun.color.set('#fff4de').lerp(tint.set('#ff9c50'),warm)
    sun.intensity=direct*(2.36+warm*.78)
    fill.color.set('#a5b4eb').lerp(tint.set('#e2f2ff'),light)
    fill.groundColor.set('#8596bb')
    fill.intensity=THREE.MathUtils.lerp(1.5+.3*light,1.45,clear)
    fill.color.lerp(tint.set('#b5cfe9'),clear)
    fill.groundColor.lerp(tint.set('#8fae7c'),clear)
    sun.color.lerp(tint.set('#fff0d2'),clear)
    sun.intensity=THREE.MathUtils.lerp(sun.intensity,3.35,clear)
    const horizon=sky.uniforms.horizon.value as THREE.Color
    horizon.set('#7684aa').lerp(tint.set('#bbdff0'),light)
    horizon.lerp(tint.set('#ffb084'),warm*smooth(pos.altitude,-10,0)*.72)
    horizon.lerp(tint.set('#b9e6f5'),clear)
    fog?.color.copy(horizon)
    sky.uniforms.zenith.value.set('#233568').lerp(tint.set('#358bd3'),light).lerp(tint.set('#1767d2'),clear)
    for(const m of [sky,sea])m.uniforms.capeSun.value.set(direction.x,direction.y,direction.z,light)
    sea.uniforms.sunAxis.value.set(-direction.x,direction.z).normalize()
  }
}
