import * as THREE from 'three'

// r186 allocates immutable storage without texSubImage2D when Source.dataReady
// is false. Populate it in bounded stripes before the first visible draw.
export async function uploadMips(renderer:THREE.WebGLRenderer,tex:THREE.DataTexture,
  alive:()=>boolean,frame:()=>Promise<unknown>){
  const gl=renderer.getContext() as WebGL2RenderingContext
  const slices:number[]=[]
  const start=performance.now()
  let complete=false
  try{
    tex.source.dataReady=false
    renderer.initTexture(tex)
    tex.source.dataReady=true
    const handle=(renderer.properties.get(tex) as {__webglTexture?:WebGLTexture}).__webglTexture
    if(!handle||!gl.isTexture(handle))throw Error('Missing immutable storage')
    slices.push(performance.now()-start)
    let bytes=0,begin=0
    for(const [level,mip] of tex.mipmaps!.entries()){
      const {width,height,data}=mip as {width:number;height:number;data:Uint8Array}
      const step=Math.max(1,Math.floor(1048576/(4*width)))
      for(let row=0;row<height;row+=step){
        const end=Math.min(row+step,height),size=4*width*(end-row)
        if(!begin||bytes+size>2097152||performance.now()-begin>1.5){
          if(begin)slices.push(performance.now()-begin)
          await frame()
          if(!alive())return
          begin=performance.now();bytes=0
        }
        // Never leave GL state or a binding changed across an animation frame.
        const binding=gl.getParameter(gl.TEXTURE_BINDING_2D)
        const flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL)
        try{
          gl.bindTexture(gl.TEXTURE_2D,handle)
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)
          gl.texSubImage2D(gl.TEXTURE_2D,level,0,height-end,width,end-row,gl.RGBA,gl.UNSIGNED_BYTE,
            data.subarray(row*width*4,end*width*4))
        }finally{
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip)
          gl.bindTexture(gl.TEXTURE_2D,binding)
        }
        bytes+=size
      }
    }
    slices.push(performance.now()-begin)
    complete=true
    return slices
  }finally{
    tex.source.dataReady=true
    if(!complete&&alive())tex.needsUpdate=true
  }
}
