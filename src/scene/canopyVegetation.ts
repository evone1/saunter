import * as THREE from 'three'
import {inLand,inRing,stableNoise,type Geography,type Point} from './geography'
import type {Structure} from './structure'
import type {BuildingAppearance} from './buildingAppearance'
import type {VegetationAtlas} from './environmentAssets'
import type {MeadowQuality} from './artProfile'

type Plant={x:number;n:number;height:number;yaw:number;y?:number;spread?:number;depth?:number}
export type TreeSupport={plant:Plant;tips?:THREE.Vector3[];palmRoot?:THREE.Vector3}
type Kind='broadleaf-crown'|'broadleaf-branch'|'palm-frond'|'vine-decal'|'bougainvillea-cards'|'fern-cards'|
  'broadleaf-side-cluster'|'palm-single-frond'|'creeping-vine-atlas'
type Tier='core'|'near'|'middle'
type Leaf={at:THREE.Vector3; rotation:THREE.Euler; width:number;height:number; seed:number;shade:number;tier:Tier;owner:string;shadow?:boolean}
const UP=new THREE.Vector3(0,1,0)
const shapes=[
  [[0,.86,0],[-.28,.73,-.08],[.28,.78,.01],[-.08,.72,.24],[.12,.79,-.25],[.03,.64,.05]],
  [[-.06,.89,0],[-.20,.77,.06],[.21,.76,-.09],[.07,.80,.22],[-.10,.79,-.19],[.08,.65,.02]],
  [[.03,.95,0],[-.16,.82,-.02],[.17,.77,.05],[.03,.81,.14],[-.06,.87,-.17],[.02,.67,-.03]],
]
const seedFor=(e:number,n:number)=>Math.imul(Math.round(e*31),73856093)^Math.imul(Math.round(n*31),19349663)
const yaw=(seed:number,salt:number)=>stableNoise(seed,salt)*Math.PI*2
export const canopyCellSize=44
export const canopyDistance={tree:286,palm:210}
const reach={core:canopyDistance.tree,middle:102,near:45}
const ranges:Record<Kind,number>={'broadleaf-crown':canopyDistance.tree,'broadleaf-branch':42,'palm-frond':canopyDistance.palm,'vine-decal':57,'bougainvillea-cards':66,'fern-cards':53,
  'broadleaf-side-cluster':68,'palm-single-frond':canopyDistance.palm,'creeping-vine-atlas':57}
const isFrond=(kind:Kind)=>kind==='palm-frond'||kind==='palm-single-frond'

