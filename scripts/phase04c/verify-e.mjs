import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const dir='artifacts/phase04c/04c-e/'
const manifest=read('public/assets/phase04/textures/manifest.json')
const provenance=[]
for(const [id,entry] of Object.entries(manifest.textures)){
  const record=read('data-src/phase04/texture-assets/'+id+'.json')
  assert.equal(record.status,'ready')
  assert.equal(record.provenanceId,entry.provenanceId)
  assert.equal(createHash('sha256').update(fs.readFileSync('public'+entry.near)).digest('hex'),entry.sha256)
  assert(fs.existsSync('public'+entry.far))
  provenance.push(entry.provenanceId)
}
const trims=read('data-src/phase04/textures/lod-trim-contract-v1.json')
const v2=read('data-src/phase04/textures/lod-trim-contract-v2.json')
const v3=read('data-src/phase04/textures/lod-trim-contract-v3.json')
const door=read('data-src/phase04/textures/temple-door-v3-contract.json')
const doorInfo=manifest.textures['p04-card-temple-door-v3']
assert.equal(doorInfo.contract,door.id)
assert.equal(door.assetId,'p04-card-temple-door-v3')
const doorOrigin=read('data-src/phase04/provenance/'+doorInfo.provenanceId+'.json')
assert.equal(doorOrigin.outputLicense,'project-owned')
assert(doorOrigin.inputs.some(i=>i.id==='text-prompt-spec:docs/phase-04c-g3-art-audit.md#3.1'))
for(const role of ['near','far']){
  const record=read('data-src/phase04/texture-assets/'+door.assetId+'.json').outputs.find(x=>x.role===role)
  assert.equal(record.path,door.texture[role])
  assert.equal(record.path,'public'+doorInfo[role])
  assert.equal(createHash('sha256').update(fs.readFileSync(record.path)).digest('hex'),record.sha256)
}
const parents={
  'p04-atlas-lod-mask-v3':['p04-atlas-lod-mask-v2'],
  'p04-trim-window-framed-v2':['p04-trim-window-framed-v1','p04-trim-ironwork-v1','p04-trim-window-bronze-v1','p04-trim-storefront-glass-v1','p04-trim-window-glazing-v1']
}
const approved=['tex-temple-brick','tex-temple-roof-tile','tex-plaster-warm','tex-mosaic-tile','tex-roof-concrete','card-painted-beam','card-swallowtail-ridge','trim-ironwork','trim-window-framed']
assert.deepEqual(Object.keys(manifest.textures).sort(),[...approved.map(k=>'p04-'+k+'-v1'),'p04-atlas-lod-mask-v2',...Object.keys(parents),door.assetId].sort())
assert.equal(v2.atlases.window.assetId,trims.atlases.window.assetId)
assert.equal(v2.atlases.window.near,trims.atlases.window.near)
for(const atlas of [...Object.values(trims.atlases),v2.atlases.mask,...Object.values(v3.atlases)]){
  const schema=parents[atlas.assetId]?v3:atlas===v2.atlases.mask?v2:trims
  const asset=read('data-src/phase04/texture-assets/'+atlas.assetId+'.json')
  const info=manifest.textures[atlas.assetId]
  const origin=read('data-src/phase04/provenance/'+asset.provenanceId+'.json')
  assert.equal(info.contract,schema.id)
  assert.equal(asset.provenanceId,atlas.provenanceId)
  assert.equal(origin.id,atlas.provenanceId)
  assert.equal(origin.outputLicense,'project-owned')
  if(schema===v3){
    assert.deepEqual(origin.inputs.map(x=>x.id.split(' ')[0]).sort(),parents[asset.assetId].map(id=>'texture:'+id).sort())
    for(const id of parents[asset.assetId])assert.equal(read('data-src/phase04/texture-assets/'+id+'.json').status,'ready')
  }else if(schema===v2)assert.deepEqual(origin.inputs.map(x=>x.id.split(' ')[0]).sort(),['texture:p04-card-painted-beam-v1','texture:p04-card-swallowtail-ridge-v1','texture:p04-trim-ironwork-v1'])
  else assert(origin.inputs.some(i=>i.id.endsWith('/'+asset.assetId)))
  assert.equal(info.alphaTest,atlas.renderState==='alpha-test'?.3:0)
  for(const role of ['near','far']){
    const output=asset.outputs.find(x=>x.role===role)
    assert.equal(output.path,atlas[role])
    assert.equal(output.path,'public'+info[role])
    assert.equal(createHash('sha256').update(fs.readFileSync(output.path)).digest('hex'),output.sha256)
  }
}
assert(!provenance.some(x=>x.includes('door-god')))
const poi=read('src/data/geography/liuqiu-pois.json')
assert.equal(poi.length,221)
assert.equal(new Set(poi.map(p=>p.id)).size,221)

