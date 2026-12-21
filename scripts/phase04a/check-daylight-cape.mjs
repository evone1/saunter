import {openTab} from './cdp.mjs'
const tab=await openTab({width:1280,height:800})
try{
await tab.navigate(`${process.env.SAUNTER_DEV_URL||'http://127.0.0.1:5186/'}?phase04b=tile&phase04c-stream=on&phase04e=on&phase04f=tile11&phase05a=on&phase05c=on`)
await tab.run('app.enterGridById("3826-E183000-N2469000");true')
await tab.until('window.__saunterLoad?.status==="ready"&&!!document.querySelector(".grid-view-switch")',180000)
await tab.run('document.querySelector(".grid-view-switch button:last-child").click();true')
await new Promise(r=>setTimeout(r,3000))
console.log(JSON.stringify(await tab.run(`(()=>{
 const g=sc.islandGeneration,s=g.structure,b=s.buildings.find(x=>x.id===690060954)
 const a=b.ring[3],c=b.ring[4],ang=Math.atan2(c[1]-a[1],c[0]-a[0]),cos=Math.cos(ang),sin=Math.sin(ang),e=(a[0]+c[0])/2,n=(a[1]+c[1])/2
 const W=(u,v)=>[e+cos*u+sin*v,n+sin*u-cos*v]
 const P=p=>sc.debugGridTools.probe(p[0],p[1])||'open'
 const props={altar:[6.9,-.38],scooter1:[5.25,2.89],scooter3:[7.15,3.35],post:[13.49,-1.48],shelterCentre:[12.05,-2.92],tree1:[-7.4,5.5],tree2:[17.4,8.5],railStart:[9,-5.3],railMid:[18,-5.94],railEnd:[26.9,-6.58],court:[2,6],steps:[0,2.5],lane:[-3,9]}
 const out={}
 for(const [k,[u,v]] of Object.entries(props)){const w=W(u,v);out[k]={p:P(w),road:+s.roadDistance(w).toFixed(2),w:w.map(x=>+x.toFixed(1))}}
 const rail=[];for(let i=0;i<=32;i+=2){const w=W(9+i*.56,-5.3-.04*i);rail.push(+s.roadDistance(w).toFixed(2))}
 out.railRoadDistances=rail
 out.fleet=sc.fleet?{bikes:sc.fleet.bikes.length,near:sc.fleet.bikes.map(q=>Math.hypot(q.x-sc.player.position.x,q.z-sc.player.position.z)).sort((x,y)=>x-y).slice(0,3).map(d=>+d.toFixed(1))}:null
 out.roadsNear=s.segments.filter(r=>{const m=[(r.a[0]+r.b[0])/2,(r.a[1]+r.b[1])/2];return Math.hypot(m[0]-e,m[1]-n)<45}).map(r=>({id:r.id,w:r.width,cls:r.roadClass??r.highway})).slice(0,12)
 return out})()`),null,1))
}finally{await tab.close()}
