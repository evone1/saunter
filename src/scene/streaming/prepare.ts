import * as THREE from 'three'

// These switches only apply to the opt-in Vite streaming scene.
import {reviewFeatures} from '../reviewFeatures'
const params = reviewFeatures()
const enabled = import.meta.env?.DEV && params.get('phase04b')==='tile' && params.get('phase04c-stream')==='on'
export const feature = (name:string)=> enabled && params.get(name)!=='off'

let active=0
const pending:Array<()=>void>=[]
const loader=new THREE.TextureLoader()
function pump(){
  while(active<3 && pending.length){active++;pending.shift()!()}
}
export async function prepareImage(path:string){
  if(!feature('f5')||typeof createImageBitmap!=='function')return loader.loadAsync(path)
  const id=path.split('/').pop()
  const start=performance.now()
  const response=await fetch(path)
  if(!response.ok)throw Error('Missing image '+id)
  const blob=await response.blob()
  performance.measure('saunter:image-download:'+id,{start})
  await new Promise<void>(ok=>{pending.push(ok);pump()})
  const decode=performance.now()
  try{
    // ImageBitmap bypasses WebGL's UNPACK_FLIP_Y and premultiplication flags.
    const bitmap=await createImageBitmap(blob,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'})
    const texture=new THREE.Texture(bitmap)
    texture.flipY=false
    texture.name=id??''
    texture.needsUpdate=true
    return texture
  }catch{
    const url=URL.createObjectURL(blob)
    try{return await loader.loadAsync(url)}finally{URL.revokeObjectURL(url)}
  }finally{
    performance.measure('saunter:image-decode:'+id,{start:decode})
    active--;pump()
  }
}
export function disposeImage(texture:THREE.Texture){
  texture.dispose()
  if(typeof ImageBitmap!=='undefined'&&texture.image instanceof ImageBitmap)texture.image.close()
}
