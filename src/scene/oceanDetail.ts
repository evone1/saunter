import * as THREE from 'three'
import {seaDaylightGLSL} from './time/daylight'
import {inRing,segmentDistance,type Geography,type Point} from './geography'
import type {Structure} from './structure'

export const oceanLevel=-.24
type Segment=[Point,Point]
export type OceanOptions={
  style:'b'|'c'
  quality:'performance'|'balanced'|'high'
  debug:string|null
  foam:boolean
  caustics:boolean
  seabed:boolean
  sand:THREE.Texture|null
  rubble:THREE.Texture|null
}
const gridStep=8
const debugModes=['shore-distance','shore-type','depth-inference','harbor-mask','foam','caustics','seabed']

export function sampleOceanShore(geo:Geography,structure:Structure){
  const [east,north]=geo.manifest.sceneOrigin
  const origin=[Math.floor((east-210)/gridStep)*gridStep-east,Math.floor((north-210)/gridStep)*gridStep-north]
  const {widthMeters,heightMeters}=geo.cell.properties
  const width=Math.ceil((widthMeters+420)/gridStep)+2,height=Math.ceil((heightMeters+420)/gridStep)+2
  const basins=geo.harborWater.map(({ring})=>ring.map(([e,n])=>[e-east,n-north]))
  const beaches=geo.landUse.filter(x=>x.kind==='beach'||x.kind==='shingle').map(({kind,surface,ring})=>{
    const local=ring.map(([e,n])=>[e-east,n-north])
    return {ring:local,rock:kind==='shingle'||/rock|stone|pebble/.test(surface??''),
      range:[Math.min(...local.map(p=>p[0])),Math.min(...local.map(p=>p[1])),
        Math.max(...local.map(p=>p[0])),Math.max(...local.map(p=>p[1]))]}
  })
  const bytes=new Uint8Array(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const point=[origin[0]+x*gridStep,origin[1]+y*gridStep]
    const coast=structure.coastDistance(point),harbor=structure.harborDistance(point)
    const inBasin=basins.some(ring=>inRing(point,ring))
    const port=THREE.MathUtils.smoothstep(inBasin?harbor:-harbor,-12,16)
    const distance=Math.min(coast,harbor+(1-port)*32)
    let sand=.28
    if(distance<86){
      for(const bedField of beaches){
        const [a,b,c,d]=bedField.range
        if(bedField.rock||point[0]<a-65||point[0]>c+65||point[1]<b-65||point[1]>d+65)continue
        let near=65
        for(let j=1;j<bedField.ring.length;j++)near=Math.min(near,segmentDistance(point,bedField.ring[j-1],bedField.ring[j]))
        sand=Math.max(sand,1-THREE.MathUtils.smoothstep(near,0,60))
      }
    }
    const i=(y*width+x)*4
    bytes[i]=Math.round(THREE.MathUtils.clamp(distance,0,135)*255/135)
    bytes[i+1]=Math.round(port*255)
    bytes[i+2]=Math.round(sand*255)
    bytes[i+3]=Math.round(THREE.MathUtils.clamp(Math.min(coast,harbor),0,32)*255/32)
  }
  const texture=new THREE.DataTexture(bytes,width,height,THREE.RGBAFormat)
  texture.name='World aligned water shore, harbor and sand inference'
  texture.minFilter=texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return {texture,origin:new THREE.Vector2(origin[0]-gridStep*.5,origin[1]-gridStep*.5),
    extent:new THREE.Vector2(width*gridStep,height*gridStep),gridStep}
}

