// Dev-only derived cache. No modification to the creators' source assets.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {trimNeighbours} from './tile11-neighbour-cuts.mjs'
import assert from 'node:assert/strict'
const hash=b=>createHash('sha256').update(b).digest('hex')
const out='.data/tile11/',dir='data-src/phase04f/tile11/',art='artifacts/phase04f/tile11/'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
fs.mkdirSync(out,{recursive:true})
const inventory=read(art+'inventory.json').units
const units=[],images=new Map(),ids=new Set(),owners=new Set()
let original=0,packed=0,embedded=0
for(const entry of inventory){
  for(const p of entry.pois){assert(!ids.has(p.id));ids.add(p.id)}
  const name=entry.unit
  if(['lingshan-temple','vase-rock'].includes(name))continue
  const u=read(dir+'units/'+name+'/unit.json')
  const [asset]=read(art+name+'/build.json').assets
  assert.equal(u.unit,name)
  assert.deepEqual(u.assets,[asset.id])
  assert(['review','accepted'].includes(u.status))
  for(const id of u.replacesBuildings){assert(!owners.has(id));owners.add(id)}
  const files=[]
  for(const file of [asset.files.lod0,asset.files.lod1]){
    const b=fs.readFileSync(file.path)
    assert.equal(hash(b),file.sha256)
    original+=b.length
    const n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n)
    const drop=new Set()
    for(const i of g.images??[]){
      const v=g.bufferViews[i.bufferView],o=v.byteOffset??0
      const bytes=bin.subarray(o,o+v.byteLength)
      const key=hash(bytes)+(i.mimeType==='image/png'?'.png':'.jpg')
      embedded+=bytes.length
      if(!images.has(key)){images.set(key,bytes.length);fs.writeFileSync(out+key,bytes)}
      drop.add(i.bufferView)
      delete i.bufferView
      i.uri=key
    }
    const clipped=trimNeighbours(u,asset,g,bin)
    const parts=[],views=[],map=new Map()
    let size=0
    g.bufferViews.forEach((v,index)=>{
      if(drop.has(index))return
      const o=v.byteOffset??0
      map.set(index,views.length)
      const part=clipped.get(index)??bin.subarray(o,o+v.byteLength)
      v.byteLength=part.length
      parts.push(part,Buffer.alloc((-part.length)&3))
      views.push({...v,byteOffset:size})
      size+=(v.byteLength+3)&~3
    })
    for(const a of g.accessors){
      assert(!a.sparse&&map.has(a.bufferView))
      a.bufferView=map.get(a.bufferView)
    }
    g.bufferViews=views
    g.buffers[0].byteLength=size
    const str=Buffer.from(JSON.stringify(g))
    const len=(str.length+3)&~3
    const bytes=Buffer.alloc(28+len+size,32)
    b.copy(bytes,0,0,20)
    bytes.writeUInt32LE(bytes.length,8)
    bytes.writeUInt32LE(len,12)
    str.copy(bytes,20)
    bytes.writeUInt32LE(size,len+20)
    bytes.write('BIN\0',len+24)
    Buffer.concat(parts).copy(bytes,len+28)
    packed+=bytes.length
    const path=hash(bytes)+'.glb'
    files.push(path)
    fs.writeFileSync(out+path,bytes)
  }
  units.push({id:name,level:u.level,status:u.status,poi:entry.pois.map(p=>p.id),frame:u.frame,
    replace:u.replacesBuildings,ring:u.basic?.ring,origin:asset.originInFrame,bounds:asset.boundsM,files})
}
assert.equal(units.length,80)
assert.equal(ids.size,88)
const stats={original,packed,embedded,unique:images.size,imageBytes:[...images.values()].reduce((a,b)=>a+b,0),owners:owners.size}
console.log(stats)
fs.writeFileSync(out+'catalog.json',JSON.stringify({stats,units}))
