// Node 24: node scripts/check-cape-sun.mjs
import assert from 'node:assert/strict'
import {solarDay as capeDay} from '../src/scene/time/solar.ts'

assert.equal(capeDay(Date.parse('2026-12-19T15:59:00Z')).date,'2026-12-19')
const midnight=capeDay(Date.parse('2026-12-19T16:00:00Z'))
assert.equal(midnight.date,'2026-12-20')
assert.equal(midnight.minute,0)
assert.equal(midnight.display(null),900)
for(const [date,expectedMinute,bearing] of [
  ['2026-03-21',1090,270],['2026-06-21',1125,296],['2026-12-20',1039,245],
]){
  const sun=capeDay(Date.parse(date))
  assert.ok(Math.abs(sun.sunset-expectedMinute)<2)
  const set=sun.at(sun.sunset)
  assert.ok(Math.abs(set.azimuth-bearing)<1)
  assert.ok(Math.abs(set.altitude+.833)<1e-6)
  assert.ok(sun.at(sun.sunset-24).altitude>0)
  assert.equal(sun.display(-20),sun.first)
  assert.equal(sun.display(1350),sun.last)
  assert.equal(sun.display(900),900)
  assert.equal(sun.display(null),480)
  assert.ok(set.east<0)
  assert.ok(Math.abs(Math.hypot(set.east,set.up,set.north)-1)<1e-6)
}
console.log('落日海岬日期、方位與預覽時段回歸通過')
