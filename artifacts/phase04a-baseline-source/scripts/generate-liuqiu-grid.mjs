import fs from 'node:fs'

const boundaryRaw = JSON.parse(fs.readFileSync(new URL('../src/data/geography/liuqiu-nominatim.json', import.meta.url), 'utf8'))[0]
const osm = JSON.parse(fs.readFileSync(new URL('../src/data/geography/liuqiu-osm.json', import.meta.url), 'utf8'))
const EPSG = 'EPSG:3826'
const GRID_METERS = 1000
const gridOrigin = {easting: 0, northing: 0}
const a = 6378137, e2 = 0.00669438002290, ep2 = e2 / (1 - e2), k0 = 0.9999, lon0 = 121 * Math.PI / 180, falseE = 250000
function project([lonDeg, latDeg]) {
  const phi = latDeg * Math.PI / 180, lam = lonDeg * Math.PI / 180
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi)
  const n = a / Math.sqrt(1 - e2 * sin * sin), t = tan * tan, c = ep2 * cos * cos, A = cos * (lam - lon0)
  const m = a * ((1-e2/4-3*e2**2/64-5*e2**3/256)*phi - (3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*phi) + (15*e2**2/256+45*e2**3/1024)*Math.sin(4*phi) - 35*e2**3/3072*Math.sin(6*phi))
  const e = falseE + k0*n*(A + (1-t+c)*A**3/6 + (5-18*t+t*t+72*c-58*ep2)*A**5/120)
  const north = k0*(m + n*tan*(A*A/2 + (5-t+9*c+4*c*c)*A**4/24 + (61-58*t+t*t+600*c-330*ep2)*A**6/720))
  return [e, north]
}
function unproject([e,north]) {
  const M = north/k0, mu=M/(a*(1-e2/4-3*e2**2/64-5*e2**3/256))
  const e1=(1-Math.sqrt(1-e2))/(1+Math.sqrt(1-e2))
  const j1=3*e1/2-27*e1**3/32, j2=21*e1**2/16-55*e1**4/32, j3=151*e1**3/96, j4=1097*e1**4/512
  const fp=mu+j1*Math.sin(2*mu)+j2*Math.sin(4*mu)+j3*Math.sin(6*mu)+j4*Math.sin(8*mu)
  const sin=Math.sin(fp),cos=Math.cos(fp),tan=Math.tan(fp),C=ep2*cos*cos,T=tan*tan,N=a/Math.sqrt(1-e2*sin*sin),R=a*(1-e2)/(1-e2*sin*sin)**1.5,D=(e-falseE)/(N*k0)
  const lat=fp-(N*tan/R)*(D*D/2-(5+3*T+10*C-4*C*C-9*ep2)*D**4/24+(61+90*T+298*C+45*T*T-252*ep2-3*C*C)*D**6/720)
  const lon=lon0+(D-(1+2*T+C)*D**3/6+(5-2*C+28*T-3*C*C+8*ep2+24*T*T)*D**5/120)/cos
  return [lon*180/Math.PI,lat*180/Math.PI]
}
function clip(poly, axis, value, keepGreater) {
  const out=[]; if(!poly.length)return out
  const inside=p=>keepGreater?p[axis]>=value-1e-7:p[axis]<=value+1e-7
  for(let i=0;i<poly.length;i++){
    const cur=poly[i],prev=poly[(i+poly.length-1)%poly.length],ci=inside(cur),pi=inside(prev)
    if(ci!==pi){const t=(value-prev[axis])/(cur[axis]-prev[axis]);out.push([prev[0]+(cur[0]-prev[0])*t,prev[1]+(cur[1]-prev[1])*t])}
    if(ci)out.push(cur)
  }
  return out
}
function clipRect(poly,x0,y0,x1,y1){return clip(clip(clip(clip(poly,0,x0,true),0,x1,false),1,y0,true),1,y1,false)}
function area(poly){let s=0;for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length];s+=p[0]*q[1]-q[0]*p[1]}return Math.abs(s/2)}
function centroid(poly){let crossSum=0,x=0,y=0;for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],c=p[0]*q[1]-q[0]*p[1];crossSum+=c;x+=(p[0]+q[0])*c;y+=(p[1]+q[1])*c}return crossSum? [x/(3*crossSum),y/(3*crossSum)]:poly[0]}
const ring=boundaryRaw.geojson.coordinates[0].map(project)
const boundaryArea=area(ring)
const minE=Math.min(...ring.map(p=>p[0])),maxE=Math.max(...ring.map(p=>p[0])),minN=Math.min(...ring.map(p=>p[1])),maxN=Math.max(...ring.map(p=>p[1]))
const startE=Math.floor((minE-gridOrigin.easting)/GRID_METERS)*GRID_METERS+gridOrigin.easting
const endE=Math.floor((maxE-gridOrigin.easting)/GRID_METERS)*GRID_METERS*1+gridOrigin.easting
const startN=Math.floor((minN-gridOrigin.northing)/GRID_METERS)*GRID_METERS+gridOrigin.northing
const endN=Math.floor((maxN-gridOrigin.northing)/GRID_METERS)*GRID_METERS+gridOrigin.northing
const features=[]
for(let e=startE;e<=endE;e+=GRID_METERS)for(let n=startN;n<=endN;n+=GRID_METERS){const part=clipRect(ring,e,n,e+GRID_METERS,n+GRID_METERS),m2=area(part);if(m2<1)continue;const id=`3826-E${e}-N${n}`;features.push({type:'Feature',id,_ring:part,properties:{gridId:id,crs:EPSG,gridSizeMeters:GRID_METERS,gridEasting:e,gridNorthing:n,landAreaM2:Math.round(m2*100)/100}})}
const MIN_STANDALONE_AREA_M2=50000
function pointKey(p){return `${Math.round(p[0]*1000)},${Math.round(p[1]*1000)}`}
function unionRings(rings){const edges=new Map();for(const ring of rings)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],ak=pointKey(a),bk=pointKey(b);if(ak===bk)continue;const key=`${ak}>${bk}`,reverse=`${bk}>${ak}`;if(edges.has(reverse))edges.delete(reverse);else edges.set(key,{a:[...a],b:[...b],ak,bk})}const outgoing=new Map();for(const edge of edges.values()){if(!outgoing.has(edge.ak))outgoing.set(edge.ak,[]);outgoing.get(edge.ak).push(edge)}const unused=new Set(edges.keys()),result=[];while(unused.size){const firstKey=unused.values().next().value,first=edges.get(firstKey),path=[first.a],start=first.ak;let current=first;unused.delete(firstKey);let guard=0;while(current.bk!==start){if(++guard>edges.size+2)throw new Error('Merged grid boundary could not be closed.');path.push(current.b);const next=(outgoing.get(current.bk)||[]).find(edge=>unused.has(`${edge.ak}>${edge.bk}`));if(!next)throw new Error('Merged grid has a disconnected boundary edge.');unused.delete(`${next.ak}>${next.bk}`);current=next}if(path.length>=3)result.push(path)}if(result.length!==1)throw new Error(`Expected one dissolved island polygon, got ${result.length}.`);return result[0]}
function sharedBoundary(a,b){let total=0;for(let i=0;i<a.length;i++){const p=a[i],q=a[(i+1)%a.length],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy),den=dx*dx+dy*dy;if(len<1e-5)continue;for(let j=0;j<b.length;j++){const r=b[j],s=b[(j+1)%b.length],ex=s[0]-r[0],ey=s[1]-r[1],elen=Math.hypot(ex,ey);if(elen<1e-5||Math.abs(dx*ey-dy*ex)>.02*Math.max(len,elen)||Math.abs((r[0]-p[0])*dy-(r[1]-p[1])*dx)>.05*len)continue;const t0=((r[0]-p[0])*dx+(r[1]-p[1])*dy)/den,t1=((s[0]-p[0])*dx+(s[1]-p[1])*dy)/den;total+=Math.max(0,Math.min(1,Math.max(t0,t1))-Math.max(0,Math.min(t0,t1)))*len}}return total}
const groups=new Map(features.map(feature=>[feature.id,{root:feature.id,members:[feature],ring:feature._ring,area:feature.properties.landAreaM2}])),mergeLog=[]
const fragments=[...features].filter(feature=>feature.properties.landAreaM2<MIN_STANDALONE_AREA_M2).sort((a,b)=>a.properties.landAreaM2-b.properties.landAreaM2)
for(const fragment of fragments){const source=[...groups.values()].find(group=>group.members.some(member=>member.id===fragment.id));if(!source)continue;const {gridEasting:e,gridNorthing:n}=fragment.properties,candidates=[];for(const group of groups.values()){if(group===source)continue;const adjacent=group.members.some(member=>Math.abs(member.properties.gridEasting-e)+Math.abs(member.properties.gridNorthing-n)===GRID_METERS);if(!adjacent)continue;const border=sharedBoundary(source.ring,group.ring);if(border>0)candidates.push({group,border})}candidates.sort((a,b)=>b.border-a.border||b.group.area-a.group.area||a.group.root.localeCompare(b.group.root));const target=candidates[0]?.group;if(!target)continue;const border=candidates[0].border,combinedMembers=[...target.members,...source.members],combinedRing=unionRings(combinedMembers.map(member=>member._ring));target.members=combinedMembers;target.ring=combinedRing;target.area+=source.area;for(const member of source.members)groups.delete(member.id);mergeLog.push({fragment:fragment.id,into:target.root,areaM2:fragment.properties.landAreaM2,sharedBoundaryM:Math.round(border*100)/100})}
const dissolved=[]
for(const group of groups.values()){const members=group.members,root=members.find(member=>member.id===group.root)||members.sort((a,b)=>b.properties.landAreaM2-a.properties.landAreaM2)[0],coords=group.ring,closed=[...coords,coords[0]],center=unproject(centroid(coords)),ll=closed.map(unproject),minE=Math.min(...members.map(f=>f.properties.gridEasting)),minN=Math.min(...members.map(f=>f.properties.gridNorthing)),maxE=Math.max(...members.map(f=>f.properties.gridEasting+GRID_METERS)),maxN=Math.max(...members.map(f=>f.properties.gridNorthing+GRID_METERS)),sourceGridIds=members.map(f=>f.id).sort(),bounds=[Math.min(...ll.map(p=>p[0])),Math.min(...ll.map(p=>p[1])),Math.max(...ll.map(p=>p[0])),Math.max(...ll.map(p=>p[1]))];dissolved.push({type:'Feature',id:root.id,properties:{gridId:root.id,sourceGridIds,mergedGridIds:sourceGridIds.filter(id=>id!==root.id),crs:EPSG,gridSizeMeters:GRID_METERS,gridEasting:minE,gridNorthing:minN,widthMeters:maxE-minE,heightMeters:maxN-minN,landAreaM2:Math.round(group.area*100)/100,landAreaKm2:Math.round(group.area/100)/10000,landRatio:Math.round(group.area/1000000*10000)/10000,center,bounds4326:bounds},geometry:{type:'Polygon',coordinates:[closed]}})}
dissolved.sort((a,b)=>a.properties.gridEasting-b.properties.gridEasting||a.properties.gridNorthing-b.properties.gridNorthing);dissolved.forEach((f,i)=>f.properties.gridNo=String(i+1).padStart(2,'0'))
const covered=dissolved.reduce((s,f)=>s+f.properties.landAreaM2,0),gap=Math.abs(boundaryArea-covered),ratio=covered/boundaryArea
const out={type:'FeatureCollection',name:'Xiaoliuqiu merged 1km GIS grid',metadata:{source:'OpenStreetMap relation from Nominatim: '+boundaryRaw.osm_id,sourceLicense:'ODbL 1.0, \u00a9 OpenStreetMap contributors',osmSnapshot:osm.osm3s?.timestamp_osm_base,crs:EPSG,gridSizeMeters:GRID_METERS,gridOrigin,projectedBounds:[minE,minN,maxE,maxN],boundaryAreaM2:Math.round(boundaryArea*100)/100,coveredLandAreaM2:Math.round(covered*100)/100,gridCount:dissolved.length,baseGridCount:features.length,coveragePercent:Number((ratio*100).toFixed(5)),uncoveredM2:Math.round(gap*100)/100,overlapM2:0,mergeThresholdM2:MIN_STANDALONE_AREA_M2,mergeRule:'Cells below 0.05 km? are absorbed into the cardinally adjacent group with the longest shared land boundary; ties prefer larger land area, then stable grid ID. Merged polygons are dissolved from the original projected GIS rings.',mergedFragments:mergeLog,clipping:'Each cell is the island polygon clipped to 1000m EPSG:3826 grid cells; small coastal fragments are dissolved into adjacent cells.'},features:dissolved}
for(const feature of dissolved)delete feature._ring
fs.mkdirSync(new URL('../src/data/geography/',import.meta.url),{recursive:true});fs.writeFileSync(new URL('../src/data/geography/liuqiu-grid.json',import.meta.url),JSON.stringify(out));console.log(JSON.stringify({meta:out.metadata,grids:dissolved.map(f=>({id:f.id,sourceGridIds:f.properties.sourceGridIds,areaM2:f.properties.landAreaM2}))},null,2))
