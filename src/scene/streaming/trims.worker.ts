import {trimMips,type LodTrimAtlas} from './trimContract'
self.onmessage=async({data}:{data:{blob:Blob;atlas:LodTrimAtlas}})=>{
  try{
    const img=await createImageBitmap(data.blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
    const {width,height}=img
    if(width!==data.atlas.size[0]||height!==data.atlas.size[1])throw Error('Invalid trim size')
    const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true})!
    ctx.drawImage(img,0,0);img.close()
    const levels=trimMips(ctx.getImageData(0,0,width,height),data.atlas)
    postMessage({levels},{transfer:levels.map(x=>x.data.buffer)})
  }catch(error){postMessage({error:String(error)})}
}
