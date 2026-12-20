// Phase 04F tile 11, level C: specifications for POIs without any usable photo. Owner: Claude Code (shared tool).
//   node scripts/phase04f/tile11/basic-specs.mjs <claude|copilot> [unit ...]
// Writes data-src/phase04f/tile11/units/<unit>/unit.json from GIS and regional rules only. Every appearance value is an
// estimate. Units whose own photos can be used (basicAllowed false), or a unit.json of another level, are never touched. Output is deterministic.
import fs from 'node:fs'
import crypto from 'node:crypto'
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),DIR='data-src/phase04f/tile11/',[owner,...only]=process.argv.slice(2)
if(!['claude','copilot'].includes(owner))throw Error('owner must be claude or copilot')
const inv=read('artifacts/phase04f/tile11/inventory.json').units,g=read('src/data/geography/liuqiu-grid-scenes.json').cells.find(c=>c.id==='3826-E186000-N2472000')
const t=g.terrain,S=t.sampleSpacingMeters,q=(r,c)=>t.heightsMeters[r]?.[c]??0
const ground=([x,y])=>{const a=Math.floor(x/S),b=Math.floor(y/S),u=x/S-a,v=y/S-b;return (q(b,a)*(1-u)+q(b,a+1)*u)*(1-v)+(q(b+1,a)*(1-u)+q(b+1,a+1)*u)*v}
const inside=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>p[1])!==(r[j][1]>p[1])&&p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])c=!c;return c}
const roads=g.roads.filter(r=>!['steps','track','path'].includes(r.highway)).flatMap(r=>r.geometry.flatMap(l=>l.slice(1).map((b,i)=>({a:l[i],b,id:r.osmId,half:(r.widthM??({tertiary:7,residential:4.5,unclassified:5,service:3.5,pedestrian:3}[r.highway]??2))/2}))))
const near=(p,s)=>{const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],k=Math.max(0,Math.min(1,((p[0]-s.a[0])*dx+(p[1]-s.a[1])*dy)/(dx*dx+dy*dy||1))),f=[s.a[0]+k*dx,s.a[1]+k*dy];return{f,d:Math.hypot(p[0]-f[0],p[1]-f[1])}}
const r2=v=>+v.toFixed(2),area=r=>r.reduce((s,p,i)=>{const n=r[(i+1)%r.length];return s+p[0]*n[1]-n[0]*p[1]},0)/2
// rings of units placed without a footprint; Claude's units are placed first, Copilot's keep clear of them
const taken=owner==='copilot'?inv.filter(u=>u.owner==='claude').map(u=>`${DIR}units/${u.unit}/unit.json`).filter(f=>fs.existsSync(f)).map(read).filter(u=>u.basic&&!u.replacesBuildings.length).map(u=>{const b=u.frame.bearingDeg*Math.PI/180,[e,n]=u.frame.position;return u.basic.ring.map(([x,y])=>[e+x*Math.cos(b)+y*Math.sin(b),n-x*Math.sin(b)+y*Math.cos(b)])}):[]
const claimed=new Map();for(const u of inv)for(const p of u.pois)if(p.footprint.id&&p.footprint.relation!=='nearest-unconfirmed')claimed.set(p.footprint.id,u.unit)   // a nearest-footprint guess never takes another unit's building
const PALETTE=['cream','plaster','paleyellow','palegrey','palepink','paleblue','offwhite','beige'],AWNING=['awningblue','awninggreen','awningred','awningsand']

