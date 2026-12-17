import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as THREE from 'three'
const code=stripTypeScriptTypes(fs.readFileSync('src/scene/streaming/levels.ts','utf8')).replace("'three'",JSON.stringify(import.meta.resolve('three')))
const {createLevels}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const lod=createLevels([[0,0,10,10],[70,0,80,10]])
const mesh=new THREE.Mesh()
mesh.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(45),3))
lod.add(mesh,[[0,0,3],[1,3,3],[-1,6,3],[2,9,3],[-2,12,3]])
function verify(x,expected){
  lod.update(x,5)
  const g=mesh.geometry
  assert.equal(g.drawRange.count,9)
  assert.deepEqual(Array.from(g.index.array.slice(0,9)),[0,...expected].flatMap(i=>[i,i+1,i+2]))
}
verify(-41,[6,12])
verify(-40,[3,12])
verify(-48,[3,12])
verify(-48.01,[6,12])
verify(40,[3,9])
const version=mesh.geometry.index.version
verify(45,[3,9])
assert.equal(mesh.geometry.index.version,version)
verify(59,[6,9])
console.log('40/48 m hysteresis, shared range and exclusive per-building indices passed')
