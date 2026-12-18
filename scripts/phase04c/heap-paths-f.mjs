// Redact property values and path-like labels. Keep only aggregate shortest
// strong paths and node counts, never page contents or the raw heap.
export function strongPaths({snapshot,nodes,strings,edges},baseline,remember){
  const m=snapshot.meta,n=m.node_fields.length,e=m.edge_fields.length
  const nf=k=>m.node_fields.indexOf(k),ef=k=>m.edge_fields.indexOf(k)
  const id=nf('id'),name=nf('name'),size=nf('self_size'),count=nf('edge_count'),to=ef('to_node')
  const types=m.node_types[0],kinds=m.edge_types[0],total=nodes.length/n
  const clean=x=>/^[A-Za-z_$][\w$]{0,47}$/.test(x)?x:'*'
  const label=i=>{
    const type=types[nodes[i]]
    return type==='object'?clean(strings[nodes[i+name]]):type
  }
  const starts=new Uint32Array(total),prev=new Int32Array(total).fill(-1),queue=new Uint32Array(total)
  for(let i=0,p=0;i<total;i++){starts[i]=p;p+=nodes[i*n+count]*e}
  prev[0]=0
  for(let head=0,tail=1;head<tail;head++){
    const from=queue[head]
    for(let j=starts[from],end=j+nodes[from*n+count]*e;j<end;j+=e){
      if(kinds[edges[j]]==='weak')continue
      const child=edges[j+to]/n
      if(prev[child]===-1){prev[child]=from;queue[tail++]=child}
    }
  }
  const groups=new Map()
  for(let i=0;i<total;i++){
    const p=i*n,type=label(p),key=nodes[p+id]
    if(remember){baseline.add(key);continue}
    if(!baseline.size||baseline.has(key)||prev[i]<0)continue
    if(!/^(?:Int32Array|ArrayBuffer|WebGLTexture|WebGLBuffer|Float32Array|Uint32Array|BufferGeometry|Texture|Mesh|AnimationMixer|Worker|code|native)$/.test(type))continue
    const parts=[]
    for(let cur=i;cur>0&&parts.length<24;cur=prev[cur])parts.push(label(cur*n))
    const path=parts.reverse().join(' > ')
    const row=groups.get(path)??{path,type,count:0,selfBytes:0}
    row.count++;row.selfBytes+=nodes[p+size];groups.set(path,row)
  }
  return [...new Set([...groups.values()].map(r=>r.type))].flatMap(type=>
    [...groups.values()].filter(r=>r.type===type).sort((a,b)=>b.selfBytes-a.selfBytes).slice(0,6))
}
