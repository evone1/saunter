import * as THREE from 'three'
import type { Geography } from './geography'
import { createSurfaceClassification } from './surfaces'
import type { Structure } from './structure'

import { paintedCoast } from './artProfile'
import { isApprovedAsset, type EnvironmentManifest } from './environmentAssets'

import {prepareImage,disposeImage,feature} from './streaming/prepare'
type PoolImage={key:string;promise:Promise<THREE.Texture>;users:number;bytes:number;idle:Map<string,THREE.Texture>}
const imageCache=new Map<string,PoolImage>()
const idleImages=new Map<string,PoolImage>()
const maxBytes=96*1024*1024,maxEntries=64
let idleBytes=0,hits=0,evictions=0,epoch=0
function unpark(key:string,entry:PoolImage){
  if(idleImages.delete(key))idleBytes-=entry.bytes
}
function releaseImage(key:string,entry:PoolImage){
  if(entry.users||imageCache.get(key)!==entry)return
  unpark(key,entry)
  imageCache.delete(key)
  for(const v of entry.idle.values())v.dispose()
  entry.idle.clear()
  void entry.promise.then(disposeImage,()=>{})
}
export function clearIdleImages(){
  epoch++
  for(const [key,entry] of idleImages)releaseImage(key,entry)
}
export function imageResidency(){
  return {idleBytes,maxBytes,maxEntries,idle:idleImages.size,active:imageCache.size-idleImages.size,hits,evictions}
}

function createTexturePool(){
  const images=new Set<string>()
  let disposed=false
  const caching=feature('close-cache'),created=epoch
  const owners=new Map<string,PoolImage>()
  const variants=new Map<string,Promise<THREE.Texture>>()
  function acquire(path:string,repeat:number,color:boolean,panorama:boolean){
    const key=JSON.stringify([path,!!repeat,color,panorama])
    const variantKey=JSON.stringify([key,repeat])
    const existing=variants.get(variantKey)
    if(existing)return existing
    let entry=imageCache.get(key)
    if(!entry){
      const promise=prepareImage(path).then(texture=>{
        texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
        texture.wrapS=repeat||panorama?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping
        texture.wrapT=repeat?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping
        texture.minFilter=THREE.LinearMipmapLinearFilter
        texture.magFilter=THREE.LinearFilter
        texture.anisotropy=4
        return texture
      })
      const pending:PoolImage={key,promise,users:0,bytes:0,idle:new Map()}
      entry=pending
      void promise.then(t=>{
        const image=t.image as {width:number;height:number}
        // Estimate decoded RGBA plus full GPU mip chain. Duplicate UV
        // variants share the source in Three's texture cache.
        pending.bytes=Math.ceil(image.width*image.height*4*(1+4/3))
      },()=>{})
      imageCache.set(key,entry)
    }
    if(!images.has(key)){
      if(idleImages.has(key))hits++
      unpark(key,entry)
      images.add(key);entry.users++
    }
    owners.set(variantKey,entry)
    const cached=entry.idle.get(variantKey)
    if(cached){
      entry.idle.delete(variantKey)
      const ready=Promise.resolve(cached)
      variants.set(variantKey,ready)
      return ready
    }
    const request=entry.promise.then(source=>{
      const texture=source.clone()
      texture.repeat.setScalar(repeat||1)
      return texture
    })
    variants.set(variantKey,request)
    return request
  }
  return {
    optional:(path:string|undefined,repeat:number,color=true,panorama=false)=>
      path?acquire(path,repeat,color,panorama).catch(()=>null):Promise.resolve(null),
    dispose(){
      if(disposed)return
      disposed=true
      const keep=caching&&created===epoch
      for(const [key,variant] of variants){
        const owner=owners.get(key)!
        void variant.then(value=>{
          if(!keep||!owner.bytes||imageCache.get(owner.key)!==owner||owner.idle.has(key)||owner.idle.size>=4)value.dispose()
          else owner.idle.set(key,value)
        },()=>{})
      }
      for(const key of images){
        const entry=imageCache.get(key)
        if(entry&&--entry.users===0){
          if(!keep||!entry.bytes||entry.bytes>16*1024*1024)releaseImage(key,entry)
          else{
            idleImages.set(key,entry);idleBytes+=entry.bytes
            while(idleImages.size>maxEntries||idleBytes>maxBytes){
              const [oldest,value]=idleImages.entries().next().value!
              releaseImage(oldest,value);evictions++
            }
          }
        }
      }
    },
  }
}

