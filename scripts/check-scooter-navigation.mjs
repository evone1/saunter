import {navigationSample} from '../src/scene/vehicleNavigation.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const root='artifacts/phase05a/'
const a=JSON.parse(fs.readFileSync(root+'candidate/audit.json'))
const origin=[186000,2472000]
for(const [headingRad,deg] of [[0,0],[Math.PI/2,90],[Math.PI,180],[-Math.PI/2,270]]){
 assert.equal(navigationSample({...a.moving,headingRad},origin,1).update.headingDeg,deg)
}
assert.throws(()=>navigationSample(a.start,[],1))
const samples=['start','on','moving','turn','stop','off','walk','remount','reverse','later'].map((k,i)=>navigationSample(a[k],origin,i*200))
assert.equal(samples[1].mode,'scooter')
assert.equal(samples[5].mode,'walk')
assert(Math.abs(samples[8].update.headingDeg-(samples[7].update.headingDeg+180)%360)<1e-6)
assert.deepEqual(samples[0].update.position,[186000+a.start.east,2472000+a.start.north])
fs.writeFileSync(root+'navigation.json',JSON.stringify({contract:'6164453',clock:'synthetic 200 ms replay',samples},null,2))
