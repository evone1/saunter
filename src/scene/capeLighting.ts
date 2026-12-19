import * as THREE from 'three'
import {capeDay,preview} from './capeSun'

export function capeLighting(sky:THREE.ShaderMaterial,sea:THREE.ShaderMaterial){
  const direction=new THREE.Vector3()
  const tint=new THREE.Color()
  let last=-1,lastPreview:number|null=null,previousFog:THREE.Scene['fog']=null
  return (sun:THREE.DirectionalLight,fill:THREE.HemisphereLight,offset:THREE.Vector3,fog:THREE.Scene['fog'])=>{
    const tick=Math.floor(Date.now()/60000)
    if(last===tick&&lastPreview===preview.minute&&fog===previousFog)return
    last=tick
    lastPreview=preview.minute
    previousFog=fog
    const day=capeDay(),pos=day.at(preview.minute??day.minute)
    const smooth=THREE.MathUtils.smoothstep
    const light=smooth(pos.altitude,-8,12),direct=smooth(pos.altitude,-.833,3)
    const warm=1-smooth(pos.altitude,3,26)
    direction.set(pos.east,pos.up,-pos.north)
    offset.copy(direction).multiplyScalar(80)
    sun.color.set('#fff4de').lerp(tint.set('#ff9c50'),warm)
    sun.intensity=direct*(2.36+warm*.78)
    fill.color.set('#a5b4eb').lerp(tint.set('#e2f2ff'),light)
    fill.groundColor.set('#8596bb')
    fill.intensity=.64+.58*light
    const horizon=sky.uniforms.horizon.value as THREE.Color
    horizon.set('#7684aa').lerp(tint.set('#bbdff0'),light)
    horizon.lerp(tint.set('#ffb084'),warm*smooth(pos.altitude,-10,0)*.72)
    fog?.color.copy(horizon)
    sky.uniforms.zenith.value.set('#233568').lerp(tint.set('#358bd3'),light)
    for(const m of [sky,sea])m.uniforms.capeSun.value.set(direction.x,direction.y,direction.z,light)
    sea.uniforms.sunAxis.value.set(-direction.x,direction.z).normalize()
  }
}
