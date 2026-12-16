import fs from 'node:fs/promises'
import path from 'node:path'
import { MeshoptSimplifier } from 'meshoptimizer'

const [source,target,budget='5000']=process.argv.slice(2)
if(!source||!target)throw new Error('Usage: node scripts/pack-scene-asset.mjs source.gltf target.glb [triangle budget per primitive]')
await MeshoptSimplifier.ready
const root=path.dirname(source)
const file=await fs.readFile(source)
const isGlb=file.subarray(0,4).toString()==='glTF'
const jsonLength=isGlb?file.readUInt32LE(12):0
const input=JSON.parse(isGlb?file.subarray(20,20+jsonLength):file)
if(input.buffers.length!==1||input.animations||input.skins)throw new Error('Expected a static glTF with one external buffer')
const binary=isGlb?file.subarray(28+jsonLength):await fs.readFile(path.join(root,input.buffers[0].uri))
const dimension={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}
const accessors=[],bufferViews=[],parts=[]
let offset=0,originalTriangles=0,triangles=0
function addBytes(bytes,target){
  const align=(4-bytes.length%4)%4
  const id=bufferViews.length
  bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})})
  parts.push(bytes,Buffer.alloc(align))
  offset+=bytes.length+align
  return id
}
function load(index){
  const a=input.accessors[index],bv=input.bufferViews[a.bufferView]
  const {componentType,type,count}=a
  const size=dimension[type],bytes=componentType===5123?2:4
  if(!size||![5123,5125,5126].includes(componentType)||a.sparse)throw new Error('Unsupported accessor '+index)
  const array=componentType===5126?new Float32Array(count*size):new Uint32Array(count*size)
  const stride=bv.byteStride??size*bytes
  const base=(a.byteOffset??0)+(bv.byteOffset??0)
  for(let i=0;i<count;i++)for(let j=0;j<size;j++){
    const cursor=base+i*stride+j*bytes
    array[i*size+j]=componentType===5126?binary.readFloatLE(cursor):componentType===5125?binary.readUInt32LE(cursor):binary.readUInt16LE(cursor)
  }
  return {array,type,size,count}
}
function accessor(array,type,target,withBounds=false){
  const id=accessors.length
  const data={type,count:array.length/dimension[type],componentType:array instanceof Float32Array?5126:array instanceof Uint16Array?5123:5125,
    bufferView:addBytes(Buffer.from(array.buffer,array.byteOffset,array.byteLength),target)}
  if(withBounds){
    const size=dimension[type]
    data.min=Array(size).fill(Infinity);data.max=Array(size).fill(-Infinity)
    for(let i=0;i<array.length;i++){const j=i%size;data.min[j]=Math.min(data.min[j],array[i]);data.max[j]=Math.max(data.max[j],array[i])}
  }
  accessors.push(data)
  return id
}
const budgets=budget.split(',').map(Number)
const meshes=input.meshes.map(mesh=>({...mesh,primitives:mesh.primitives.map((primitive,primitiveIndex)=>{
  const indices=load(primitive.indices).array
  const positions=load(primitive.attributes.POSITION).array
  originalTriangles+=indices.length/3
  const limit=Math.min(indices.length,Math.max(3,Math.floor(budgets[primitiveIndex]??budgets[0])*3))
  const [simplified]=limit<indices.length?MeshoptSimplifier.simplify(indices,positions,3,limit,.025):[indices]
  const [result]=simplified.length>limit*1.45
    ? MeshoptSimplifier.simplifySloppy(indices,positions,3,null,limit,.03):[simplified]
  triangles+=result.length/3
  const [remap,count]=MeshoptSimplifier.compactMesh(result)
  const attributes=Object.fromEntries(Object.entries(primitive.attributes).filter(([name])=>name!=='TANGENT').map(([name,id])=>{
    const {array,size,type}=load(id),out=new Float32Array(count*size)
    for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)out.set(array.subarray(i*size,(i+1)*size),remap[i]*size)
    return [name,accessor(out,type,34962,name==='POSITION')]
  }))
  return {...primitive,attributes,indices:accessor(count<=65535?new Uint16Array(result):result,'SCALAR',34963)}
})}))
const images=[],textures=[],used=new Map(),materials=[]
for(const material of input.materials){
  const {baseColorFactor,baseColorTexture}=material.pbrMetallicRoughness??{}
  let color
  if(baseColorTexture){
    const sourceTexture=input.textures[baseColorTexture.index]
    if(!used.has(sourceTexture.source)){
      const image=input.images[sourceTexture.source]
      const view=input.bufferViews[image.bufferView]
      const bytes=view?binary.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength):
        await fs.readFile(path.join(root,image.uri))
      const id=images.length
      images.push({name:image.name,bufferView:addBytes(bytes),mimeType:image.mimeType??(/\.webp$/i.test(image.uri)?'image/webp':/\.png$/i.test(image.uri)?'image/png':'image/jpeg')})
      textures.push({source:id,...(sourceTexture.sampler!==undefined?{sampler:sourceTexture.sampler}:{})})
      used.set(sourceTexture.source,id)
    }
    color={...baseColorTexture,index:used.get(sourceTexture.source)}
  }
  materials.push({name:material.name,doubleSided:material.doubleSided,alphaMode:material.alphaMode,alphaCutoff:material.alphaCutoff,
    pbrMetallicRoughness:{baseColorFactor,baseColorTexture:color,roughnessFactor:.90,metallicFactor:0}})
}
const gltf={asset:{version:'2.0',generator:'Saunter static asset pack / meshoptimizer'},scene:input.scene,scenes:input.scenes,nodes:input.nodes,
  meshes,materials,textures,images,samplers:input.samplers,extensionsUsed:input.extensionsUsed?.filter(name=>name==='KHR_texture_transform'),accessors,bufferViews,buffers:[{byteLength:offset}]}
const json=Buffer.from(JSON.stringify(gltf))
const jsonPadding=Buffer.alloc((4-json.length%4)%4,32)
const header=Buffer.alloc(20),binHeader=Buffer.alloc(8)
header.write('glTF',0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+jsonPadding.length+offset,8)
header.writeUInt32LE(json.length+jsonPadding.length,12);header.write('JSON',16)
binHeader.writeUInt32LE(offset,0);binHeader.write('BIN\0',4)
await fs.mkdir(path.dirname(target),{recursive:true})
await fs.writeFile(target,Buffer.concat([header,json,jsonPadding,binHeader,...parts]))
console.log(`${target}: ${originalTriangles} -> ${triangles} triangles, ${offset} binary bytes`)
