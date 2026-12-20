import * as T from 'three'
import clip from 'polygon-clipping'
import type {Point} from './geography'
import type {Structure} from './structure'

type Ring=[number,number][]
const range=(r:Point[])=>[Math.min(...r.map(p=>p[0])),Math.min(...r.map(p=>p[1])),
  Math.max(...r.map(p=>p[0])),Math.max(...r.map(p=>p[1]))]
const overlaps=(a:number[],b:number[])=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]

// Trim only rendered triangles. Retain the source network, grades, UVs,
// road IDs and exploration distances even when a shoulder meets steps.
export function trimPaving(structure:Structure,footprints:{name:string;ring:Point[]}[]){
  const cuts=footprints.map(({name,ring})=>({name,ring:ring as Ring,extent:range(ring)}))
  const removed=new Map<string,number>()
  for(const {geometry:g} of structure.roads){
    const attr=g.attributes.position,uv=g.attributes.uv,index=g.index!
    const pos=Array.from(attr.array),tex=Array.from(uv.array),ids:number[]=[]
    const xy=(i:number):[number,number]=>[attr.getX(i),-attr.getZ(i)]
    for(let i=0;i<index.count;i+=3){
      const A=index.getX(i),B=index.getX(i+1),C=index.getX(i+2)
      const a=xy(A),b=xy(B),c=xy(C)
      const box=range([a,b,c]),near=cuts.filter(s=>overlaps(box,s.extent))
      if(!near.length){ids.push(A,B,C);continue}
      const det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
      if(Math.abs(det)<1e-9)continue
      let pieces:Ring[][]=[[[a,b,c]]]
      let before=Math.abs(det)/2
      const area=(r:Ring)=>Math.abs(r.reduce((s,[x,y],j)=>j?s+x*r[j-1][1]-y*r[j-1][0]:s,0))/2
      for(const cut of near){
        pieces=clip.difference(pieces,[cut.ring])
        const after=pieces.reduce((s,r)=>s+area(r[0])-r.slice(1).reduce((n,h)=>n+area(h),0),0)
        if(before-after>1e-6)removed.set(cut.name,(removed.get(cut.name)??0)+before-after)
        before=after
        if(!pieces.length)break
      }
      if(Math.abs(det)/2-before<1e-7){ids.push(A,B,C);continue}
      for(const piece of pieces){
        const [outer,...holes]=piece.map(r=>r.slice(0,-1).map(([x,n])=>new T.Vector2(x,n)))
        const faces=T.ShapeUtils.triangulateShape(outer,holes),first=pos.length/3
        for(const {x,y:n} of [outer,...holes].flat()){
          const v=((x-a[0])*(c[1]-a[1])-(n-a[1])*(c[0]-a[0]))/det
          const w=((n-a[1])*(b[0]-a[0])-(x-a[0])*(b[1]-a[1]))/det
          const mix=(a:number,b:number,c:number)=>a*(1-v-w)+b*v+c*w
          pos.push(x,mix(attr.getY(A),attr.getY(B),attr.getY(C)),-n)
          tex.push(mix(uv.getX(A),uv.getX(B),uv.getX(C)),mix(uv.getY(A),uv.getY(B),uv.getY(C)))
        }
        for(const [i,j,k] of faces)ids.push(first+i,first+j,first+k)
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
    g.setIndex(ids);g.deleteAttribute('normal');g.computeVertexNormals()
  }
  return Object.fromEntries(removed)
}

// Regional inference. Low clumps at the outer corners of planted lots.
// Contact follows the same terrain as the verge, leaving the doorway and drains clear.
export function vergePlants(sites:{id:string;positions:Point[]}[],height:(x:number,n:number)=>number){
  const xyz:number[]=[],rgb:number[]=[]
  const blade=(x:number,y:number,z:number,theta:number,w:number,h:number,lean:number,tint:number)=>{
    const dx=Math.cos(theta),dz=Math.sin(theta)
    const root=[x,y,z],mid=[x+lean*.38*dx,y+h*.63,z+lean*.38*dz]
    const left=[mid[0]-dz*w,mid[1]-.04,mid[2]+dx*w]
    const right=[mid[0]+dz*w,mid[1]-.04,mid[2]-dx*w]
    const tip=[x+lean*dx,y+h,z+lean*dz]
    const c=new T.Color(tint)
    for(const p of [root,left,mid,mid,left,tip,mid,tip,right,root,mid,right]){
      xyz.push(...p)
      const shade=p===root?.47:p===tip?1.15:p===right?.72:1
      rgb.push(c.r*shade,c.g*shade,c.b*shade)
    }
  }
  for(const site of sites)for(const [x,n] of site.positions){
    const angle=x*.31+n*.7
    for(let i=0;i<15;i++){
      const t=angle+i*2.4,d=.055*(i%4),e=x+d*Math.cos(t),north=n+d*Math.sin(t)
      blade(e,height(e,north)-.09,-north,t,.055+.014*(i%3),.32+.21*Math.abs(Math.sin(t)),.13+.14*(i%3),
        [0x65844f,0x8ba660,0x8e9952,0x507858][i%4])
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
  mesh.name='Front garden leaves (regional-inference)'
  mesh.receiveShadow=true
  return mesh
}
