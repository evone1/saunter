import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const source=name=>stripTypeScriptTypes(readFileSync('src/scene/streaming/'+name+'.ts','utf8'))
const moduleUrl=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
const {createCache}=await import(moduleUrl(source('cache')))
const {createChunkStreamer}=await import(moduleUrl(source('streamer').replace('./policy',moduleUrl(source('policy')))))
const cache=createCache(.02)
let creates=0,drops=0
const get=()=>cache.acquire('same',async()=>{creates++;return {byteLength:42}},()=>drops++)
const a=await Promise.all([get(),get()])
assert.equal(creates,1)
assert.equal(a[0].value,a[1].value)
a[0].release();a[0].release()
assert.deepEqual(cache.stats(),{entries:1,refs:1,bytesEstimate:42})
a[1].release()
const b=await get()
assert.equal(b.value,a[0].value)
b.release()
await new Promise(ok=>setTimeout(ok,45))
assert.equal(drops,1)
const late=get()
cache.dispose()
await assert.rejects(late)
assert.equal(drops,2)
const index=JSON.parse(readFileSync('public/assets/phase04/chunks/3826-E186000-N2472000.json'))
index.chunks=index.chunks.slice(0,1)
const c=index.chunks[0],id=c.chunkId
const view={position:c.visualBoundsLocal.slice(0,2),velocity:[1,0],overview:false,frameMs:16}
const root={children:new Set(),add(o){this.children.add(o)}}
const massing={visible:true,setChunkHidden(_,v){this.visible=!v}}
let pending,release=0,failed=false,builds=0
const builder={*steps(){
  builds++
  if(failed)throw Error('fixture')
  yield
  const object={visible:false,removeFromParent(){root.children.delete(this)}}
  return {object,triangles:25,drawCalls:1,buildings:c.buildings,dispose(){release++}}
}}
const lifetime=new AbortController()
const s=createChunkStreamer({root,massing,index,signal:lifetime.signal,resources:createCache(),builders:[builder],
  prepare:()=>new Promise(ok=>{pending=ok})})
s.start(view.position)
const tick=(t,overview=false)=>s.update({...view,overview},t)
tick(1);tick(1.02)
assert.equal(s.stateOf(id),'uploading')
tick(2,true)
pending();await Promise.resolve();tick(2.2,true)
assert.equal(s.stateOf(id),'idle')
assert.equal(root.children.size,0)
assert.equal(release,1)
tick(3);tick(3.02);pending();await Promise.resolve();tick(3.05)
assert(!massing.visible)
assert.equal(s.visibleRepresentation(c.buildings[0]),'near')
tick(4,true)
assert(massing.visible)
tick(5)
assert.equal(builds,2)
assert.equal(s.stateOf(id),'ready')
tick(6,true);tick(9.1,true)
assert.equal(release,2)
assert.equal(root.children.size,0)
failed=true
const warn=console.warn
const warnings=[]
console.warn=(...args)=>warnings.push(args)
for(const t of [10,10.5,11.1,14.9,15.2,40])tick(t)
console.warn=warn
assert.equal(warnings.length,3)
assert.equal(builds,5)
assert.equal(s.stats().failed,1)
assert.equal(s.progress().settled,true)
assert(massing.visible)
lifetime.abort();s.dispose();tick(60)
assert.equal(root.children.size,0)
console.log('PASS shared cache, idempotent release, grace, late resolution, cancelled upload, atomic swap, hysteresis, retirement, failed retries, teardown')