import maskContract from '../../../data-src/phase04/textures/lod-trim-contract-v2.json'
import * as THREE from 'three'
import {prepareImage,disposeImage} from '../streaming/prepare'
import type { StyleProfile } from './types'
import type { Kit } from './kit'
import type { FacadeAtlas } from '../environmentAssets'

const ids={
  brick:'tex-temple-brick', 'tile-roof':'tex-temple-roof-tile', plaster:'tex-plaster-warm',
  tile:'tex-mosaic-tile', concrete:'tex-roof-concrete', beam:'card-painted-beam', ridge:'card-swallowtail-ridge',
}
type Entry={near:string;far:string;wrapS:string;wrapT:string;uvMetres?:number[];alphaMode:string;colorMultiplier:string}
type Palette={near:Map<string,THREE.Material>;far:Map<string,THREE.Material>;windows:FacadeAtlas['cells']}
export const paintings=new WeakMap<StyleProfile,Palette>()

// One palette per pilot. The style object is unique to this scene generation.
export async function loadPaint(style:StyleProfile,atlas?:{material:THREE.MeshStandardMaterial;cells:FacadeAtlas['cells']},streamed=false,mask?:Promise<boolean>){
  const maps:THREE.Texture[]=[]
  const palette:Palette={near:new Map(),far:new Map(),windows:atlas?.cells??{}}
  const dispose=()=>{
    paintings.delete(style)
    for(const texture of maps)disposeImage(texture)
    for(const m of [...palette.near.values(),...palette.far.values()])m.dispose()
  }
  try{
    const response=await fetch('/assets/phase04/textures/manifest.json')
    if(!response.ok)throw Error('Missing texture manifest')
    const manifest=await response.json() as {styleProfileId:string;textures:Record<string,Entry>}
    if(manifest.styleProfileId!==style.id)throw Error('Style mismatch')
    const loader=new THREE.TextureLoader()
    const tasks=Object.entries(ids).flatMap(([key,id])=>{
      const levels:('near'|'far')[]=streamed||key==='ridge'||key==='beam'?['near']:['near','far']
      return levels.map(async level=>{
        if((key==='beam'||key==='ridge')&&await mask)return
        const entry=manifest.textures['p04-'+id+'-v1']
        const compact=streamed&&(key==='beam'||key==='ridge')
        const map=await (streamed?prepareImage:loader.loadAsync.bind(loader))(entry[compact?'far':level])
        maps.push(map)
        if(streamed&&map.image instanceof HTMLImageElement){
          const start=performance.now()
          await map.image.decode()
          performance.measure('saunter:decode:'+key,{start})
        }
        map.colorSpace=THREE.SRGBColorSpace
        map.wrapS=entry.wrapS==='repeat'?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping
        map.wrapT=entry.wrapT==='repeat'?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping
        map.minFilter=THREE.LinearMipmapLinearFilter
        map.magFilter=THREE.LinearFilter
        map.anisotropy=4
        if(entry.uvMetres&&key!=='beam')map.repeat.set(1/entry.uvMetres[0],1/entry.uvMetres[1])
        palette[level].set(key,new THREE.MeshStandardMaterial({
          name:'04C-E '+level+' '+key,map,color:entry.colorMultiplier,vertexColors:true,
          roughness:.9,metalness:0,side:THREE.DoubleSide,alphaTest:entry.alphaMode==='alpha-test'?.5:0,
        }))
      })
    })
    const results=await Promise.allSettled(tasks)
    if(results.some(r=>r.status==='rejected'))throw Error('Incomplete pilot textures')
    if(atlas){
      const window=atlas.material.clone()
      window.name='04C-E glazing'
      window.side=THREE.DoubleSide
      palette.near.set('window',window)
    }
    paintings.set(style,palette)
    return dispose
  }catch(error){
    dispose()
    console.warn('04C-E fallback to 04B',error)
  }
}

// Keep detail faces batched without extending the public Kit material keys.
export function panel(kit:Kit,role:'window'|'beam'|'ridge'|'window-framed'|'ironwork'|'temple-door',points:THREE.Vector3[],uv=[0,0,1,1]){
  if((role==='ridge'||role==='beam')&&paintings.get(kit.style)?.near.has('mask-v2')){
    const cell=maskContract.atlases.mask.cells.find(c=>c.role===role)!
    const [x,y,X,Y]=cell.uv,[l,b,r,t]=uv
    const count=role==='beam'?Math.max(1,Math.round(r-l)):1
    const u0=role==='beam'?x:x+l*(X-x),u1=role==='beam'?X:x+r*(X-x)
    const [a,d,e,f]=points
    for(let i=0;i<count;i++){
      const start=i/count,end=(i+1)/count
      panel(kit,'ironwork',[a.clone().lerp(d,start),a.clone().lerp(d,end),
        f.clone().lerp(e,end),f.clone().lerp(e,start)],[u0,y+b*(Y-y),u1,y+t*(Y-y)])
    }
    return
  }
  const g=new THREE.BufferGeometry(),[l,b,r,t]=uv
  g.userData.paintRole=role
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i=>points[i].toArray()),3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute([l,b,r,b,r,t,l,b,r,t,l,t],2))
  kit.add('ornament',g,null,'#ffffff','flat','keep')
  g.dispose()
}
