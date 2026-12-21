// Node 24: node scripts/check-time-of-day.mjs
// Shared solar model used by all 11 tiles (src/scene/time/solar.ts).
import assert from 'node:assert/strict'
import {solarDay,lightDirection} from '../src/scene/time/solar.ts'

assert.equal(solarDay(Date.parse('2026-12-19T15:59:00Z')).date,'2026-12-19')
const midnight=solarDay(Date.parse('2026-12-19T16:00:00Z'))
assert.equal(midnight.date,'2026-12-20')
assert.equal(midnight.minute,0)
assert.equal(midnight.display(null),900,'night falls back to 15:00')
for(const [date,expectedMinute,bearing] of [
  ['2026-03-21',1090,270],['2026-06-21',1125,296],['2026-12-20',1039,245],
]){
  const sun=solarDay(Date.parse(date))
  assert.ok(Math.abs(sun.sunset-expectedMinute)<2,date+' sunset')
  const set=sun.at(sun.sunset)
  assert.ok(Math.abs(set.azimuth-bearing)<1,date+' bearing')
  assert.ok(Math.abs(set.altitude+.833)<1e-6)
  assert.equal(sun.display(-20),sun.first)
  assert.equal(sun.display(1350),sun.last)
  assert.equal(sun.display(900),900)
  assert.equal(sun.display(null),480)
  // Presets: 日出、午後、日落前、日落, in order and inside daylight.
  assert.deepEqual(sun.presets.map(p=>p.label),['日出','午後','日落前','日落'])
  const m=sun.presets.map(p=>p.minute)
  assert.ok(m[0]===sun.first&&m[3]===sun.last&&m[0]<m[1]&&m[1]<m[2]&&m[2]<m[3])
  assert.ok(sun.at(m[2]).altitude>0,'golden hour is above the horizon')
  // Shadow caster never drops below 6°, true azimuth is kept.
  const v={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})},normalize(){const l=Math.hypot(this.x,this.y,this.z);this.x/=l;this.y/=l;this.z/=l}}
  lightDirection(set,v)
  assert.ok(Math.abs(Math.asin(v.y)*180/Math.PI-6)<1e-6)
  assert.ok(Math.abs(Math.atan2(v.x,-v.z)*180/Math.PI-((bearing>180?bearing-360:bearing)))<1)
  const noon=sun.at(720);lightDirection(noon,v)
  assert.ok(Math.abs(v.y-noon.up)<1e-9,'high sun is unchanged')
}
console.log('全域時段：日期、方位、預設時段與陰影方向回歸通過')
