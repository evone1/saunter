import {facadeSockets} from './pilotSockets'
import * as THREE from 'three'
import {parts as levels,reduced} from '../phase04b/levels'
import {Kit} from '../phase04b/kit'
import {buildTownhouse,buildShelter,type BuildInput} from '../phase04b/building'
import {buildTemple} from '../phase04b/temple'
import {paintings} from '../phase04b/paint'
import type {StyleProfile} from '../phase04b/types'
import type {FacadeAtlas} from '../environmentAssets'

export type Job={pilotModules?:Record<string,string[]>;door:boolean;current:boolean;finish:boolean;mask:boolean;trim:boolean;geometry:boolean;mergeMetal:boolean;inputs:BuildInput[];style:StyleProfile;keys:string[];windows:FacadeAtlas['cells']}
export type Batch={ranges:[number,number,number][];key:string;sphere:number[];attributes:Record<string,Float32Array>}
export type Reply={bounds:number[][];batches:Batch[];failed:number[];ms:number}
self.onmessage=({data}:MessageEvent<Job>)=>{
  const {style,inputs,keys,windows}=data
  const start=performance.now(),failed:number[]=[]
  const dummy=new THREE.MeshBasicMaterial()
  const near=new Map(keys.map(k=>[k,dummy]))
  if(data.door)near.set('temple-door',dummy)
  if(data.current)near.set('window-v2',dummy)
  if(data.mask)near.set('mask-v2',dummy)
  if(keys.length)paintings.set(style,{near,far:new Map(),windows})
  const owners=new WeakMap<THREE.BufferGeometry,number>()
  const bounds=inputs.map(()=>[Infinity,Infinity,-Infinity,-Infinity])
  const groups=new Map<string,THREE.BufferGeometry[]>()
  for(const [i,input] of inputs.entries()){
    const kit=new Kit(style),low=new Kit(style)
    const split=data.trim&&input.recipe.module!=='temple'?{close:new Kit(style),mid:new Kit(style)}:undefined
    const sockets=data.pilotModules?.[input.recipe.geographicFeatureId]
    if(sockets)facadeSockets.set(kit,new Set(sockets))
    if(split)levels.set(kit,split)
    if(data.geometry){reduced.add(kit);if(split)reduced.add(split.close)}
    try{
      if(input.recipe.module==='temple'&&input.recipe.temple)buildTemple(kit,low,input)
      else if(input.recipe.module==='shelter')buildShelter(kit,low,input)
      else buildTownhouse(kit,low,input)
      const kits=split?[kit,split.close,split.mid]:[kit]
      const prepared=kits.map(k=>k.build(new Map(),'detail'))
      for(const [level,group] of prepared.entries())for(const child of group.children){
        let key=child.name.slice('detail:'.length)
        if(data.mergeMetal&&key==='metal-roof')key='metal-wall'
        const geom=(child as THREE.Mesh).geometry
        if(data.finish&&(key==='ornament'||key==='metal')){
          // Both untextured batches have identical render state. Use their
          // otherwise unused UVs for the original roughness and metalness.
          const attr=geom.attributes.uv
          const metal=key==='metal'
          for(let v=0;v<attr.count;v++)attr.setXY(v,(data.door?-1:1)*(metal?.55:.62),metal?.18:.04)
          key='metal'
        }
        if(key==='temple-door'&&data.door)key='metal'
        if(!groups.has(key))groups.set(key,[])
        if(level){
          owners.set(geom,level===1?i+1:-(i+1))
          geom.computeBoundingBox()
          const {min,max}=geom.boundingBox!,box=bounds[i]
          box[0]=Math.min(box[0],min.x);box[1]=Math.min(box[1],-max.z)
          box[2]=Math.max(box[2],max.x);box[3]=Math.max(box[3],-min.z)
        }
        groups.get(key)!.push(geom)
      }
    }catch{failed.push(i)}
  }
  const transfer:ArrayBuffer[]=[]
  const batches:Batch[]=[]
  for(const [key,parts] of groups){
    const attributes:Batch['attributes']={}
    for(const name of ['position','normal','color','uv']){
      const arrays=parts.map(g=>g.getAttribute(name).array)
      const buf=new Float32Array(arrays.reduce((n,a)=>n+a.length,0))
      let offset=0
      for(const a of arrays){buf.set(a,offset);offset+=a.length}
      attributes[name]=buf
      transfer.push(buf.buffer)
    }
    const sphere=new THREE.Sphere()
    // Circumsphere of the union of component AABBs.
    const box=new THREE.Box3()
    for(const g of parts)box.union(g.boundingSphere!.getBoundingBox(new THREE.Box3()))
    box.getBoundingSphere(sphere)
    let offset=0
    const ranges=parts.map(g=>{
      const count=g.attributes.position.count
      const range:[number,number,number]=[owners.get(g)??0,offset,count]
      offset+=count
      return range
    })
    batches.push({ranges,key,attributes,sphere:[...sphere.center.toArray(),sphere.radius]})
  }
  dummy.dispose()
  postMessage({bounds,batches,failed,ms:performance.now()-start},{transfer})
}