// Slice the near reef geometry and the attached rocks at water height once.
// The resulting shoreline is fixed when render LOD changes.
export function reefWaterContact(reef:THREE.Object3D|undefined){
  if(!reef)return null
  reef.updateWorldMatrix(true,true)
  const segments:Segment[]=[]
  const v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]
  const near=reef.children[0]
  const rocks=reef.children.at(-1)
  for(const source of [near,rocks])source?.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return
    const position=o.geometry.getAttribute('position')
    if(!position)return
    const index=o.geometry.index
    for(let i=0;i<(index?.count??position.count);i+=3){
      for(let j=0;j<3;j++)v[j].fromBufferAttribute(position,index?.getX(i+j)??i+j).applyMatrix4(o.matrixWorld)
      const cuts:Point[]=[]
      for(let j=0;j<3;j++){
        const a=v[j],b=v[(j+1)%3]
        if((a.y>oceanLevel)===(b.y>oceanLevel))continue
        const t=(oceanLevel-a.y)/(b.y-a.y)
        cuts.push([THREE.MathUtils.lerp(a.x,b.x,t),-THREE.MathUtils.lerp(a.z,b.z,t)])
      }
      if(cuts.length===2)segments.push([cuts[0],cuts[1]])
    }
  })
  if(!segments.length)return null
  const points=segments.flat()
  const start=new THREE.Vector2(Math.floor(Math.min(...points.map(p=>p[0])))-3,Math.floor(Math.min(...points.map(p=>p[1])))-3)
  const end=new THREE.Vector2(Math.ceil(Math.max(...points.map(p=>p[0])))+3,Math.ceil(Math.max(...points.map(p=>p[1])))+3)
  const step=.32,w=Math.ceil((end.x-start.x)/step)+1,h=Math.ceil((end.y-start.y)/step)+1
  const data=new Uint8Array(w*h).fill(255)
  const radius=2.1
  for(const [a,b] of segments){
    const minX=Math.max(0,Math.floor((Math.min(a[0],b[0])-radius-start.x)/step))
    const maxX=Math.min(w-1,Math.ceil((Math.max(a[0],b[0])+radius-start.x)/step))
    const minY=Math.max(0,Math.floor((Math.min(a[1],b[1])-radius-start.y)/step))
    const maxY=Math.min(h-1,Math.ceil((Math.max(a[1],b[1])+radius-start.y)/step))
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const i=y*w+x
      const d=segmentDistance([start.x+x*step,start.y+y*step],a,b)
      data[i]=Math.min(data[i],Math.round(d*255/radius))
    }
  }
  const texture=new THREE.DataTexture(data,w,h,THREE.RedFormat)
  texture.name='Near reef cross-section at sea level'
  texture.minFilter=texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return {texture,origin:start.addScalar(-step*.5),extent:new THREE.Vector2(w*step,h*step),segments:segments.length,radius,step}
}

export function oceanDetailUniforms(options:OceanOptions,geo:Geography){
  const [e,n]=geo.manifest.sceneOrigin
  return {
    sandMap:{value:options.sand},rubbleMap:{value:options.rubble},
    sandPhase:{value:new THREE.Vector2(e%6/6,n%6/6)},
    rubblePhase:{value:new THREE.Vector2(e%4/4,n%4/4)},
    reefContact:{value:null as THREE.Texture|null},reefContactOrigin:{value:new THREE.Vector2()},
    reefContactExtent:{value:new THREE.Vector2(1,1)},hasReefContact:{value:false},
    debugOcean:{value:debugModes.indexOf(options.debug??'')+1},
  }
}