const defaults:Record<string,{color:string;metres:number;path?:string;roughness?:number}> = {
  plaster:{color:'#f5e9d4',metres:3,path:'coastal-plaster-basecolor.jpg'},
  tile:{color:'#e5d9c7',metres:1.2,path:'coastal-plaster-basecolor.jpg'},metal:{color:'#a7b4b2',metres:2,roughness:.69},
  brick:{color:'#d4a38c',metres:2,path:'coastal-plaster-basecolor.jpg'},wood:{color:'#97694b',metres:2},
  asphalt:{color:'#c8c9c9',metres:7,path:'asphalt-basecolor.jpg'},
  concrete:{color:'#d5cfc0',metres:4},grass:{color:'#ffffff',metres:7,path:'grass-basecolor.jpg'},
  soil:{color:'#9f855f',metres:5},sand:{color:'#d5c59e',metres:6},
  rock:{color:'#ffffff',metres:5,path:'coastal-rock-basecolor.jpg'},bark:{color:'#80654e',metres:2},
}
export async function createMaterials(manifest?:EnvironmentManifest, profile=paintedCoast,useSetts=false,useAtlases=false,useFinishes=false,
  groundArt?:{origin:number[];shore:boolean;roads:boolean;debug?:boolean},extraPlants=false){
  const textures=createTexturePool()
  const optionalTexture=textures.optional
  const registry=new Map<string,THREE.MeshStandardMaterial>()
  const pending=new Map<string,Promise<THREE.MeshStandardMaterial>>()
  const standard=(color:string,map?:THREE.Texture,metalness=0,roughness=.94)=>
    new THREE.MeshStandardMaterial({name:color,color,map:map??null,roughness,metalness})
  function getMaterial(id:string, uvMeters=1){
    const key=`${id}:${uvMeters}`
    if(pending.has(key))return pending.get(key)!
    const request=(async()=>{
      const config=defaults[id]??defaults.concrete, entry=manifest?.materials[id]
      const ready=isApprovedAsset(entry)
      const repeat=uvMeters/(entry?.coverageMeters||config.metres)
      const fallback=entry?.fallback??(config.path?`/assets/materials/${config.path}`:undefined)
      const [formalMap,normalMap,roughnessMap]=await Promise.all([
        ready?optionalTexture(entry!.runtimeBaseColor??entry!.baseColor,repeat):null,
        optionalTexture(ready&&entry?.normalEnabled?entry.normal:undefined,repeat,false),
        optionalTexture(ready&&entry?.roughnessEnabled?entry.roughness:undefined,repeat,false),
      ])
      const fullMap=ready&&!formalMap&&entry?.runtimeBaseColor?await optionalTexture(entry.baseColor,repeat):null
      const approvedMap=formalMap??fullMap
      const map=approvedMap??await optionalTexture(fallback,repeat)
      if(approvedMap&&entry?.coverageMetersY)for(const texture of [approvedMap,normalMap,roughnessMap])
        if(texture)texture.repeat.y=uvMeters/entry.coverageMetersY
      const material=new THREE.MeshStandardMaterial({name:id,map,normalMap:approvedMap?normalMap:null,roughnessMap:approvedMap?roughnessMap:null,
        color:approvedMap?'#ffffff':config.color,roughness:approvedMap&&roughnessMap?1:entry?.roughnessValue??config.roughness??.94})
      material.normalScale.setScalar(.72)
      material.userData.formalAsset=!!approvedMap
      if(profile.renderVariant==='c'&&['plaster','tile','brick','concrete','roof-red-tile','roof-corrugated-metal'].includes(id)){
        material.onBeforeCompile=shader=>{
          const soft=THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            'vec3 irradiance = dotNL * directLight.color;',
            'vec3 irradiance = mix(dotNL, smoothstep(0.0, 0.8, dotNL) * 0.8, 0.30) * directLight.color;')
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',soft)
        }
        material.customProgramCacheKey=()=> 'saunter-soft-direct-v1'
      }
      if(map&&!approvedMap&&['tile','plaster','brick'].includes(id)){material.bumpMap=map;material.bumpScale=.014}
      registry.set(key,material)
      return material
    })()
    pending.set(key,request)
    return request
  }
  const cards=new Map<string,THREE.Texture>()
  const cardLoad=Promise.all(Object.entries(manifest?.cards??{}).map(async ([id,item])=>{
    if(!isApprovedAsset(item))return
    const map=await optionalTexture(item.path,0)
    if(map)cards.set(id,map)
  }))
  const vegetationTextures=new Map<string,THREE.Texture>()
  const plantsLoad=Promise.all(Object.entries(manifest?.vegetationAtlases??{}).map(async ([id,item])=>{
    if(!extraPlants&&['grass-blade-atlas','roadside-weed-atlas','wildflower-atlas','broadleaf-side-cluster','palm-single-frond','creeping-vine-atlas'].includes(id))return
    if(!isApprovedAsset(item))return
    const map=await optionalTexture(item.runtimePath,0)??await optionalTexture(item.path,0)
    if(map)vegetationTextures.set(id,map)
  }))
  const baseLoad= Promise.all([
    getMaterial(profile.terrain.grass,7),getMaterial(profile.terrain.rock,7),getMaterial(profile.terrain.soil,7),getMaterial(profile.terrain.sand,7),
    getMaterial('asphalt',5),getMaterial('concrete',5),getMaterial('rock',5),getMaterial('wood'),getMaterial('metal'),
    Promise.all(profile.walls.map(id=>getMaterial(id))),Promise.all(profile.roofs.map(id=>getMaterial(id,2))),getMaterial('tile',7),
  ])
  const pixel=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1)
  pixel.needsUpdate=true
  const groundMaterial=async(id:string,metres:number)=>{
    if(!groundArt||!isApprovedAsset(manifest?.materials[id]))return null
    const material=await getMaterial(id,metres)
    return material.userData.formalAsset?material:null
  }
  const groundLoad= Promise.all([
    groundMaterial('grass-meadow-blend',1),groundMaterial('ground-gravel',5),
    groundArt?.shore?groundMaterial('port-quay-wall',1):null,
    groundArt?.shore?groundMaterial('reef-cliff',1):null,
  ])
  // Start independent requests through the existing scene pool. The original
  // consumers below still choose approved fallbacks and own the resources.
  if(feature('g3-parallel')){
    if(useSetts)void getMaterial('paved-setts',5).catch(()=>{})
    if(useAtlases)for(const id of ['window-atlas','door-storefront-atlas'] as const){
      const atlas=manifest?.atlases?.[id]
      if(atlas&&isApprovedAsset(atlas))void optionalTexture(atlas.runtimePath??atlas.path,0)
    }
    if(useFinishes)for(const id of ['roof-red-tile','roof-corrugated-metal','awning-fabric']){
      if(isApprovedAsset(manifest?.materials[id]))void getMaterial(id).catch(()=>{})
    }
    for(const item of [useFinishes?manifest?.wallWeathering:null,groundArt?.roads?manifest?.roadDetail:null]){
      if(item&&isApprovedAsset(item))void optionalTexture(item.runtimePath,0)
    }
  }
  const skyEntry=manifest?.sky
  const panorama=isApprovedAsset(skyEntry)?await optionalTexture(skyEntry!.path,0,true,true):null
  const sky=panorama??await optionalTexture(skyEntry?.fallback??profile.sky,0)
  const skyProjection=panorama?(skyEntry?.projection??'equirectangular'):'legacy' as const
  const [grass,rock,soil,sand,asphalt,concrete,gravel,wood,shutter,walls,roofs,tile]=await baseLoad
  const [meadow,stoneGravel,quay,reefCliff]=await groundLoad
  await Promise.all([cardLoad,plantsLoad])
  for(const wall of [quay,reefCliff])if(wall?.map){
    wall.map.wrapT=THREE.ClampToEdgeWrapping
    wall.map.needsUpdate=true
  }
  const applyTerrainArt=!!(groundArt&&meadow?.map&&stoneGravel?.map)
  const land=grass
  land.map??=pixel
  land.onBeforeCompile=shader=>{
    const roughness=(id:string)=>manifest?.materials[id]?.roughnessValue??.94
    Object.assign(shader.uniforms,{
      saunterGroundTint:{value:new THREE.Color(profile.groundTint)},
      saunterMeadowTint:{value:new THREE.Color(profile.meadowTint)},
      saunterRock:{value:rock.map??pixel},saunterSoil:{value:soil.map??pixel},saunterSand:{value:sand.map??pixel},
      saunterConcrete:{value:concrete.map??pixel},
      surfaceAsphalt:{value:asphalt.map??pixel},surfaceTile:{value:tile.map??pixel},
      finishScale:{value:new THREE.Vector2((asphalt.map?.repeat.x??1)*7/5,tile.map?.repeat.x??1)},
      soilTint:{value:soil.color},sandTint:{value:sand.color},concreteTint:{value:concrete.color},
      concreteScale:{value:(concrete.map?.repeat.x??1)*7/5},
      mapScale:{value:new THREE.Vector3(rock.map?.repeat.x??1,soil.map?.repeat.x??1,sand.map?.repeat.x??1)},
      grassScale:{value:land.map?.repeat.x??1},
      terrainRoughness:{value:new THREE.Vector4(roughness('rock'),roughness('soil'),roughness('sand'),roughness('concrete'))},
    })
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 surfaceMix;
      attribute float pavedMix;
      attribute vec2 hardFinish;
      varying vec2 vHardFinish;
      varying float vPavedMix;
      varying vec4 vSurfaceMix;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vSurfaceMix=surfaceMix;
      vPavedMix=pavedMix;
      vHardFinish=hardFinish;`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D saunterRock;
      uniform sampler2D saunterSoil,saunterSand,saunterConcrete;
      uniform sampler2D surfaceAsphalt,surfaceTile;
      uniform vec2 finishScale;
      varying vec2 vHardFinish;
      uniform vec3 soilTint,sandTint,mapScale,concreteTint;
      uniform float grassScale,concreteScale;
      uniform vec4 terrainRoughness;
      varying float vPavedMix;
      varying vec4 vSurfaceMix;
      float rockHash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*.1031);
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float rockField(vec2 p){
        vec2 cell=floor(p), t=fract(p);
        t=t*t*(3.-2.*t);
        return mix(mix(rockHash(cell),rockHash(cell+vec2(1.,0.)),t.x),
          mix(rockHash(cell+vec2(0.,1.)),rockHash(cell+vec2(1.,1.)),t.x),t.y);
      }`).replace('#include <map_fragment>',`#include <map_fragment>
      diffuseColor.rgb*=saunterGroundTint;
      vec2 groundUV=vMapUv/grassScale;
      vec2 metre=groundUV*7.;
      vec2 beds=vec2(metre.x*.19+metre.y*.07,metre.y*.48-metre.x*.13);
      float stratum=rockField(beds)*.66+rockField(metre*.65)*.34;
      float ledges=smoothstep(.31,.69,stratum);
      vec3 rockColor=texture2D(saunterRock,groundUV*mapScale.x).rgb*mix(vec3(.58,.61,.64),vec3(.87,.83,.76),ledges);
      vec3 dryColor=texture2D(saunterSoil,groundUV*mapScale.y).rgb*soilTint;
      vec3 sandColor=texture2D(saunterSand,groundUV*mapScale.z).rgb*sandTint;
      vec3 paving=texture2D(saunterConcrete,groundUV*concreteScale).rgb*concreteTint;
      if(vHardFinish.x>.01)paving=mix(paving,texture2D(surfaceAsphalt,groundUV*finishScale.x).rgb,vHardFinish.x);
      if(vHardFinish.y>.01)paving=mix(paving,texture2D(surfaceTile,groundUV*finishScale.y).rgb,vHardFinish.y);
      float meadow=.5+.5*sin(metre.x*.067+sin(metre.y*.08))*cos(metre.y*.058);
      diffuseColor.rgb*=mix(vec3(.68,.79,.64),vec3(.86,.91,.77),meadow);
      diffuseColor.rgb=mix(diffuseColor.rgb,rockColor,vSurfaceMix.x);
      diffuseColor.rgb=mix(diffuseColor.rgb,dryColor,vSurfaceMix.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,sandColor,vSurfaceMix.w);
      diffuseColor.rgb=mix(diffuseColor.rgb,paving,vPavedMix);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.85,.92,.86),vSurfaceMix.z);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,terrainRoughness.x,vSurfaceMix.x);
        roughnessFactor=mix(roughnessFactor,terrainRoughness.y,vSurfaceMix.y);
        roughnessFactor=mix(roughnessFactor,terrainRoughness.z,vSurfaceMix.w);
        roughnessFactor=mix(roughnessFactor,terrainRoughness.w,vPavedMix);`)
    if(rock.normalMap){
      shader.uniforms.reefNormal={value:rock.normalMap}
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D reefNormal;')
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          vec2 rockyUV=vMapUv/grassScale*mapScale.x;
          vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
          vec2 st0=dFdx(rockyUV), st1=dFdy(rockyUV);
          vec3 t=cross(q1,normal)*st0.x+cross(normal,q0)*st1.x;
          vec3 b=cross(q1,normal)*st0.y+cross(normal,q0)*st1.y;
          vec2 grain=texture2D(reefNormal,rockyUV).xy*2.-1.;
          float reef=vSurfaceMix.x*(1.-vSurfaceMix.y)*(1.-vSurfaceMix.w)*(1.-vPavedMix);
          grain+=vec2(dFdx(ledges),dFdy(ledges))*.26;
          normal=normalize(normal+(t*grain.x+b*grain.y)*inversesqrt(max(max(dot(t,t),dot(b,b)),1e-12))*.63*reef);`)
    }
    if(applyTerrainArt){
      const [e,n]=groundArt!.origin
      Object.assign(shader.uniforms,{
        meadowMap:{value:meadow!.map},gravelMap:{value:stoneGravel!.map},
        terrainWorldOffset:{value:new THREE.Vector2(e,n)},terrainWeightsView:{value:!!groundArt!.debug},
        meadowOffset:{value:new THREE.Vector2(e%7/7,n%7/7)},gravelOffset:{value:new THREE.Vector2(e%4/4,n%4/4)},
      })
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nattribute vec3 terrainDetail; varying vec3 vTerrainDetail;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvTerrainDetail=terrainDetail;')
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform sampler2D meadowMap,gravelMap;
        uniform vec2 terrainWorldOffset,meadowOffset,gravelOffset;
        uniform bool terrainWeightsView;
        varying vec3 vTerrainDetail;`)
        .replace('diffuseColor.rgb*=mix(vec3(.68,.79,.64),vec3(.86,.91,.77),meadow);',`
          vec2 worldMetres=metre+terrainWorldOffset;
          float field=rockField(worldMetres*.026)+.46*rockField(worldMetres*.103);
          float patches=smoothstep(.32,1.12,field + vTerrainDetail.y*.18);
          float natural=(1.-vPavedMix)*(1.-vSurfaceMix.w)*(1.-vSurfaceMix.x);
          float nearDetail=1.-smoothstep(37.,125.,length(vViewPosition));
          float blendWeight=(.27+patches*.64)*natural;
          diffuseColor.rgb*=mix(vec3(.69,.80,.66),vec3(.88,.93,.84),patches);
          if(natural>.08&&nearDetail>.015){
            vec2 meadowUV=metre/7.+meadowOffset+vec2(patches*.21,field*.13);
            vec3 meadowSample=texture2D(meadowMap,meadowUV).rgb*vec3(.82,.91,.84)*saunterMeadowTint;
            diffuseColor.rgb=mix(diffuseColor.rgb,meadowSample,blendWeight*nearDetail);
          }
          dryColor=mix(dryColor,dryColor*vec3(.87,.92,.86),patches*.55);
          float gravelWeight=max(vTerrainDetail.z,vTerrainDetail.x * smoothstep(.22,.83,field))*natural;
          if(gravelWeight>.028&&nearDetail>.015)
            dryColor=mix(dryColor,texture2D(gravelMap,metre/4.+gravelOffset).rgb,gravelWeight*nearDetail);
        `)
        .replace('diffuseColor.rgb=mix(diffuseColor.rgb,dryColor,vSurfaceMix.y);',
          'diffuseColor.rgb=mix(diffuseColor.rgb,dryColor,max(vSurfaceMix.y,gravelWeight*.75));')
        .replace('#include <opaque_fragment>',`#include <opaque_fragment>
          if(terrainWeightsView)gl_FragColor.rgb=vec3(gravelWeight,blendWeight*(1.-vSurfaceMix.y),max(vSurfaceMix.x,vPavedMix));`)
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform vec3 saunterGroundTint,saunterMeadowTint;')
  }
  land.customProgramCacheKey=()=> `saunter-terrain-splat-v4:${!!rock.normalMap}:${applyTerrainArt}`
  const extras=[
    standard('#ece5cc'),standard('#ddc8a8'),standard('#3c5059'),standard('#5e808d',undefined,.12,.43),
    standard('#a6b0b3',undefined,.18,.54),standard('#a96f5f'),standard('#668d87'),standard('#c2a16a'),
  ]
  const glass=extras[3]
  if(profile.renderVariant!=='a'){glass.roughness=.58;glass.metalness=.035}
  glass.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 paneUV;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\npaneUV=uv;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 paneUV;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        float trim=smoothstep(.012,.15,min(min(paneUV.x,1.-paneUV.x),min(paneUV.y,1.-paneUV.y)));
        float glint=smoothstep(.34,.73,paneUV.y+paneUV.x*.17);
        vec3 reflection=mix(vec3(.077,.125,.136),vec3(.26,.43,.52),glint);
        diffuseColor.rgb=mix(vec3(.028,.044,.046),reflection,.46+trim*.54);`)
  }
  glass.customProgramCacheKey=()=> 'saunter-graded-window-v1'
  const leaf=cards.get('leaf')
  const vine=leaf&&!vegetationTextures.has('vine-decal')?new THREE.MeshStandardMaterial({map:leaf,side:THREE.DoubleSide,alphaTest:.36,roughness:1,
    color:'#b4c68e'}):null
  const setts=useSetts?await getMaterial('paved-setts',5):null
  const pavers=setts?.userData.formalAsset?setts:tile.clone()
  if(pavers!==setts){pavers.color.set('#d2c5af');pavers.roughness=.98}
  const facadeAtlases=new Map<'window-atlas'|'door-storefront-atlas',{
    material:THREE.MeshStandardMaterial;cells:import('./environmentAssets').FacadeAtlas['cells']}>()
  if(useAtlases)await Promise.all((['window-atlas','door-storefront-atlas'] as const).map(async id=>{
    const atlas=manifest?.atlases?.[id]
    if(!atlas||!isApprovedAsset(atlas))return
    const map=await optionalTexture(atlas.runtimePath??atlas.path,0)??(atlas.runtimePath?await optionalTexture(atlas.path,0):null)
    if(map)facadeAtlases.set(id,{material:new THREE.MeshStandardMaterial({name:'Phase 03A '+id,map,roughness:.88}),cells:atlas.cells})
  }))
  const finishIds=['roof-red-tile','roof-corrugated-metal','awning-fabric']
  const finishes=new Map<string,THREE.MeshStandardMaterial>()
  if(useFinishes)await Promise.all(finishIds.map(async id=>{
    if(!isApprovedAsset(manifest?.materials[id]))return
    const material=await getMaterial(id)
    if(!material.userData.formalAsset)return
    if(id==='awning-fabric')material.side=THREE.DoubleSide
    finishes.set(id,material)
  }))
  const decal=manifest?.wallWeathering
  const decalMap=useFinishes&&decal&&isApprovedAsset(decal)?
    await optionalTexture(decal.runtimePath,0)??await optionalTexture(decal.path,0):null
  const weathering=decalMap&&decal?{cells:decal.cells,material:new THREE.MeshBasicMaterial({
    name:'Phase 03C wall weathering',map:decalMap,transparent:true,opacity:.62,depthWrite:false,toneMapped:false,fog:false,
    polygonOffset:true,polygonOffsetFactor:-1,blending:THREE.CustomBlending,blendSrc:THREE.ZeroFactor,
    blendDst:THREE.SrcColorFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
  })}:null
  if(weathering){
    weathering.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',
        '#include <colorspace_fragment>\n gl_FragColor.rgb=mix(vec3(1.), clamp(gl_FragColor.rgb*.84,vec3(.31),vec3(.96)),gl_FragColor.a);')
    }
    weathering.material.customProgramCacheKey=()=> 'saunter-wall-weathering'
  }
  const detail=manifest?.roadDetail
  const roadMap=groundArt?.roads&&detail&&isApprovedAsset(detail)?
    await optionalTexture(detail.runtimePath,0)??await optionalTexture(detail.path,0):null
  const roadDecal=roadMap&&detail?{cells:detail.cells,material:new THREE.MeshStandardMaterial({
    name:'Phase 03D road atlas',map:roadMap,roughness:.96,opacity:.51,transparent:true,alphaTest:.012,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,
  })}:null
  return {
    sky, skyProjection, land, getMaterial,cards,vegetationTextures,vine,finishes,weathering,
    async facadeTexture(id:string,path:string){
      const base=await getMaterial(id)
      const map=await optionalTexture(path,0)
      if(!map)return
      const material=base.clone()
      material.map=map;material.normalMap=null;material.bumpMap=null;material.roughnessMap=null
      material.color.set('#ffffff')
      registry.set(`facade:${id}:${path}`,material)
      return material
    },
    seabed:{sand:sand.map,rubble:stoneGravel?.map??gravel.map},
    facadeAtlases,groundArt:{enabled:applyTerrainArt,quay,reefCliff,roadDecal},
    roads:{asphalt,concrete,pavers,gravel:stoneGravel??gravel,marking:extras[0]},walls,roofs,shutter,
    trim:extras[1],dark:extras[2],glass:extras[3],door:wood,metal:extras[4],awnings:extras.slice(5),
    dispose(){pixel.dispose();vine?.dispose();weathering?.material.dispose();roadDecal?.material.dispose();if(pavers!==setts)pavers.dispose();for(const atlas of facadeAtlases.values())atlas.material.dispose();for(const material of [...registry.values(),...extras])material.dispose();textures.dispose()},
  }
}

export function paintTerrain(geometry:THREE.BufferGeometry, geo:Geography, structure:Structure){
  const positions=geometry.getAttribute('position')
  const weights=new Float32Array(positions.count*4)
  const paved=new Float32Array(positions.count)
  const hardFinish=new Float32Array(positions.count*2)
  const [originE,originN]=geo.manifest.sceneOrigin
  const classify=createSurfaceClassification(geo,structure)
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),n=-positions.getZ(i),y=positions.getY(i)
    const e=originE+x, north=originN+n
    const near=1-THREE.MathUtils.smoothstep(structure.coastDistance([x,n]),4,30)
    const ground=classify([x,n],false)
    const broad=.5+.5*Math.sin(e*.055)*Math.cos(north*.047)
    const rocky=ground.surface==='rock'||ground.surface==='gravel'
    weights[i*4]=rocky?(ground.source==='mapped'?.98:Math.min(.97,near*(1.17+.15*broad))):0
    weights[i*4+3]=ground.surface==='sand'?.98:0
    paved[i]=['concrete','tile','asphalt'].includes(ground.surface)?.95:0
    hardFinish[i*2]=Number(ground.surface==='asphalt')
    hardFinish[i*2+1]=Number(ground.surface==='tile')
    weights[i*4+1]=ground.surface==='soil'?.76:(.08+broad*.21)*(1-near)
    weights[i*4+2]=THREE.MathUtils.smoothstep(y,9,26)*.23+broad*.45
  }
  geometry.setAttribute('surfaceMix',new THREE.BufferAttribute(weights,4))
  geometry.setAttribute('pavedMix',new THREE.BufferAttribute(paved,1))
  geometry.setAttribute('hardFinish',new THREE.BufferAttribute(hardFinish,2))
}

/** Mix the existing meadow and soil near tree bases without changing terrain geometry. */
export function blendVegetationGround(geometry:THREE.BufferGeometry,trees:{x:number;n:number;height:number}[]){
  const positions=geometry.getAttribute('position'),weights=geometry.getAttribute('surfaceMix')
  const paved=geometry.getAttribute('pavedMix')
  const grids=new Map<string,typeof trees>()
  const key=(x:number,n:number)=>Math.floor(x/12)+'/'+Math.floor(n/12)
  for(const tree of trees){
    const index=key(tree.x,tree.n),items=grids.get(index)??[]
    items.push(tree);grids.set(index,items)
  }
  for(let i=0;i<positions.count;i++){
    if(weights.getX(i)>.15||weights.getW(i)>.15||paved.getX(i)>.10)continue
    const x=positions.getX(i),n=-positions.getZ(i)
    let cover=0
    for(const dx of [-12,0,12])for(const dn of [-12,0,12]){
      for(const t of grids.get(key(x+dx,n+dn))??[]){
        const radius=Math.min(6.2,t.height*.61)
        cover=Math.max(cover,1-THREE.MathUtils.smoothstep(Math.hypot(t.x-x,t.n-n),.45,radius))
      }
    }
    if(cover>0){
      weights.setY(i,Math.max(weights.getY(i),cover*.51))
      weights.setZ(i,Math.min(1,weights.getZ(i)+cover*.43))
    }
  }
  weights.needsUpdate=true
}

