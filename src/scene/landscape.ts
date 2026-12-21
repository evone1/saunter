import {onLookout} from './capeArt'
import {capeId} from './capeSun'
import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { sceneAssets } from './assetLibrary'
import { inLand, inRing, segmentDistance, stableNoise, type Geography,type Point,type ScenePlacement } from './geography'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Structure } from './structure'
import { isApprovedAsset, type EnvironmentManifest } from './environmentAssets'
import { paintedCoast } from './artProfile'
import { dressVegetationCardsSteps } from './vegetationCards'
import { runSync } from './timeSlice'
import { buildUtilityWiresSteps, type WirePole } from './utilityWires'
import { buildGroundContactSteps } from './groundContact'
import type { SlicePlant } from './streetSlice'
import { addStreetCanopies } from './streetCanopy'
import { addCanopyVegetationSteps,canopyCellSize,canopyDistance,type TreeSupport } from './canopyVegetation'
import type {MeadowQuality} from './artProfile'
import type { BuildingAppearance } from './buildingAppearance'

type Placement={x:number;n:number;height:number;yaw:number;y?:number;sourceId?:string;
  provenance?:ScenePlacement['provenance'];referenceId?:string;spread?:number;depth?:number}
export type Model={root:THREE.Group;bounds:THREE.Box3}
const yawAxis=new THREE.Vector3(0,1,0)

export function createModelLoader(loader:GLTFLoader){
  const cache=new Map<string,Promise<Model>>()
  const palettes=new Map<string,THREE.Material>()
  return {
    size:()=>cache.size,
    async load(ids:string[],manifest?:EnvironmentManifest){
      const assets=new Map<string,Model>()
      function read(path:string,palette?:string){
        if(!cache.has(path))cache.set(path,loader.loadAsync(path).then(gltf=>{
          if(palette){
            const used=new Set<THREE.Material>(), discarded=new Set<THREE.Material>()
            gltf.scene.traverse(node=>{
              if(!(node instanceof THREE.Mesh))return
              const shared=(material:THREE.Material)=>{
                const key=`${palette}:${material.name}`
                const existing=palettes.get(key)
                if(existing&&existing!==material){discarded.add(material);used.add(existing);return existing}
                palettes.set(key,material);used.add(material);return material
              }
              node.material=Array.isArray(node.material)?node.material.map(shared):shared(node.material)
            })
            const textures=new Set([...used].flatMap(mat=>Object.values(mat).filter(value=>value instanceof THREE.Texture)))
            for(const material of discarded){
              for(const value of Object.values(material)){
                if(value instanceof THREE.Texture&&!textures.has(value))(value as THREE.Texture).dispose()
              }
              material.dispose()
            }
          }
          gltf.scene.updateMatrixWorld(true)
          if(path.endsWith('/shrub_sorrel_01.gltf')){
            const meshes:THREE.Mesh[]=[]
            gltf.scene.traverse(node=>{if(node instanceof THREE.Mesh)meshes.push(node)})
            if(meshes.length>1&&meshes.every(mesh=>mesh.material===meshes[0].material&&!(mesh instanceof THREE.SkinnedMesh))){
              const parts=meshes.map(mesh=>(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld))
              const merged=mergeGeometries(parts)
              parts.forEach(part=>part.dispose())
              if(merged){
                for(const mesh of meshes){mesh.removeFromParent();mesh.geometry.dispose()}
                gltf.scene.add(new THREE.Mesh(merged,meshes[0].material))
                gltf.scene.updateMatrixWorld(true)
              }
            }
          }
          const bounds=new THREE.Box3().setFromObject(gltf.scene)
          if(bounds.isEmpty())throw new Error(`Model has no visual geometry: ${path}`)
          return {root:gltf.scene,bounds}
        }).catch(error=>{cache.delete(path);throw error}))
        return cache.get(path)!
      }
      await Promise.all([...new Set(ids)].map(async id=>{
        const entry=manifest?.models[id]
        const bundled=sceneAssets[id as keyof typeof sceneAssets]
        const paths=[isApprovedAsset(entry)?entry!.path:null,entry?.fallback??bundled?.url]
        for(const path of paths){
          if(!path)continue
          try{assets.set(id,await read(path,path===entry?.path?entry?.proceduralPalette:undefined));return}
          catch(error){console.warn(`Environment asset unavailable: ${id}`,error)}
        }
      }))
      return assets
    },
    dispose(){
      for(const promise of cache.values())void promise.then(({root})=>{
        root.traverse(node=>{
          if(!(node instanceof THREE.Mesh))return
          node.geometry.dispose()
          for(const material of Array.isArray(node.material)?node.material:[node.material]){
            for(const value of Object.values(material))if(value instanceof THREE.Texture)(value as THREE.Texture).dispose()
            material.dispose()
          }
        })
      },()=>{})
      cache.clear()
      palettes.clear()
    },
  }
}

