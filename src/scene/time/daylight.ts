import * as THREE from 'three'
import {lightDirection,solarDay} from './solar'

/** Fields of a tile's art profile that the time of day starts from. */
export type DaylightBase={
  sunlight:string;sunIntensity:number;skyLight:string;shade:string;fillIntensity:number
  horizon:string;zenith:string;sunOffset:readonly [number,number,number]
}
/** Called every frame; does work only when the minute or the fog object changes. */
export type Daylight=(sun:THREE.DirectionalLight,fill:THREE.HemisphereLight,offset:THREE.Vector3,
  fog:THREE.Scene['fog'],viewer:THREE.Vector3,minute:number)=>void

const smooth=THREE.MathUtils.smoothstep

/**
 * Global time-of-day lighting. With the sun above ~26° every colour and
 * intensity equals the tile's own art profile, so the authored look is the
 * daytime reference; low suns warm and dim from there. Sun direction and
 * shadows always follow the selected time.
 */
export function createDaylight(base:DaylightBase,sky:THREE.ShaderMaterial,sea:THREE.ShaderMaterial):Daylight{
  const reach=Math.hypot(...base.sunOffset)
  const direction=new THREE.Vector3(),tint=new THREE.Color()
  const horizon=sky.uniforms.horizon.value as THREE.Color
  const zenith=sky.uniforms.zenith.value as THREE.Color
  let lastMinute=-1,lastDate='',lastFog:THREE.Scene['fog']=null
  return (sun,fill,offset,fog,_viewer,minute)=>{
    const day=solarDay()
    if(minute===lastMinute&&day.date===lastDate&&fog===lastFog)return
    lastMinute=minute;lastDate=day.date;lastFog=fog
    const pos=day.at(minute)
    const light=smooth(pos.altitude,-8,12),direct=smooth(pos.altitude,-.833,3)
    const warm=1-smooth(pos.altitude,3,26),dusk=1-light

    lightDirection(pos,direction)
    offset.copy(direction).multiplyScalar(reach)
    sun.color.set(base.sunlight).lerp(tint.set('#ff9a52'),warm*.85)
    sun.intensity=base.sunIntensity*direct*(1+.3*warm)

    fill.color.set(base.skyLight).lerp(tint.set('#9fb0e6'),dusk*.8).lerp(tint.set('#ffd9bc'),warm*light*.25)
    fill.groundColor.set(base.shade).lerp(tint.set('#5f6b8f'),dusk*.6)
    fill.intensity=base.fillIntensity*(.55+.45*light)

    horizon.set(base.horizon).lerp(tint.set('#ffb27e'),warm*.6).lerp(tint.set('#6f7ea6'),dusk*.85)
    zenith.set(base.zenith).lerp(tint.set('#5b6cae'),warm*.25).lerp(tint.set('#2b3f78'),dusk*.85)
    fog?.color.copy(horizon)

    // The painted water glints along the true sun bearing.
    const true3=new THREE.Vector3(pos.east,pos.up,-pos.north)
    for(const m of [sky,sea])m.uniforms.daySun?.value.set(true3.x,true3.y,true3.z,light)
    sea.uniforms.sunAxis?.value.set(direction.x,direction.z).normalize()
  }
}

/** GLSL for the sky: dim, warm and add the sun only when daySun.w >= 0. */
export const skyDaylightGLSL=`
  if(daySun.w>=0.){
    float low=1.-smoothstep(.05,.43,daySun.y);
    float align=max(0.,dot(ray,daySun.xyz));
    color*=mix(vec3(.34,.33,.5),vec3(1.),daySun.w);
    color=mix(color,color*vec3(1.12,.9,.8),low*.5);
    color+=vec3(1.,.42,.15)*pow(align,8.)*low*.6*smoothstep(-.18,.04,daySun.y);
    color+=vec3(1.,.8,.45)*(smoothstep(.99991,.99995,align)+.3*pow(align,390.))*smoothstep(-.014,.01,daySun.y);
  }
`
/** GLSL for the water: same dimming, a warm sun path at low altitude. */
export const seaDaylightGLSL=`
  if(daySun.w>=0.){
    float low=1.-smoothstep(.05,.45,daySun.y);
    vec3 toEye=normalize(cameraPosition-worldPosition);
    color*=mix(vec3(.36,.4,.58),vec3(1.),daySun.w);
    color=mix(color,color*vec3(1.1,.9,.78),low*.45);
    float path=pow(max(0.,dot(reflect(-toEye,vec3(0,1,0)),daySun.xyz)),48.);
    color+=vec3(1.,.58,.24)*path*low*smoothstep(-.02,.04,daySun.y)*.9;
  }
`
