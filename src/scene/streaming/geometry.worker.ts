import * as THREE from 'three'
import {Kit} from '../phase04b/kit'
import {buildTownhouse,buildShelter,type BuildInput} from '../phase04b/building'
import {buildTemple} from '../phase04b/temple'
import {paintings} from '../phase04b/paint'
import type {StyleProfile} from '../phase04b/types'
import type {FacadeAtlas} from '../environmentAssets'

export type Job={inputs:BuildInput[];style:StyleProfile;keys:string[];windows:FacadeAtlas['cells']}
export type Batch={key:string;sphere:number[];attributes:Record<string,Float32Array>}
export type Reply={batches:Batch[];failed:number[];ms:number}
self.onmessage=({data}:MessageEvent<Job>)=>{
  const {style,inputs,keys,windows}=data
  const start=performance.now(),failed:number[]=[]
  const dummy=new THREE.MeshBasicMaterial()
  const near=new Map(keys.map(k=>[k,dummy]))
  if(keys.length)paintings.set(style,{near,far:new Map(),windows})
  const groups=new Map<string,THREE.BufferGeometry[]>()
  for(const [i,input] of inputs.entries()){
    const kit=new Kit(style),low=new Kit(style)
    try{
      if(input.recipe.module==='temple'&&input.recipe.temple)buildTemple(kit,low,input)
      else if(input.recipe.module==='shelter')buildShelter(kit,low,input)
      else buildTownhouse(kit,low,input)
      const group=kit.build(new Map(),'detail')
      for(const child of group.children){
        const key=child.name.slice('detail:'.length)
        if(!groups.has(key))groups.set(key,[])
        groups.get(key)!.push((child as THREE.Mesh).geometry)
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
    batches.push({key,attributes,sphere:[...sphere.center.toArray(),sphere.radius]})
  }
  dummy.dispose()
  postMessage({batches,failed,ms:performance.now()-start},{transfer})
}