function place(u,poi,size){                                             // no footprint: stand at the nearest road, moved as little as possible
  const s=roads.map(x=>({...near(poi,x),x})).sort((a,b)=>a.d-b.d)[0],dx=s.x.b[0]-s.x.a[0],dy=s.x.b[1]-s.x.a[1],L=Math.hypot(dx,dy),al=[dx/L,dy/L];let n=[-al[1],al[0]];if((poi[0]-s.f[0])*n[0]+(poi[1]-s.f[1])*n[1]<0)n=n.map(v=>-v)
  let best=null
  for(const [w,d] of [size,[size[0]*.85,size[1]*.8],[size[0]*.75,size[1]*.6],[3.2,4.2]])for(const side of [1,-1])for(let m=0;m<=24;m+=1)for(const sg of m?[1,-1]:[1]){
    const N=n.map(v=>v*side),c=[s.f[0]+al[0]*m*sg+N[0]*(s.x.half+.9),s.f[1]+al[1]*m*sg+N[1]*(s.x.half+.9)],P=(x,y)=>[c[0]+al[0]*x+N[0]*y,c[1]+al[1]*x+N[1]*y],ring=[P(-w/2,0),P(w/2,0),P(w/2,d),P(-w/2,d)],pts=[]
    for(let i=0;i<=6;i++)for(let j=0;j<=6;j++)pts.push(P(-w/2+w*i/6,d*j/6))
    if(!pts.every(p=>inside(p,g.land[0][0])&&ground(p)>.4&&![...g.buildings.map(b=>b.geometry[0]),...taken].some(b=>inside(p,b))&&!roads.some(x=>near(p,x).d<x.half+.3)))continue
    if([...g.buildings.map(b=>b.geometry[0]),...taken].some(b=>b.some(p=>inside(p,ring))))continue
    const mid=P(0,d/2),move=Math.hypot(mid[0]-poi[0],mid[1]-poi[1])+(size[0]*size[1]-w*d)*.06;if(!best||move<best.move)best={move,ring,c,b:Math.atan2(-N[0],-N[1])}
  }
  if(!best)return null;taken.push(best.ring);return{ring:best.ring,bearing:best.b,moved:Math.hypot(...[0,1].map(i=>(best.ring[0][i]+best.ring[2][i])/2-poi[i]))}
}
for(const u of inv){
  if(u.owner!==owner||only.length&&!only.includes(u.unit)||!u.basicAllowed||['temple','vessel','harbour'].includes(u.method)||u.status==='accepted')continue
  const file=`${DIR}units/${u.unit}/unit.json`;if(fs.existsSync(file)&&read(file).level!=='C')continue
  const h=crypto.createHash('sha256').update(u.unit).digest(),pick=(i,a)=>a[h[i]%a.length],p=u.pois.find(p=>p.footprint.id)??u.pois[0],b=(claimed.get(p.footprint.id)??u.unit)===u.unit?g.buildings.find(b=>b.osmId===p.footprint.id):undefined,kind=u.kind==='lodging'?'lodging':u.kind==='cafe'?'cafe':u.kind==='food'?'food':'shop'
  let ring,front,bearing,moved=null
  if(b){
    ring=b.geometry[0].map(v=>[...v]);if(area(ring)<0)ring.reverse();const A=ring.length;let best=1e9
    for(let i=0;i<A;i++){const a=ring[i],c=ring[(i+1)%A],L=Math.hypot(c[0]-a[0],c[1]-a[1]);if(L<3)continue;const o=[(c[1]-a[1])/L,-(c[0]-a[0])/L],m=[(a[0]+c[0])/2,(a[1]+c[1])/2],blocked=g.buildings.some(x=>x!==b&&inside([m[0]+o[0]*1.5,m[1]+o[1]*1.5],x.geometry[0]))
      for(const s of roads){const n=near(m,s),dot=((n.f[0]-m[0])*o[0]+(n.f[1]-m[1])*o[1])/(n.d||1),score=n.d+(dot<.5?60:0)+(blocked?120:0)-Math.min(L,8)*.2;if(score<best){best=score;front=i;bearing=Math.atan2(o[0],o[1])}}}
  }else{const s=place(u,p.local,u.method==='storefront'?[4.8,8]:[6.5,10]);if(!s){console.log('NO ROOM',u.unit);continue}ring=s.ring;if(area(ring)<0)ring.reverse();bearing=s.bearing;moved=s.moved
    front=ring.map((a,i)=>{const c=ring[(i+1)%4],L=Math.hypot(c[0]-a[0],c[1]-a[1]);return((c[1]-a[1])*Math.sin(bearing)-(c[0]-a[0])*Math.cos(bearing))/L}).reduce((m,v,i,a)=>v>a[m]?i:m,0)}
  ring=[...ring.slice(front),...ring.slice(0,front)];const o=[0,1].map(i=>(ring[0][i]+ring[1][i])/2),l=[Math.cos(bearing),-Math.sin(bearing)],f=[Math.sin(bearing),Math.cos(bearing)]
  const local=ring.map(v=>[r2((v[0]-o[0])*l[0]+(v[1]-o[1])*l[1]),r2((v[0]-o[0])*f[0]+(v[1]-o[1])*f[1])])
  const party=ring.map((a,i)=>{const c=ring[(i+1)%ring.length],L=Math.hypot(c[0]-a[0],c[1]-a[1])||1,n=[(c[1]-a[1])/L,-(c[0]-a[0])/L];return[.25,.5,.75].filter(k=>{const m=[a[0]+(c[0]-a[0])*k+n[0]*.9,a[1]+(c[1]-a[1])*k+n[1]*.9];return g.buildings.some(x=>x!==b&&inside(m,x.geometry[0]))}).length>=2})
  const A=Math.abs(area(ring)),floors=b?.levels??(kind==='lodging'?(A>300?2:A>80&&h[1]%4===0?4:3):A<45?1+h[1]%2:2+(h[1]%4===0&&A>90?1:0)),z=r2(ground([o[0]+f[0]*.5,o[1]+f[1]*.5])),low=Math.min(...ring.map(ground)),high=Math.max(...ring.map(ground))
  const spec={$type:'Tile11Unit',schemaVersion:1,unit:u.unit,owner,level:'C',status:'review',photos:[],frame:{position:o.map(r2),heightM:z,bearingDeg:+((bearing*180/Math.PI+360)%360).toFixed(1)},replacesBuildings:b?[b.osmId]:[],
    basic:{kind,ring:local,party,floors,groundFloorM:3.6,floorM:3.1,foundationM:r2(Math.max(.4,z-low+.3)),groundAboveM:r2(Math.max(0,high-z)),wall:pick(2,PALETTE),awning:pick(3,AWNING),style:h[4]%3,seed:h.readUInt16BE(5)},
    measures:{outline:b?{evidence:p.footprint.relation==='nearest-unconfirmed'?'data-inferred':'gis',building:b.osmId}:{evidence:'regional-template',note:'No footprint in the map. Size from a template; stands at the nearest road, '+moved.toFixed(1)+' m from the POI point'},facing:{evidence:'data-inferred',note:'side nearest to a road'},floors:b?.levels?{evidence:'gis',note:'building:levels in OpenStreetMap'}:{evidence:'regional-template'}},
    confirmed:b&&p.footprint.relation!=='nearest-unconfirmed'?['Outline and position of the building (GIS)']:[],estimated:['The whole appearance: no usable photo of this place exists','number of floors, heights, openings, colours, balconies, awning and roof equipment','facing direction',...(b?p.footprint.relation==='nearest-unconfirmed'?['which building belongs to the POI (nearest footprint used)']:[]:['position, size and shape of the building'])],unknown:['Real appearance','Shop sign: left blank'],
    assets:['p04f-t11-'+u.unit],textures:['brush','wall'],lodClass:'building',agent:{name:owner==='claude'?'Claude Code':'GitHub Copilot',model:owner==='claude'?'claude-opus-5-5':'set-by-copilot'},date:'2026-12-20'}
  fs.mkdirSync(`${DIR}units/${u.unit}`,{recursive:true});fs.writeFileSync(file,JSON.stringify(spec,null,2)+'\n')
  console.log(u.unit,kind,'area',A.toFixed(0),'floors',floors,'front',Math.hypot(local[0][0]-local[1][0],local[0][1]-local[1][1]).toFixed(1),'party',party.map(Number).join(''),'bearing',spec.frame.bearingDeg,'ground',z,'slope',r2(high-low),moved===null?'':'moved '+moved.toFixed(1))
}
