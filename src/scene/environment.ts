import * as THREE from 'three'
import {seaDaylightGLSL,skyDaylightGLSL} from './time/daylight'
import {inRing,type Geography} from './geography'
import type { Structure } from './structure'
import { paintedCoast } from './artProfile'
import {oceanDetailUniforms,oceanFragment,oceanLevel,reefWaterContact,sampleOceanShore,type OceanOptions} from './oceanDetail'

export function buildEnvironment(geo:Geography, structure:Structure, texture:THREE.Texture|null,
  projection:'legacy'|'equirectangular'|'cloud-band',profile=paintedCoast,options?:OceanOptions){
  const [originE,originN]=geo.manifest.sceneOrigin
  const [phaseE,phaseN]=geo.coastline[0]?.[0]??geo.manifest.sceneOrigin
  const {widthMeters:w,heightMeters:h}=geo.cell.properties
  const detailShore=options?sampleOceanShore(geo,structure):null
  const extent=detailShore?.extent??new THREE.Vector2(w+420,h+420)
  const margin=detailShore?.origin??new THREE.Vector2(-210,-210)
  const basins=geo.harborWater.map(({ring})=>ring.map(([e,n])=>[e-originE,n-originN]))
  const size=192,distances=new Uint8Array(size*size*2)
  if(!detailShore)for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const point=[margin.x+i/(size-1)*extent.x,margin.y+j/(size-1)*extent.y]
    const distance=Math.min(structure.coastDistance(point),structure.harborDistance(point))
    distances[(j*size+i)*2]=Math.min(255,Math.round(distance*2.55))
    distances[(j*size+i)*2+1]=basins.some(ring=>inRing(point,ring))?255:0
  }
  const shore=detailShore?.texture??new THREE.DataTexture(distances,size,size,THREE.RGFormat)
  shore.minFilter=shore.magFilter=THREE.LinearFilter
  shore.needsUpdate=true

  const time={value:0}, horizon=new THREE.Color(profile.horizon)
  const detail=options?oceanDetailUniforms(options,geo):undefined
  const seaMaterial=new THREE.ShaderMaterial({
    name:'Painted coastal water',
    uniforms:{capeSun:{value:new THREE.Vector4(0,0,0,-1)},daySun:{value:new THREE.Vector4(0,0,0,-1)},shore:{value:shore},margin:{value:margin},extent:{value:extent},time,
      origin:{value:new THREE.Vector2(originE-Math.floor(phaseE/1000)*1000,originN-Math.floor(phaseN/1000)*1000)},horizon:{value:horizon},
      deep:{value:new THREE.Color(profile.deepWater)},shallow:{value:new THREE.Color(profile.shallowWater)},
      drift:{value:new THREE.Vector2(...profile.waveSpeed)},foamWidth:{value:profile.foamWidth},
      waterHaze:{value:new THREE.Vector2(...profile.waterHaze)},
      sunAxis:{value:new THREE.Vector2(profile.sunOffset[0],profile.sunOffset[2]).normalize()},
      highlights:{value:profile.waterHighlights},skyReflection:{value:profile.waterSkyReflection},...detail},
    vertexShader:`
      varying vec3 worldPosition;
      void main(){
        worldPosition=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.);
      }
    `,
    fragmentShader:options?oceanFragment(options):`
      varying vec3 worldPosition;
      uniform sampler2D shore;
      uniform vec2 margin,extent,origin,drift,waterHaze,sunAxis;
      uniform float time,foamWidth,highlights,skyReflection;
      uniform vec3 horizon,deep,shallow; uniform vec4 daySun;

      float hash(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec2 local=vec2(worldPosition.x,-worldPosition.z),p=local+origin;
        // A region-wide metre phase keeps wave direction and timing stable across tiles.
        vec2 sampleUv=(local-margin)/extent;
        float distanceToCoast=100.;
        float basin=0.;
        if(all(greaterThanEqual(sampleUv,vec2(0)))&&all(lessThanEqual(sampleUv,vec2(1)))) {
          vec2 shoreInfo=texture2D(shore,sampleUv).rg;
          distanceToCoast=shoreInfo.r*100.;
          basin=shoreInfo.g;
        }
        float swell=noise(p*.075+time*drift);
        float detail=noise(p*.63+vec2(-time*.36,time*.21));
        float spread=noise(p*.29+vec2(time*.11,time*.28));
        float needle=noise(p*vec2(1.25,.72)+time*vec2(.35,-.6));
        float needle2=noise(p*vec2(.53,1.5)-time*vec2(.41,.27));
        vec3 viewDir=normalize(cameraPosition-worldPosition);
        float dist=length(cameraPosition-worldPosition);
        float near=1.-smoothstep(3.,58.,distanceToCoast+swell*4.);
        vec3 color=mix(deep,shallow,near);
        color=mix(color,mix(deep*.82,shallow*.65,.28+near*.47),basin*.79);
        color*=mix(.80+swell*.20+detail*.19+spread*.15,.93+swell*.15+detail*.055,basin);
        float glimmer=smoothstep(.65,.91,needle*.61+needle2*.39);
        float rays=pow(max(0.,dot(normalize(viewDir.xz),sunAxis)),9.);
        color+=vec3(1.,.86,.54)*glimmer*(.11+rays*.8)*(1.-smoothstep(75.,420.,dist))*highlights;
        float foam=(1.-smoothstep(1.4,foamWidth,distanceToCoast)) *
          smoothstep(.57,.82,noise(p*.53+time*.22)*.32+spread*.47+swell*.21);
        color=mix(color,vec3(.82,.94,.88),foam*.85*(1.-basin*.89));
        float grazing=1.-smoothstep(.02,.46,abs(viewDir.y));
        color=mix(color,horizon,skyReflection*grazing*grazing*(1.-near*.58));
        color=mix(color,horizon,smoothstep(waterHaze.x,waterHaze.y,dist));
        ${seaDaylightGLSL}
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const ocean=new THREE.Mesh(new THREE.PlaneGeometry(11900,11900),seaMaterial)
  ocean.name='World-phase ocean and GIS shoreline'
  ocean.rotation.x=-Math.PI/2
  ocean.position.set(w/2,oceanLevel,-h/2)
  ocean.userData.environmentOnly=true
  ocean.userData.sharedMaterial=true

  const skyMaterial=new THREE.ShaderMaterial({
    depthWrite:false,depthTest:false,side:THREE.BackSide,
    uniforms:{daySun:{value:new THREE.Vector4(0,0,0,-1)},templeAfternoon:{value:0},templeClouds:{value:null},capeSun:{value:new THREE.Vector4(0,0,0,-1)},paint:{value:texture},horizon:{value:horizon},zenith:{value:new THREE.Color(profile.zenith)},
      hasPaint:{value:!!texture},projectionMode:{value:projection==='equirectangular'?1:projection==='cloud-band'?2:0}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 direction;
      uniform sampler2D paint,templeClouds;
      uniform float templeAfternoon;
      uniform vec3 horizon,zenith; uniform vec4 capeSun,daySun;
      uniform bool hasPaint;
      uniform int projectionMode;
      void main(){
        vec3 ray=normalize(direction);
        const float pi=3.14159265;
        float u=fract(atan(ray.z,ray.x)/(pi*2.)+.5);
        float latitude=asin(ray.y);
        float v=max(0.,latitude/(pi*.5));
        vec3 air=mix(horizon,zenith,smoothstep(0.,1.,v));
        vec3 color=air;
        if(hasPaint && projectionMode==1){
          color=mix(air,texture2D(paint,vec2(u,.5+latitude/pi)).rgb,smoothstep(-.08,.10,ray.y));
        }else if(hasPaint && projectionMode==2){
          float band=smoothstep(.005,.088,v)*(1.-smoothstep(.31,.49,v));
          float paintV=clamp(v*1.52+.22,.22,.965);
          vec3 cloud=texture2D(paint,vec2(u,paintV)).rgb;
          ${options?`float join=min(u,1.-u);
          if(join<.042)cloud=mix(cloud,texture2D(paint,vec2(1.-u,paintV)).rgb,.5*(1.-smoothstep(0.,.042,join)));`:''}
          color=mix(air,cloud,band);
        }else if(hasPaint){
          // Legacy illustration supplies the lower sky band. The zenith and
          // horizon stay analytic so the artwork is not stretched over poles.
          float band=smoothstep(.0,.052,v)*(1.-smoothstep(.29,.50,v));
          float seam=smoothstep(.008,.06,min(u,1.-u));
          color=mix(air,texture2D(paint,vec2(u,clamp(.13+v*1.95,.07,.90))).rgb,band*seam);
        }
        if(capeSun.w>=0.){
          if(templeAfternoon>.0){
            vec3 blue=mix(horizon,zenith,smoothstep(-.025,.45,ray.y));
            vec2 cloudUV=vec2(.51+atan(ray.z,-ray.x)/1.77,(ray.y-.024)/.33);
            if(ray.x<0.&&all(greaterThan(cloudUV,vec2(0.)))&&all(lessThan(cloudUV,vec2(1.)))){
              vec4 cloud=texture2D(templeClouds,cloudUV);
              blue=mix(blue,cloud.rgb,cloud.a);
            }
            color=mix(color,blue,templeAfternoon);
          }
          float alignment=max(0.,dot(ray,capeSun.xyz));
          float warmth=1.-smoothstep(.05,.43,capeSun.y);
          color=mix(air,color*mix(vec3(.25,.24,.42),vec3(1.),capeSun.w),mix(.73,1.,templeAfternoon));
          color+=vec3(1.,.39,.12)*pow(alignment,9.)*warmth*.72*smoothstep(-.18,.04,capeSun.y);
          color+=vec3(1.,.76,.37)*(smoothstep(.99991,.99995,alignment)+.36*pow(alignment,390.))*smoothstep(-.014,.01,capeSun.y);
        }
        ${skyDaylightGLSL}
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const sky=new THREE.Mesh(new THREE.SphereGeometry(70,48,24),skyMaterial)
  sky.name='Painted cloud panorama'
  sky.renderOrder=-10000
  sky.frustumCulled=false
  sky.userData.environmentOnly=true
  sky.userData.sharedMaterial=true
  let contact:ReturnType<typeof reefWaterContact>=null
  return {sky,ocean,
    attachReef(reef:THREE.Object3D|undefined){
      if(!detail||!options?.foam)return
      contact=reefWaterContact(reef)
      if(!contact)return
      detail.reefContact.value=contact.texture
      detail.reefContactOrigin.value.copy(contact.origin)
      detail.reefContactExtent.value.copy(contact.extent)
      detail.hasReefContact.value=true
    },
    stats:()=>({style:options?.style??'a',quality:options?.quality,seaLevel:oceanLevel,provenance:'regional-inference',
      shore:{width:shore.image.width,height:shore.image.height,step:detailShore?.gridStep,origin:margin.toArray()},
      bed:options?.seabed,foam:options?.foam,caustics:options?.caustics,debug:options?.debug,
      contact:contact?{segments:contact.segments,resolution:[contact.texture.image.width,contact.texture.image.height],step:contact.step}:null}),
    update:(seconds:number)=>{time.value=seconds},
    dispose:()=>{shore.dispose();contact?.texture.dispose();seaMaterial.dispose();skyMaterial.dispose()}}
}
