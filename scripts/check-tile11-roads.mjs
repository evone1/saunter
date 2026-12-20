// Read the active experiment's rendered road buffers. Never change camera, gameplay or scene.
import pc from 'polygon-clipping'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const folder='artifacts/phase04f-t11-final/'
const contacts=JSON.parse(fs.readFileSync(folder+'contacts.json')).filter(a=>a.target.startsWith('r'))
const pages=await (await fetch('http://127.0.0.1:9254/json')).json()
const page=pages.find(p=>p.url.startsWith('http://127.0.0.1:5184/?')&&p.url.includes('phase04f=tile11'))
assert(page)
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
function probe(list){
  const {sites}=gen.tile11
  return list.map(({index,id,target})=>{
    const a=sites.find(v=>v.u.id===id)
    const segment=gen.structure.segments.find(s=>s.id===target.slice(1))
    const {a:[x,y],b:[u,v],width}=segment,L=Math.hypot(u-x,v-y)
    const dx=(v-y)*width/2/L,dy=(x-u)*width/2/L
    const rect=[[x+dx,y+dy],[x-dx,y-dy],[u-dx,v-dy],[u+dx,v+dy]]
    const solids=[]
    function add(x,X,f,F){solids.push([a.at(x,f),a.at(X,f),a.at(X,F),a.at(x,F)])}
    if(a.pier){
      for(let i=-2;i<=2;i++)for(const f of [-2,-5.4])add(5.4*i-.13,5.4*i+.13,f-.13,f+.13)
    }else{
      if(a.u.ring)solids.push(a.ring)
      else for(const b of gen.collisionBuildings)if(a.u.replace.includes(b.id))solids.push(b.collision)
      if(a.steps)add(-a.steps[0],a.steps[0],0,a.steps[1])
      if(id==='fuquan-temple')add(3.3,7.2,.1,-3.6)
    }
    const tris=[]
    for(const r of gen.structure.roads){
      const g=r.geometry,attr=g.attributes.position
      const point=i=>[attr.getX(g.index.getX(i)),-attr.getZ(g.index.getX(i))]
      const radius=Math.hypot(a.u.bounds[0],a.u.bounds[2])/2+9
      for(let i=0;i<g.index.count;i+=3){
        const t=point(i)
        if(Math.hypot(t[0]-a.E,t[1]-a.N)<radius)tris.push([t,point(i+1),point(i+2)])
      }
    }
    const connection=Array.from({length:12},(_,i)=>{
      const p=a.at(0,.5*i)
      return {f:.5*i,block:sc.gridBlockReason(p),floor:gen.landmarks.walk(...p),ground:gen.height(...p)}
    })
    return {index,id,target,solids,tris,rect,connection}
  })
}
const msg=await new Promise((r,j)=>{
 ws.onmessage=e=>{const a=JSON.parse(e.data);if(a.id===1)r(a.result)}
 ws.onerror=j
 ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:'('+probe.toString()+')('+JSON.stringify(contacts)+')',returnByValue:true}}))
})
ws.close()
if(msg.exceptionDetails)throw Error(msg.exceptionDetails.exception.description)
const area=p=>p.reduce((s,[r])=>s+Math.abs(r.reduce((v,[x,y],i)=>i?v+x*r[i-1][1]-y*r[i-1][0]:0,0)/2),0)
const summary=msg.result.value.map(({index,id,target,solids,tris,rect,connection})=>{
  const masks=solids.flatMap(s=>pc.intersection([rect],[s]))
  const before=area(masks)
  const residual=tris.reduce((sum,t)=>sum+masks.reduce((s,m)=>s+area(pc.intersection([t],m)),0),0)
  console.log(index,id,before.toFixed(4),residual.toFixed(6))
  return {index,id,target,nominalContactM2:before,residualM2:residual,connection}
})
fs.writeFileSync(folder+'road-contacts.json',JSON.stringify(summary,null,2))
