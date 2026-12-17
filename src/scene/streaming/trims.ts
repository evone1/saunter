import * as THREE from 'three'
import v3 from '../../../data-src/phase04/textures/lod-trim-contract-v3.json'
import v2 from '../../../data-src/phase04/textures/lod-trim-contract-v2.json'
import schema from '../../../data-src/phase04/textures/lod-trim-contract-v1.json'
import type {LodTrimContract} from './trimContract'
import {feature} from './prepare'

export async function loadTrims(signal:AbortSignal,mask=feature('g3'),current=mask&&feature('final-art')):Promise<{result:Map<string,THREE.Material>;mask:boolean;dispose:()=>void}|undefined>{
  if(!feature('f6-trim')||!globalThis.OffscreenCanvas)return
  const contract=schema as unknown as LodTrimContract
  const owned:THREE.Material[]=[]
  const textures:THREE.Texture[]=[]
  const dispose=()=>{owned.forEach(m=>m.dispose());textures.forEach(t=>t.dispose())}
  let worker:Worker|undefined
  try{
    const result=new Map<string,THREE.Material>()
    worker=new Worker(new URL('./trims.worker.ts',import.meta.url),{type:'module'})
    for(const key of ['window','ironwork'] as const){
      const atlas=current?v3.atlases[key==='window'?'window':'mask'] as unknown as typeof contract.atlases.window:
        mask&&key==='ironwork'?v2.atlases.mask as unknown as typeof contract.atlases.ironwork:contract.atlases[key],path=atlas.near.slice(6)
      const start=performance.now()
      const response=await fetch(path,{signal})
      if(!response.ok)throw Error('Trim unavailable')
      const blob=await response.blob()
      performance.measure('saunter:trim-download:'+key,{start})
      signal.throwIfAborted()
      const decode=performance.now()
      const levels=await new Promise<ImageData[]>((resolve,reject)=>{
        const stop=()=>reject(Error('Trim preparation cancelled'))
        const timeout=setTimeout(()=>abort(),20000)
        const finish=()=>{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
        const abort=()=>{finish();stop()}
        signal.addEventListener('abort',abort,{once:true})
        worker!.onerror=worker!.onmessageerror=abort
        worker!.onmessage=e=>{finish();e.data.levels?resolve(e.data.levels):reject(Error(e.data.error))}
        worker!.postMessage({blob,atlas})
      })
      performance.measure('saunter:trim-decode-mips:'+key,{start:decode})
      signal.throwIfAborted()
      // Reuse transferred RGBA buffers directly. WebGL2 applies UNPACK_FLIP_Y
      // for this 2D typed-array path just as for the ImageData fallback.
      const raw=feature('g3-buffer')
      const map:THREE.Texture=raw?new THREE.DataTexture():new THREE.Texture(levels[0])
      if(raw){
        map.flipY=true
        map.image={width:levels[0].width,height:levels[0].height,data:new Uint8Array(levels[0].data.buffer)}
      }
      textures.push(map)
      map.name=atlas.assetId
      map.userData.maxLevel=atlas.mips.maxLevel
      map.mipmaps=(raw?levels.map(({width,height,data})=>({width,height,data:new Uint8Array(data.buffer)})):levels) as unknown as THREE.Texture['mipmaps']
      map.generateMipmaps=false;map.colorSpace=THREE.SRGBColorSpace
      map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping
      map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter
      map.anisotropy=4;map.needsUpdate=true
      const m=new THREE.MeshStandardMaterial({map,alphaTest:key==='ironwork'?.3:0,roughness:mask&&key==='ironwork'?.9:.7,
        vertexColors:true,side:key==='ironwork'?THREE.DoubleSide:THREE.FrontSide})
      owned.push(m);result.set(key==='window'?'window-framed':key,m)
    }
    return {result,mask,dispose}
  }catch(e){
    dispose()
    if(mask&&!signal.aborted){
      worker?.terminate()
      return loadTrims(signal,current,false)
    }
    if(!signal.aborted)console.warn('Trim unavailable, preserving full geometry',e)
  }finally{worker?.terminate()}
}
