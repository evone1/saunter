import * as T from 'three'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const {envelopes}=read('artifacts/phase04f-t11-final/apron-before/audit.json')
const pairs=read('artifacts/phase04f-t11-runtime/final-tour/bounds.json')
const catalog=read('artifacts/phase04f-t11-runtime/coverage/audit.json').ownership.sites
const targets=new Map()
for(const [id,other] of pairs){
  if(other.startsWith('r'))continue
  const target=other.startsWith('b')?Number(other.slice(1)):catalog.find(v=>v.id===other).removed[0][0]
  if(!targets.has(id))targets.set(id,[])
  targets.get(id).push(target)
  if(!other.startsWith('b')){
    if(!targets.has(other))targets.set(other,[])
    targets.get(other).push(catalog.find(v=>v.id===id).removed[0][0])
  }
}
// Convex difference, including the neighbour's vertical limit. Cut only inside its
// solid envelope, interpolate all authored vertex channels along the cut.
function subtract(poly,planes,points,lerp){
  if(planes.some(fn=>poly.every(i=>fn(points[i])<=1e-7)))return [poly]
  const out=[]
  for(const fn of planes){
    const keep=[],inside=[]
    for(let k=0;k<poly.length;k++){
      const i=poly[k],j=poly[(k+1)%poly.length],a=fn(points[i]),b=fn(points[j])
      if(a<=0)keep.push(i)
      if(a>=0)inside.push(i)
      if(a*b<0){
        const v=lerp(i,j,a/(a-b))
        keep.push(v);inside.push(v)
      }
    }
    if(keep.length>=3)out.push(keep)
    if(inside.length<3)break
    poly=inside
  }
  return out
}
export function trimNeighbours(u,asset,g,bin){
  const ids=targets.get(u.unit)
  const replace=new Map()
  if(!ids)return replace
  const angle=u.frame.bearingDeg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const [e,n]=u.frame.position,[ox,of,oz]=asset.originInFrame
  const world=([x,y,z])=>[e+(x+ox)*c+(of-z)*s,n-(x+ox)*s+(of-z)*c,u.frame.heightM+oz+y]
  const cuts=ids.flatMap(id=>{
    const {ring,base,height}=envelopes.find(v=>v.id===id)
    const model=catalog.find(s=>s.removed.some(([other])=>other===id))
    let ceiling=base+height
    if(model){
      const row=read('artifacts/phase04f/tile11/'+model.id+'/build.json').assets[0]
      ceiling=Math.max(ceiling,model.base+row.boundsM[1])
    }
    const v=ring.map(p=>new T.Vector2(...p))
    return T.ShapeUtils.triangulateShape(v,[]).map(tri=>{
      const r=tri.map(k=>v[k])
      const sides=r.map((a,k)=>{
        const b=r[(k+1)%3]
        return ([x,y])=>(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)
      })
      assert(sides[0](r[2].toArray())>0)
      return [...sides,p=>ceiling+.015-p[2]]
    })
  })
  const info=i=>{
    const a=g.accessors[i],view=g.bufferViews[a.bufferView],k=Number(a.type.at(-1))||1
    const type=({5126:Float32Array,5123:Uint16Array,5125:Uint32Array})[a.componentType]
    assert(type&&!view.byteStride&&!a.byteOffset)
    const arr=new type(bin.buffer,bin.byteOffset+(view.byteOffset??0),k*a.count)
    return {a,k,type,arr}
  }
  const save=({a,k,type},array)=>{
    const data=new type(array)
    a.count=array.length/k
    if(a.min||a.max){
      a.min=Array(k).fill(Infinity);a.max=Array(k).fill(-Infinity)
      data.forEach((v,i)=>{a.min[i%k]=Math.min(a.min[i%k],v);a.max[i%k]=Math.max(a.max[i%k],v)})
    }
    replace.set(a.bufferView,Buffer.from(data.buffer))
  }
  for(const node of g.nodes){
    assert(!node.matrix&&!node.rotation&&!node.translation&&!node.scale)
    for(const p of g.meshes[node.mesh].primitives){
      const attrs=Object.entries(p.attributes).map(([name,i])=>({name,...info(i)}))
      const pos=attrs.find(a=>a.name==='POSITION')
      const points=Array.from({length:pos.a.count},(_,i)=>world(pos.arr.subarray(i*3,i*3+3)))
      const idx=info(p.indices),out=[]
      for(const a of attrs)a.data=Array.from(a.arr)
      const lerp=(i,j,t)=>{
        const next=points.length
        points.push(points[i].map((v,k)=>v+(points[j][k]-v)*t))
        for(const {data,k} of attrs)for(let l=0;l<k;l++){
          const v=data[i*k+l];data.push(v+t*(data[j*k+l]-v))
        }
        return next
      }
      for(let i=0;i<idx.arr.length;i+=3){
        let pieces=[Array.from(idx.arr.subarray(i,i+3))]
        for(const planes of cuts)pieces=pieces.flatMap(poly=>subtract(poly,planes,points,lerp))
        for(const poly of pieces)for(let j=2;j<poly.length;j++)out.push(poly[0],poly[j-1],poly[j])
      }
      assert(out.length>0)
      const used=[...new Set(out)]
      assert(used.length<65536||idx.type===Uint32Array)
      const ids=new Map(used.map((v,i)=>[v,i]))
      save(idx,out.map(v=>ids.get(v)))
      for(const a of attrs)save(a,used.flatMap(i=>a.data.slice(i*a.k,(i+1)*a.k)))
    }
  }
  return replace
}