const before=read(dir+'before-final/meta.json'),after=read(dir+'final/meta.json')
for(const meta of [before,after]){
  assert.equal(meta.stats.buildings,35)
  assert.equal(meta.stats.failed,0)
  assert.equal(meta.stats.published,true)
  assert.equal(meta.player,'PLACED')
  assert.deepEqual(meta.errors,[])
}
assert.deepEqual(before.pilot,after.pilot)
const paired=Object.keys(before.poses)
assert(paired.length>=23)
for(const name of paired){
  for(const key of ['camera','q','lights','fov','size','time','lod']){
    assert.deepEqual(before.poses[name][key],after.poses[name][key],name+' '+key)
  }
  assert.deepEqual(after.poses[name].size,[1440,900])
}
assert.equal(after.poses.distant.lod[0],'Phase 04B massing')
for(const key of ['tile','plaster','tile-roof','brick','beam','ridge','concrete']){
  assert(after.poses.ridge.materials.includes('04C-E near '+key))
}
assert(after.poses.ridge.materials.includes('04C-E glazing'))
assert(after.paving.counts.forecourt>0&&after.paving.counts.frontage>0)
const detail=read(dir+'detail.json'),fallback=read(dir+'fallback.json')
assert(detail.hasBeam&&detail.paving&&detail.ocean==='balanced')
assert(!fallback.hasBeam&&!fallback.paving&&fallback.stats.failed===0)
assert.equal(fallback.stats.nearTriangles,before.stats.nearTriangles)
const regression=name=>read(dir+'regression/'+name+'.json')
assert(regression('resource-audit').pass)
assert.equal(regression('browser-qa').tiles.length,11)
assert.equal(regression('seam-audit').matched,42)
assert(regression('collision-audit').result.every(r=>r.mismatches===0))
const runs=['1-before','2-painted','3-painted','4-before'].map(name=>read(dir+'perf/'+name+'.json'))
const summary={}
for(const run of runs){
  assert(run.complete)
  assert.deepEqual(run.errors,[])
  assert(!run.unload.attached)
  assert.equal(run.env.stats.failed,0)
  assert.equal(run.env.painted,run.label==='painted')
  assert.match(run.env.gpu,/880M.*D3D11/)
  assert.deepEqual(run.env.resolution,[1440,900])
  assert.equal(Object.keys(run.views).length,5)
  const w=run.views.walk
  assert(w.moving>=w.n*.97)
  assert(Math.hypot(w.from[0]-w.to[0],w.from[2]-w.to[2])>25)
  for(const [name,v] of Object.entries(run.views)){
    assert.equal(v.frames.length,v.n)
    assert(v.frames.every(t=>t>0&&Number.isFinite(t)))
    const total=v.frames.reduce((a,b)=>a+b)
    assert(total>=(name==='walk'?15000:6000))
    assert(Math.abs(v.fps-1000*v.n/total)<.001)
  }
}
for(const label of ['before','painted']){
  const group=runs.filter(r=>r.label===label)
  const mean=xs=>Number((xs.reduce((a,b)=>a+b)/xs.length).toFixed(2))
  const views={}
  for(const name of Object.keys(group[0].views)){
    const rows=group.map(r=>r.views[name])
    const metrics=['fps','low1','avgMs','p95','p99','calls','triangles','geometries','textures']
    views[name]=Object.fromEntries(metrics.map(k=>[k,mean(rows.map(v=>v[k]))]))
    views[name].max=Math.max(...rows.map(v=>v.max))
  }
  summary[label]={explorableMs:mean(group.map(r=>r.explorableMs)),views}
}
const output=process.env.PILOT_04D==='1'?'artifacts/phase04d/d2-sync':process.env.INTEGRATION_04C==='1'?'artifacts/phase04d/integration':'artifacts/phase04c/04c-f-final/release'
fs.mkdirSync(output,{recursive:true})
fs.writeFileSync(output+'/verified-e.json',JSON.stringify({provenance,poi:poi.length,paired,summary},null,2)+'\n')
console.log(summary.before.explorableMs,summary.painted.explorableMs)
console.table(summary.before.views)
console.table(summary.painted.views)