function grassGeometry(){
  const vertices:number[]=[], colors:number[]=[],uv:number[]=[]
  const color=new THREE.Color()
  for(let i=0;i<12;i++){
    const angle=stableNoise(i,5)*Math.PI*2, height=.26+stableNoise(i,9)*.58
    const x=Math.sin(angle),z=Math.cos(angle),baseR=stableNoise(i,15)*.18
    const bladeWidth=.028+stableNoise(i,21)*.025
    const lean=.15+stableNoise(i,29)*.3
    const p=(side:number,t:number)=>{
      const spread=bladeWidth*side*(1-t*.94)
      const r=baseR+lean*t*t
      vertices.push(x*r+z*spread,height*t,z*r-x*spread)
      color.set(t>.8?'#cbd191':t>.45?'#8ca95f':'#4c773a')
      colors.push(color.r,color.g,color.b)
      uv.push((side+1)/2,t)
    }
    for(let step=0;step<3;step++){
      const a=step/3,b=(step+1)/3
      p(-1,a);p(1,a);p(-1,b);p(1,a);p(1,b);p(-1,b)
    }
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  return geometry
}

export function dressLandscape(...args:Parameters<typeof dressLandscapeSteps>){return runSync(dressLandscapeSteps(...args))}
export function* dressLandscapeSteps(root:THREE.Group,geo:Geography,structure:Structure,models:Map<string,Model>,
  profile=paintedCoast,manifest?:EnvironmentManifest,cards=new Map<string,THREE.Texture>(),
  overrides=new Map<string,THREE.Material>(),bark?:THREE.MeshStandardMaterial,placements:ScenePlacement[]=[],
  isPaved:(point:Point)=>boolean=()=>false,groves:SlicePlant[]=[],
  appearances=new Map<number,BuildingAppearance>(),vegetationTextures=new Map<string,THREE.Texture>(),
  meadow?:MeadowQuality){
  const painted=yield* dressVegetationCardsSteps(root,geo,structure,models.has('grass-clump')?new Map([...cards].filter(([id])=>id!=='grass')):cards,profile,isPaved,groves)
  const [originE,originN]=geo.manifest.sceneOrigin
  const {widthMeters:w,heightMeters:h}=geo.cell.properties
  const coast=structure.coastDistance
  const onLand=(p:number[])=>inLand(p,geo.cell.land)
  const terrainKind=(x:number,n:number)=>{
    const origin=[x+originE,n+originN]
    return geo.landUse.find(area=>inRing(origin,area.ring))?.kind??''
  }
  const use=new Map<string,Placement[]>()
  const treeObstacles:{x:number;n:number;y:number;height:number}[]=[]
  const cape=geo.cell.id===capeId
  function place(id:string,entry:Placement){
    if(cape&&onLookout(entry.x,entry.n))return
    if(cape && ['grass-clump','sorrel','coastal-shrub'].includes(id)){
      const patch=Math.sin(entry.x*.49+Math.sin(entry.n*.28))+Math.cos(entry.n*.53)
      if(patch<.46)return
      entry={...entry,height:entry.height*.66}
    }
    const forward=manifest?.models[id]?.forward
    if(forward&&forward!=='+Z')entry={...entry,yaw:entry.yaw+({'-Z':Math.PI,'+X':-Math.PI/2,'-X':Math.PI/2}[forward]??0)}
    if(!models.has(id))return
    const items=use.get(id)??[]
    items.push(entry)
    use.set(id,items)
  }
  const grass:Placement[]=[]
  const aroundRoad=(p:number[],margin:number)=>structure.segments.some(seg=>
    segmentDistance(p,seg.a,seg.b)<seg.width/2+margin)
  if(cape){
    // ai-estimated shade pockets in the clear verge at 232312889:0.
    for(const [x,n,height,yaw] of [[781,489,6.1,1.2],[789,495,6.8,.25],[812,583,7.8,.6],[810,589,5.9,2.3],[828,590,5.4,1.7]]){
      if(isPaved([x,n])||aroundRoad([x,n],.75)||structure.buildingClearance([x,n])<3)continue
      place(profile.vegetation.tree,{x,n,height,yaw,spread:1.26,provenance:'inferred'})
      treeObstacles.push({x,n,y:geo.height(x,n),height})
    }
  }
  function dressShoulder(){
    // A denser first-person layer for the validation route; it still obeys
    // the same GIS occupancy checks used throughout the tile.
    const near=geo.manifest.spawnHint?.near
    if(!near)return
    for(let y=-52;y<=54;y+=3.6)for(let x=-42;x<=42;x+=3.4){
      const seed=Math.round((x+60)*713+(y+60)*301)
      const e=near[0]+x+(stableNoise(seed,3)-.5)*2.7,n=near[1]+y+(stableNoise(seed,5)-.5)*2.6
      const point=[e,n]
      if(!onLand(point)||aroundRoad(point,1.25)||structure.buildingClearance(point)<1.35||stableNoise(seed,9)>.44)continue
      const yaw=stableNoise(seed,16)*Math.PI*2
      if(grass.length<490)grass.push({x:e,n,yaw,height:.54+stableNoise(seed,12)*1.10})
      if(stableNoise(seed,21)<.13)place(profile.vegetation.groundcover,{x:e,n,yaw,height:.45+stableNoise(seed,20)*.50})
    }
  }
  if(!cards.has('grass'))dressShoulder()
  let trees=0,shrubs=0
  const green=(kind:string)=>/grass|meadow|scrub|forest|orchard|wood/.test(kind)
  for(let n=8;n<h;n+=15)for(let e=8;e<w;e+=15){
    if(e===8)yield
    const seed=Math.imul(e+originE,73856093)^Math.imul(n+originN,19349663)
    const x=e+(stableNoise(seed,1)-.5)*12,y=n+(stableNoise(seed,2)-.5)*12
    const point=[x,y]
    if(!onLand(point)||isPaved(point)||structure.harborDistance(point)<7||structure.buildingClearance(point)<2.8||structure.roadDistance(point)<4.7)continue
    const kind=terrainKind(x,y)
    if(/harbour|industrial|beach|sand|bare_rock/.test(kind))continue
    const coastProximity=coast(point)
    const weight=green(kind)?.66:coastProximity<55?.39:.24
    if(stableNoise(seed,3)>weight)continue
    const yaw=stableNoise(seed,4)*Math.PI*2
    const slope=Math.hypot(geo.height(x+1,y)-geo.height(x-1,y),geo.height(x,y+1)-geo.height(x,y-1))*.5
    if(slope>.68)continue
    if((green(kind)||coastProximity>12)&&trees<(cape?82:28)&&stableNoise(seed,17)<(cape?.38:.13)&&structure.buildingClearance(point)>7&&
      !groves.some(p=>(p.kind==='tree'||p.kind==='palm')&&Math.hypot(p.x-x,p.n-y)<6.5)){
      const height=3.65+stableNoise(seed,18)*3.1
      place(profile.vegetation.tree,{x,n:y,yaw,height})
      treeObstacles.push({x,n:y,y:geo.height(x,y),height})
      const p=[x+Math.cos(yaw)*7,y+Math.sin(yaw)*7]
      if(models.has(profile.vegetation.palm)&&coastProximity<95&&stableNoise(seed,81)>.50&&
        p[0]>3&&p[0]<w-3&&p[1]>3&&p[1]<h-3&&onLand(p)&&coast(p)>4&&
        !aroundRoad(p,3)&&structure.buildingClearance(p)>3){
        const palmHeight=4.8+stableNoise(seed,85)*2.2
        place(profile.vegetation.palm,{x:p[0],n:p[1],yaw,height:palmHeight})
        treeObstacles.push({x:p[0],n:p[1],y:geo.height(p[0],p[1]),height:palmHeight})
      }
      trees++
    }else if(shrubs<110&&stableNoise(seed,32)<(cards.has('leaf')?.16:.34)){
      place(stableNoise(seed,33)>.42?profile.vegetation.groundcover:profile.vegetation.shrub,{x,n:y,yaw,height:.44+stableNoise(seed,34)*.95})
      shrubs++
    }
    if(stableNoise(seed,91)>.88)place(profile.vegetation.flower,{x,n:y,yaw,height:.35+stableNoise(seed,92)*.24})
    if(grass.length<980){
      grass.push({x,n:y,yaw,height:.3+stableNoise(seed,5)*.9})
      // Blades follow a clumped distribution rather than a regular tile grid.
      const cluster=[x+1+stableNoise(seed,7)*2.7,y+(stableNoise(seed,8)-.5)*3]
      if(onLand(cluster)&&structure.roadDistance(cluster)>4.2&&structure.buildingClearance(cluster)>2.5){
        grass.push({x:cluster[0],n:cluster[1],yaw:yaw+1.25,height:.35+stableNoise(seed,6)*.66})
      }
    }
  }

  if(vegetationTextures.has('broadleaf-crown')&&(!groves.length||meadow)){
    const pockets:{point:Point;seed:number;score:number}[]=[]
    const legal=(point:Point)=>{
      const [e,n]=point
      return e>5&&e<w-5&&n>5&&n<h-5&&onLand(point)&&!isPaved(point)&&
        coast(point)>19&&structure.harborDistance(point)>(groves.length?75:22)&&!aroundRoad(point,groves.length?16:3.5)&&
        structure.buildingClearance(point)>(groves.length?17:5)&&!groves.some(g=>g.kind==='tree'&&Math.hypot(e-g.x,n-g.n)<8)&&
        !/rock|sand|beach|industrial|harbou?r/.test(terrainKind(e,n))&&
        Math.hypot(geo.height(e+1,n)-geo.height(e-1,n),geo.height(e,n+1)-geo.height(e,n-1))<1.1
    }
    for(let n=26;n<h;n+=44)for(let e=26;e<w;e+=44){
      if(e===26)yield
      const seed=Math.imul(e+originE,73856093)^Math.imul(n+originN,19349663)
      const point=[e+(stableNoise(seed,61)-.5)*24,n+(stableNoise(seed,62)-.5)*24]
      const [x,y]=point,mapped=green(terrainKind(x,y)),patch=stableNoise(seed,82)
      if((mapped||geo.height(x,y)>14&&patch>.66)&&legal(point))pockets.push({point,seed,score:(mapped?1:0)+patch})
    }
    pockets.sort((a,b)=>b.score-a.score)
    let placed=0
    for(const {point,seed} of pockets.slice(0,meadow?13:11))for(let i=0;i<4&&placed<(groves.length?9:meadow?28:24);i++){
      const angle=stableNoise(seed,i+8)*Math.PI*2,r=3+i*2.2
      const p=[point[0]+Math.cos(angle)*r,point[1]+Math.sin(angle)*r]
      if(!legal(p)||treeObstacles.some(o=>Math.hypot(p[0]-o.x,p[1]-o.n)<6.4))continue
      const height=4.5+stableNoise(seed,98+i)*4.7
      place(profile.vegetation.tree,{x:p[0],n:p[1],height,yaw:angle,spread:.88+stableNoise(seed,30+i)*.28,provenance:'inferred'})
      treeObstacles.push({x:p[0],n:p[1],y:geo.height(p[0],p[1]),height})
      placed++
    }
  }

  let rocks=0
  for(const ring of structure.coast)for(let i=1;i<ring.length&&rocks<90;i++){
    if(i%64===1)yield
    const a=ring[i-1],b=ring[i]
    const x=(a[0]+b[0])/2,n=(a[1]+b[1])/2
    if(x<0||x>w||n<0||n>h||structure.roadDistance([x,n])<4.5||structure.buildingClearance([x,n])<3.5)continue
    const kind=terrainKind(x,n)
    if(/beach|sand|harbour/.test(kind))continue
    const seed=Math.imul(Math.round(x+originE),71)^Math.round(n+originN)
    const steps=Math.min(9,Math.max(1,Math.floor(Math.hypot(b[0]-a[0],b[1]-a[1])/7)))
    for(let j=0;j<steps&&rocks<90;j++){
      if(stableNoise(seed,j*3)>.74)continue
      const t=(j+.4)/steps
      const e=THREE.MathUtils.lerp(a[0],b[0],t),north=THREE.MathUtils.lerp(a[1],b[1],t)
      const height=.52+stableNoise(seed,j*3+1)*1.47
      const variant=stableNoise(seed,j*3+117)
      const asset=variant<.20?'shore-boulder-pillar':variant>.57?'shore-boulder-slab':'shore-boulder'
      const model=models.get(asset)
      const nominalHeight=model?model.bounds.max.y-model.bounds.min.y:1.4
      const size=asset==='shore-boulder-slab'?Math.min(height,.95):height
      const radius=model?Math.hypot(model.bounds.max.x,model.bounds.max.z)*size/nominalHeight:1.5
      if(model&&(structure.roadDistance([e,north])<radius+3||structure.buildingClearance([e,north])<radius+1))continue
      place(model?asset:'shore-boulder',{x:e,n:north,y:Math.max(-.33,geo.height(e,north)-size*.53),height:size,yaw:stableNoise(seed,j*3+2)*6.28})
      rocks++
    }
  }

  const lamps:Placement[]=[]
  for(const {a,b,length,width} of structure.segments){
    if(length<17||width<3.5||lamps.length>=13)continue
    const dx=b[0]-a[0],dy=b[1]-a[1]
    const p=[(a[0]+b[0])/2-dy/length*(width/2+1.8),(a[1]+b[1])/2+dx/length*(width/2+1.8)]
    if(!onLand(p)||structure.buildingClearance(p)<1.8||structure.roadDistance(p)<width/2+1||
      lamps.some(item=>Math.hypot(item.x-p[0],item.n-p[1])<70))continue
    const lamp={x:p[0],n:p[1],yaw:Math.atan2(-dy,-dx),height:5.5}
    lamps.push(lamp)
    place('street-lamp',lamp)
  }
  const recorded=new Set<string>()
  for(const placement of placements){
    yield
    if(recorded.has(placement.sourceId)||!models.has(placement.assetId)||
      !placement.sourceId||!Number.isFinite(placement.heading)||!Number.isFinite(placement.height)||placement.height<=0)continue
    const [rawE,rawN,y]=placement.position
    const e=rawE-(placement.coordinates==='projected'?originE:0)
    const n=rawN-(placement.coordinates==='projected'?originN:0)
    if(!Number.isFinite(e)||!Number.isFinite(n)||e<0||e>w||n<0||n>h||(y!==undefined&&!Number.isFinite(y)))continue
    const land=onLand([e,n]), water=placement.assetId==='fishing-boat'
    const bounds=models.get(placement.assetId)!.bounds
    const span=bounds.getSize(new THREE.Vector3())
    const footprintRadius=Math.hypot(span.x,span.z)*.5*placement.height/Math.max(.01,span.y)
    const clearance=Math.max(.7,footprintRadius+.22)
    if(water?(land||coast([e,n])<clearance+2||structure.buildingClearance([e,n])<clearance||
      !placement.referenceId):(!land||aroundRoad([e,n],clearance)||structure.buildingClearance([e,n])<clearance))continue
    if(y!==undefined&&(water?Math.abs(y+.24)>.8:Math.abs(y-geo.height(e,n))>1.5))continue
    recorded.add(placement.sourceId)
    const provenance=(placement.provenance==='surveyed'||placement.provenance==='gis')&&!placement.referenceId?
      'inferred':placement.provenance??'decoration'
    const waterline=(manifest?.models[placement.assetId]?.waterlineMeters??0)*placement.height/span.y
    const hardscape=/^(scooter|bicycle|planter)/.test(placement.assetId)&&isPaved([e,n])
    place(placement.assetId,{x:e,n,y:water?(y??-.24)-waterline:y??(hardscape?geo.height(e,n)+.054:undefined),height:placement.height,yaw:placement.heading,
      sourceId:placement.sourceId,referenceId:placement.referenceId,provenance})
    if(placement.assetId===profile.vegetation.palm)treeObstacles.push({x:e,n,y:y??geo.height(e,n),height:placement.height})
  }

  for(const cluster of groves){
    if(painted&&(cluster.kind==='shrub'||cluster.kind==='groundcover'))continue
    const id=cluster.kind==='tree'?profile.vegetation.tree:cluster.kind==='shrub'?profile.vegetation.shrub:
      cluster.kind==='groundcover'?profile.vegetation.groundcover:models.has('palm-slice')?'palm-slice':profile.vegetation.palm
    place(id,{...cluster,provenance:cluster.source==='gis'?'gis':'inferred'})
    if(cluster.kind==='tree'||cluster.kind==='palm')treeObstacles.push({...cluster,y:geo.height(cluster.x,cluster.n)})
  }
  if(models.has('grass-clump')){
    for(const entry of grass)place('grass-clump',entry)
  }
  const position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion()
  const transform=new THREE.Matrix4(),centerShift=new THREE.Matrix4()
  const clonedMaterials=new Set<THREE.Material>()
  const modelBatches:{mesh:THREE.InstancedMesh;detailDistance:number;minimumDistance:number;cell?:[number,number];overview?:boolean}[]=[]
  const poles:WirePole[]=[]
  const palmWind={value:0}
  const palmMaterials=new Map<THREE.Material,THREE.Material>()
  const detailedCrowns=vegetationTextures.has('broadleaf-crown')
  const detailedPalms=vegetationTextures.has('palm-frond')
  const palms=[...(use.get(profile.vegetation.palm)??[]),...(use.get('palm-slice')??[])]
  if(models.has('palm-distance')&&palms.length)use.set('palm-distance',palms)
  const layeredTrees=models.has('island-tree-distance')&&use.has(profile.vegetation.tree)
  if(layeredTrees)use.set('island-tree-distance',use.get(profile.vegetation.tree)!)
  function matrixFor(p:Placement, unitScale:number){
    const size=p.height*unitScale
    return transform.compose(position.set(p.x,p.y??geo.height(p.x,p.n),-p.n),
      rotation.setFromAxisAngle(yawAxis,p.yaw),scale.set(size*(p.spread??1),size,size*(p.depth??1)))
  }
  const treeSupports:TreeSupport[]=[],palmSupports:TreeSupport[]=[]
  for(const [id,items] of use){
    yield
    const {root:model,bounds}=models.get(id)!
    const center=bounds.getCenter(new THREE.Vector3())
    const factor=1/Math.max(.01,bounds.max.y-bounds.min.y)
    centerShift.makeTranslation(-center.x,-bounds.min.y,-center.z)
    const authored=!!manifest?.models[id]?.proceduralPalette
    const isTree=id===profile.vegetation.tree||id==='island-tree-distance'
    const isPalm=id===profile.vegetation.palm||id==='palm-slice'||id==='palm-distance'
    const coordinated=detailedCrowns&&isTree||detailedPalms&&isPalm
    if(id===profile.vegetation.tree||(isPalm&&id!=='palm-distance')){
      const tips:(THREE.Vector3|undefined)[]=Array(5)
      let crownJoint:THREE.Vector3|undefined
      let upperRing:THREE.Vector3[]=[]
      model.traverse(node=>{
        if(!(node instanceof THREE.Mesh)||Array.isArray(node.material))return
        const material=node.material.name
        if(!(isTree&&material.endsWith('_branches')||isPalm&&material.endsWith('bark')))return
        const vertices=node.geometry.getAttribute('position')
        const p=new THREE.Vector3()
        let highest=-Infinity
        for(let i=0;i<vertices.count;i++){
          p.fromBufferAttribute(vertices,i).applyMatrix4(node.matrixWorld)
          if(isPalm){
            if(p.y>highest){highest=p.y;upperRing=upperRing.filter(v=>v.y>=highest-.12)}
            if(p.y>=highest-.12)upperRing.push(p.clone())
          }else if(p.y>bounds.min.y+(bounds.max.y-bounds.min.y)*.52){
            const angle=Math.atan2(p.z-center.z,p.x-center.x)
            const sector=Math.min(4,Math.floor((angle+Math.PI)/(2*Math.PI)*5))
            const rank=(v:THREE.Vector3)=>Math.hypot(v.x-center.x,v.z-center.z)+v.y*.16
            if(!tips[sector]||rank(p)>rank(tips[sector]!))tips[sector]=p.clone()
          }
        }
      })
      if(upperRing.length)crownJoint=upperRing.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).divideScalar(upperRing.length)
      for(const plant of items){
        const local=matrixFor(plant,factor).multiply(centerShift)
        if(isTree)treeSupports.push({plant,tips:tips.flatMap(tip=>tip?[tip.clone().applyMatrix4(local)]:[])})
        else palmSupports.push({plant,palmRoot:crownJoint?.clone().applyMatrix4(local)})
      }
    }
    const anchors:{name:string;position:THREE.Vector3}[]=[]
    if(id==='utility-pole'){
      model.traverse(node=>{
        if(node.name.startsWith('WireAnchor_')){
          anchors.push({name:node.name,position:node.getWorldPosition(new THREE.Vector3())})
        }
      })
      anchors.sort((a,b)=>a.name.localeCompare(b.name))
      if(anchors.length===4)for(const entry of items){
        const placementMatrix=matrixFor(entry,factor).multiply(centerShift)
        poles.push({position:new THREE.Vector3(entry.x,entry.y??geo.height(entry.x,entry.n),-entry.n),
          anchors:anchors.map(anchor=>anchor.position.clone().applyMatrix4(placementMatrix))})
      }
    }
    // Phase 04A: same pre-order node list as model.traverse, iterated so the
    // deferred pass can yield between meshes (output unchanged).
    const modelNodes:THREE.Object3D[]=[];model.traverse(node=>{modelNodes.push(node)})
    for(const node of modelNodes){
      if(!(node instanceof THREE.Mesh))continue
      if(!Array.isArray(node.material)&&((detailedCrowns&&isTree&&node.material.name.endsWith('_leaves'))||
        (detailedPalms&&isPalm&&/leaf/.test(node.material.name))))continue
      yield
      const clone=(material:THREE.Material)=>{
        const copy=material.clone()
        if(copy instanceof THREE.MeshStandardMaterial){
          copy.roughness=Math.max(copy.roughness,.84)
          const canopy=id.startsWith('island-tree')
          copy.color.multiply(new THREE.Color(id==='shore-boulder'?'#e3d9bc':canopy?'#c7dfba':'#d4e9b7'))
          if(canopy&&material.name==='island_tree_01'&&bark?.userData.formalAsset&&bark.map){
            const map=bark.map
            copy.onBeforeCompile=shader=>{
              shader.uniforms.saunterBark={value:map}
              shader.uniforms.saunterBarkRepeat={value:map.repeat.x}
              shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 barkUV;')
                .replace('#include <begin_vertex>',`#include <begin_vertex>
                  barkUV=vec2(abs(normal.z) > abs(normal.x) ? position.x : position.z, position.y);
                  #ifdef USE_INSTANCING
                    barkUV*=length(instanceMatrix[0].xyz);
                  #endif`)
              shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
                '#include <common>\nuniform sampler2D saunterBark; uniform float saunterBarkRepeat; varying vec2 barkUV;')
                .replace('#include <map_fragment>',`#include <map_fragment>
                  diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(saunterBark,barkUV*saunterBarkRepeat).rgb,.62);`)
            }
            copy.customProgramCacheKey=()=> 'saunter-trunk-overlay'
          }
        }
        clonedMaterials.add(copy)
        return copy
      }
      const assetMaterial=overrides.get(id)
      let material=assetMaterial??(authored?node.material:
        Array.isArray(node.material)?node.material.map(clone):clone(node.material))
      if(!detailedPalms&&(id===profile.vegetation.palm||id==='palm-slice')&&!Array.isArray(material)){
        const base=material
        if(!palmMaterials.has(base)){
          const animated:THREE.Material=base.clone()
          animated.onBeforeCompile=shader=>{
            shader.uniforms.saunterPalmTime=palmWind
            shader.vertexShader=shader.vertexShader
              .replace('#include <common>','#include <common>\nuniform float saunterPalmTime;')
              .replace('#include <begin_vertex>',`#include <begin_vertex>
                #ifdef USE_INSTANCING
                  vec3 root=instanceMatrix[3].xyz;
                  float flex=pow(clamp(position.y/6.0,0.0,1.0),3.0);
                  float phase=root.x*.41+root.z*.28;
                  float gust=sin(saunterPalmTime*1.43+phase+position.z*1.5);
                  transformed.x+=flex*(.095*gust+.035*sin(saunterPalmTime*.78+phase));
                  transformed.z+=flex*.036*sin(saunterPalmTime*1.17+phase+position.x);
                #endif`)
          }
          palmMaterials.set(base,animated)
          clonedMaterials.add(animated)
        }
        material=palmMaterials.get(base)!
      }
      if(cape&&!Array.isArray(material)&&['grass-clump','sorrel','island-tree','coastal-shrub'].includes(id)){
        const wind:THREE.Material=material.clone()
        wind.onBeforeCompile=shader=>{
          shader.uniforms.windTime=palmWind
          shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            float phase=instanceMatrix[3].x*.37+instanceMatrix[3].z*.24;
            transformed.x+=max(0.,position.y)*.019*sin(windTime*1.6+phase+position.z);`)
        }
        clonedMaterials.add(wind)
        material=wind
      }
      const batches=new Map<string,Placement[]>()
      for(const entry of items){
        const cell=coordinated?canopyCellSize:layeredTrees&&id.startsWith('island-tree')?30:64
        const key=`${Math.floor(entry.x/cell)}/${Math.floor(entry.n/cell)}`
        const batch=batches.get(key)??[]
        batch.push(entry)
        batches.set(key,batch)
      }
      for(const batch of batches.values()){
        const mesh=new THREE.InstancedMesh(node.geometry,material,batch.length)
        mesh.name=`${id} / ${manifest?.models[id]?.source??sceneAssets[id as keyof typeof sceneAssets]?.author??id}`
        mesh.userData.sharedGeometry=true
        mesh.userData.placementOrigins=batch.map(p=>[p.x,p.n])
        mesh.userData.placementProvenance=batch.map(({sourceId,provenance,referenceId})=>
          ({sourceId,provenance:provenance??'inferred',referenceId}))
        mesh.castShadow=['island-tree','palm-slice','street-lamp','utility-pole','scooter','bicycle','mailbox','bench','planter','planter-concrete'].includes(id)&&
          !(layeredTrees&&id==='island-tree'&&!Array.isArray(node.material)&&node.material.name.endsWith('_leaves'))
        mesh.receiveShadow=true
        if(anchors.length){
          mesh.userData.placementAnchors=batch.map(entry=>{
            const placementMatrix=matrixFor(entry,factor).multiply(centerShift)
            return anchors.map(anchor=>({
              name:anchor.name,
              position:anchor.position.clone().applyMatrix4(placementMatrix).toArray(),
            }))
          })
        }
        batch.forEach((entry,index)=>mesh.setMatrixAt(index,matrixFor(entry,factor).multiply(centerShift).multiply(node.matrixWorld)))
        mesh.computeBoundingSphere()
        const distance=manifest?.models[id]?.lod?.visibleDistanceMeters??
          (id===profile.vegetation.tree||id===profile.vegetation.palm?profile.detail.tree:
            id===profile.vegetation.groundcover?profile.detail.groundcover:profile.detail.prop)
        const nearPalm=(id===profile.vegetation.palm||id==='palm-slice')&&models.has('palm-distance')
        const nearTree=id===profile.vegetation.tree&&layeredTrees
        const farModel=id==='palm-distance'||id==='island-tree-distance'
        const sharedDistance=isPalm?canopyDistance.palm:canopyDistance.tree
        modelBatches.push({mesh,detailDistance:nearPalm?56:nearTree?42:coordinated?sharedDistance:distance,
          minimumDistance:id==='palm-distance'?56:id==='island-tree-distance'?42:0,
          cell:coordinated?[Math.floor(batch[0].x/canopyCellSize),Math.floor(batch[0].n/canopyCellSize)]:undefined,
          overview:coordinated&&(farModel||!(nearPalm||nearTree))})
        root.add(mesh)
      }
    }
  }

  yield
  let plantAt=performance.now()
  const contact=yield* buildGroundContactSteps(root,geo,structure,[...use].flatMap(([id,items])=>{
    const hull=models.get(id)?.bounds
    if(!hull||['palm-distance','island-tree-distance','fishing-boat','grass-clump','sorrel'].includes(id))return []
    const size=hull.getSize(new THREE.Vector3())
    return items.map(p=>{
      const scale=p.height/Math.max(.01,size.y)
      const tree=id==='island-tree'||id==='palm'
      return {x:p.x,n:p.n,radius:tree?.85:size.x*scale*.61+.2,depth:tree?.86:size.z*scale*.60+.2,heading:p.yaw}
    })
  }),profile.contact)
  performance.measure('saunter:plant:contact',{start:plantAt})
  yield
  plantAt=performance.now()
  const vegetation=yield* addCanopyVegetationSteps(root,geo,structure,manifest?.vegetationAtlases,vegetationTextures,
    treeSupports,palmSupports,isPaved,appearances,meadow)
  performance.measure('saunter:plant:canopy',{start:plantAt})
  yield
  plantAt=performance.now()
  const canopy=detailedCrowns?undefined:addStreetCanopies(root,geo,groves.filter(p=>p.kind==='tree'),cards.get('leaf'))
  performance.measure('saunter:plant:street',{start:plantAt})
  yield
  plantAt=performance.now()
  const wires=yield* buildUtilityWiresSteps(root,geo,structure,poles,treeObstacles)
  performance.measure('saunter:plant:wires',{start:plantAt});plantAt=performance.now()
  const grassMaterial=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1})
  const wind={value:0}
  grassMaterial.onBeforeCompile=shader=>{
    shader.uniforms.saunterWind=wind
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float saunterWind;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 anchor=instanceMatrix[3].xyz;
        transformed.x+=sin(saunterWind*1.66+anchor.x*.40+anchor.z*.29)*position.y*position.y*.17;
        transformed.z+=cos(saunterWind*1.27+anchor.x*.23)*position.y*position.y*.11;
      `)
  }
  const grassMesh=cards.has('grass')||models.has('grass-clump')?undefined:new THREE.InstancedMesh(grassGeometry(),grassMaterial,grass.length)
  if(grassMesh){
  grassMesh.name='Wind-driven coastal grasses'
  grassMesh.receiveShadow=true
  grass.forEach((p,i)=>grassMesh.setMatrixAt(i,matrixFor(p,1)))
  grassMesh.computeBoundingSphere()
  root.add(grassMesh)
  }
  performance.measure('saunter:plant:grass',{start:plantAt})
  return {cardCounts:painted?.counts,vegetationStats:vegetation.stats,vegetationGround:treeSupports.map(({plant})=>plant),update:(seconds:number,overview:boolean,camera:THREE.Camera)=>{
    wind.value=seconds
    palmWind.value=seconds
    vegetation.update(seconds,camera,overview)
    canopy?.update(seconds,camera,overview)
    contact.visible=!overview
    wires.update(camera,overview)
    if(grassMesh)grassMesh.visible=!overview
    painted?.update(seconds,overview,camera)
    for(const {mesh,detailDistance,minimumDistance,cell,overview:overviewModel} of modelBatches){
      const sphere=mesh.boundingSphere!
      if(cell){
        const distance=Math.hypot(camera.position.x-(cell[0]+.5)*canopyCellSize,
          camera.position.z+(cell[1]+.5)*canopyCellSize)
        mesh.visible=distance<detailDistance&&(overview?!!overviewModel:distance>=minimumDistance)
        continue
      }
      const distance=sphere.center.distanceToSquared(camera.position)
      const far=minimumDistance>0?detailDistance:detailDistance+sphere.radius
      mesh.visible=!overview&&distance<far**2&&distance>=minimumDistance**2
    }
  },
    dispose(){
      grassMaterial.dispose()
      vegetation.dispose()
      canopy?.dispose()
      wires.dispose()
      for(const material of clonedMaterials)material.dispose()
      grassMesh?.dispose()
      for(const {mesh} of modelBatches)mesh.dispose()
      painted?.dispose()
    }}
}
