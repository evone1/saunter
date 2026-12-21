// Local inventory and release gate. Never upload the model files.
import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const tracked=new Set(execFileSync('git',['ls-files','-z'],{encoding:'utf8',maxBuffer:4e6}).split('\0'))
const models=[...tracked].filter(p=>/^(public|data-src\/phase04f)\/.*\.glb$/i.test(p)).map(path=>({path,sha256:hash(path)}))
const units=read('artifacts/phase04f/tile11/inventory.json').units
assert.equal(units.length,82)
assert.equal(new Set(units.flatMap(u=>u.pois.map(p=>p.id))).size,88)
const cached=read('.data/tile11/catalog.json')
assert.equal(cached.units.length,80)
const pending=[]
for(const c of cached.units){
 const a=read('artifacts/phase04f/tile11/'+c.id+'/build.json').assets[0]
 const unit=read('data-src/phase04f/tile11/units/'+c.id+'/unit.json')
 assert.equal(unit.assets[0],a.id)
 assert.equal(unit.status,c.status)
 if(c.status!=='accepted')pending.push(c.id)
 for(const [i,f] of [a.files.lod0,a.files.lod1].entries()){
  assert(tracked.has(f.path));assert.equal(hash(f.path),f.sha256)
  assert(existsSync('.data/tile11/'+c.files[i]))
 }
}
for(const f of readdirSync('.data/tile11'))if(f!=='catalog.json')assert.equal(hash('.data/tile11/'+f),f.split('.')[0])
for(const f of read('artifacts/phase05a/model-check.json').files)assert.equal(hash('.data/scooter/'+f.file),f.sha256)
const traveler='public/assets/characters/traveler/traveler.vrm'
assert(!tracked.has(traveler))
const blockers=['traveler.vrm: restricted redistribution','scooter: local experiment only','tracked model license review required']
if(pending.length)blockers.push('unaccepted units: '+pending.length)
console.log(JSON.stringify({models,travelerLocal:existsSync(traveler),pending,blockers},null,2))
if(!existsSync(traveler)||process.argv.includes('--release')&&blockers.length)process.exitCode=1
