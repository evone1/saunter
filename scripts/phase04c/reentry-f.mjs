import {enter} from './benchmark-f.mjs'
import {openTab,wait,writeJSON} from '../phase04a/cdp.mjs'
import assert from 'node:assert/strict'
const dir='artifacts/phase04c/04c-f-final/release/'
const name=process.argv[2]??'reentry'
const query='?phase04b=tile&phase04c-stream=on&phase04e=on'+(process.argv[3]??'')
const t=await openTab(),rows=[]
const save=()=>writeJSON(dir+name+'.json',{query,rows,errors:t.errors})
try{
  for(const mode of ['cold','reentry-1','reentry-2','reentry-3','purged']){
    const data=await enter(t,mode==='cold',query,undefined,mode!=='cold')
    const cache=await t.run('sc.debugResidency()')
    await t.until('window.__saunterLoad.marks.backgroundComplete&&sc.islandGeneration.streaming.progress().settled',180000)
    const stats=await t.run('sc.islandGeneration.streaming.stats()')
    await t.run('document.querySelector(".grid-scene-back").click();true')
    await t.until('!sc.islandGeneration',30000)
    await wait(1500)
    const exit=await t.run('sc.debugResidency()')
    rows.push({mode,data,cache,stats,exit})
    save()
    console.log(mode,data.firstMovement,exit.idle,exit.hits,exit.idleBytes,stats.longestSliceMs)
    assert(exit.idle<=exit.maxEntries&&exit.idleBytes<=exit.maxBytes&&!exit.active)
    if(mode==='reentry-3'||mode==='purged'){
      const purge=await t.run('sc.debugResidency(true)')
      rows.at(-1).purge=purge;save()
      assert(!purge.idle&&!purge.active&&!purge.avatar)
    }
  }
}finally{save();await t.close()}
