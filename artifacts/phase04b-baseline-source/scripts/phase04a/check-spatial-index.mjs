// Verifies that the Phase 04A spatial indexes return bit-identical results to
// the original linear scans, for every tile, at random and adversarial points.
import { openTab, BASE, writeJSON } from './cdp.mjs'
const t=await openTab()
await t.navigate(BASE)
const result=await t.run(`(async()=>{
  const G=await import('/src/scene/geography.ts'),S=await import('/src/scene/structure.ts'),SL=await import('/src/scene/streetSlice.ts')
  const catalog=await (await fetch('/assets/scenes/liu-qiu.catalog.json')).json()
  const out=[]
  let seed=12345;const rnd=()=>(seed=(seed*1103515245+12345)>>>0)/4294967296
  const bruteRing=(point,ring)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [x,y]=ring[i],[px,py]=ring[j];if((y>point[1])!==(py>point[1])&&point[0]<(px-x)*(point[1]-y)/(py-y)+x)inside=!inside}return inside}
  for(const m of catalog.manifests){
    const geo=await G.loadGeography(m.tileId)
    const st=S.buildStructure(geo,SL.streetSliceSpec(m.tileId),true)
    const origin=geo.manifest.sceneOrigin
    const harborEdges=geo.harborWater.map(({ring})=>ring.map(p=>[p[0]-origin[0],p[1]-origin[1]])).flatMap(ring=>ring.slice(1).map((b,i)=>[ring[i],b]))
    const road=p=>st.segments.reduce((min,s)=>Math.min(min,G.segmentDistance(p,s.a,s.b)),Infinity)
    const harbor=p=>harborEdges.reduce((gap,[a,b])=>Math.min(gap,G.segmentDistance(p,a,b)),Infinity)
    const clearance=p=>st.buildings.reduce((best,{collision})=>{if(bruteRing(p,collision))return 0;for(let i=0;i<collision.length;i++)best=Math.min(best,G.segmentDistance(p,collision[i],collision[(i+1)%collision.length]));return best},Infinity)
    const land=p=>geo.cell.land.some(([outer,...holes])=>outer?.length>=3&&bruteRing(p,outer)&&!holes.some(h=>bruteRing(p,h)))
    const pts=[]
    for(let i=0;i<4000;i++)pts.push([rnd()*1400-200,rnd()*1400-200])
    // adversarial: vertices, edge midpoints and near-edge offsets of buildings, roads and land
    for(const b of st.buildings.slice(0,120))for(const p of b.collision){pts.push([p[0],p[1]]);pts.push([p[0]+.01,p[1]-.01])}
    for(const s of st.segments.slice(0,200))pts.push([(s.a[0]+s.b[0])/2,(s.a[1]+s.b[1])/2])
    for(const poly of geo.cell.land)for(const ring of poly)for(let i=0;i<ring.length;i+=7)pts.push([ring[i][0],ring[i][1]],[ring[i][0]+.003,ring[i][1]+.002])
    // original createSurfaceClassification (pre-04A) verbatim, for comparison
    const SF=await import('/src/scene/surfaces.ts')
    const mapped=s=>/asphalt/.test(s)?'asphalt':/paving_stones|sett|plates/.test(s)?'tile':/concrete/.test(s)?'concrete':/fine_gravel|gravel|compacted|shingle/.test(s)?'gravel':/bare_rock|rock|stone/.test(s)?'rock':/sand/.test(s)?'sand':/earth|dirt|ground/.test(s)?'soil':/grass/.test(s)?'grass':undefined
    const [e0,n0]=origin
    const areas=geo.landUse.map(area=>{const ring=area.ring.map(([e,n])=>[e-e0,n-n0]);const bounds=ring.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[Infinity,Infinity,-Infinity,-Infinity]);const explicit=mapped(area.surface??'')??(/sand|beach/.test(area.kind)?'sand':/bare_rock|shingle|grassland/.test(area.kind)?mapped(area.kind):undefined);return {...area,ring,bounds,explicit}}).sort((a,b)=>Number(!!b.explicit)-Number(!!a.explicit)||(a.bounds[2]-a.bounds[0])*(a.bounds[3]-a.bounds[1])-(b.bounds[2]-b.bounds[0])*(b.bounds[3]-b.bounds[1]))
    const oldGround=(point,checkWater=true)=>{if(checkWater&&!land(point))return 'water';const [x,n]=point;const area=areas.find(({bounds:[a,b,c,d],ring})=>x>=a&&x<=c&&n>=b&&n<=d&&bruteRing(point,ring));if(area?.explicit)return area.explicit+':'+area.id;if((harbor(point)<15&&geo.height(x,n)<5&&!/wood|forest|scrub/.test(area?.kind??''))||/harbour|industrial|commercial/.test(area?.kind??''))return 'concrete';if(/orchard|farmland/.test(area?.kind??''))return 'soil:'+area?.id;if(st.coastDistance(point)<30&&!/wood|forest/.test(area?.kind??''))return 'rock';return 'grass:'+area?.id}
    const newClassify=SF.createSurfaceClassification(geo,st)
    const newGround=(p,w=true)=>{const g=newClassify(p,w);return g.surface+(g.featureId!==undefined||g.surface==='grass'||g.surface==='soil'?':'+g.featureId:'')}
    let mismatch=[]
    for(const p of pts.slice(0,3000)){const a=newGround(p),b=oldGround(p);if(a!==b){mismatch.push({p,k:'surface',a,b});if(mismatch.length>5)break}}
    const t0=performance.now()
    for(const p of pts){
      const a=[st.roadDistance(p),st.harborDistance(p),st.buildingClearance(p),G.inLand(p,geo.cell.land)]
      const b=[road(p),harbor(p),clearance(p),land(p)]
      for(let k=0;k<4;k++)if(!Object.is(a[k],b[k])){mismatch.push({p,k,a:a[k],b:b[k]});break}
      if(mismatch.length>5)break
    }
    out.push({tile:m.tileId,points:pts.length,mismatches:mismatch.length,examples:mismatch.slice(0,3),ms:Math.round(performance.now()-t0)})
  }
  return out})()`)
console.table(result.map(r=>({tile:r.tile,points:r.points,mismatches:r.mismatches,ms:r.ms})))
writeJSON('artifacts/phase04a/spatial-index-equivalence.json',{date:new Date().toISOString(),result,errors:t.errors})
if(result.some(r=>r.mismatches))console.log(JSON.stringify(result.filter(r=>r.mismatches),null,1))
await t.close()
process.exitCode=result.some(r=>r.mismatches)?1:0
