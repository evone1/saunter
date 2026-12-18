import * as THREE from 'three'
import type {Structure} from '../structure'
import type {SceneChunkIndex} from './types'

// One permanent proxy per footprint, batched by owner. A failed building can
// keep its own index range even while the rest of the cell shows detail.
export function createMassing(index:SceneChunkIndex,structure:Structure,pilot?:ReadonlySet<string>){
  const group=new THREE.Group()
  group.name='SceneChunk massing'
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.96})
  const byId=new Map(structure.buildings.map(b=>['osm:way:'+b.id,b]))
  const meshes=new Map<string,THREE.Mesh>()
  const ranges=new Map<string,[number,number]>()
  let triangles=0
  for(const c of index.chunks){
    const pos:number[]=[],colors:number[]=[]
    for(const id of c.buildings){
      const b=byId.get(id)!
      const start=pos.length/3,top=b.base+b.height
      const ring=b.ring.map(([x,n])=>new THREE.Vector2(x,n))
      const styled=pilot?.has(id)
      const roof=new THREE.Color(b.roof==='flat'?'#ada799':'#9e6653')
      const tint=new THREE.Color(['#e3d8c6','#d9d6ce','#e3ded3','#d4c6b7'][b.id%4])
      function vertex(i:number,y:number,f:number,color=tint){
        pos.push(ring[i].x,y,-ring[i].y)
        colors.push(color.r*f,color.g*f,color.b*f)
      }
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length
        if(styled){
          const heights=[b.foundation,top-.37,top-.13,top]
          for(let s=0;s<3;s++)for(const [k,y] of [[i,0],[j,0],[j,1],[i,0],[j,1],[i,1]])
            vertex(k,heights[s+y],s===1?.59:s===2?.9:.76+y*.12)
          continue
        }
        for(const [k,y] of [[i,0],[j,0],[j,1],[i,0],[j,1],[i,1]])vertex(k,y?top:b.foundation,y?1:.77)
      }
      for(const face of THREE.ShapeUtils.triangulateShape(ring,[]))for(const k of face)vertex(k,top,.84,styled?roof:tint)
      ranges.set(id,[start,pos.length/3])
    }
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    g.computeVertexNormals()
    triangles+=pos.length/9
    const mesh=new THREE.Mesh(g,mat)
    mesh.name=c.chunkId;mesh.receiveShadow=true
    group.add(mesh);meshes.set(c.chunkId,mesh)
  }
  const failed=new Map<string,string[]>()
  return {group,triangles,failed,
    setChunkHidden(id:string,hidden:boolean){
      const mesh=meshes.get(id)!,keep=failed.get(id)
      mesh.visible=!hidden||!!keep?.length
      if(!hidden){if(mesh.geometry.index)mesh.geometry.setIndex(null);return}
      if(keep?.length){
        const indices:number[]=[]
        for(const building of keep){
          const [a,b]=ranges.get(building)!
          for(let i=a;i<b;i++)indices.push(i)
        }
        mesh.geometry.setIndex(indices)
      }
    },
  }
}