export function oceanFragment(options:OceanOptions){
  const detail=options.quality!=='performance',high=options.quality==='high',stylized=options.style==='c'
  return `
    varying vec3 worldPosition;
    uniform sampler2D shore,sandMap,rubbleMap,reefContact;
    uniform vec2 margin,extent,origin,waterHaze,sunAxis,sandPhase,rubblePhase,reefContactOrigin,reefContactExtent;
    uniform float time;
    uniform bool hasReefContact;
    uniform int debugOcean;
    uniform vec3 horizon,deep,shallow; uniform vec4 capeSun,daySun;
    float mineral(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      vec4 q=fract((i.x+vec4(0,1,0,1))*.1031+(i.y+vec4(0,0,1,1))*.1079);
      q=fract(q*(q+33.33));
      return mix(mix(q.x,q.y,f.x),mix(q.z,q.w,f.x),f.y);
    }
    void main(){
      vec2 local=vec2(worldPosition.x,-worldPosition.z),p=local+origin;
      vec2 uv=(local-margin)/extent;
      vec4 attrs=vec4(1.,0.,.28,1.);
      if(all(greaterThanEqual(uv,vec2(0)))&&all(lessThanEqual(uv,vec2(1)))) attrs=texture2D(shore,uv);
      if(capeSun.w>=0.){
        vec2 border=min(uv,1.-uv)*extent;
        attrs=mix(vec4(1.,0.,.28,1.),attrs,smoothstep(0.,115.,min(border.x,border.y)));
      }
      float coast=attrs.r*135.,port=attrs.g;
      float worldDistance=length(cameraPosition-worldPosition);
      vec3 direction=(cameraPosition-worldPosition)/max(worldDistance,.001);
      float overhead=clamp(direction.y,0.,1.);
      float field=mineral(p*.041);
      float bedField=mineral(vec2(p.x*.093+p.y*.025,p.y*.113));
      float shelf=clamp(coast+(field-.5)*min(36.,coast*.58),0.,135.);
      float inferred=(shelf*.071+smoothstep(.38,.74,bedField)*.78)*mix(1.,.78,attrs.b)+.24+port*1.3;
      float clear=(1.-smoothstep(.3,4.8,inferred))*mix(1.,.5,port);
      float offshore=smoothstep(2.,7.8,inferred);
      vec3 color=mix(shallow*.83+vec3(.004,.026,.018),deep,offshore);
      color=mix(color,mix(deep,vec3(.10,.28,.29),.64)*(.91+field*.15),port*.79);
      float Fresnel=pow(1.-overhead,4.);
      float nearFade=1.-smoothstep(35.,${high?'215.':'124.'},worldDistance);
      float damping=mix(1.,.35,port);
      vec2 axes=vec2(dot(p,vec2(.83,.55)),dot(p,vec2(-.55,.83)));
      float wave=sin(axes.x*.39+sin(axes.y*.13)*.96-time*.74*damping);
      float riffle=sin(axes.x*1.11+axes.y*.36+wave*.78-time*1.08*damping);
      float surface=(wave*.52+riffle*.48)*damping;
      ${high?'surface+=sin(axes.y*2.18-time*.87)*nearFade*.18;':''}
      float bottomMix=clear*(.42+.57*overhead)*nearFade;
      float rubble=smoothstep(.27,.78,bedField+(1.-attrs.b)*.17);
      vec3 bed=mix(vec3(.62,.56,.40),vec3(.24,.30,.25),rubble);
      float caustic=0.;
      if(bottomMix>.01){
        vec2 refraction=vec2(wave,riffle)*.15;
        ${options.seabed&&options.sand?'vec3 sand=texture2D(sandMap,local/6.+sandPhase+refraction*.13).rgb; bed=mix(bed,sand,.64*(1.-rubble));':''}
        ${options.seabed&&options.rubble&&detail?'vec3 stones=texture2D(rubbleMap,local/4.+rubblePhase+refraction*.17).rgb; bed=mix(bed,stones,rubble*.54);':''}
        ${options.caustics&&detail?`if(worldDistance<${high?'172.':'102.'}){
          vec2 q=p*vec2(.82,1.11)+refraction+vec2(time*.12,-time*.11);
          float a=abs(sin(q.x+sin(q.y*.83)*1.27));
          float b=abs(sin(q.y*.86+sin(q.x*.77+.8)*1.14));
          caustic=(1.-smoothstep(.05,.27,min(a,b)))*bottomMix*mix(.10,.044,port);
        }`:''}
      }
      ${options.seabed?'color=mix(color,bed*vec3(.61,.91,.83),bottomMix*.83);':''}
      color+=vec3(.86,1.,.83)*caustic;
      float foam=0.;
      ${options.foam?`if(coast<30.&&worldDistance<275.){
        float advancing=fract(coast*.36+time*.29+field*.83+bedField*.24);
        float streak=smoothstep(.52,.83,advancing)*(1.-smoothstep(.88,1.,advancing));
        float broken=smoothstep(.47,.72,bedField+wave*.11);
        float natural=streak*broken*(1.-smoothstep(.4,5.8,coast))*(1.-port);
        float contact=0.;
        vec2 q=(local-reefContactOrigin)/reefContactExtent;
        if(hasReefContact&&all(greaterThanEqual(q,vec2(0)))&&all(lessThanEqual(q,vec2(1)))){
          float d=texture2D(reefContact,q).r*2.1;
          contact=(1.-smoothstep(.08,.74+wave*.19,d))*smoothstep(.16,.75,bedField+riffle*.25);
        }
        foam=(natural*${stylized?'.65':'.43'}+contact*${stylized?'.62':'.46'}+
           (1.-smoothstep(.0,2.3,attrs.a*32.))*port*max(surface,0.)*.14)*(1.-smoothstep(115.,275.,worldDistance));
      }
      color=mix(color,vec3(.72,.85,.79),clamp(foam,0.,.62));`:''}
      float sparkle=smoothstep(${stylized?'.69':'.78'},1.,surface)*nearFade;
      float sunward=max(0.,dot(direction.xz,vec2(sunAxis.x,-sunAxis.y)));
      color*=1.+surface*mix(.063,.019,port)*(1.-smoothstep(95.,470.,worldDistance));
      color+=vec3(.90,.82,.69)*sparkle*(.031+.12*sunward*sunward);
      color=mix(color,horizon,Fresnel*(.14+.17*smoothstep(35.,490.,worldDistance))*(1.-.55*port));
      // At altitude, distance to the camera is not a measure of horizon haze.
      float hazeDistance=worldDistance;
      if(capeSun.w>=0.)hazeDistance*=1.-smoothstep(40.,500.,cameraPosition.y)*smoothstep(.0,.36,overhead);
      color=mix(color,horizon,smoothstep(waterHaze.x,waterHaze.y,hazeDistance));
      if(capeSun.w>=0.){
        float lift=smoothstep(-.014,.035,capeSun.y);
        float path=pow(max(0.,dot(reflect(-direction,vec3(0,1,0)),capeSun.xyz)),64.);
        float ripple=smoothstep(.37,.91,surface+.12*wave+.54*(field-.5)+.13*sin(axes.y*3.1+time));
        color*=mix(vec3(.24,.28,.43),vec3(1.),capeSun.w);
        float bend=1.-smoothstep(32.,62.,length(cameraPosition.xz-vec2(805.,-502.)));
        float daylight=smoothstep(.05,.24,capeSun.y);
        vec2 swell=vec2(dot(p,vec2(.81,-.59)),dot(p,vec2(.59,.81)));
        float fleck=sin(swell.y*3.5+sin(swell.x*.94+time*.55)+time*1.6)+riffle*.57+wave*.48;
        float crest=smoothstep(1.26,1.97,fleck)*(1.-smoothstep(100.,390.,worldDistance));
        float shoal=1.-smoothstep(1.,30.,coast+4.*(field-.5));
        vec3 blue=mix(vec3(.024,.173,.339),vec3(.052,.515,.494),shoal);
        blue=mix(blue,vec3(.43,.71,.59),.57*(1.-smoothstep(.0,7.,coast)));
        blue+=vec3(.028,.068,.084)*(field-.42+surface*.38);
        blue=mix(blue,horizon,smoothstep(180.,1250.,worldDistance)*.94);
        color=mix(color,blue,bend*daylight*.78);
        color+=vec3(.60,.86,.94)*bend*daylight*crest*(.11+sunward*.39);
        color+=vec3(1.,.56,.19)*lift*path*(1.-daylight*bend)*(.21+1.35*ripple)*(1.-smoothstep(140.,480.,cameraPosition.y));
        color+=vec3(.07,.13,.13)*port*(.26+.74*capeSun.w)*(.5+surface*.45);
        color=mix(color,horizon,smoothstep(350.,1150.,hazeDistance)*.86);
      }
      ${seaDaylightGLSL}
      if(debugOcean==1)color=vec3(coast/135.);
      if(debugOcean==2)color=mix(mix(vec3(.25,.46,.64),vec3(.86,.68,.24),attrs.b),vec3(.16,.45,.30),port);
      if(debugOcean==3)color=mix(vec3(.86,.69,.28),vec3(.06,.19,.52),smoothstep(0.,8.,inferred));
      if(debugOcean==4)color=vec3(port);
      if(debugOcean==5)color=vec3(foam*2.);
      if(debugOcean==6)color=vec3(caustic*7.);
      if(debugOcean==7)color=bed*bottomMix;
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`
}
