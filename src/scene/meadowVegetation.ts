import {onLookout} from './capeArt'
import {capeId} from './capeSun'
import * as THREE from 'three'
import {inLand,inRing,segmentDistance,stableNoise,type Geography,type Point,type Ring} from './geography'
import type {Structure} from './structure'
import type {VegetationAtlas} from './environmentAssets'
import type {MeadowQuality} from './artProfile'
import {runSync} from './timeSlice'

const ids=['grass-blade-atlas','roadside-weed-atlas','wildflower-atlas'] as const
const size=25
type Plant={x:number;n:number;y:number;h:number;seed:number;kind:number;tier:number}

export function dressMeadow(...args:Parameters<typeof dressMeadowSteps>){return runSync(dressMeadowSteps(...args))}
export function* dressMeadowSteps(root:THREE.Group,geo:Geography,structure:Structure,
  atlases:Record<string,VegetationAtlas>|undefined,textures:Map<string,THREE.Texture>,
  quality:MeadowQuality|undefined,eligible:(p:Point)=>boolean,debug=false){
  const maps=ids.map(id=>textures.get(id))
  const settings=quality, grass=atlases?.[ids[0]]
  if(!settings||!maps[0]||!grass)return
  const [east,north]=geo.manifest.sceneOrigin
  const {widthMeters:width,heightMeters:height}=geo.cell.properties
  const key=(x:number,n:number)=>Math.floor(x/size)+':'+Math.floor(n/size)
  const roads=new Map<string,Structure['segments']>()
  const walls=new Map<string,Ring[]>()
  for(const {collision:ring} of structure.buildings){
    const bounds=ring.reduce(([x,n,X,N],[e,o])=>[Math.min(x,e),Math.min(n,o),Math.max(X,e),Math.max(N,o)],
      [Infinity,Infinity,-Infinity,-Infinity])
    for(let x=Math.floor((bounds[0]-.60)/size);x<=Math.floor((bounds[2]+.60)/size);x++)
      for(let n=Math.floor((bounds[1]-.60)/size);n<=Math.floor((bounds[3]+.60)/size);n++){
        const id=x+':'+n,list=walls.get(id)??[]
        list.push(ring);walls.set(id,list)
      }
  }
  for(const r of structure.segments){
    const margin=r.width*.5+17
    for(let x=Math.floor((Math.min(r.a[0],r.b[0])-margin)/size);x<=Math.floor((Math.max(r.a[0],r.b[0])+margin)/size);x++)
      for(let n=Math.floor((Math.min(r.a[1],r.b[1])-margin)/size);n<=Math.floor((Math.max(r.a[1],r.b[1])+margin)/size);n++){
        const id=x+':'+n,list=roads.get(id)??[]
        list.push(r);roads.set(id,list)
      }
  }
  const buckets=new Map<string,Plant[]>(),positions=new Set<string>()
  const sampleTypes=ids.map(()=>[] as number[][])
  const totals=[0,0,0]
  function add(x:number,n:number,seed:number,edge:boolean,index:number){
    if(x<.15||n<.15||x>width-.15||n>height-.15)return
    if(geo.cell.id===capeId&&(onLookout(x,n)||Math.hypot(x-805,n-502)<22||Math.hypot(x-904,n-448)<18))return
    const p=[x,n],cell=key(x,n),list=buckets.get(cell)??[]
    if(list.length>=settings!.cap)return
    const position=Math.floor(x*3)+':'+Math.floor(n*3)
    if(positions.has(position))return
    const y=geo.height(x,n)
    if(y<.40||!inLand(p,geo.cell.land)||structure.harborDistance(p)<9)return
    const road=(roads.get(cell)??[]).reduce((d,r)=>Math.min(d,segmentDistance(p,r.a,r.b)-r.width*.5),Infinity)
    if(road<.38||road>(edge?3.3:17))return
    if((walls.get(cell)??[]).some(r=>inRing(p,r)||r.some((a,i)=>segmentDistance(p,a,r[(i+1)%r.length])<.52))||!eligible(p))return
    const slope=Math.hypot(geo.height(x+.55,n)-geo.height(x-.55,n),geo.height(x,n+.55)-geo.height(x,n-.55))/1.1
    if(slope>.59)return
    const roll=stableNoise(seed,18),kind=maps[2]&&roll>.955?2:edge&&maps[1]&&roll>.30?1:0
    const tier=index===0?2:index<3?1:0
    const h=kind===2?.13+stableNoise(seed,9)*.22:kind===1?.09+stableNoise(seed,9)*.22:
      tier===0?.076+stableNoise(seed,9)*.16:.17+stableNoise(seed,9)*.30
    positions.add(position);list.push({x,n,h,y,seed,kind,tier});buckets.set(cell,list);totals[kind]++
    if(sampleTypes[kind].length<30)sampleTypes[kind].push([x,y,-n])
  }
  const field=(x:number,n:number)=>.55+Math.cos((east+x)*.082+Math.sin((n+north)*.116))*.25+
    Math.sin((n+north)*.13+Math.cos((east+x)*.064))*.20
  for(const r of structure.segments){
    yield
    const [x,n]=r.a,dx=(r.b[0]-x)/r.length,dn=(r.b[1]-n)/r.length
    for(let d=.6;d<r.length;d+=1.9)for(const sign of [-1,1]){
      const seed=Math.imul(Math.round((x+east+dx*d)*13),374761393)^Math.round((n+north+dn*d)*17)^sign
      if(stableNoise(seed,2)<.30)continue
      for(let i=0;i<3;i++){
        const outset=sign*(r.width/2+.51+stableNoise(seed+i,5)*2.2)
        add(x+dx*(d+i*.23)+dn*outset,n+dn*(d+i*.23)-dx*outset,seed+i,true,i+1)
      }
    }
  }
  for(let e=Math.ceil(east/3.5)*3.5;e<east+width;e+=3.5){
    yield
    for(let o=Math.ceil(north/3.5)*3.5;o<north+height;o+=3.5){
      const seed=Math.imul(Math.round(e*5),73856093)^Math.imul(Math.round(o*5),19349663)
      const x=e-east+2.5*(stableNoise(seed,5)-.5),n=o-north+2.5*(stableNoise(seed,6)-.5)
      if(!roads.has(key(x,n)))continue
      const patch=field(x,n)
      if(stableNoise(seed,2)>.14+patch*.56)continue
      for(let i=0;i<1+Math.floor(patch*settings.density);i++)
        add(x+2.7*(stableNoise(seed,i*3+41)-.5),n+2.7*(stableNoise(seed,i*3+42)-.5),seed+i*15373,false,i)
    }
  }

  const clock={value:0}
  const material=new THREE.MeshStandardMaterial({name:'Phase 03E-3 meadow',map:maps[0],side:THREE.DoubleSide,alphaTest:.37,roughness:1})
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{meadowClock:clock,weedAtlas:{value:maps[1]??maps[0]},flowerAtlas:{value:maps[2]??maps[0]},
      reach:{value:new THREE.Vector3(...settings.ranges)},showDensity:{value:debug}})
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nuniform float meadowClock; uniform vec3 reach; attribute vec4 meadowUV; attribute vec3 meadowData; varying float plantKind,plantTip;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=meadowUV.xy+uv*meadowUV.zw;')
      .replace('#include <begin_vertex>',[
        '#include <begin_vertex>',
        'plantKind=meadowData.x; plantTip=uv.y; vec3 anchor=instanceMatrix[3].xyz;',
        'float dist=distance(anchor,cameraPosition);',
        'float limit=meadowData.y<.5?reach.x:meadowData.y<1.5?reach.y:reach.z;',
        'transformed.y*=1.-smoothstep(limit-5.,limit,dist);',
        'float wind=sin(meadowClock*1.65+meadowData.z+dot(anchor.xz,vec2(.18,.07)));',
        'transformed.z+=transformed.y*transformed.y*(.24+wind*.14*(1.-smoothstep(14.,48.,dist)));',
      ].join('\n'))
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform sampler2D weedAtlas,flowerAtlas; uniform bool showDensity; varying float plantKind,plantTip;')
      .replace('#include <map_fragment>',[
        'vec4 foliage=plantKind<.5?texture2D(map,vMapUv):plantKind<1.5?texture2D(weedAtlas,vMapUv):texture2D(flowerAtlas,vMapUv);',
        'diffuseColor*=foliage; diffuseColor.rgb*=mix(.64,1.,smoothstep(0.,.69,plantTip));',
        'if(showDensity)diffuseColor.rgb=mix(vec3(.25,.74,.31),vec3(1.,.46,.12),plantKind*.5);',
      ].join('\n'))
  }
  material.customProgramCacheKey=()=> 'saunter-meadow-v1'
  const template=new THREE.PlaneGeometry(1,1,1,2).translate(0,.5,0)
  const transform=new THREE.Object3D(),tint=new THREE.Color()
  const batches=new Map<string,THREE.InstancedMesh>()
  const submitted=new Set<THREE.InstancedMesh>()
  const variants=ids.map(id=>Object.values(atlases?.[id]?.cells??grass.cells))
  for(const [cell,plants] of buckets){
    yield
    const geometry=template.clone(),uvs=new Float32Array(plants.length*4),data=new Float32Array(plants.length*3)
    const mesh=new THREE.InstancedMesh(geometry,material,plants.length)
    for(const [i,p] of plants.entries()){
      const list=variants[p.kind],leaf=list[Math.floor(stableNoise(p.seed,4)*list.length)]
      const [u,v,U,V]=leaf.uv
      uvs.set([u,v,U-u,V-v],i*4);data.set([p.kind,p.tier,stableNoise(p.seed,7)*6.28],i*3)
      transform.position.set(p.x,p.y-.018,-p.n)
      transform.rotation.set(0,stableNoise(p.seed,10)*6.28,(stableNoise(p.seed,19)-.5)*.34)
      transform.scale.set(p.h*Math.min(2.5,leaf.aspect),p.h,p.h)
      transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix)
      const shade=.79+stableNoise(p.seed,20)*.20
      mesh.setColorAt(i,tint.setRGB(shade,shade,shade*.94))
    }
    geometry.setAttribute('meadowUV',new THREE.InstancedBufferAttribute(uvs,4))
    geometry.setAttribute('meadowData',new THREE.InstancedBufferAttribute(data,3))
    mesh.name='Phase 03E-3 meadow section'
    mesh.userData.sharedMaterial=mesh.userData.sharedGeometry=true
    mesh.receiveShadow=true
    mesh.computeBoundingSphere();mesh.boundingSphere!.radius+=.45
    batches.set(cell,mesh)
  }
  template.dispose()
  let changes=0,visible=0,instances=0
  const matrix=new THREE.Matrix4(),frustum=new THREE.Frustum()
  return {
    stats:(detail=true)=>({sections:batches.size,totals,visible,instances,changes,
      samples:detail?Object.fromEntries(ids.map((id,i)=>[id,sampleTypes[i]])):undefined,source:'regional-template'}),
    update(seconds:number,camera:THREE.Camera,overview:boolean){
      clock.value=seconds;visible=instances=0
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      const keep=new Set<THREE.InstancedMesh>()
      if(!overview){
        const {x,z}=camera.position,n=-z,reach=settings.ranges[2]+4
        for(let e=Math.floor((x-reach)/size);e<=Math.floor((x+reach)/size);e++)
          for(let o=Math.floor((n-reach)/size);o<=Math.floor((n+reach)/size);o++){
            const mesh=batches.get(e+':'+o)
            if(!mesh)continue
            const sphere=mesh.boundingSphere!,active=submitted.has(mesh)
            if(sphere.center.distanceTo(camera.position)-sphere.radius>=settings.ranges[2]+(active?4:0)||
              !frustum.intersectsSphere(sphere))continue
            keep.add(mesh);visible++;instances+=mesh.count
            if(!active){root.add(mesh);submitted.add(mesh);changes++}
          }
      }
      for(const mesh of submitted)if(!keep.has(mesh)){mesh.removeFromParent();submitted.delete(mesh);changes++}
    },
    dispose(){
      for(const mesh of batches.values()){mesh.removeFromParent();mesh.dispose();mesh.geometry.dispose()}
      submitted.clear();material.dispose()
    },
  }
}