export function* addCanopyVegetationSteps(root:THREE.Group,geo:Geography,structure:Structure,
  atlas:Record<string,VegetationAtlas>|undefined,textures:Map<string,THREE.Texture>,
  trees:TreeSupport[],palms:TreeSupport[],isPaved:(p:Point)=>boolean,appearances:Map<number,BuildingAppearance>,quality?:MeadowQuality){
  const buckets=new Map<string,{kind:Kind;tier:Tier;leaves:Leaf[];cell?:[number,number]}>()
  const crownCells=new Map<string,[number,number]>()
  const plantTotals={large:trees.filter(t=>t.plant.height>=6).length,medium:trees.filter(t=>t.plant.height<6).length,
    palms:palms.length,vines:0,bougainvillea:0,ferns:0,forms:[0,0,0],crownClusters:0,branchCards:0}
  const samples:{kind:Kind;point:number[];owner:string}[]=[]
  const seen=new Set<string>()
  function add(kind:Kind,leaf:Leaf){
    if(!atlas?.[kind]||!textures.has(kind))return
    const [e,,z]=leaf.at.toArray(),cell=crownCells.get(leaf.owner)
    const [cellX,cellN]=cell??[Math.floor(e/canopyCellSize),Math.floor(-z/canopyCellSize)]
    const key=kind+'/'+leaf.tier+'/'+cellX+'/'+cellN
    const bucket=buckets.get(key)??{kind,tier:leaf.tier,leaves:[],cell}
    bucket.leaves.push(leaf);buckets.set(key,bucket)
    if(kind==='broadleaf-crown')plantTotals.crownClusters++
    if(kind==='broadleaf-branch')plantTotals.branchCards++
    const identity=kind+leaf.owner
    if(!seen.has(identity)){seen.add(identity);samples.push({kind,point:leaf.at.toArray(),owner:leaf.owner})}
  }
  const make=(at:THREE.Vector3,angle:number,width:number,height:number,seed:number,shade:number,tier:Tier,owner:string,pitch=0,roll=0):Leaf=>
    ({at,rotation:new THREE.Euler(pitch,angle,roll,'YXZ'),width,height,seed,shade,tier,owner})
  const onSoil=(p:Point,buildingClearance:number)=>{
    if(!inLand(p,geo.cell.land)||isPaved(p)||structure.coastDistance(p)<6||structure.harborDistance(p)<14||
      structure.roadDistance(p)<3.5||structure.buildingClearance(p)<buildingClearance)return false
    const [x,n]=p
    const kind=geo.landUse.find(a=>{
      const [e,o]=geo.manifest.sceneOrigin
      return /rock|sand|beach|harbou?r|industrial/.test(a.kind)&&inRing([x+e,n+o],a.ring)
    })?.kind
    return !kind&&Math.hypot(geo.height(x+.7,n)-geo.height(x-.7,n),geo.height(x,n+.7)-geo.height(x,n-.7))<.75
  }
  function clump(kind:'fern-cards'|'bougainvillea-cards',p:Point,seed:number,owner:string){
    const height=kind==='fern-cards'?.31+stableNoise(seed,11)*.37:.61+stableNoise(seed,11)*.48
    const at=new THREE.Vector3(p[0],geo.height(p[0],p[1])-.015,-p[1])
    const direction=yaw(seed,18)
    for(let i=0;i<3;i++)add(kind,make(at,direction+i*1.13,height*(kind==='fern-cards'?1.52:1.32),height,
      seed,.84+i*.07,'core',owner,(i-1)*.12))
    if(textures.has(kind)){if(kind==='fern-cards')plantTotals.ferns++;else plantTotals.bougainvillea++}
  }
  for(const {plant:t,tips} of trees){
    yield
    const ground=t.y??geo.height(t.x,t.n), seed=seedFor(t.x,t.n),owner='tree:'+seed
    crownCells.set(owner,[Math.floor(t.x/canopyCellSize),Math.floor(t.n/canopyCellSize)])
    const form=Math.floor(stableNoise(seed,81)*3)
    plantTotals.forms[form]++
    for(const [i,[x,y,z]] of shapes[form].entries()){
      const dx=(x+(stableNoise(seed,i+18)-.5)*.075)*t.height*(t.spread??1)
      const dz=(z+(stableNoise(seed,i+42)-.5)*.075)*t.height*(t.depth??1)
      const at=new THREE.Vector3(dx,t.height*y,dz).applyAxisAngle(UP,t.yaw).add(new THREE.Vector3(t.x,ground,-t.n))
      const width=t.height*(.40+stableNoise(seed,i+13)*.15)*(form===0?1.15:form===2?.86:1)
      const angle=yaw(seed,i+64)
      const shade=i===5?.70:.86+stableNoise(seed,i+86)*.13
      add('broadleaf-crown',{...make(at,angle,width,width*.8,seed+i,shade,'core',owner,-.27),shadow:i<5})
      // Keep the same six anchors and outer envelope at all distances.
      if(i<4)add('broadleaf-crown',make(at,angle+1.52,width*.99,width*.81,seed+i,shade*.94,'core',owner,.42))
      if(i===0||i===5)add('broadleaf-crown',make(at,angle+.68,width*.92,width*.75,seed+i,shade,'middle',owner,.85))
      if(quality&&i>0&&i<=quality.crown)add('broadleaf-side-cluster',
        make(at.clone().lerp(new THREE.Vector3(t.x,ground+t.height*.63,-t.n),.32),angle+.24,
          width*.85,width*.46,seed+i,shade*.97,'middle',owner,-.39,.19))
    }
    for(const [i,tip] of (tips??[]).entries()){
      const heading=Math.atan2(tip.x-t.x,tip.z+t.n)
      const size=Math.min(2.1,t.height*(.205+stableNoise(seed,i+10)*.11))
      add('broadleaf-branch',make(tip,heading-Math.PI/2,size,size*.73,seed+i,.88+stableNoise(seed,i+74)*.10,'near',owner,-.15,.12))
    }
    if(stableNoise(seed,33)>.30)for(let i=0;i<2;i++){
      const heading=yaw(seed,i+110),radius=1.3+stableNoise(seed,i+12)*2.4
      const p:Point=[t.x+Math.cos(heading)*radius,t.n+Math.sin(heading)*radius]
      if(onSoil(p,1.05))clump('fern-cards',p,seed+i,owner+':fern:'+i)
    }
  }

  for(const {plant:t,palmRoot} of palms){
    yield
    if(!palmRoot)continue
    const seed=seedFor(t.x,t.n),owner='palm:'+seed
    crownCells.set(owner,[Math.floor(t.x/canopyCellSize),Math.floor(t.n/canopyCellSize)])
    const kind=quality&&textures.has('palm-single-frond')?'palm-single-frond':'palm-frond'
    const extra=kind==='palm-single-frond'?quality!.palmExtra:0
    for(let i=0;i<10+extra;i++){
      const angle=t.yaw+i*2.39996+(stableNoise(seed,i+21)-.5)*.68
      const length=t.height*(.29+stableNoise(seed,i+39)*.14)
      const upright=i>=7
      add(kind,{...make(palmRoot,angle,length*(.44+stableNoise(seed,i+13)*.15),length,seed+i,
        .74+stableNoise(seed,i+52)*.24,i>=8?'middle':'core',owner,upright?-.67:-.04,(stableNoise(seed,i+67)-.5)*.38),shadow:i%2===0})
    }
  }

  for(const b of structure.buildings){
    yield
    if(!b.front||!appearances.has(b.id))continue
    const edge=b.front.index,a=b.ring[edge],c=b.ring[(edge+1)%b.ring.length]
    const length=Math.hypot(c[0]-a[0],c[1]-a[1]);if(length<4.2)continue
    const app=appearances.get(b.id)!
    if(!['bungalow','townhouse','guesthouse'].includes(app.type.value))continue
    if(structure.harborDistance(a)<18||b.front.distance>16)continue
    const seed=b.id,dx=(c[0]-a[0])/length,dn=(c[1]-a[1])/length
    const face=app.facades.find(f=>f.edge===edge)
    const side=stableNoise(seed,110)<.5?.69:length-.69
    const point=(u:number,d:number):Point=>[a[0]+dx*u+dn*d,a[1]+dn*u-dx*d]
    if(stableNoise(seed,27)<.19){
      const width=1.13,height=1.03
      const windows=face?.openings.value??[]
      const kind=quality&&textures.has('creeping-vine-atlas')?'creeping-vine-atlas':'vine-decal'
      const top=b.base+Math.min(app.height.value-.28,kind==='vine-decal'?2.65:1.26)
      const base=top-height
      const fit=windows.every(o=>Math.abs(o.along-side)>o.width/2+width/2+.14||o.bottom+b.base>top||o.bottom+b.base+o.height<base)&&
        (kind==='vine-decal'||!(face?.attachments.value??[]).some(o=>o.along!==undefined&&
          Math.abs(o.along-side)<o.size[0]/2+width/2+.08&&b.base+(o.bottom??0)<top&&b.base+(o.bottom??0)+o.size[1]>base))
      if(fit){
        const [x,n]=point(side,.035)
        if(kind==='vine-decal'||onSoil(point(side,.65),.52)){
          add(kind,make(new THREE.Vector3(x,top,-n),Math.atan2(dn,dx),width,height,seed,.91,'core','wall:'+seed))
          if(textures.has(kind))plantTotals.vines++
        }
      }
    }
    if(quality&&textures.has('creeping-vine-atlas')&&stableNoise(seed,120)<.31){
      const balcony=face?.attachments.value.find(p=>p.kind==='balcony'&&p.evidence?.reference?.includes('03E-2')&&p.size[2]>.38)
      if(balcony&&balcony.along!==undefined){
        const [w,,d]=balcony.size,along=balcony.along+w*.36,base=b.base+(balcony.bottom??0)+.13
        if(!(face?.openings.value??[]).some(o=>Math.abs(o.along-along)<o.width/2+.32&&
          o.bottom+b.base<base&&o.bottom+b.base+o.height>base-.64)){
          const [x,n]=point(along,(balcony.outward??.42)+d*.5+.025)
          add('creeping-vine-atlas',make(new THREE.Vector3(x,base,-n),Math.atan2(dn,dx),.61,.64,seed,.88,'near','balcony:'+seed))
        }
      }
    }
    if(stableNoise(seed,192)<.25){
      const p=point(side,1.18)
      if(onSoil(p,.65))clump('bougainvillea-cards',p,seed,'garden:'+seed)
    }
  }

  const clock={value:0},materials=new Map<Kind,{surface:THREE.MeshStandardMaterial;depth:THREE.MeshDepthMaterial}>()
  const geometries=new Set<THREE.BufferGeometry>()
  const batches:{mesh:THREE.InstancedMesh;kind:Kind;tier:Tier;positions:Leaf[];cell?:[number,number]}[]=[]
  for(const {kind,tier,leaves,cell} of buckets.values()){
    yield
    const texture=textures.get(kind)!, variants=Object.values(atlas![kind].cells)
    if(!variants.length)continue
    if(!materials.has(kind)){
      const surface=new THREE.MeshStandardMaterial({map:texture,alphaTest:.45,side:THREE.DoubleSide,roughness:1,
        emissive:'#486039',emissiveIntensity:.12})
      const depth=new THREE.MeshDepthMaterial({map:texture,alphaTest:.45,side:THREE.DoubleSide,depthPacking:THREE.RGBADepthPacking})
      const shaderPatch=(material:THREE.Material)=>{
        material.onBeforeCompile=shader=>{
          shader.uniforms.cardTime=clock
          shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 cardUV; attribute vec2 cardPivot; uniform float cardTime;')
            .replace('#include <uv_vertex>','#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = cardUV.xy + uv * cardUV.zw;\n#endif')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n'+
            (isFrond(kind)?[
              'float t = clamp(uv.y-cardPivot.y,0.,1.);',
              'transformed = vec3(position.x-cardPivot.x, .52*t-.99*t*t, t);',
            ].join('\n'):'transformed.xy -= cardPivot;\nfloat t = clamp(abs(uv.y-cardPivot.y),0.,1.);')+
            (kind==='vine-decal'?'':[
              'vec3 anchor = instanceMatrix[3].xyz;',
              'float wind = 1. - smoothstep(34.,105.,distance(cameraPosition,anchor));',
              'float phase=anchor.x*.37+anchor.z*.23;',
              'transformed.x += t*t*wind*(.048*sin(cardTime*1.4+phase)+.017*sin(cardTime*.81+phase*1.2));',
            ].join('\n')))
          if(kind==='broadleaf-crown'){
            shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
              '#include <begin_vertex>\nvec2 crownUV=uv*2.-1.;\ntransformed.z += .23*(1.-dot(crownUV,crownUV)*.53);')
            if(material===surface)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
              '#include <beginnormal_vertex>\nobjectNormal=normalize(vec3((uv*2.-1.)*.42,1.));')
          }
          if(material===depth)shader.vertexShader=shader.vertexShader
            .replace('#include <common>','#include <common>\nattribute float cardShadow;')
            .replace('#include <project_vertex>','#include <project_vertex>\nif(cardShadow<.5) gl_Position=vec4(2.,2.,2.,1.);')
        }
        material.customProgramCacheKey=()=> 'saunter-phase03b/'+kind
      }
      shaderPatch(surface);shaderPatch(depth);materials.set(kind,{surface,depth})
    }
    const m=materials.get(kind)!
    const geometry=new THREE.PlaneGeometry(1,1,kind==='broadleaf-crown'?3:1,
      isFrond(kind)?5:kind==='broadleaf-crown'?3:1).translate(.5,.5,0)
    geometries.add(geometry)
    const uv=new Float32Array(leaves.length*4),pivot=new Float32Array(leaves.length*2),shadow=new Float32Array(leaves.length)
    const mesh=new THREE.InstancedMesh(geometry,m.surface,leaves.length)
    mesh.customDepthMaterial=m.depth
    mesh.name='Phase 03B '+kind+' '+tier
    mesh.userData.sharedMaterial=mesh.userData.sharedGeometry=true
    // Crossed canopy cards otherwise self-shadow at nearly coincident angles.
    mesh.receiveShadow=kind!=='broadleaf-crown'&&kind!=='broadleaf-branch'&&!isFrond(kind)
    const dummy=new THREE.Object3D(),shade=new THREE.Color()
    for(const [i,leaf] of leaves.entries()){
      const cell=variants[Math.floor(stableNoise(leaf.seed,7)*variants.length)]
      const [u,v,U,V]=cell.uv
      uv.set([u,v,U-u,V-v],i*4);pivot.set(cell.pivot,i*2);shadow[i]=Number(leaf.shadow??false)
      dummy.position.copy(leaf.at);dummy.rotation.copy(leaf.rotation)
      dummy.scale.set(leaf.width,leaf.height,isFrond(kind)?leaf.height:leaf.width)
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)
      shade.setRGB(leaf.shade,leaf.shade,leaf.shade*.98);mesh.setColorAt(i,shade)
    }
    geometry.setAttribute('cardUV',new THREE.InstancedBufferAttribute(uv,4))
    geometry.setAttribute('cardPivot',new THREE.InstancedBufferAttribute(pivot,2))
    geometry.setAttribute('cardShadow',new THREE.InstancedBufferAttribute(shadow,1))
    mesh.computeBoundingSphere();mesh.boundingSphere!.radius+=isFrond(kind)?5:2.6
    root.add(mesh);batches.push({mesh,kind,tier,positions:leaves,cell})
  }
  return {
    update(seconds:number,camera:THREE.Camera,overview:boolean){
      clock.value=seconds
      for(const {mesh,kind,tier,cell} of batches){
        const box=mesh.boundingSphere!
        const distance=box.center.distanceTo(camera.position)
        const cellDistance=cell?Math.hypot(camera.position.x-(cell[0]+.5)*canopyCellSize,
          camera.position.z+(cell[1]+.5)*canopyCellSize):distance-box.radius
        mesh.visible=(!overview||tier==='core'&&(kind==='broadleaf-crown'||isFrond(kind)))&&
          cellDistance<Math.min(reach[tier],ranges[kind])
        mesh.castShadow=!overview&&distance-box.radius<28&&tier==='core'&&(kind==='broadleaf-crown'||isFrond(kind))
      }
    },
    stats(camera?:THREE.Camera){
      const frustum=camera?new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)):null
      const counts={core:0,middle:0,near:0,frustumCards:0,submittedCards:0,frustumPlants:0,submittedPlants:0,shadowBatches:0}
      const frustumPlants=new Set<string>(),submittedPlants=new Set<string>()
      for(const {mesh,tier,positions} of batches){
        if(!mesh.visible)continue
        counts[tier]+=mesh.count
        if(mesh.castShadow)counts.shadowBatches++
        if(frustum?.intersectsObject(mesh)){
          counts.submittedCards+=mesh.count
          for(const leaf of positions)submittedPlants.add(leaf.owner)
        }
        for(const leaf of positions)if(frustum?.intersectsSphere(new THREE.Sphere(leaf.at,Math.max(leaf.width,leaf.height)))){
          counts.frustumCards++
          frustumPlants.add(leaf.owner)
        }
      }
      counts.frustumPlants=frustumPlants.size
      counts.submittedPlants=submittedPlants.size
      return {plants:plantTotals,cards:counts,samples}
    },
    dispose(){
      for(const {mesh} of batches)mesh.dispose()
      for(const geometry of geometries)geometry.dispose()
      for(const {surface,depth} of materials.values()){surface.dispose();depth.dispose()}
    },
  }
}

