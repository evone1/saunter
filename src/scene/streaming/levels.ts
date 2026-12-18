import * as THREE from 'three'
import type {Batch} from './geometry.worker'

// Positive ranges belong to LOD0, negative to LOD1, zero is shared.
// No duplicated walls or roofs. Only the index changes when the band changes.
export function createLevels(bounds:number[][]){
  const near=new Uint8Array(bounds.length)
  const batches:{mesh:THREE.Mesh;ranges:Batch['ranges'];index:THREE.BufferAttribute;ends:number[]}[]=[]
  const stats={near:0,mid:0,switches:0,visibleTriangles:0,commonTriangles:0}
  let initialized=false
  return {stats,
    add(mesh:THREE.Mesh,ranges:Batch['ranges']){
      const count=mesh.geometry.attributes.position.count
      if(!ranges.some(r=>r[0])){stats.commonTriangles+=count/3;return}
      const array=count>65535?new Uint32Array(count):new Uint16Array(count)
      const index=new THREE.BufferAttribute(array,1).setUsage(THREE.DynamicDrawUsage)
      mesh.geometry.setIndex(index)
      batches.push({mesh,ranges,index,ends:[]})
    },
    update(x:number,n:number){
      let changed=!initialized,close=0,mid=0
      for(let i=0;i<bounds.length;i++){
        const b=bounds[i]
        if(!Number.isFinite(b[0]))continue
        const dx=Math.max(b[0]-x,0,x-b[2]),dn=Math.max(b[1]-n,0,n-b[3])
        const limit=near[i]?48:40
        const next=Number(dx*dx+dn*dn<=limit*limit)
        if(next!==near[i]){changed=true;if(initialized)stats.switches++;near[i]=next}
        if(next)close++;else mid++
      }
      if(!changed)return
      initialized=true;stats.near=close;stats.mid=mid;stats.visibleTriangles=stats.commonTriangles
      for(const {mesh,ranges,index,ends} of batches){
        let count=0,dirty=-1
        for(let r=0;r<ranges.length;r++){
          const [id,start,size]=ranges[r]
          const active=id===0||Boolean(near[Math.abs(id)-1])===(id>0)
          const end=count+(active?size:0)
          if(dirty<0&&ends[r]!==end)dirty=count
          ends[r]=end
          if(active&&dirty>=0)for(let i=start;i<start+size;i++)index.array[count++]=i
          count=end
        }
        mesh.geometry.setDrawRange(0,count)
        mesh.visible=count!==0
        stats.visibleTriangles+=count/3
        // A hidden batch may not have uploaded the previous update yet.
        if(dirty>=0&&count>dirty){
          for(const range of index.updateRanges)dirty=Math.min(dirty,range.start)
          index.clearUpdateRanges()
          index.addUpdateRange(dirty,count-dirty)
          index.needsUpdate=true
        }
      }
    },
  }
}
